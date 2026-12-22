import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  conflictCopyTitle,
  dedupeSyncedNoteIds,
  filterActiveNotesForSearch,
  isOfflineAllowed,
  resolveNoteConflict,
  shouldCreateNewNoteFromQuery,
} from "./offlineNotes";

describe("offlineNotes helpers", () => {
  it("allows offline storage only when pinned or make-all is enabled", () => {
    assert.equal(isOfflineAllowed({ pinned: false, makeAllEnabled: false }), false);
    assert.equal(isOfflineAllowed({ pinned: true, makeAllEnabled: false }), true);
    assert.equal(isOfflineAllowed({ pinned: false, makeAllEnabled: true }), true);
    assert.equal(isOfflineAllowed({ pinned: true, makeAllEnabled: true }), true);
  });

  it("detects revision conflicts only when both server rev changed and local edits exist", () => {
    assert.equal(resolveNoteConflict({ localRev: 3, serverRev: 3, hasLocalEdits: true }), "ok");
    assert.equal(resolveNoteConflict({ localRev: 3, serverRev: 2, hasLocalEdits: true }), "ok");
    assert.equal(resolveNoteConflict({ localRev: 3, serverRev: 4, hasLocalEdits: false }), "use-server");
    assert.equal(resolveNoteConflict({ localRev: 3, serverRev: 4, hasLocalEdits: true }), "conflict");
    assert.equal(conflictCopyTitle("Physics"), "Physics (offline copy)");
    assert.equal(conflictCopyTitle("  "), "Untitled (offline copy)");
  });

  it("dedupes offline-created note ids so sync produces one note", () => {
    assert.deepEqual(dedupeSyncedNoteIds(["a", "local-1", "b"], "local-1"), ["a", "local-1", "b"]);
    assert.deepEqual(dedupeSyncedNoteIds(["a"], "local-1"), ["a", "local-1"]);
  });

  it("runs ?new=1 creation only once after pages finish loading", () => {
    assert.equal(shouldCreateNewNoteFromQuery({ newParam: null, alreadyHandled: false, loading: false }), false);
    assert.equal(shouldCreateNewNoteFromQuery({ newParam: "1", alreadyHandled: false, loading: true }), false);
    assert.equal(shouldCreateNewNoteFromQuery({ newParam: "1", alreadyHandled: false, loading: false }), true);
    assert.equal(shouldCreateNewNoteFromQuery({ newParam: "1", alreadyHandled: true, loading: false }), false);
  });

  it("matches offline search across decrypted titles, excerpts, and tags on active notes only", () => {
    const pages = [
      { id: "1", status: "active" },
      { id: "2", status: "trashed" },
      { id: "3", status: "active" },
    ];
    const meta = new Map([
      ["1", { title: "Thermodynamics", tags: ["physics"], excerpt: "Entropy and heat" }],
      ["2", { title: "Trashed Physics", tags: ["physics"], excerpt: "deleted" }],
      ["3", { title: "Calculus", tags: ["math"], excerpt: "Derivatives" }],
    ]);
    const hits = filterActiveNotesForSearch(pages, meta, "physics");
    assert.deepEqual(hits.map((h) => h.pageId), ["1"]);
    const excerptHits = filterActiveNotesForSearch(pages, meta, "deriv");
    assert.deepEqual(excerptHits.map((h) => h.pageId), ["3"]);
  });
});
