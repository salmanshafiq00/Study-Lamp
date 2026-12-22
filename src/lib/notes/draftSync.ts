/**
 * Background sender for encrypted note drafts (v16 N1, v17 Stage 3).
 * Drafts are sent on app start, on reconnect, and when the app becomes visible.
 * - Does not reschedule itself from its own Firestore settled event (S1).
 * - Uses per-draft exponential backoff (5s, 15s, 60s, 5m) for temporary errors (S1).
 * - Marks permanent/user-actionable failures as "needs attention" so idle apps do 0 reads (S1, S2).
 * - Uses deterministic copy IDs and 5s confirmation limits for conflict copies (S3, S4).
 */
import { toast } from "sonner";
import {
  classifyDraftFailure,
  decideDraft,
  deriveConflictCopyPageId,
  effectiveBaseRev,
  nextBackoffDelayMs,
  type DraftAttentionReason,
  type DraftPageStatus,
} from "./draftDecision";
import {
  clearAllDraftAttention,
  clearDraftUnlocked,
  contentDigest,
  listDrafts,
  loadDraft,
  markDraftSentUnlocked,
  runIfNoteClosed,
  setDraftAttentionUnlocked,
  withDraftLock,
  type DraftAttentionState,
  type ListedDraft,
  type NoteDraft,
} from "./drafts";
import {
  createPageConfirmed,
  decryptMetaFields,
  getPageFresh,
  listPages,
  loadBodyFromServer,
  NoteConflictError,
  saveBody,
  touchPage,
} from "./data";
import { encodeBody } from "./crypto";
import { estimateEnvelopeBytes, planPageStorage, type DriveStatus, type LargePref } from "./pageStorage";
import { plainTextOf } from "./excerpt";
import { orderBetween } from "./tree";
import { conflictCopyTitle } from "./offlineNotes";
import { getConnectivityState } from "@/lib/offline/connectivity";
import { waitForFirestorePendingWrites } from "@/lib/firestore/offlineWrite";
import { readCachedGeneralPrefs } from "@/lib/generalPrefsClient";
import { listDriveConnections } from "@/lib/driveClient";
import { driveStatus as resolveDriveReadiness } from "@/lib/googleSettings";
import { auth } from "@/lib/firebase";

export { decideDraft } from "./draftDecision";

export const DRAFT_NOTE_CREATED_EVENT = "study-lamp:draft-note-created";

export interface DraftSyncResult {
  synced: number;
  copied: number;
  kept: number;
  deferred: boolean;
}

const EMPTY_RESULT: DraftSyncResult = { synced: 0, copied: 0, kept: 0, deferred: false };
const runningByUid = new Map<string, Promise<DraftSyncResult>>();
const retryTimers = new Map<string, number>();

interface BackoffEntry {
  attempts: number;
  nextRetryAt: number;
}
const backoffByDraftKey = new Map<string, BackoffEntry>();

function clearRetryTimer(uid: string): void {
  const timer = retryTimers.get(uid);
  if (timer !== undefined && typeof window !== "undefined") {
    window.clearTimeout(timer);
    retryTimers.delete(uid);
  }
}

export function resetDraftSyncBackoff(uid?: string): void {
  if (!uid) {
    backoffByDraftKey.clear();
    for (const key of Array.from(retryTimers.keys())) clearRetryTimer(key);
    return;
  }
  const prefix = `${uid}:`;
  for (const key of Array.from(backoffByDraftKey.keys())) {
    if (key.startsWith(prefix)) backoffByDraftKey.delete(key);
  }
  clearRetryTimer(uid);
}

function scheduleNextBackoffRun(uid: string, earliestNextAt: number | null): void {
  if (typeof window === "undefined" || earliestNextAt === null) return;
  clearRetryTimer(uid);
  const delayMs = Math.max(250, earliestNextAt - Date.now());
  const timer = window.setTimeout(() => {
    retryTimers.delete(uid);
    if (getConnectivityState() === "online") void syncPendingDrafts(uid);
  }, delayMs);
  retryTimers.set(uid, timer);
}

function recordTemporaryBackoff(draftKey: string, now = Date.now()): number {
  const prev = backoffByDraftKey.get(draftKey);
  const attempts = (prev?.attempts ?? 0) + 1;
  const delay = nextBackoffDelayMs(attempts);
  const nextRetryAt = now + delay;
  backoffByDraftKey.set(draftKey, { attempts, nextRetryAt });
  return nextRetryAt;
}

function notifyNotesChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DRAFT_NOTE_CREATED_EVENT));
}

async function resolveDriveStatusOnce(): Promise<DriveStatus> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return "none";
    const connections = await listDriveConnections(token);
    const readiness = resolveDriveReadiness(connections);
    return readiness === "connected" ? "connected" : readiness === "needs_reconnect" ? "needs_reconnect" : "none";
  } catch {
    return "none";
  }
}

async function planStorageForDraft(
  uid: string,
  json: unknown,
  current: "inline" | "drive",
  driveStatus: DriveStatus,
  forceDrive = false,
): Promise<
  | { ok: true; store: "inline" | "drive" }
  | { ok: false; reason: DraftAttentionReason; message: string }
> {
  const encoded = await encodeBody(json);
  const storedBytes = estimateEnvelopeBytes(encoded.b.length);
  const chars = JSON.stringify(json).length;
  const pref: LargePref = forceDrive ? "drive" : (readCachedGeneralPrefs(uid)?.notesLargeBodies ?? "ask");
  const plan = planPageStorage({ storedBytes, chars, driveStatus, pref, current });
  if (plan === "too-large") {
    return {
      ok: false,
      reason: "too-large",
      message: "This note is too large for cloud storage (over 5 MB). Export or split it into smaller notes.",
    };
  }
  if (plan === "ask" || plan === "local-only") {
    if (driveStatus === "needs_reconnect") {
      return {
        ok: false,
        reason: "drive-reconnect",
        message: "Reconnect Google Drive to sync this large note.",
      };
    }
    return {
      ok: false,
      reason: "drive-needed",
      message:
        driveStatus === "connected"
          ? "This large note needs permission to save to Google Drive."
          : "Connect Google Drive to sync this large note.",
    };
  }
  return { ok: true, store: plan === "drive" ? "drive" : "inline" };
}

async function createNoteFromDraft(
  uid: string,
  draftKey: string,
  title: string,
  content: unknown,
  store: "inline" | "drive",
): Promise<string> {
  const digest = await contentDigest(content);
  const copyPageId = await deriveConflictCopyPageId(draftKey, digest);
  const excerpt = plainTextOf(content);

  // Reuse an already-created deterministic copy page if a previous run was interrupted mid-copy (S3).
  const existingPage = await getPageFresh(uid, copyPageId);
  if (existingPage.status === "error") {
    throw new Error("Could not check existing offline copy");
  }
  if (existingPage.status === "ok") {
    const existingBody = await loadBodyFromServer(uid, copyPageId);
    if (existingBody.status === "ok" && existingBody.rev > 0) {
      const existingDigest = await contentDigest(existingBody.content);
      if (existingDigest === digest) {
        return copyPageId;
      }
    }
  } else {
    const pages = await listPages(uid).catch(() => []);
    const topLevel = pages.filter((page) => page.parentId === null && page.status !== "trashed");
    const lastOrder = topLevel.reduce<number | null>(
      (max, page) => (max === null || page.order > max ? page.order : max),
      null,
    );
    const order = orderBetween(lastOrder, null);
    const created = await createPageConfirmed(uid, null, order, 1, title, [], excerpt, {
      pageId: copyPageId,
      writeWaitMs: 5_000,
    });
    if (!created.confirmed) {
      throw new Error("Timed out confirming the offline copy page");
    }
  }

  const saved = await saveBody(uid, copyPageId, content, {
    expectedRev: 0,
    store,
    queueOffline: true,
    writeWaitMs: 5_000,
    strictRev: true,
  });
  if (!saved.confirmed) {
    throw new Error("Timed out confirming the offline copy body");
  }
  await touchPage(uid, copyPageId, {
    excerpt,
    bodyRef: {
      kind: saved.store,
      key: saved.blobKey,
      bytes: saved.storedBytes,
      version: String(saved.rev),
    },
  }).catch(() => {});
  return copyPageId;
}

async function saveDraftToServer(
  uid: string,
  pageId: string,
  draft: NoteDraft,
  expectedRev: number,
  store: "inline" | "drive",
): Promise<boolean> {
  const saved = await saveBody(uid, pageId, draft.json, {
    expectedRev,
    store,
    queueOffline: true,
    writeWaitMs: 5_000,
    strictRev: true,
  });
  if (!saved.confirmed) {
    await markDraftSentUnlocked(uid, pageId, draft.json, saved.rev);
    return false;
  }
  await touchPage(uid, pageId, {
    excerpt: plainTextOf(draft.json),
    bodyRef: {
      kind: saved.store,
      key: saved.blobKey,
      bytes: saved.storedBytes,
      version: String(saved.rev),
    },
  }).catch(() => {});
  await clearDraftUnlocked(uid, pageId, undefined, await contentDigest(draft.json));
  notifyNotesChanged();
  return true;
}

async function createOfflineCopy(
  uid: string,
  draft: ListedDraft,
  title: string,
  store: "inline" | "drive",
): Promise<boolean> {
  const copyTitle = conflictCopyTitle(title);
  await createNoteFromDraft(uid, draft.draftKey, copyTitle, draft.json, store);
  await clearDraftUnlocked(uid, draft.pageId, draft.draftKey, await contentDigest(draft.json));
  notifyNotesChanged();
  toast.success(`Saved your offline edits as “${copyTitle}”`, {
    id: `draft-copy-${draft.draftKey}`,
  });
  return true;
}

async function restoreDraftAsNew(
  uid: string,
  sourcePageId: string,
  draftKey: string,
  title: string,
  store: "inline" | "drive",
): Promise<void> {
  try {
    await withDraftLock(uid, sourcePageId, async () => {
      const loaded = await loadDraft(uid, sourcePageId, draftKey);
      if (loaded.status !== "ok") return;
      await createNoteFromDraft(uid, draftKey, `${title} (recovered)`, loaded.draft.json, store);
      await clearDraftUnlocked(uid, sourcePageId, draftKey, await contentDigest(loaded.draft.json));
    });
    notifyNotesChanged();
    toast.success("Restored the offline edits as a new note");
  } catch (error) {
    console.error("Could not restore the offline note draft", error);
    toast.error("Couldn't restore the offline note. It is still kept on this device.");
  }
}

function offerRestore(
  uid: string,
  draft: ListedDraft,
  title: string,
  store: "inline" | "drive",
): void {
  toast("Offline edits were kept", {
    id: `draft-keep-${draft.draftKey}`,
    description: `“${title}” is in Trash or was deleted. Restore your edits as a new note?`,
    duration: Infinity,
    action: {
      label: "Restore as new note",
      onClick: () => {
        void restoreDraftAsNew(uid, draft.pageId, draft.draftKey, title, store);
      },
    },
  });
}

type SyncOutcome = "synced" | "copied" | "kept" | "temporary-error" | "none";

async function markAttention(
  uid: string,
  pageId: string,
  draftKey: string,
  reason: DraftAttentionReason,
  message: string,
): Promise<void> {
  backoffByDraftKey.delete(draftKey);
  const attention: DraftAttentionState = { reason, message, at: Date.now() };
  await setDraftAttentionUnlocked(uid, pageId, draftKey, attention);
}

async function syncOneDraft(
  uid: string,
  listed: ListedDraft,
  getDriveStatus: () => Promise<DriveStatus>,
  options?: { forceDrive?: boolean; asNewNote?: boolean },
): Promise<SyncOutcome> {
  const { pageId, draftKey, stashed } = listed;
  const run = () =>
    withDraftLock(uid, pageId, async (): Promise<SyncOutcome> => {
      const loaded = await loadDraft(uid, pageId, draftKey);
      if (loaded.status === "none") return "none";
      if (loaded.status === "unreadable") return "kept";
      const draft: ListedDraft = { ...loaded.draft, pageId, draftKey, stashed };

      if (options?.asNewNote) {
        const storage = await planStorageForDraft(uid, draft.json, "inline", await getDriveStatus(), options.forceDrive);
        if (!storage.ok) {
          await markAttention(uid, pageId, draftKey, storage.reason, storage.message);
          return "kept";
        }
        await createNoteFromDraft(uid, draftKey, "Recovered note (offline copy)", draft.json, storage.store);
        await clearDraftUnlocked(uid, pageId, draftKey, await contentDigest(draft.json));
        backoffByDraftKey.delete(draftKey);
        notifyNotesChanged();
        return "copied";
      }

      const fresh = await getPageFresh(uid, pageId);
      if (fresh.status === "error") {
        return "temporary-error";
      }

      const page = fresh.status === "ok" ? fresh.page : null;
      const pageStatus: DraftPageStatus =
        !page
          ? "gone"
          : page.status === "trashed"
            ? "trashed"
            : page.status === "archived"
              ? "archived"
              : "active";

      let title = "Untitled";
      if (page) {
        try {
          title = (await decryptMetaFields(uid, pageId, page)).title.trim() || "Untitled";
        } catch {
          title = "Untitled";
        }
      }

      const restoreStore: "inline" | "drive" = page?.bodyRef?.kind === "drive" ? "drive" : "inline";
      if (pageStatus === "trashed" || pageStatus === "gone") {
        await markAttention(
          uid,
          pageId,
          draftKey,
          pageStatus === "trashed" ? "trashed" : "deleted",
          pageStatus === "trashed"
            ? `“${title}” was moved to Trash. Restore your edits as a new note or discard them.`
            : "The original note was deleted. Restore your edits as a new note or discard them.",
        );
        offerRestore(uid, draft, title, restoreStore);
        return "kept";
      }

      const serverBody = await loadBodyFromServer(uid, pageId);
      if (serverBody.status !== "ok") {
        return "temporary-error";
      }

      const same = JSON.stringify(serverBody.content) === JSON.stringify(draft.json);
      const baseRev = effectiveBaseRev(
        draft.baseRev,
        draft.sent,
        serverBody.rev,
        await contentDigest(serverBody.content),
      );
      let decision = decideDraft(baseRev, serverBody.rev, same, pageStatus);
      // A stashed draft was set aside for newer typing: never write it over the note.
      if (stashed && decision === "save") decision = "copy";

      if (decision === "discard") {
        await clearDraftUnlocked(uid, pageId, draftKey, await contentDigest(draft.json));
        backoffByDraftKey.delete(draftKey);
        return "none";
      }
      if (decision === "keep") {
        await markAttention(
          uid,
          pageId,
          draftKey,
          "trashed",
          `“${title}” is not active. Restore your edits as a new note or discard them.`,
        );
        offerRestore(uid, draft, title, serverBody.store);
        return "kept";
      }

      // S2: Run planPageStorage before attempting Firestore/Drive writes so oversized drafts do not loop.
      const storage = await planStorageForDraft(
        uid,
        draft.json,
        serverBody.store,
        await getDriveStatus(),
        options?.forceDrive,
      );
      if (!storage.ok) {
        await markAttention(uid, pageId, draftKey, storage.reason, storage.message);
        toast.warning(storage.message, { id: `draft-attention-${draftKey}` });
        return "kept";
      }

      if (decision === "save") {
        try {
          const saved = await saveDraftToServer(uid, pageId, draft, serverBody.rev, storage.store);
          if (saved) {
            backoffByDraftKey.delete(draftKey);
            return "synced";
          }
          return "temporary-error";
        } catch (error) {
          if (!(error instanceof NoteConflictError)) {
            const classified = classifyDraftFailure(error);
            if (classified.kind === "needs-attention") {
              await markAttention(uid, pageId, draftKey, classified.reason, classified.message);
              return "kept";
            }
            console.error("Could not sync the offline note draft", error);
            return "temporary-error";
          }
          // Server changed between the read and the write: fall through and keep both copies.
        }
      }

      try {
        await createOfflineCopy(uid, draft, title, storage.store);
        backoffByDraftKey.delete(draftKey);
        return "copied";
      } catch (error) {
        const classified = classifyDraftFailure(error);
        if (classified.kind === "needs-attention") {
          await markAttention(uid, pageId, draftKey, classified.reason, classified.message);
          return "kept";
        }
        console.error("Could not save the offline copy", error);
        return "temporary-error";
      }
    });
  // A stashed draft does not touch the open note; a live one belongs to its editor.
  return stashed ? run() : runIfNoteClosed<SyncOutcome>(uid, pageId, "none", run);
}

export interface DraftSyncItemRunnerDeps {
  isOnline: () => boolean;
  now: () => number;
  listDrafts: () => Promise<ListedDraft[]>;
  waitSettled: () => Promise<boolean>;
  syncOne: (draft: ListedDraft) => Promise<SyncOutcome>;
  scheduleAt: (nextAt: number | null) => void;
  backoffMap?: Map<string, BackoffEntry>;
  manual?: boolean;
}

/**
 * Pure per-draft scheduler & backoff runner (Stage 3, S1).
 * Separated so tests can verify zero idle reads on needs-attention drafts and
 * exact 5s -> 15s -> 60s -> 5m backoff progression without Firebase.
 */
export async function runDraftSyncBatch(deps: DraftSyncItemRunnerDeps): Promise<DraftSyncResult> {
  if (!deps.isOnline()) return { ...EMPTY_RESULT, deferred: true };
  const drafts = await deps.listDrafts();
  if (drafts.length === 0) {
    deps.scheduleAt(null);
    return EMPTY_RESULT;
  }

  const map = deps.backoffMap ?? backoffByDraftKey;
  const now = deps.now();
  const runnable: ListedDraft[] = [];
  let earliestNextAt: number | null = null;

  for (const draft of drafts) {
    if (!deps.manual && draft.attention) continue;
    const entry = map.get(draft.draftKey);
    if (!deps.manual && entry && entry.nextRetryAt > now) {
      earliestNextAt = earliestNextAt === null ? entry.nextRetryAt : Math.min(earliestNextAt, entry.nextRetryAt);
      continue;
    }
    runnable.push(draft);
  }

  if (runnable.length === 0) {
    deps.scheduleAt(earliestNextAt);
    return EMPTY_RESULT;
  }

  const settled = await deps.waitSettled().catch(() => false);
  if (!settled) {
    const nextAt = now + nextBackoffDelayMs(1);
    deps.scheduleAt(earliestNextAt === null ? nextAt : Math.min(earliestNextAt, nextAt));
    return { ...EMPTY_RESULT, deferred: true };
  }

  const result: DraftSyncResult = { ...EMPTY_RESULT };
  for (const draft of runnable) {
    if (!deps.isOnline()) {
      result.deferred = true;
      break;
    }
    try {
      const outcome = await deps.syncOne(draft);
      if (outcome === "synced") {
        map.delete(draft.draftKey);
        result.synced += 1;
      } else if (outcome === "copied") {
        map.delete(draft.draftKey);
        result.copied += 1;
      } else if (outcome === "kept") {
        map.delete(draft.draftKey);
        result.kept += 1;
      } else if (outcome === "temporary-error") {
        const current = map.get(draft.draftKey);
        const attempts = (current?.attempts ?? 0) + 1;
        const nextRetryAt = deps.now() + nextBackoffDelayMs(attempts);
        map.set(draft.draftKey, { attempts, nextRetryAt });
        earliestNextAt = earliestNextAt === null ? nextRetryAt : Math.min(earliestNextAt, nextRetryAt);
      }
    } catch (error) {
      console.error("Could not sync a note draft", error);
      const nextRetryAt = recordTemporaryBackoff(draft.draftKey, deps.now());
      earliestNextAt = earliestNextAt === null ? nextRetryAt : Math.min(earliestNextAt, nextRetryAt);
    }
  }
  deps.scheduleAt(earliestNextAt);
  return result;
}

async function runSync(uid: string, options?: { manual?: boolean }): Promise<DraftSyncResult> {
  let cachedDriveStatus: Promise<DriveStatus> | null = null;
  const getDriveStatus = () => (cachedDriveStatus ??= resolveDriveStatusOnce());

  return runDraftSyncBatch({
    isOnline: () => getConnectivityState() === "online",
    now: () => Date.now(),
    listDrafts: () => listDrafts(uid),
    // Never dispatch FIRESTORE_SETTLED_EVENT from the draft sender itself (S1).
    waitSettled: () => waitForFirestorePendingWrites(3_000, { notifySettled: false }),
    syncOne: (draft) => syncOneDraft(uid, draft, getDriveStatus),
    scheduleAt: (nextAt) => scheduleNextBackoffRun(uid, nextAt),
    manual: options?.manual,
  });
}

/** Sends every eligible unsent draft for this user, one page lock at a time. */
export function syncPendingDrafts(uid: string, options?: { manual?: boolean }): Promise<DraftSyncResult> {
  if (typeof window === "undefined" || !uid) return Promise.resolve(EMPTY_RESULT);
  const existing = runningByUid.get(uid);
  if (existing) return existing;
  const run = runSync(uid, options)
    .catch((error: unknown) => {
      console.error("Draft sync failed", error);
      return { ...EMPTY_RESULT, deferred: true };
    })
    .finally(() => {
      runningByUid.delete(uid);
    });
  runningByUid.set(uid, run);
  return run;
}

/** Manual retry from Sync UI: clears attention/backoff and retries immediately. */
export async function retryPendingDrafts(uid: string): Promise<DraftSyncResult> {
  resetDraftSyncBackoff(uid);
  await clearAllDraftAttention(uid);
  return syncPendingDrafts(uid, { manual: true });
}

/** Retries or saves a single blocked draft (e.g. "Save to Drive" or "Save as new note"). */
export async function resolveBlockedDraft(
  uid: string,
  pageId: string,
  draftKey: string,
  options?: { forceDrive?: boolean; asNewNote?: boolean },
): Promise<SyncOutcome> {
  backoffByDraftKey.delete(draftKey);
  const loaded = await loadDraft(uid, pageId, draftKey);
  if (loaded.status !== "ok") return "none";
  const listed: ListedDraft = {
    ...loaded.draft,
    pageId,
    draftKey,
    stashed: draftKey.includes(":stash:"),
  };
  return syncOneDraft(uid, listed, resolveDriveStatusOnce, options);
}
