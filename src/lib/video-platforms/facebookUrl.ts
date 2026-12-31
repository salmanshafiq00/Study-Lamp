const FACEBOOK_HOSTS = ["facebook.com", "fb.watch", "fb.com"];

/**
 * Validates that a URL is an HTTPS link pointing to an official Facebook host
 * (facebook.com, fb.watch, fb.com, or their subdomains) with no credentials or
 * non-standard port. Safe for both client and server use.
 */
export function isAllowedFacebookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      FACEBOOK_HOSTS.some((root) => host === root || host.endsWith(`.${root}`))
    );
  } catch {
    return false;
  }
}
