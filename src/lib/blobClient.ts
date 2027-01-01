/**
 * Browser-side blob client (roadmap P4). No React, no Firebase import: the real IndexedDB store and the
 * authenticated fetch are injected by blobClientBrowser.ts, so this logic is unit-tested with fakes.
 *  - readThrough: IndexedDB first (instant), then GET /api/blobs/..., then the local copy is updated;
 *  - write: saved to IndexedDB immediately, sent to Drive at most once per `writeIntervalMs` (default 3 s),
 *    retried with exponential backoff; the local copy keeps `dirty: true` until the server confirmed it.
 */
import { createPersister, type Persister } from "@/lib/persistThrottle";

export type BlobKind = "annotations" | "doctext" | "transcript" | "backup" | "summary" | "note" | "page";
export type SaveState = "saved" | "saving" | "offline";
export interface SaveStatus { state: SaveState; code?: string }

export interface LocalBlobRecord {
  id: string;
  kind: BlobKind;
  key: string;
  json: unknown;
  version: string | null;
  bodyVersion?: string | null;
  savedAt: number;
  dirty: boolean;
}
export interface LocalBlobStore {
  get(id: string): Promise<LocalBlobRecord | undefined>;
  put(record: LocalBlobRecord): Promise<void>;
  delete?(id: string): Promise<void>;
  listAll?(): Promise<LocalBlobRecord[]>;
  clearAll(): Promise<void>;
  countDirty?: () => Promise<number>;
}
export interface ReadThroughOptions {
  onUpdate?: (json: unknown) => void;
  expectedVersion?: string | null;
  /** When true, reads from Drive without persisting a local copy (used for unpinned notes). */
  skipLocalSave?: boolean;
}
export interface RemoteResponse { status: number; body: unknown }

export interface BlobClientDeps {
  uid: string;
  local: LocalBlobStore;
  request: (method: "GET" | "PUT" | "DELETE", kind: BlobKind, key: string, body?: string) => Promise<RemoteResponse>;
  now?: () => number;
  writeIntervalMs?: number;
  /** A local copy older than this is re-checked against Drive in the background. */
  staleAfterMs?: number;
}

export type ReadResult =
  | { source: "local" | "remote"; json: unknown }
  | { source: "none"; json: null }
  | { source: "error"; json: null; code: string };

/** Non-retryable server answers: keep the local copy, offer the fallback, stop retrying. */
const FINAL_FAILURE: Record<number, string> = { 409: "reconnect", 413: "too_large", 507: "quota", 400: "invalid", 403: "forbidden", 404: "not_found" };

function codeOf(response: RemoteResponse): string {
  const code = (response.body as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : FINAL_FAILURE[response.status] ?? "error";
}

const DEFAULT_SAVED_STATUS: SaveStatus = { state: "saved" };

export function createBlobClient(deps: BlobClientDeps) {
  const now = deps.now ?? Date.now;
  const staleAfterMs = deps.staleAfterMs ?? 10 * 60_000;
  const writeIntervalMs = deps.writeIntervalMs ?? 3000;
  const persisters = new Map<string, Persister<unknown>>();
  const statuses = new Map<string, SaveStatus>();
  const listeners = new Set<(id: string, status: SaveStatus) => void>();
  const fallbacks = new Map<string, (json: unknown, code: string) => Promise<boolean>>();

  const idOf = (kind: BlobKind, key: string) => `${deps.uid}:${kind}:${key}`;
  const setStatus = (id: string, status: SaveStatus) => { statuses.set(id, status); listeners.forEach((listener) => listener(id, status)); };

  async function saveLocal(
    kind: BlobKind,
    key: string,
    json: unknown,
    version: string | null,
    dirty: boolean,
    bodyVersion?: string | null,
  ) {
    await deps.local.put({
      id: idOf(kind, key),
      kind,
      key,
      json,
      version,
      ...(bodyVersion !== undefined ? { bodyVersion } : {}),
      savedAt: now(),
      dirty,
    });
  }

  function persisterFor(kind: BlobKind, key: string): Persister<unknown> {
    const id = idOf(kind, key);
    let persister = persisters.get(id);
    if (persister) return persister;
    persister = createPersister<unknown>({
      minIntervalMs: writeIntervalMs,
      retryDelayMs: (failures) => Math.min(60_000, writeIntervalMs * 2 ** failures),
      write: async (value) => {
        let response: RemoteResponse;
        try {
          response = await deps.request("PUT", kind, key, JSON.stringify(value));
        } catch {
          setStatus(id, { state: "offline", code: "network" });
          throw new Error("network"); // the persister keeps the value and retries with backoff
        }
        if (response.status >= 200 && response.status < 300) {
          const version = (response.body as { version?: unknown } | null)?.version;
          await saveLocal(kind, key, value, typeof version === "string" ? version : null, false);
          setStatus(id, { state: "saved" });
          return;
        }
        const code = codeOf(response);
        if (response.status in FINAL_FAILURE) {
          const handled = await fallbacks.get(id)?.(value, code).catch(() => false);
          if (handled) { await saveLocal(kind, key, value, null, false); setStatus(id, { state: "saved", code }); }
          else setStatus(id, { state: "offline", code });
          return; // final: do not retry until the next edit
        }
        setStatus(id, { state: "offline", code });
        throw new Error("retry");
      },
    });
    persisters.set(id, persister);
    return persister;
  }

  async function revalidate(kind: BlobKind, key: string, current: LocalBlobRecord, onUpdate?: (json: unknown) => void) {
    try {
      const response = await deps.request("GET", kind, key);
      if (response.status === 200) {
        const remote = (response.body as { json?: unknown; version?: unknown } | null) ?? {};
        const fresh = await deps.local.get(current.id);
        if (fresh?.dirty) return; // the user edited meanwhile: never overwrite unsent work
        const changed = JSON.stringify(remote.json) !== JSON.stringify(current.json);
        await saveLocal(kind, key, remote.json ?? null, typeof remote.version === "string" ? remote.version : null, false);
        if (changed) onUpdate?.(remote.json);
      } else if (response.status === 404) {
        await saveLocal(kind, key, current.json, current.version, false); // still valid: refresh the timestamp only
      }
    } catch { /* offline: keep the local copy */ }
  }

  return {
    async readThrough(
      kind: BlobKind,
      key: string,
      onUpdateOrOptions?: ((json: unknown) => void) | ReadThroughOptions,
    ): Promise<ReadResult> {
      const options: ReadThroughOptions =
        typeof onUpdateOrOptions === "function" ? { onUpdate: onUpdateOrOptions } : (onUpdateOrOptions ?? {});
      const { onUpdate, expectedVersion, skipLocalSave } = options;
      const local = await deps.local.get(idOf(kind, key)).catch(() => undefined);
      const versionMatches =
        expectedVersion === undefined ||
        expectedVersion === null ||
        (local?.bodyVersion ?? null) === expectedVersion;
      if (local && (local.dirty || versionMatches)) {
        if (local.dirty && kind !== "page") {
          void persisterFor(kind, key).update(local.json); // unsent work from a previous session
        } else if (!local.dirty && now() - local.savedAt > staleAfterMs) {
          void revalidate(kind, key, local, onUpdate);
        }
        return { source: "local", json: local.json };
      }
      try {
        const response = await deps.request("GET", kind, key);
        if (response.status === 200) {
          const body = (response.body as { json?: unknown; version?: unknown } | null) ?? {};
          if (!skipLocalSave) {
            await saveLocal(
              kind,
              key,
              body.json ?? null,
              typeof body.version === "string" ? body.version : null,
              false,
              expectedVersion,
            );
          }
          return { source: "remote", json: body.json ?? null };
        }
        if (response.status === 404) return { source: "none", json: null };
        return { source: "error", json: null, code: codeOf(response) };
      } catch {
        return { source: "error", json: null, code: "network" };
      }
    },

    /** Direct remote upload without creating a dirty auto-retrying local blob (D4). */
    async putRemote(
      kind: BlobKind,
      key: string,
      json: unknown,
      bodyVersion?: string | null,
    ): Promise<{ ok: true; version: string | null } | { ok: false; status: number; code: string }> {
      let response: RemoteResponse;
      try {
        response = await deps.request("PUT", kind, key, JSON.stringify(json));
      } catch {
        return { ok: false, status: 0, code: "network" };
      }
      if (response.status >= 200 && response.status < 300) {
        const remoteVersion = (response.body as { version?: unknown } | null)?.version;
        const version = typeof remoteVersion === "string" ? remoteVersion : null;
        await saveLocal(kind, key, json, version, false, bodyVersion);
        return { ok: true, version };
      }
      return { ok: false, status: response.status, code: codeOf(response) };
    },

    /** Reads the server copy, bypassing the local IndexedDB cache (used by background draft sync). */
    async readRemote(kind: BlobKind, key: string): Promise<ReadResult> {
      try {
        const response = await deps.request("GET", kind, key);
        if (response.status === 200) {
          const body = (response.body as { json?: unknown; version?: unknown } | null) ?? {};
          return { source: "remote", json: body.json ?? null };
        }
        if (response.status === 404) return { source: "none", json: null };
        return { source: "error", json: null, code: codeOf(response) };
      } catch {
        return { source: "error", json: null, code: "network" };
      }
    },

    /** Stores a value obtained elsewhere (for example the legacy Firestore copy) as a clean local copy. */
    seedLocal: (kind: BlobKind, key: string, json: unknown) => saveLocal(kind, key, json, null, false),

    async write(kind: BlobKind, key: string, json: unknown, fallback?: (json: unknown, code: string) => Promise<boolean>): Promise<void> {
      const id = idOf(kind, key);
      if (fallback) fallbacks.set(id, fallback);
      await saveLocal(kind, key, json, null, true);
      setStatus(id, { state: "saving" });
      persisterFor(kind, key).update(json);
    },

    flush: (kind: BlobKind, key: string) => persisterFor(kind, key).flush(),
    async flushAll(): Promise<void> { await Promise.all([...persisters.values()].map((persister) => persister.flush())); },

    /** Trashes the remote blob and clears the local copy (used when a page is permanently deleted or superseded). */
    async deleteRemote(kind: BlobKind, key: string): Promise<void> {
      const id = idOf(kind, key);
      persisters.get(id)?.dispose();
      persisters.delete(id);
      statuses.delete(id);
      fallbacks.delete(id);
      if (deps.local.delete) await deps.local.delete(id).catch(() => {});
      else await saveLocal(kind, key, null, null, false);
      try {
        await deps.request("DELETE", kind, key);
      } catch {
        // Offline: the remote file is cleaned up by the next delete attempt / Drive cleanup.
      }
    },
    getStatus: (kind: BlobKind, key: string): SaveStatus => statuses.get(idOf(kind, key)) ?? DEFAULT_SAVED_STATUS,
    subscribe(listener: (id: string, status: SaveStatus) => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; },
    idOf,

    async clearLocal(): Promise<void> {
      persisters.forEach((persister) => persister.dispose());
      persisters.clear(); statuses.clear(); fallbacks.clear();
      await deps.local.clearAll();
    },

    /** Deletes clean `"page"` blobs whose page ID is not in `keepPageIds`. Never touches dirty blobs. */
    async clearCleanPageBlobsExcept(keepPageIds: ReadonlySet<string>): Promise<number> {
      if (!deps.local.listAll || !deps.local.delete) return 0;
      const prefix = `${deps.uid}:page:`;
      const records = await deps.local.listAll().catch(() => [] as LocalBlobRecord[]);
      let removed = 0;
      for (const record of records) {
        if (record.kind !== "page" || record.dirty || !record.id.startsWith(prefix)) continue;
        const pageKeep =
          keepPageIds.has(record.key) ||
          Array.from(keepPageIds).some((pid) => record.key === pid || record.key.startsWith(`${pid}_`));
        if (pageKeep) continue;
        persisters.get(record.id)?.dispose();
        persisters.delete(record.id);
        statuses.delete(record.id);
        await deps.local.delete(record.id).catch(() => {});
        removed += 1;
      }
      return removed;
    },
  };
}

export type BlobClient = ReturnType<typeof createBlobClient>;

/** In-memory LocalBlobStore (tests, and the fallback when IndexedDB is unavailable). */
export function createMemoryBlobStore(): LocalBlobStore {
  const records = new Map<string, LocalBlobRecord>();
  return {
    async get(id) { return records.get(id); },
    async put(record) { records.set(record.id, record); },
    async delete(id) { records.delete(id); },
    async listAll() { return Array.from(records.values()); },
    async clearAll() { records.clear(); },
    async countDirty() {
      let n = 0;
      for (const r of records.values()) if (r.dirty) n++;
      return n;
    },
  };
}

/** IndexedDB store: db "study-lamp-blobs", object store "blobs". Falls back to memory without IndexedDB. */
export function createIndexedDbBlobStore(): LocalBlobStore {
  if (typeof indexedDB === "undefined") return createMemoryBlobStore();
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = () => dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("study-lamp-blobs", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("blobs", { keyPath: "id" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(request.error); };
  });
  const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const request = action(db.transaction("blobs", mode).objectStore("blobs"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  return {
    get: (id) => run("readonly", (store) => store.get(id) as IDBRequest<LocalBlobRecord | undefined>),
    put: async (record) => { await run("readwrite", (store) => store.put(record)); },
    delete: async (id) => { await run("readwrite", (store) => store.delete(id)); },
    listAll: () => run("readonly", (store) => store.getAll() as IDBRequest<LocalBlobRecord[]>),
    clearAll: async () => { await run("readwrite", (store) => store.clear()); },
    countDirty: async () => {
      try {
        const all = await run("readonly", (store) => store.getAll() as IDBRequest<LocalBlobRecord[]>);
        return all.filter((r) => r.dirty).length;
      } catch {
        return 0;
      }
    },
  };
}
