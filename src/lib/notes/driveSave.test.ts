import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BLOB_KEY_PATTERN } from "../server/driveBlobStore";
import { newDriveBlobKey, saveDriveBodyWithDeps } from "./driveSave";

class FakeConflictError extends Error {
  constructor() {
    super("conflict");
    this.name = "NoteConflictError";
  }
}

class FakePermissionDeniedError extends Error {
  code = "permission-denied";
}

describe("driveSaveBodyWithDeps (D4)", () => {
  it("generates unique Drive blob keys matching BLOB_KEY_PATTERN", () => {
    const pageId = "123e4567-e89b-12d3-a456-426614174000";
    const k1 = newDriveBlobKey(pageId);
    const k2 = newDriveBlobKey(pageId);
    assert.notEqual(k1, k2);
    assert.ok(BLOB_KEY_PATTERN.test(k1));
    assert.ok(BLOB_KEY_PATTERN.test(k2));
    assert.ok(k1.startsWith(`${pageId}_`));
  });

  it("uploads to a new key, confirms Firestore, then deletes the previous blob", async () => {
    const remoteBlobs = new Map<string, string>([["p1_old", "old-text"]]);
    let firestoreDoc: { rev: number; kind: "drive"; key: string } = { rev: 2, kind: "drive", key: "p1_old" };
    const events: string[] = [];

    const outcome = await saveDriveBodyWithDeps({
      pageId: "p1",
      expectedRev: 2,
      strictRev: true,
      isOnline: () => true,
      isPermissionDenied: (e) => e instanceof FakePermissionDeniedError,
      createConflictError: () => new FakeConflictError(),
      getServerSnapshot: async () => firestoreDoc,
      getCachedSnapshot: async () => firestoreDoc,
      putBlob: async (blobKey, rev) => {
        events.push(`put:${blobKey}:${rev}`);
        remoteBlobs.set(blobKey, "new-text");
        return { ok: true };
      },
      deleteBlob: async (blobKey) => {
        events.push(`del:${blobKey}`);
        remoteBlobs.delete(blobKey);
      },
      setBodyDoc: async (blobKey, rev) => {
        events.push(`setDoc:${blobKey}:${rev}`);
        firestoreDoc = { rev, kind: "drive", key: blobKey };
        return { confirmed: true };
      },
      saveOffline: async (rev) => {
        events.push(`offline:${rev}`);
      },
    });

    await new Promise((r) => setTimeout(r, 10));
    assert.equal(outcome.rev, 3);
    assert.notEqual(outcome.blobKey, "p1_old");
    assert.equal(remoteBlobs.has("p1_old"), false);
    assert.equal(remoteBlobs.get(outcome.blobKey), "new-text");
    assert.equal(events[0], `put:${outcome.blobKey}:3`);
    assert.equal(events[1], `setDoc:${outcome.blobKey}:3`);
    assert.ok(events.includes("del:p1_old"));
  });

  it("rejects a stale Drive save, deletes only the new blob, and keeps the other device's text intact", async () => {
    const remoteBlobs = new Map<string, string>([["p1_deviceA", "device-A-newer-text"]]);
    const firestoreDoc: { rev: number; kind: "drive"; key: string } = { rev: 2, kind: "drive", key: "p1_deviceA" };
    let uploadedKey: string | null = null;

    await assert.rejects(
      saveDriveBodyWithDeps({
        pageId: "p1",
        expectedRev: 2,
        strictRev: true,
        isOnline: () => true,
        isPermissionDenied: (e) => e instanceof FakePermissionDeniedError,
        createConflictError: () => new FakeConflictError(),
        // Stale snapshot before Device A's commit landed:
        getServerSnapshot: async () => ({ rev: 2, kind: "drive", key: "p1_prev" }),
        getCachedSnapshot: async () => ({ rev: 2, kind: "drive", key: "p1_prev" }),
        putBlob: async (blobKey) => {
          uploadedKey = blobKey;
          remoteBlobs.set(blobKey, "stale-device-B-text");
          return { ok: true };
        },
        deleteBlob: async (blobKey) => {
          remoteBlobs.delete(blobKey);
        },
        setBodyDoc: async () => {
          throw new FakePermissionDeniedError();
        },
        saveOffline: async () => {},
      }),
      /conflict/,
    );

    await new Promise((r) => setTimeout(r, 10));
    assert.ok(uploadedKey);
    assert.equal(remoteBlobs.has(uploadedKey), false);
    assert.equal(remoteBlobs.get("p1_deviceA"), "device-A-newer-text");
    assert.equal(firestoreDoc.key, "p1_deviceA");
  });

  it("for queued Drive writes, deletes the old blob only after ack confirms, or deletes the new blob if ack rejects", async () => {
    const remoteBlobs = new Map<string, string>([["p1_old", "old"]]);
    let resolveAck!: () => void;
    const ack = new Promise<void>((resolve) => {
      resolveAck = resolve;
    });

    const outcome = await saveDriveBodyWithDeps({
      pageId: "p1",
      expectedRev: 1,
      strictRev: true,
      isOnline: () => true,
      isPermissionDenied: (e) => e instanceof FakePermissionDeniedError,
      createConflictError: () => new FakeConflictError(),
      getServerSnapshot: async () => ({ rev: 1, kind: "drive", key: "p1_old" }),
      getCachedSnapshot: async () => ({ rev: 1, kind: "drive", key: "p1_old" }),
      putBlob: async (blobKey) => {
        remoteBlobs.set(blobKey, "new");
        return { ok: true };
      },
      deleteBlob: async (blobKey) => {
        remoteBlobs.delete(blobKey);
      },
      setBodyDoc: async () => ({ confirmed: false, ack }),
      saveOffline: async () => {},
    });

    // Old blob must still exist before ack settles!
    assert.equal(remoteBlobs.has("p1_old"), true);
    assert.equal(remoteBlobs.has(outcome.blobKey), true);

    resolveAck();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(remoteBlobs.has("p1_old"), false);
    assert.equal(remoteBlobs.has(outcome.blobKey), true);

    // Rejection case:
    const remote2 = new Map<string, string>([["p1_old", "old"]]);
    let rejectAck!: (e: Error) => void;
    const ack2 = new Promise<void>((_res, rej) => {
      rejectAck = rej;
    });
    const outcome2 = await saveDriveBodyWithDeps({
      pageId: "p1",
      expectedRev: 1,
      strictRev: true,
      isOnline: () => true,
      isPermissionDenied: (e) => e instanceof FakePermissionDeniedError,
      createConflictError: () => new FakeConflictError(),
      getServerSnapshot: async () => ({ rev: 1, kind: "drive", key: "p1_old" }),
      getCachedSnapshot: async () => ({ rev: 1, kind: "drive", key: "p1_old" }),
      putBlob: async (blobKey) => {
        remote2.set(blobKey, "new");
        return { ok: true };
      },
      deleteBlob: async (blobKey) => {
        remote2.delete(blobKey);
      },
      setBodyDoc: async () => ({ confirmed: false, ack: ack2 }),
      saveOffline: async () => {},
    });
    rejectAck(new FakePermissionDeniedError());
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(remote2.has("p1_old"), true);
    assert.equal(remote2.has(outcome2.blobKey), false);
  });
});
