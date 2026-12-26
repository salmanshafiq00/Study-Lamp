import { NextResponse } from "next/server";
import { verifyPickedFiles } from "@/lib/server/drivePickerState";
import { getStateSecret } from "@/lib/server/googleOAuthState";
import { readJsonObject, withAuthedRoute } from "@/lib/server/routeHelpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Turns the signed value from the Picker redirect into file ids, for the signed-in owner only. */
export const POST = withAuthedRoute(async ({ uid, req }) => {
  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;
  const secret = getStateSecret();
  const token = (parsed.body as { token?: unknown }).token;
  const picked = secret && typeof token === "string" && token.length <= 20_000 ? verifyPickedFiles(secret, token, uid) : null;
  if (!picked) return NextResponse.json({ error: "That file selection expired. Please pick the files again." }, { status: 400 });
  return NextResponse.json({ connectionId: picked.connectionId, fileIds: picked.fileIds }, { headers: { "Cache-Control": "private, no-store" } });
}, { scope: "google:picker-resolve", preset: "import" });
