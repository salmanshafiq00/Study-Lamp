import { normalizeImageUrl } from "@/lib/richTextUrls";

/**
 * Detects whether a pasted/typed web address points straight at an image, so
 * the editor can show the picture instead of a bare link.
 *
 * Deliberately conservative: an ordinary page URL (a blog post, a YouTube
 * page) must stay a link. A URL counts as an image when its path ends in a
 * known image extension, when it carries an explicit image format hint
 * (`?format=jpg`, `?fm=png`), or when it sits on a host that only serves
 * images.
 */

const IMAGE_EXTENSION = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg|ico|heic)$/i;
const IMAGE_FORMAT_HINT = /^(?:jpe?g|png|gif|webp|avif|bmp|svg)$/i;

const IMAGE_ONLY_HOSTS = [
  "i.imgur.com",
  "images.unsplash.com",
  "plus.unsplash.com",
  "images.pexels.com",
  "pbs.twimg.com",
  "upload.wikimedia.org",
  "cdn.discordapp.com",
  "media.discordapp.net",
  "i.redd.it",
  "preview.redd.it",
  "raw.githubusercontent.com",
  "user-images.githubusercontent.com",
  "i.ibb.co",
  "res.cloudinary.com",
];

/** Single-token https/http/bare-domain address, or null. Never throws. */
function parseSingleUrl(text: string | null | undefined): URL | null {
  const raw = (text ?? "").trim();
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  // Upgrade http:// so a plain-http image link (still common) can be shown.
  // Images are only ever rendered over https, so this cannot cause mixed content.
  const upgraded = raw.replace(/^http:\/\//i, "https://");
  const src = normalizeImageUrl(upgraded);
  if (!src) return null;
  try {
    return new URL(src);
  } catch {
    return null;
  }
}

/** True when `text` is exactly one web address that points at an image. */
export function isImageUrl(text: string | null | undefined): boolean {
  const url = parseSingleUrl(text);
  if (!url) return false;
  if (IMAGE_EXTENSION.test(url.pathname)) return true;
  const hint = url.searchParams.get("format") ?? url.searchParams.get("fm") ?? url.searchParams.get("ext");
  if (hint && IMAGE_FORMAT_HINT.test(hint)) return true;
  const host = url.hostname.toLowerCase();
  return IMAGE_ONLY_HOSTS.includes(host) && url.pathname.length > 1;
}

/** Safe https `src` for an image address, or null when it is not one. */
export function toImageSrc(text: string | null | undefined): string | null {
  return isImageUrl(text) ? parseSingleUrl(text)!.href : null;
}
