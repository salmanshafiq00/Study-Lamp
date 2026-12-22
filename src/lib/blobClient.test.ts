import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createBlobClient, createMemoryBlobStore, type RemoteResponse } from "./blobClient";

function setup(handler: (method: string, body?: string) => RemoteResponse | Promise<RemoteResponse>) {
  const local = createMemoryBlobStore();
  const calls: Array<{ method: string; body?: string }> = [];
  let time = 1_000_000;
  const client = createBlobClient({
    uid: "u1", local, now: () => time, writeIntervalMs: 1, staleAfterMs: 600_000,
    request: async (method, _kind, _key, body) => { calls.push({ method, body }); return handler(method, body); },
  });
  return { client, local, calls, advance: (ms: number) => { time += ms; } };
}

describe("blob client", () => {
  it("reads from Drive once, then instantly from IndexedDB", async () => {
    const { client, calls } = setup(() => ({ status: 200, body: { json: { annotations: [1] }, version: "7" } }));
    const first = await client.readThrough("annotations", "doc1");
    assert.deepEqual([first.source, first.json], ["remote", { annotations: [1] }]);
    const second = await client.readThrough("annotations", "doc1");
    assert.equal(second.source, "local");
    assert.equal(calls.length, 1);
  });

  it("clearing browser data makes the next read come from Drive again", async () => {
    const { client, calls } = setup(() => ({ status: 200, body: { json: { a: 1 }, version: "1" } }));
    await client.readThrough("annotations", "doc1");
    await client.clearLocal();
    assert.equal((await client.readThrough("annotations", "doc1")).source, "remote");
    assert.equal(calls.length, 2);
  });

  it("readRemote bypasses the local copy without replacing it", async () => {
    const { client, local, calls } = setup(() => ({ status: 200, body: { json: { v: 2 } } }));
    await client.seedLocal("page", "p1", { v: 1 });
    const result = await client.readRemote("page", "p1");
    assert.deepEqual(result, { source: "remote", json: { v: 2 } });
    assert.deepEqual((await local.get(client.idOf("page", "p1")))?.json, { v: 1 });
    assert.equal(calls.length, 1);
  });

  it("404 reads as none; other failures read as error with a code", async () => {
    assert.equal((await setup(() => ({ status: 404, body: {} })).client.readThrough("annotations", "d")).source, "none");
    const err = await setup(() => ({ status: 409, body: { code: "reconnect" } })).client.readThrough("annotations", "d");
    assert.deepEqual(err, { source: "error", json: null, code: "reconnect" });
  });

  it("write saves locally at once, then PUTs and marks the copy clean", async () => {
    const { client, local, calls } = setup(() => ({ status: 200, body: { ok: true, version: "9" } }));
    await client.write("annotations", "doc1", { annotations: [2] });
    assert.ok(["saving", "saved"].includes(client.getStatus("annotations", "doc1").state));
    await client.flush("annotations", "doc1");
    const record = await local.get(client.idOf("annotations", "doc1"));
    assert.deepEqual([record?.dirty, record?.version, client.getStatus("annotations", "doc1").state], [false, "9", "saved"]);
    assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
  });

  it("keeps the local copy and reports offline when the network fails, then retries", async () => {
    let online = false;
    const { client, local } = setup(() => { if (!online) throw new Error("offline"); return { status: 200, body: { version: "2" } }; });
    await client.write("annotations", "doc1", { v: 1 });
    await client.flush("annotations", "doc1");
    assert.equal(client.getStatus("annotations", "doc1").state, "offline");
    assert.equal((await local.get(client.idOf("annotations", "doc1")))?.dirty, true);
    online = true;
    assert.equal(await client.flush("annotations", "doc1"), true);
    assert.equal(client.getStatus("annotations", "doc1").state, "saved");
  });

  it("uses the fallback for a final failure such as reconnect", async () => {
    const { client } = setup(() => ({ status: 409, body: { code: "reconnect" } }));
    const saved: unknown[] = [];
    await client.write("annotations", "doc1", { v: 1 }, async (json) => { saved.push(json); return true; });
    await client.flush("annotations", "doc1");
    assert.deepEqual(saved, [{ v: 1 }]);
    assert.equal(client.getStatus("annotations", "doc1").state, "saved");
  });

  it("without a working fallback the status is offline with the code and no retry storm", async () => {
    const { client, calls } = setup(() => ({ status: 413, body: { code: "too_large" } }));
    await client.write("annotations", "doc1", { v: 1 });
    await client.flush("annotations", "doc1");
    await client.flush("annotations", "doc1");
    assert.deepEqual(client.getStatus("annotations", "doc1"), { state: "offline", code: "too_large" });
    assert.equal(calls.length, 1);
  });

  it("a stale clean local copy is refreshed in the background and reported", async () => {
    const { client, advance } = setup(() => ({ status: 200, body: { json: { v: 2 }, version: "3" } }));
    await client.seedLocal("annotations", "doc1", { v: 1 });
    advance(11 * 60_000);
    const updates: unknown[] = [];
    const result = await client.readThrough("annotations", "doc1", (json) => updates.push(json));
    assert.deepEqual(result.json, { v: 1 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(updates, [{ v: 2 }]);
  });

  it("unsent local work from a previous session is pushed on the next read", async () => {
    const { client, local, calls } = setup(() => ({ status: 200, body: { version: "5" } }));
    await local.put({ id: client.idOf("annotations", "doc1"), kind: "annotations", key: "doc1", json: { v: 9 }, version: null, savedAt: 1, dirty: true });
    const result = await client.readThrough("annotations", "doc1");
    assert.deepEqual(result.json, { v: 9 });
    await client.flush("annotations", "doc1");
    assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
  });

  it("re-reads a Drive page blob when expectedVersion differs from the cached bodyVersion (D5)", async () => {
    let serverVersion = "1";
    let serverText = "v1";
    const { client, local, calls } = setup(() => ({
      status: 200,
      body: { json: { v: serverText }, version: `drive-${serverVersion}` },
    }));
    // Simulate a pre-v17 cached blob under key = pageId without bodyVersion:
    await local.put({
      id: client.idOf("page", "p1"),
      kind: "page",
      key: "p1",
      json: { v: "old-local" },
      version: "drive-1",
      savedAt: Date.now(),
      dirty: false,
    });
    serverVersion = "2";
    serverText = "fresh-from-drive";

    const res = await client.readThrough("page", "p1", { expectedVersion: "2" });
    assert.equal(res.source, "remote");
    assert.deepEqual(res.json, { v: "fresh-from-drive" });
    assert.equal(calls.length, 1);

    // Subsequent read at version "2" uses the updated local copy.
    const cached = await client.readThrough("page", "p1", { expectedVersion: "2" });
    assert.equal(cached.source, "local");
    assert.equal(calls.length, 1);
  });

  it("never auto-uploads a dirty page blob from a previous session (D4)", async () => {
    const { client, local, calls } = setup(() => ({ status: 200, body: { version: "9" } }));
    await local.put({
      id: client.idOf("page", "p1"),
      kind: "page",
      key: "p1",
      json: { v: "stale-dirty" },
      version: null,
      savedAt: 1,
      dirty: true,
    });
    await client.readThrough("page", "p1");
    await client.flushAll();
    assert.equal(calls.filter((c) => c.method === "PUT").length, 0);
  });

  it("putRemote writes directly without marking dirty, and deleteRemote removes the local record", async () => {
    const { client, local } = setup(() => ({ status: 200, body: { ok: true, version: "drive-v1" } }));
    const res = await client.putRemote("page", "p1_abc", { v: "hello" }, "3");
    assert.deepEqual(res, { ok: true, version: "drive-v1" });
    const stored = await local.get(client.idOf("page", "p1_abc"));
    assert.equal(stored?.dirty, false);
    assert.equal(stored?.bodyVersion, "3");
    await client.deleteRemote("page", "p1_abc");
    assert.equal(await local.get(client.idOf("page", "p1_abc")), undefined);
  });

  it("skipLocalSave reads from remote without persisting, and clearCleanPageBlobsExcept preserves pinned & dirty blobs (Stage 2)", async () => {
    const { client, local } = setup(() => ({ status: 200, body: { json: { v: "remote" }, version: "v1" } }));
    const res = await client.readThrough("page", "unpinned-1", { skipLocalSave: true });
    assert.equal(res.source, "remote");
    assert.equal(await local.get(client.idOf("page", "unpinned-1")), undefined);

    await local.put({ id: client.idOf("page", "pin-1_abc"), kind: "page", key: "pin-1_abc", json: { v: 1 }, version: "1", savedAt: 1, dirty: false });
    await local.put({ id: client.idOf("page", "unpin-1_xyz"), kind: "page", key: "unpin-1_xyz", json: { v: 2 }, version: "1", savedAt: 1, dirty: false });
    await local.put({ id: client.idOf("page", "dirty-1"), kind: "page", key: "dirty-1", json: { v: 3 }, version: null, savedAt: 1, dirty: true });

    const removed = await client.clearCleanPageBlobsExcept(new Set(["pin-1"]));
    assert.equal(removed, 1);
    assert.ok(await local.get(client.idOf("page", "pin-1_abc")));
    assert.equal(await local.get(client.idOf("page", "unpin-1_xyz")), undefined);
    assert.ok(await local.get(client.idOf("page", "dirty-1")));
  });
});
