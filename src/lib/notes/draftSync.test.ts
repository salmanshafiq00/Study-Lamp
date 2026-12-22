import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runDraftSyncBatch } from "./draftSync";
import { deriveConflictCopyPageId } from "./draftDecision";
import type { ListedDraft } from "./drafts";

function makeDraft(overrides: Partial<ListedDraft> = {}): ListedDraft {
  return {
    pageId: "p1",
    draftKey: "u1:p1",
    stashed: false,
    json: { type: "doc", content: [] },
    savedAt: 1000,
    baseRev: 1,
    sent: [],
    ...overrides,
  };
}

describe("draftSync batch scheduler (Stage 3)", () => {
  it("causes zero server reads/checks while idle for a draft marked needs-attention (S1)", async () => {
    const backoffMap = new Map();
    let waitCalls = 0;
    let syncCalls = 0;
    const scheduled: Array<number | null> = [];

    const draft = makeDraft({
      attention: { reason: "deleted", message: "Deleted", at: 1000 },
    });

    for (let i = 0; i < 5; i += 1) {
      const res = await runDraftSyncBatch({
        isOnline: () => true,
        now: () => 2000 + i * 5000,
        listDrafts: async () => [draft],
        waitSettled: async () => {
          waitCalls += 1;
          return true;
        },
        syncOne: async () => {
          syncCalls += 1;
          return "kept";
        },
        scheduleAt: (nextAt) => scheduled.push(nextAt),
        backoffMap,
      });
      assert.deepEqual(res, { synced: 0, copied: 0, kept: 0, deferred: false });
    }

    assert.equal(waitCalls, 0);
    assert.equal(syncCalls, 0);
    assert.deepEqual(scheduled, [null, null, null, null, null]);
  });

  it("backs off temporary errors 5s -> 15s -> 60s -> 5m and resets on manual retry (S1)", async () => {
    const backoffMap = new Map();
    let now = 100_000;
    let syncCalls = 0;
    const scheduled: Array<number | null> = [];
    const draft = makeDraft();

    const runOnce = (manual = false) =>
      runDraftSyncBatch({
        isOnline: () => true,
        now: () => now,
        listDrafts: async () => [draft],
        waitSettled: async () => true,
        syncOne: async () => {
          syncCalls += 1;
          return "temporary-error";
        },
        scheduleAt: (nextAt) => scheduled.push(nextAt),
        backoffMap,
        manual,
      });

    await runOnce();
    assert.equal(scheduled.at(-1), 105_000); // +5s

    // Calling before nextRetryAt skips without reading server:
    now = 104_000;
    await runOnce();
    assert.equal(syncCalls, 1);
    assert.equal(scheduled.at(-1), 105_000);

    // At 105_000 -> attempt 2 schedules +15s:
    now = 105_000;
    await runOnce();
    assert.equal(syncCalls, 2);
    assert.equal(scheduled.at(-1), 120_000);

    // At 120_000 -> attempt 3 schedules +60s:
    now = 120_000;
    await runOnce();
    assert.equal(syncCalls, 3);
    assert.equal(scheduled.at(-1), 180_000);

    // At 180_000 -> attempt 4 schedules +5min (300s):
    now = 180_000;
    await runOnce();
    assert.equal(syncCalls, 4);
    assert.equal(scheduled.at(-1), 480_000);

    // Manual retry ignores backoff and runs immediately:
    now = 181_000;
    await runOnce(true);
    assert.equal(syncCalls, 5);
  });

  it("derives the same deterministic copy pageId when killed mid-copy and rerun (S3)", async () => {
    const serverPages = new Map<string, { bodyConfirmed: boolean }>();
    const draft = makeDraft({ draftKey: "u1:p1:stash:1", stashed: true });
    let killed = true;

    const createCopyStep = async () => {
      const copyId = await deriveConflictCopyPageId(draft.draftKey, "digest-1");
      if (!serverPages.has(copyId)) {
        serverPages.set(copyId, { bodyConfirmed: false });
      }
      if (killed) throw new Error("App killed mid-copy");
      serverPages.set(copyId, { bodyConfirmed: true });
      return copyId;
    };

    await assert.rejects(createCopyStep(), /killed/);
    assert.equal(serverPages.size, 1);

    killed = false;
    const finalCopyId = await createCopyStep();
    assert.equal(serverPages.size, 1);
    assert.equal(serverPages.get(finalCopyId)?.bodyConfirmed, true);
  });
});
