import test from "node:test";
import assert from "node:assert/strict";
import { buildPickerAuthUrl, PICKER_TTL_MS, signPickedFiles, signPickerState, verifyPickedFiles, verifyPickerState } from "./drivePickerState";

const state = { uid: "u1", connectionId: "c1", nonce: "n1", tab: "pdf" as const };

test("state round-trips and rejects a wrong nonce, secret, age or tampering", () => {
  const token = signPickerState("secret", state, 1000);
  assert.deepEqual(verifyPickerState("secret", token, "n1", 2000), state);
  assert.equal(verifyPickerState("secret", token, "other", 2000), null);
  assert.equal(verifyPickerState("secret", token, null, 2000), null);
  assert.equal(verifyPickerState("wrong", token, "n1", 2000), null);
  assert.equal(verifyPickerState("secret", token, "n1", 1001 + PICKER_TTL_MS), null);
  assert.equal(verifyPickerState("secret", `${token.slice(0, -2)}AA`, "n1", 2000), null);
});

test("picked files resolve only for their owner, and a state token is not a picked token", () => {
  const token = signPickedFiles("secret", { uid: "u1", connectionId: "c1", fileIds: ["a", "b"] }, 1000);
  assert.deepEqual(verifyPickedFiles("secret", token, "u1", 2000)?.fileIds, ["a", "b"]);
  assert.equal(verifyPickedFiles("secret", token, "u2", 2000), null);
  assert.equal(verifyPickedFiles("secret", signPickerState("secret", state, 1000), "u1", 2000), null);
});

test("the Picker URL asks for drive.file alone", () => {
  const url = new URL(buildPickerAuthUrl({ clientId: "id", redirectUri: "https://a.test/cb", state: "s", mimeTypes: ["application/pdf"], loginHint: null }));
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(url.searchParams.get("include_granted_scopes"), null);
  assert.equal(url.searchParams.get("trigger_onepick"), "true");
  assert.equal(url.searchParams.get("prompt"), "consent");
});
