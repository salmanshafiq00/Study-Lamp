import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as drafts from "./drafts";

const { clearAllDrafts, clearDraft, loadDraft, saveDraft } = drafts;

// Node has no IndexedDB; draft writes must fail explicitly instead of claiming
// that an unsaved note was persisted.
describe("note drafts without IndexedDB", () => {
  it("rejects draft writes and safely handles reads and cleanup", async () => {
    await assert.rejects(saveDraft("u1", "p1", { type: "doc" }, 3), /Encrypted offline note storage is unavailable/);
    assert.deepEqual(await loadDraft("u1", "p1"), { status: "none" });
    await assert.doesNotReject(clearDraft("u1", "p1"));
    await assert.doesNotReject(clearAllDrafts());
    assert.deepEqual(await loadDraft("u1", "p1"), { status: "none" });
  });

  it("never deletes an unsent draft because of its age", () => {
    assert.equal("clearStaleDraft" in drafts, false);
  });
});

describe("note drafts with fake-indexeddb", () => {
  it("encrypts drafts, requests persistent storage once, and handles unreadable drafts untouched (D8, X3)", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    const prevIdb = globalThis.indexedDB;
    const prevNavDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    let persistCalls = 0;
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", {
      value: {
        storage: {
          persist: async () => {
            persistCalls += 1;
            return true;
          },
        },
      },
      configurable: true,
      writable: true,
    });

    try {
      await drafts.saveDraft("u1", "p1", { type: "doc", text: "hello" }, 4);
      await drafts.saveDraft("u1", "p2", { type: "doc", text: "world" }, 1);
      assert.equal(persistCalls, 1);

      const ok = await drafts.loadDraft("u1", "p1");
      assert.equal(ok.status, "ok");
      if (ok.status === "ok") {
        assert.deepEqual(ok.draft.json, { type: "doc", text: "hello" });
        assert.equal(ok.draft.baseRev, 4);
      }

      // Corrupt the encrypted record directly in IndexedDB to test D8.
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("study-lamp-note-drafts", 3);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({
          key: "u1:p1",
          uid: "u1",
          pageId: "p1",
          encrypted: { iv: new Uint8Array(12).buffer, ciphertext: new Uint8Array([1, 2, 3, 4]).buffer },
          savedAt: 12345,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();

      const unreadable = await drafts.loadDraft("u1", "p1");
      assert.equal(unreadable.status, "unreadable");
      const stashed = await drafts.stashDraft("u1", "p1");
      assert.equal(stashed, true);
      assert.deepEqual(await drafts.loadDraft("u1", "p1"), { status: "none" });
      const unreadableList = await drafts.listUnreadableDrafts("u1");
      assert.equal(unreadableList.length, 1);
      assert.equal(unreadableList[0].stashed, true);

      // New typing on p1 succeeds without removing the stashed unreadable draft.
      await drafts.saveDraft("u1", "p1", { type: "doc", text: "new typing" }, 4);
      assert.equal((await drafts.listUnreadableDrafts("u1")).length, 1);
    } finally {
      await drafts.deleteNoteDraftsDb();
      Object.defineProperty(globalThis, "indexedDB", { value: prevIdb, configurable: true, writable: true });
      if (prevNavDescriptor) Object.defineProperty(globalThis, "navigator", prevNavDescriptor);
    }
  });

  it("clearDraft protects a newer draft from another tab using contentDigest (D3)", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    const prevIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true, writable: true });
    try {
      const tabA = { type: "doc", text: "tab A" };
      const tabB = { type: "doc", text: "tab B newer" };
      await drafts.saveDraft("u1", "p1", tabA, 1);
      await drafts.saveDraft("u1", "p1", tabB, 1);

      const deleted = await drafts.clearDraft("u1", "p1", await drafts.contentDigest(tabA));
      assert.equal(deleted, false);
      const stillThere = await drafts.loadDraft("u1", "p1");
      assert.equal(stillThere.status, "ok");
      if (stillThere.status === "ok") assert.deepEqual(stillThere.draft.json, tabB);

      const deletedMatch = await drafts.clearDraft("u1", "p1", await drafts.contentDigest(tabB));
      assert.equal(deletedMatch, true);
      assert.deepEqual(await drafts.loadDraft("u1", "p1"), { status: "none" });
    } finally {
      await drafts.deleteNoteDraftsDb();
      Object.defineProperty(globalThis, "indexedDB", { value: prevIdb, configurable: true, writable: true });
    }
  });

  it("enforces an exclusive editor lock and hands over via Edit here (D3 / Q2)", async () => {
    const prevNavDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const heldLocks = new Map<string, Promise<void>>();
    const fakeLocks = {
      async request(
        name: string,
        opts: { mode?: "shared" | "exclusive"; ifAvailable?: boolean },
        cb: (lock: unknown) => unknown,
      ) {
        if (opts.ifAvailable && heldLocks.has(name)) {
          return cb(null);
        }
        while (heldLocks.has(name)) {
          await heldLocks.get(name);
        }
        let release!: () => void;
        const promise = new Promise<void>((r) => {
          release = r;
        });
        heldLocks.set(name, promise);
        try {
          return await cb({ name });
        } finally {
          heldLocks.delete(name);
          release();
        }
      },
    };
    Object.defineProperty(globalThis, "navigator", {
      value: { locks: fakeLocks },
      configurable: true,
      writable: true,
    });

    try {
      let tab1Flushed = false;
      const tab1 = await drafts.acquireEditorLock("u1", "p1", {
        onTakeoverRequested: async () => {
          tab1Flushed = true;
        },
      });
      assert.equal(tab1.acquired, true);

      const tab2 = await drafts.acquireEditorLock("u1", "p1");
      assert.equal(tab2.acquired, false);

      const tookOver = await tab2.takeOver();
      assert.equal(tookOver, true);
      assert.equal(tab1Flushed, true);
      assert.equal(tab1.acquired, false);
      assert.equal(tab2.acquired, true);

      tab2.release();
      tab1.release();
    } finally {
      if (prevNavDescriptor) Object.defineProperty(globalThis, "navigator", prevNavDescriptor);
    }
  });

  it("clearOfflineBodiesAndSecrets removes cached bodies and keys while keeping drafts decryptable (D6 / Q4)", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    const prevIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true, writable: true });
    try {
      await drafts.saveDraft("u1", "p1", { type: "doc", text: "kept draft" }, 2);
      await drafts.saveOfflineBody("u1", "p1", { type: "doc", text: "cached body" }, 2, "inline");
      await drafts.cacheOfflineSecret("u1", "secret-note-key");

      await drafts.clearOfflineBodiesAndSecrets();

      assert.equal(await drafts.loadOfflineBody("u1", "p1"), null);
      assert.equal(await drafts.loadOfflineSecret("u1"), null);
      const loaded = await drafts.loadDraft("u1", "p1");
      assert.equal(loaded.status, "ok");
      if (loaded.status === "ok") assert.deepEqual(loaded.draft.json, { type: "doc", text: "kept draft" });
    } finally {
      await drafts.deleteNoteDraftsDb();
      Object.defineProperty(globalThis, "indexedDB", { value: prevIdb, configurable: true, writable: true });
    }
  });

  it("enforces selective offline policy, 100 MB cap without evicting pinned notes, and unpin pruning (Stage 2)", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    const prevIdb = globalThis.indexedDB;
    const prevWindow = (globalThis as { window?: unknown }).window;
    const storageMap = new Map<string, string>();
    const fakeLocalStorage = {
      get length() { return storageMap.size; },
      key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => { storageMap.set(k, v); },
      removeItem: (k: string) => { storageMap.delete(k); },
    };
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true, writable: true });
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: fakeLocalStorage, dispatchEvent: () => true },
      configurable: true,
      writable: true,
    });

    try {
      // Unpinned note with make-all off is NOT stored in offlineBodies.
      assert.equal(await drafts.saveOfflineBody("u1", "unpinned-1", { text: "no" }, 1, "inline"), false);
      assert.equal(await drafts.loadOfflineBody("u1", "unpinned-1"), null);

      // Pinned note IS stored.
      drafts.setNotePinnedOffline("u1", "pinned-1", true);
      assert.equal(await drafts.saveOfflineBody("u1", "pinned-1", { text: "yes" }, 1, "inline"), true);
      assert.deepEqual((await drafts.loadOfflineBody("u1", "pinned-1"))?.content, { text: "yes" });

      // Cap refuses new note and never evicts pinned-1.
      await assert.rejects(
        async () => {
          drafts.setNotePinnedOffline("u1", "pinned-2", true);
          await drafts.saveOfflineBody("u1", "pinned-2", { text: "too big for small cap" }, 1, "inline", {
            maxCapBytes: 32,
          });
        },
        (err: unknown) => err instanceof drafts.OfflineStorageLimitError,
      );
      assert.deepEqual((await drafts.loadOfflineBody("u1", "pinned-1"))?.content, { text: "yes" });

      // Make-all enables caching unpinned notes; turning it off prunes unpinned copies but keeps pinned and drafts.
      drafts.setMakeAllNotesOfflineEnabled("u1", true);
      assert.equal(await drafts.saveOfflineBody("u1", "temp-1", { text: "all" }, 1, "inline"), true);
      await drafts.saveDraft("u1", "temp-1", { text: "unsent draft" }, 1);
      drafts.setMakeAllNotesOfflineEnabled("u1", false);
      const removed = await drafts.pruneUnpinnedOfflineData("u1");
      assert.equal(removed, 1);
      assert.equal(await drafts.loadOfflineBody("u1", "temp-1"), null);
      assert.deepEqual((await drafts.loadOfflineBody("u1", "pinned-1"))?.content, { text: "yes" });
      assert.equal((await drafts.loadDraft("u1", "temp-1")).status, "ok");

      // Full wipe helper clears pins and make-all prefs (C7).
      drafts.setMakeAllNotesOfflineEnabled("u1", true);
      drafts.clearAllNoteOfflinePrefs();
      assert.equal(drafts.isNotePinnedOffline("u1", "pinned-1"), false);
      assert.equal(drafts.isMakeAllNotesOfflineEnabled("u1"), false);

      // X1: legacy plaintext drafts are re-encrypted on read and json field is removed.
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("study-lamp-note-drafts", 3);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({
          key: "u1:legacy-1",
          uid: "u1",
          pageId: "legacy-1",
          json: { type: "doc", text: "plaintext legacy" },
          baseRev: 2,
          savedAt: 5000,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      const legacyRead = await drafts.loadDraft("u1", "legacy-1");
      assert.equal(legacyRead.status, "ok");
      if (legacyRead.status === "ok") {
        assert.deepEqual(legacyRead.draft.json, { type: "doc", text: "plaintext legacy" });
      }
      const rawMigrated = await new Promise<{ encrypted?: unknown; json?: unknown } | undefined>((resolve, reject) => {
        const req = db.transaction("drafts", "readonly").objectStore("drafts").get("u1:legacy-1");
        req.onsuccess = () => resolve(req.result as { encrypted?: unknown; json?: unknown } | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      assert.ok(rawMigrated?.encrypted, "expected legacy draft to be encrypted on read");
      assert.equal(rawMigrated?.json, undefined);

      // Simulate browser/app restart offline: close IDB handle, reopen against the same IDBFactory.
      drafts.setNotePinnedOffline("u1", "restart-pinned", true);
      await drafts.saveOfflineBody("u1", "restart-pinned", { type: "doc", text: "pinned body" }, 3, "inline");
      await drafts.saveDraft("u1", "restart-unpinned", { type: "doc", text: "draft survives restart" }, 1);
      await drafts.closeNotesDbForTest();

      const reloadedBody = await drafts.loadOfflineBody("u1", "restart-pinned");
      assert.deepEqual(reloadedBody?.content, { type: "doc", text: "pinned body" });
      assert.equal(reloadedBody?.rev, 3);
      const reloadedDraft = await drafts.loadDraft("u1", "restart-unpinned");
      assert.equal(reloadedDraft.status, "ok");
      if (reloadedDraft.status === "ok") {
        assert.deepEqual(reloadedDraft.draft.json, { type: "doc", text: "draft survives restart" });
      }
    } finally {
      await drafts.deleteNoteDraftsDb();
      Object.defineProperty(globalThis, "indexedDB", { value: prevIdb, configurable: true, writable: true });
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true, writable: true });
    }
  });
});
