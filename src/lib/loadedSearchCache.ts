/**
 * Lightweight uid-scoped in-memory registry for items already loaded by individual
 * pages (personal playlists, study materials, decrypted notes).
 *
 * The command palette reads from this snapshot + root contexts (AllVideos, Plan)
 * so typing in Ctrl/Cmd+K never triggers Firestore reads.
 */

export interface LoadedPersonalPlaylist {
  id: string;
  title: string;
  videoCount?: number;
}

export interface LoadedDocumentItem {
  id: string;
  title: string;
  fileType: string;
}

export interface LoadedNoteItem {
  id: string;
  title: string;
  tags?: string[];
}

export interface LoadedSearchSnapshot {
  uid: string | null;
  personalPlaylists: LoadedPersonalPlaylist[];
  documents: LoadedDocumentItem[];
  notes: LoadedNoteItem[];
}

const EMPTY_SNAPSHOT: LoadedSearchSnapshot = {
  uid: null,
  personalPlaylists: [],
  documents: [],
  notes: [],
};

let snapshot: LoadedSearchSnapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function ensureUid(uid: string): LoadedSearchSnapshot {
  if (snapshot.uid === uid) return snapshot;
  return {
    uid,
    personalPlaylists: [],
    documents: [],
    notes: [],
  };
}

export function publishLoadedPersonalPlaylists(uid: string, personalPlaylists: LoadedPersonalPlaylist[]): void {
  if (!uid) return;
  const base = ensureUid(uid);
  snapshot = { ...base, personalPlaylists };
  emit();
}

export function publishLoadedDocuments(uid: string, documents: LoadedDocumentItem[]): void {
  if (!uid) return;
  const base = ensureUid(uid);
  snapshot = { ...base, documents };
  emit();
}

export function publishLoadedNotes(uid: string, notes: LoadedNoteItem[]): void {
  if (!uid) return;
  const base = ensureUid(uid);
  snapshot = { ...base, notes };
  emit();
}

export function getLoadedSearchSnapshot(uid: string | undefined): LoadedSearchSnapshot {
  if (!uid || snapshot.uid !== uid) return EMPTY_SNAPSHOT;
  return snapshot;
}

export function subscribeLoadedSearchCache(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearLoadedSearchCache(): void {
  if (snapshot === EMPTY_SNAPSHOT) return;
  snapshot = EMPTY_SNAPSHOT;
  emit();
}
