/**
 * Tuning knobs for Meta's Embedded Video Player (`fb-video`):
 *  - FACEBOOK_MAX_DISPLAY_WIDTH: widest a player is shown regardless of column width
 *    (matches WatchLayout's max-w-5xl column so landscape videos size like YouTube
 *    without growing oversized controls on ultra-wide screens).
 *  - FACEBOOK_MAX_DISPLAY_HEIGHT: tallest a player is shown (tall Reels, 4:5, 1:1).
 *  - FACEBOOK_MIN_EMBED_WIDTH: Meta's minimum supported `data-width` (220px).
 *  - FACEBOOK_REDRAW_GROWTH_THRESHOLD: minimum relative width gain (>15%) required to
 *    redraw an unplayed embed when the column widens.
 */
export const FACEBOOK_MAX_DISPLAY_WIDTH = 1024;
export const FACEBOOK_MAX_DISPLAY_HEIGHT = 720;
export const FACEBOOK_MIN_EMBED_WIDTH = 220;
export const FACEBOOK_REDRAW_GROWTH_THRESHOLD = 0.15;

function isPositive(n: number | undefined): n is number {
  return n !== undefined && Number.isFinite(n) && n > 0;
}

/**
 * Guesses the width / height aspect ratio from the Facebook URL before the iframe
 * is rendered: 9/16 for Reels, 16/9 for all other videos.
 */
export function guessRatio(href: string): number {
  try {
    const pathname = new URL(href).pathname.toLowerCase();
    if (pathname.startsWith("/reel/")) return 9 / 16;
  } catch {
    if (/\/reel\//i.test(href)) return 9 / 16;
  }
  return 16 / 9;
}

/**
 * Returns the maximum allowed player height from the absolute cap (720px),
 * the viewport height minus 64px (clamped to at least 200px), and any page max-height.
 */
export function facebookMaxHeight({
  maxHeight,
  viewportHeight,
}: {
  maxHeight?: number;
  viewportHeight?: number;
}): number {
  const fromViewport = isPositive(viewportHeight) ? Math.max(200, viewportHeight - 64) : Infinity;
  const fromPage = isPositive(maxHeight) ? maxHeight : Infinity;
  return Math.min(FACEBOOK_MAX_DISPLAY_HEIGHT, fromViewport, fromPage);
}

/**
 * Computes Meta's `data-width` target for the Facebook embed:
 * `max(220, min(parentWidth, 640, maxHeight * ratio))`.
 * Returns null when `parentWidth` or `ratio` is missing/non-positive.
 */
export function facebookTargetWidth({
  parentWidth,
  ratio,
  maxHeight,
  viewportHeight,
}: {
  parentWidth: number;
  ratio: number;
  maxHeight?: number;
  viewportHeight?: number;
}): number | null {
  if (!isPositive(parentWidth) || !isPositive(ratio)) return null;
  const maxH = facebookMaxHeight({ maxHeight, viewportHeight });
  const raw = Math.max(FACEBOOK_MIN_EMBED_WIDTH, Math.min(parentWidth, FACEBOOK_MAX_DISPLAY_WIDTH, maxH * ratio));
  return Math.round(raw);
}

/**
 * Decides whether to remount/redraw the `fb-video` embed at `targetWidth`.
 * Never redraws after playback has started (`hasPlayed === true`), always redraws
 * when shrinking (or when a tall video overflows `maxHeight` before play), and
 * redraws on growth only when the width gain exceeds 15%.
 */
export function shouldRedraw({
  currentWidth,
  targetWidth,
  hasPlayed,
  renderedHeight,
  maxHeight,
}: {
  currentWidth: number;
  targetWidth: number;
  hasPlayed: boolean;
  renderedHeight?: number;
  maxHeight?: number;
}): boolean {
  if (hasPlayed) return false;
  if (!isPositive(currentWidth) || !isPositive(targetWidth)) return false;
  if (targetWidth === currentWidth) return false;

  if (
    isPositive(renderedHeight) &&
    isPositive(maxHeight) &&
    renderedHeight > maxHeight + 2 &&
    targetWidth < currentWidth
  ) {
    return true;
  }

  if (targetWidth < currentWidth) return true;

  return (targetWidth - currentWidth) / currentWidth > FACEBOOK_REDRAW_GROWTH_THRESHOLD;
}

/**
 * Computes a downscale-only CSS scale factor (`<= 1`) when an already-playing
 * embed (or one at the 220px minimum width) would otherwise overflow its box.
 * Never scales up.
 */
export function computePostPlayScale({
  parentWidth,
  drawnWidth,
  drawnHeight,
  maxHeight,
  viewportHeight,
}: {
  parentWidth: number;
  drawnWidth: number;
  drawnHeight?: number;
  maxHeight?: number;
  viewportHeight?: number;
}): number {
  if (!isPositive(parentWidth) || !isPositive(drawnWidth)) return 1;
  const maxW = Math.min(parentWidth, FACEBOOK_MAX_DISPLAY_WIDTH);
  const maxH = facebookMaxHeight({ maxHeight, viewportHeight });
  const scaleW = maxW / drawnWidth;
  const scaleH = isPositive(drawnHeight) ? maxH / drawnHeight : 1;
  return Math.min(1, scaleW, scaleH);
}
