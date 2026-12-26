import crypto from "crypto";
import { NextResponse } from "next/server";
import { buildPickerAuthUrl, PICKER_NONCE_COOKIE, PICKER_TABS, signPickerState, type PickerTab } from "@/lib/server/drivePickerState";
import { getDriveConnectionSummary } from "@/lib/server/driveConnections";
import { isValidDriveConnectionId } from "@/lib/server/googleDrive";
import { getGoogleClient } from "@/lib/server/googleClientConfig";
import { getStateSecret } from "@/lib/server/googleOAuthState";
import { WORKSPACE_REDIRECT_PATH } from "@/lib/server/googleWorkspaceAuth";
import { OAUTH_ORIGIN_COOKIE, resolvePublicOrigin } from "@/lib/server/publicOrigin";
import { readJsonObject, withAuthedRoute } from "@/lib/server/routeHelpers";
import { buildPickerMimeTypes, type DrivePickerKind } from "@/lib/driveMime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TAB_KINDS: Record<PickerTab, DrivePickerKind[]> = {
  all: ["pdf", "docx", "pptx", "xlsx", "gdoc", "gsheet"],
  pdf: ["pdf"],
  docx: ["docx", "gdoc"],
  pptx: ["pptx"],
  xlsx: ["xlsx", "gsheet"],
};

/** Starts the full-page Drive Picker (phones and installed apps). */
export const POST = withAuthedRoute(async ({ uid, req }) => {
  const client = getGoogleClient();
  const secret = getStateSecret();
  if (!client || !secret) return NextResponse.json({ error: "Google Drive isn't configured on this deployment." }, { status: 501 });

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;
  const { connectionId, tab } = parsed.body as { connectionId?: unknown; tab?: unknown };
  if (!isValidDriveConnectionId(connectionId) || !PICKER_TABS.includes(tab as PickerTab)) {
    return NextResponse.json({ error: "A valid connectionId and tab are required." }, { status: 400 });
  }
  const connection = await getDriveConnectionSummary(uid, connectionId);
  if (!connection) return NextResponse.json({ error: "Google connection not found." }, { status: 404 });

  const nonce = crypto.randomBytes(32).toString("base64url");
  const origin = resolvePublicOrigin(req);
  const url = buildPickerAuthUrl({
    clientId: client.clientId,
    redirectUri: `${origin}${WORKSPACE_REDIRECT_PATH}`,
    state: signPickerState(secret, { uid, connectionId, nonce, tab: tab as PickerTab }),
    mimeTypes: buildPickerMimeTypes(TAB_KINDS[tab as PickerTab]),
    loginHint: connection.googleEmail || null,
  });

  const response = NextResponse.json({ url }, { headers: { "Cache-Control": "private, no-store" } });
  const cookie = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/google/auth", maxAge: 600 };
  response.cookies.set(OAUTH_ORIGIN_COOKIE, origin, cookie);
  response.cookies.set(PICKER_NONCE_COOKIE, nonce, cookie);
  return response;
}, { scope: "google:picker-start", preset: "authSensitive" });
