// Pure decisions for Google sign-in and the Drive Picker (no DOM, no server imports), so they are unit tested.

/** Google's popup Picker has a minimum width of 566px, so narrower screens need the full-page one. */
export const PICKER_POPUP_MIN_VIEWPORT = 700;

export interface PickerEnvironment {
  userAgent: string;
  /** iPadOS reports a Mac user agent; touch points tell them apart. */
  maxTouchPoints: number;
  viewportWidth: number;
  standalone: boolean;
}

export function isIosDevice(userAgent: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** True when the popup (iframe) Picker is likely to overflow or to ask for a second Google sign-in. */
export function shouldUseRedirectPicker(env: PickerEnvironment): boolean {
  if (isIosDevice(env.userAgent, env.maxTouchPoints)) return true;
  if (env.viewportWidth < PICKER_POPUP_MIN_VIEWPORT) return true;
  return env.standalone && env.viewportWidth < 1024;
}

/**
 * Redirect sign-in only survives third-party storage blocking when the auth handler is served from the app's
 * own host (authDomain === host). Otherwise the result is silently lost, so fall back to a popup.
 */
export function chooseSignInMethod(input: { standalone: boolean; authDomain: string | undefined; host: string }): "popup" | "redirect" {
  return input.standalone && input.authDomain === input.host ? "redirect" : "popup";
}

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

/** A browser-bound token may carry drive.file only. A missing scope string fails closed. */
export function isDriveFileOnlyScope(scope: string | undefined): boolean {
  const scopes = (scope ?? "").split(/\s+/).filter(Boolean);
  return scopes.length === 1 && scopes[0] === DRIVE_FILE_SCOPE;
}
