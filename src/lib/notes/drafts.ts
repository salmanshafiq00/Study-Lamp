/**
 * Device-local drafts for Note pages (IndexedDB, plaintext).
 *
 * A draft is written shortly after typing stops and removed once the page is saved to Firestore/Drive.
 * It is the safety net for a failed save, a closed tab, or the "connect Google Drive" round trip.
 * Plaintext on this device is intentional: encryption protects the cloud copy; a draft must be
 * readable when the network (and the key service) is unavailable.
 */
const DB_NAME = "study-lamp-note-drafts";
const STORE_NAME = "drafts";
const VERSION = 1;

interface DraftRecord {
  key: string;
  uid: string;
  pageId: string;
  json: unknown;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === "undefined") return null;
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(() => {
    dbPromise = null;
    throw new Error("Draft storage is unavailable");
  });
  return dbPromise;
}

const keyOf = (uid: string, pageId: string) => `${uid}:${pageId}`;

export async function saveDraft(uid: string, pageId: string, json: unknown): Promise<void> {
  const dbp = openDb();
  if (!dbp) return;
  try {
    const db = await dbp;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ key: keyOf(uid, pageId), uid, pageId, json, savedAt: Date.now() } satisfies DraftRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Drafts are best-effort; a failure must never break editing.
  }
}

export async function loadDraft(uid: string, pageId: string): Promise<{ json: unknown; savedAt: number } | null> {
  const dbp = openDb();
  if (!dbp) return null;
  try {
    const db = await dbp;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(keyOf(uid, pageId));
      request.onsuccess = () => {
        const record = request.result as DraftRecord | undefined;
        resolve(record ? { json: record.json, savedAt: record.savedAt } : null);
      };
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearDraft(uid: string, pageId: string): Promise<void> {
  const dbp = openDb();
  if (!dbp) return;
  try {
    const db = await dbp;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(keyOf(uid, pageId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
