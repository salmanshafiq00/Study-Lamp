// Server-only, pure apart from node:crypto. Signed values for the full-page ("redirect") Drive Picker:
//   state  - goes to Google and back; bound to a nonce cookie.
//   picked - carries the chosen file ids back to the app; only its owner can resolve it.
import { signWithPrefix, signaturesMatch } from "@/lib/server/googleOAuthState";

const STATE_PREFIX = "picker.v1|";
const PICKED_PREFIX = "picked.v1|";
export const PICKER_TTL_MS = 10 * 60_000;
export const PICKER_MAX_FILES = 100;
export const PICKER_NONCE_COOKIE = "sl_picker_nonce";
export const PICKER_TABS = ["all", "pdf", "docx", "pptx", "xlsx"] as const;
export type PickerTab = (typeof PICKER_TABS)[number];

export interface PickerState { uid: string; connectionId: string; nonce: string; tab: PickerTab }
export interface PickedFiles { uid: string; connectionId: string; fileIds: string[] }

function sign(secret: string, prefix: string, value: object, nowMs: number): string {
  const payload = JSON.stringify({ ...value, ts: nowMs });
  return Buffer.from(`${payload}.${signWithPrefix(secret, prefix, payload)}`).toString("base64url");
}

function verify(secret: string, prefix: string, token: string, nowMs: number): Record<string, unknown> | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const dot = decoded.lastIndexOf(".");
    if (dot <= 0) return null;
    const payload = decoded.slice(0, dot);
    if (!signaturesMatch(decoded.slice(dot + 1), signWithPrefix(secret, prefix, payload))) return null;
    const value = JSON.parse(payload) as Record<string, unknown>;
    const age = nowMs - Number(value.ts);
    return age >= 0 && age <= PICKER_TTL_MS ? value : null;
  } catch {
    return null;
  }
}

export function signPickerState(secret: string, state: PickerState, nowMs = Date.now()): string {
  return sign(secret, STATE_PREFIX, state, nowMs);
}

export function verifyPickerState(secret: string, token: string, nonce: string | null, nowMs = Date.now()): PickerState | null {
  const value = verify(secret, STATE_PREFIX, token, nowMs);
  if (!value || !nonce || value.nonce !== nonce) return null;
  const { uid, connectionId, tab } = value;
  if (typeof uid !== "string" || typeof connectionId !== "string" || !PICKER_TABS.includes(tab as PickerTab)) return null;
  return { uid, connectionId, nonce, tab: tab as PickerTab };
}

export function signPickedFiles(secret: string, picked: PickedFiles, nowMs = Date.now()): string {
  return sign(secret, PICKED_PREFIX, picked, nowMs);
}

export function verifyPickedFiles(secret: string, token: string, uid: string, nowMs = Date.now()): PickedFiles | null {
  const value = verify(secret, PICKED_PREFIX, token, nowMs);
  if (!value || value.uid !== uid || typeof value.connectionId !== "string" || !Array.isArray(value.fileIds)) return null;
  return { uid, connectionId: value.connectionId, fileIds: value.fileIds.filter((id): id is string => typeof id === "string") };
}

/** Google's "Picker for desktop and mobile apps" URL: drive.file only, never include_granted_scopes. */
export function buildPickerAuthUrl(input: { clientId: string; redirectUri: string; state: string; mimeTypes: string[]; loginHint: string | null }): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file",
    access_type: "online",
    prompt: "consent",
    state: input.state,
    trigger_onepick: "true",
    allow_multiple: "true",
  });
  if (input.mimeTypes.length > 0) params.set("mimetypes", input.mimeTypes.join(","));
  if (input.loginHint) params.set("login_hint", input.loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
