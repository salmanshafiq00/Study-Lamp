// The public origin of this deployment (scheme + host, no path), e.g.
// "https://studylamp.juktisol.com".
//
// Behind some hosts (Hostinger's Node proxy, Docker, `next start -H 0.0.0.0`)
// `req.nextUrl.origin` is the address the server is bound to, such as
// "https://0.0.0.0:3000". That is never a valid Google redirect_uri and is a
// useless Referer for referrer-restricted API keys. Resolve it in this order:
//   1. the origin remembered from the start of the sign-in flow (cookie)
//   2. X-Forwarded-Host / X-Forwarded-Proto, then the browser's Origin/Referer, then Host
//   3. NEXT_PUBLIC_APP_URL, then the request's own origin
// Any candidate that points at an unroutable bind address is skipped.

const UNROUTABLE_HOSTS = new Set(["0.0.0.0", "[::]", "::", "[::1]"]);

export const OAUTH_ORIGIN_COOKIE = "sl_google_origin";

interface RequestLike {
  headers: { get(name: string): string | null };
  nextUrl: { origin: string };
}

function hostnameOf(host: string): string {
  // "example.com:3000" -> "example.com"; "[::1]:3000" -> "[::1]"
  if (host.startsWith("[")) return host.slice(0, host.indexOf("]") + 1);
  return host.split(":")[0];
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/** Returns a clean origin, or null when the value is unusable. */
export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (UNROUTABLE_HOSTS.has(url.hostname)) return null;
  // Plain http is only acceptable for local development.
  if (url.protocol === "http:" && !isLocalHostname(url.hostname)) return null;
  return url.origin;
}

function firstValue(header: string | null): string | null {
  const first = header?.split(",")[0]?.trim();
  return first ? first : null;
}

/**
 * Works on any host with no configuration, in this order:
 *   1. `hint`: an origin remembered from the start of the same flow (the OAuth
 *      callback passes the cookie set when sign-in began, so both steps always
 *      send Google the identical redirect_uri)
 *   2. X-Forwarded-Host / X-Forwarded-Proto from a reverse proxy
 *   3. the browser's own Origin header, then the origin of its Referer
 *   4. the Host header
 *   5. NEXT_PUBLIC_APP_URL, used only when the request itself gave no usable address
 *   6. the request's own origin (Vercel, localhost)
 * Unroutable bind addresses such as 0.0.0.0 are never returned unless nothing
 * else is available.
 */
export function resolvePublicOrigin(
  req: RequestLike,
  options: { hint?: string | null; env?: NodeJS.ProcessEnv } = {},
): string {
  const env = options.env ?? process.env;

  const fromHint = normalizeOrigin(options.hint);
  if (fromHint) return fromHint;

  const forwardedHost = firstValue(req.headers.get("x-forwarded-host"));
  if (forwardedHost && !UNROUTABLE_HOSTS.has(hostnameOf(forwardedHost))) {
    const forwardedProto = firstValue(req.headers.get("x-forwarded-proto"));
    const protocol = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : "https";
    const fromForwarded = normalizeOrigin(`${protocol}://${forwardedHost}`);
    if (fromForwarded) return fromForwarded;
  }

  const fromOrigin = normalizeOrigin(req.headers.get("origin"));
  if (fromOrigin) return fromOrigin;

  const fromReferer = normalizeOrigin(req.headers.get("referer"));
  if (fromReferer) return fromReferer;

  const host = firstValue(req.headers.get("host"));
  if (host && !UNROUTABLE_HOSTS.has(hostnameOf(host))) {
    const protocol = isLocalHostname(hostnameOf(host)) ? "http" : "https";
    const fromHost = normalizeOrigin(`${protocol}://${host}`);
    if (fromHost) return fromHost;
  }

  const fromPublicEnv = normalizeOrigin(env.NEXT_PUBLIC_APP_URL);
  if (fromPublicEnv) return fromPublicEnv;

  return req.nextUrl.origin;
}
