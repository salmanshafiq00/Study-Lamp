import test from "node:test";
import assert from "node:assert/strict";
import { chooseSignInMethod, DRIVE_FILE_SCOPE, isDriveFileOnlyScope, shouldUseRedirectPicker } from "./drivePickerFlow";

const DESKTOP = { userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome", maxTouchPoints: 0, viewportWidth: 1440, standalone: false };

test("popup Picker on wide screens, full-page on narrow, iOS and small installed apps", () => {
  assert.equal(shouldUseRedirectPicker(DESKTOP), false);
  assert.equal(shouldUseRedirectPicker({ ...DESKTOP, standalone: true }), false);
  assert.equal(shouldUseRedirectPicker({ ...DESKTOP, viewportWidth: 390 }), true);
  assert.equal(shouldUseRedirectPicker({ ...DESKTOP, standalone: true, viewportWidth: 800 }), true);
  assert.equal(shouldUseRedirectPicker({ ...DESKTOP, userAgent: "Mozilla/5.0 (iPhone)" }), true);
  assert.equal(shouldUseRedirectPicker({ ...DESKTOP, userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 }), true);
});

test("redirect sign-in only when the auth handler is on this host", () => {
  const host = "studylamp.vercel.app";
  assert.equal(chooseSignInMethod({ standalone: true, authDomain: host, host }), "redirect");
  assert.equal(chooseSignInMethod({ standalone: true, authDomain: "x.firebaseapp.com", host }), "popup");
  assert.equal(chooseSignInMethod({ standalone: false, authDomain: host, host }), "popup");
});

test("only an exact drive.file scope may reach the browser", () => {
  assert.equal(isDriveFileOnlyScope(DRIVE_FILE_SCOPE), true);
  assert.equal(isDriveFileOnlyScope(`${DRIVE_FILE_SCOPE} https://www.googleapis.com/auth/tasks`), false);
  assert.equal(isDriveFileOnlyScope(undefined), false);
});
