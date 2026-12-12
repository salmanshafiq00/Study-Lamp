/**
 * In-memory cache for the user's note data key.
 * Fetches from /api/notes/key on first use (Bearer token, same as the blob routes).
 */
import { auth } from "@/lib/firebase";

let keyPromise: Promise<string> | null = null;
let cachedKey: string | null = null;
let cachedUid: string | null = null;

export async function getNoteKey(uid: string): Promise<string> {
  if (cachedKey && cachedUid === uid) return cachedKey;

  if (!keyPromise || cachedUid !== uid) {
    cachedUid = uid;
    keyPromise = (async () => {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("Not signed in");
      const response = await fetch("/api/notes/key", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to fetch note key");
      const data = (await response.json()) as { key?: unknown };
      if (typeof data.key !== "string") throw new Error("Invalid note key response");
      cachedKey = data.key;
      return data.key;
    })().catch((err) => {
      keyPromise = null;
      cachedUid = null;
      throw err;
    });
  }

  return keyPromise;
}

export function clearNoteKey(): void {
  cachedKey = null;
  cachedUid = null;
  keyPromise = null;
}

export function setNoteKey(key: string, uid?: string): void {
  cachedKey = key;
  if (uid) cachedUid = uid;
}
