import { NextRequest, NextResponse } from "next/server";
import {
  verifyWorkspaceState,
  isWorkspaceConfigured,
  WORKSPACE_NONCE_COOKIE,
  exchangeWorkspaceCode,
  getWorkspaceAccountEmail,
} from "@/lib/server/googleWorkspaceAuth";
import { PICKER_MAX_FILES, PICKER_NONCE_COOKIE, signPickedFiles, verifyPickerState, type PickerState } from "@/lib/server/drivePickerState";
import { getStateSecret } from "@/lib/server/googleOAuthState";
import { isValidDriveId } from "@/lib/server/googleDrive";
import { upsertGoogleConnection } from "@/lib/server/googleConnections";
import { OAUTH_ORIGIN_COOKIE, resolvePublicOrigin } from "@/lib/server/publicOrigin";
import { checkRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectAndClearNonce(settingsUrl: URL): NextResponse {
  const response = NextResponse.redirect(settingsUrl);
  for (const name of [WORKSPACE_NONCE_COOKIE, OAUTH_ORIGIN_COOKIE]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/api/google/auth",
      maxAge: 0,
    });
  }
  return response;
}

/**
 * Return leg of the full-page Drive Picker. The code is exchanged so Google records the per-file grant, and the
 * tokens are then dropped: the stored connection is never changed, and nothing is revoked (revoking would remove
 * the whole grant).
 */
async function finishPicker(url: URL, origin: string, state: PickerState): Promise<NextResponse> {
  const target = new URL("/study-materials", origin);
  target.searchParams.set("type", state.tab);
  const code = url.searchParams.get("code");
  const fileIds = (url.searchParams.get("picked_file_ids") ?? "").split(",").filter(isValidDriveId).slice(0, PICKER_MAX_FILES);
  const secret = getStateSecret();

  if (url.searchParams.get("error")) target.searchParams.set("picker", "cancelled");
  else if (!code || !secret) target.searchParams.set("picker", "failed");
  else if (fileIds.length === 0) target.searchParams.set("picker", "empty");
  else if (!checkRateLimit(state.uid, { scope: "google:picker-callback", preset: "authSensitive" })) target.searchParams.set("picker", "failed");
  else {
    try {
      await exchangeWorkspaceCode(code, origin);
      target.searchParams.set("picked", signPickedFiles(secret, { uid: state.uid, connectionId: state.connectionId, fileIds }));
    } catch {
      target.searchParams.set("picker", "failed");
    }
  }

  const response = NextResponse.redirect(target);
  for (const name of [PICKER_NONCE_COOKIE, OAUTH_ORIGIN_COOKIE]) {
    response.cookies.set(name, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google/auth", maxAge: 0 });
  }
  return response;
}

// Step 2 of the Workspace OAuth flow: Google redirects the user's browser here
// (no Authorization header — a plain top-level navigation). The signed `state`
// plus the sl_google_nonce cookie tie it back to a Study Lamp user.
export async function GET(request: NextRequest) {
  // Settings → Google is the single page for Drive, Calendar and Tasks.
  // Never build redirects from request.url: behind a proxy it can be the bind address (0.0.0.0:3000).
  const origin = resolvePublicOrigin(request, { hint: request.cookies.get(OAUTH_ORIGIN_COOKIE)?.value });
  const settingsUrl = new URL("/settings/google", origin);

  if (!isWorkspaceConfigured()) {
    settingsUrl.searchParams.set("error", "Google Workspace isn't configured on this deployment yet.");
    return redirectAndClearNonce(settingsUrl);
  }

  const url = new URL(request.url);
  const pickerSecret = getStateSecret();
  const pickerNonce = request.cookies.get(PICKER_NONCE_COOKIE)?.value ?? null;
  const pickerState = pickerSecret ? verifyPickerState(pickerSecret, url.searchParams.get("state") ?? "", pickerNonce) : null;
  if (pickerState) return finishPicker(url, origin, pickerState);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");
  const nonceCookie = request.cookies.get(WORKSPACE_NONCE_COOKIE)?.value ?? null;

  if (errorParam) {
    settingsUrl.searchParams.set(
      "error",
      errorParam === "access_denied" ? "You did not grant Google access, so nothing changed." : "Google reported an error while connecting. Please try again.",
    );
    return redirectAndClearNonce(settingsUrl);
  }

  if (!code || !state || !nonceCookie) {
    settingsUrl.searchParams.set("error", "This connection link expired or is invalid. Try connecting again.");
    return redirectAndClearNonce(settingsUrl);
  }

  const verification = verifyWorkspaceState(state, nonceCookie);
  if (!verification) {
    settingsUrl.searchParams.set("error", "This connection link expired or is invalid. Try connecting again.");
    return redirectAndClearNonce(settingsUrl);
  }
  // Return to the card the user started from (the Google page scrolls to ?tab=calendar|tasks).
  settingsUrl.searchParams.set("tab", verification.features[0] ?? "calendar");

  if (!checkRateLimit(verification.uid, { scope: "google:auth-callback", preset: "authSensitive" })) {
    settingsUrl.searchParams.set("error", "Too many connection attempts. Try again shortly.");
    return redirectAndClearNonce(settingsUrl);
  }

  try {
    const tokens = await exchangeWorkspaceCode(code, origin);
    if (!tokens.refreshToken) {
      settingsUrl.searchParams.set("error", "Google didn't grant offline access. Try disconnecting any prior Study Lamp access in your Google Account settings, then reconnect.");
      return redirectAndClearNonce(settingsUrl);
    }

    const googleEmail = await getWorkspaceAccountEmail(tokens.accessToken);
    // Record the features Google actually granted (the token response's scope
    // string), MERGING with whatever was already granted so an incremental
    // "Allow Tasks access" never drops the earlier Calendar grant.
    await upsertGoogleConnection(verification.uid, {
      googleEmail,
      refreshToken: tokens.refreshToken,
      grantedScopes: tokens.grantedFeatures,
    });

    settingsUrl.searchParams.set("connected", googleEmail);
    // If the user unticked something on Google's consent screen, tell the
    // settings page which feature is still missing so it can offer a retry.
    const missing = verification.features.filter((feature) => !tokens.grantedFeatures.includes(feature));
    if (missing.length > 0) settingsUrl.searchParams.set("missing", missing.join(","));
    return redirectAndClearNonce(settingsUrl);
  } catch {
    settingsUrl.searchParams.set("error", "Something went wrong connecting Google. Please try again.");
    return redirectAndClearNonce(settingsUrl);
  }
}
