"use client";

export interface FacebookVideoPlayerInstance {
  subscribe: (event: string, callback: () => void) => { release?: () => void } | void;
  getVolume?: () => number;
  mute?: () => void;
  unmute?: () => void;
  isMuted?: () => boolean;
  play?: () => void;
  pause?: () => void;
  seek?: (seconds: number) => void;
  getCurrentPosition?: () => number;
  getDuration?: () => number;
}

export interface FacebookReadyMessage {
  type: string;
  id: string;
  instance: FacebookVideoPlayerInstance;
}

declare global {
  interface Window {
    FB?: {
      init: (params: Record<string, unknown>) => void;
      XFBML: { parse: (element?: HTMLElement, callback?: () => void) => void };
      Event: {
        subscribe: (event: string, callback: (message: FacebookReadyMessage) => void) => void;
        unsubscribe: (event: string, callback: (message: FacebookReadyMessage) => void) => void;
      };
    };
    fbAsyncInit?: () => void;
  }
}

const SCRIPT_ID = "facebook-jssdk";
const SDK_VERSION = "v26.0";
export const FACEBOOK_SDK_TIMEOUT_MS = 10_000;

let sdkLoadPromise: Promise<void> | null = null;

function ensureFbRoot() {
  if (document.getElementById("fb-root")) return;
  const root = document.createElement("div");
  root.id = "fb-root";
  document.body.prepend(root);
}

/**
 * The Facebook App ID the SDK initializes with, from
 * NEXT_PUBLIC_FACEBOOK_APP_ID. An App ID is not a secret — it's the same
 * value that appears in the URL of every "Login with Facebook" button and
 * every embed snippet Facebook itself generates — unlike
 * FACEBOOK_APP_SECRET (server-only, see FACEBOOK_SETUP.md), so it's fine
 * to bundle into client JS via a NEXT_PUBLIC_ var.
 */
const FACEBOOK_APP_ID = process.env.NEXT_PUBLIC_FACEBOOK_APP_ID || undefined;

export function getFacebookAppId(): string | undefined {
  return FACEBOOK_APP_ID;
}

/**
 * Lazily loads Facebook's JavaScript SDK once per page and initializes it via
 * `window.fbAsyncInit` → `FB.init({ ..., xfbml: false })` so callers can attach
 * `xfbml.ready` listeners before parsing any `fb-video` element.
 *
 * On script error or timeout, removes the script tag, restores the previous
 * `window.fbAsyncInit`, clears the cached promise, and rejects so a subsequent
 * Retry can cleanly inject a fresh script tag.
 */
export function loadFacebookSdk(options?: { timeoutMs?: number }): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.FB) return Promise.resolve();
  if (sdkLoadPromise) return sdkLoadPromise;

  const timeoutMs = options?.timeoutMs ?? FACEBOOK_SDK_TIMEOUT_MS;

  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    ensureFbRoot();

    const previousAsyncInit = window.fbAsyncInit;
    let settled = false;
    let scriptElement: HTMLScriptElement | null = null;

    const restoreAsyncInit = () => {
      if (previousAsyncInit === undefined) {
        delete window.fbAsyncInit;
      } else {
        window.fbAsyncInit = previousAsyncInit;
      }
    };

    const removeScript = () => {
      const target = scriptElement ?? (document.getElementById(SCRIPT_ID) as HTMLScriptElement | null);
      if (!target) return;
      if (target.parentNode) {
        target.parentNode.removeChild(target);
      } else {
        target.remove?.();
      }
    };

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timeoutId);
      removeScript();
      restoreAsyncInit();
      sdkLoadPromise = null;
      reject(error);
    };

    const timeoutId = globalThis.setTimeout(() => {
      fail(new Error("Facebook SDK load timed out"));
    }, timeoutMs);

    window.fbAsyncInit = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timeoutId);
      restoreAsyncInit();
      previousAsyncInit?.();
      try {
        if (!window.FB) {
          throw new Error("Facebook SDK initialized without window.FB");
        }
        window.FB.init({ appId: FACEBOOK_APP_ID, xfbml: false, version: SDK_VERSION });
        sdkLoadPromise = null;
        resolve();
      } catch (err) {
        removeScript();
        sdkLoadPromise = null;
        reject(err instanceof Error ? err : new Error("Facebook SDK initialization failed"));
      }
    };

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      scriptElement = existing;
      if (window.FB) {
        settled = true;
        globalThis.clearTimeout(timeoutId);
        restoreAsyncInit();
        resolve();
        return;
      }
      existing.addEventListener("error", () => fail(new Error("Facebook SDK failed to load")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.onerror = () => fail(new Error("Facebook SDK failed to load"));
    scriptElement = script;
    document.body.appendChild(script);
  }).catch((err) => {
    sdkLoadPromise = null;
    throw err;
  });

  return sdkLoadPromise;
}

/**
 * Re-scans `element` (or the whole document if omitted) for unparsed
 * `fb-*` xfbml elements and turns them into live embeds.
 */
export function parseFacebookXfbml(element?: HTMLElement | null): void {
  if (typeof window === "undefined" || !window.FB) return;
  window.FB.XFBML.parse(element ?? undefined);
}
