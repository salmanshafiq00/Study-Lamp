/**
 * URL rules shared by the rich-text editor (what a user may insert) and the
 * sanitizer (what is allowed to render). Keeping one implementation means the
 * two can never disagree about what counts as a safe link or image.
 */

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const IMAGE_PROTOCOLS = new Set(["https:"]);

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Returns a safe, absolute link URL or null. A bare "example.com/page" gets
 * "https://" prepended, so users can paste what they see in an address bar.
 */
export function normalizeLinkUrl(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  const withScheme = hasScheme
    ? raw
    : /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(raw)
      ? `mailto:${raw}`
      : `https://${raw}`;
  const url = parse(withScheme);
  if (!url || !LINK_PROTOCOLS.has(url.protocol)) return null;
  if (url.protocol !== "mailto:" && !url.hostname.includes(".") && url.hostname !== "localhost") return null;
  return url.href;
}

/** Images must be https URLs. Never data: (it would bloat the stored note) and never http (mixed content). */
export function normalizeImageUrl(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  const url = parse(withScheme);
  if (!url || !IMAGE_PROTOCOLS.has(url.protocol) || !url.hostname.includes(".")) return null;
  return url.href;
}

/** A pixel size from an attribute value, or null when it is missing or silly. */
export function parseImageDimension(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 16 || n > 4000) return null;
  return Math.round(n);
}
