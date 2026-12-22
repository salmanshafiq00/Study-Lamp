import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  classifyDraftFailure,
  decideDraft,
  deriveConflictCopyPageId,
  nextBackoffDelayMs,
} from "./draftDecision";

describe("decideDraft", () => {
  it("saves when the server is still at the draft base revision", () => {
    assert.equal(decideDraft(4, 4, false, "active"), "save");
    assert.equal(decideDraft(4, 4, false, "archived"), "save");
  });

  it("keeps both copies when the server revision moved on", () => {
    assert.equal(decideDraft(4, 5, false, "active"), "copy");
    // Legacy drafts without a stored base revision are never allowed to overwrite.
    assert.equal(decideDraft(null, 0, false, "active"), "copy");
    assert.equal(decideDraft(undefined, 5, false, "active"), "copy");
  });

  it("discards an identical already-saved draft", () => {
    assert.equal(decideDraft(4, 4, true, "active"), "discard");
    assert.equal(decideDraft(4, 5, true, "active"), "discard");
  });

  it("keeps drafts for trashed or gone pages so they can be restored as a new note", () => {
    assert.equal(decideDraft(4, 5, false, "trashed"), "keep");
    assert.equal(decideDraft(4, 0, false, "gone"), "keep");
  });

  it("ignores metadata-only changes such as a rename (updatedAt is not an input)", () => {
    // Rename bumps notePages.updatedAt but leaves the body revision unchanged.
    assert.equal(decideDraft(7, 7, false, "active"), "save");
  });

  it("progresses backoff 5s -> 15s -> 60s -> 5min and caps at 5min", () => {
    assert.equal(nextBackoffDelayMs(1), 5_000);
    assert.equal(nextBackoffDelayMs(2), 15_000);
    assert.equal(nextBackoffDelayMs(3), 60_000);
    assert.equal(nextBackoffDelayMs(4), 300_000);
    assert.equal(nextBackoffDelayMs(9), 300_000);
  });

  it("classifies permanent/user-actionable failures separately from temporary ones", () => {
    assert.equal(classifyDraftFailure({ code: "permission-denied" }).kind, "needs-attention");
    assert.equal(classifyDraftFailure(new Error("This note is too large")).kind, "needs-attention");
    assert.equal(classifyDraftFailure(new Error("Connect Google Drive first")).kind, "needs-attention");
    assert.equal(classifyDraftFailure(new Error("Reconnect Google Drive")).kind, "needs-attention");
    assert.equal(classifyDraftFailure(new Error("network timeout")).kind, "temporary");
  });

  it("derives a deterministic UUID page ID from draftKey and digest (S3)", async () => {
    const id1 = await deriveConflictCopyPageId("u1:p1", "abc123");
    const id2 = await deriveConflictCopyPageId("u1:p1", "abc123");
    const id3 = await deriveConflictCopyPageId("u1:p1", "def456");
    assert.equal(id1, id2);
    assert.notEqual(id1, id3);
    assert.match(id1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
