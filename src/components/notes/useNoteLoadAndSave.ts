"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useNotesStore } from "./notesStore";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { getConnectivityState } from "@/lib/offline/connectivity";
import { conflictCopyTitle, resolveNoteConflict } from "@/lib/notes/offlineNotes";
import { markNotePerf, NOTE_PERF_MARKS } from "@/lib/notes/perf";
import {
  acquireEditorLock,
  clearDraft,
  contentDigest,
  loadDraft,
  markDraftSent,
  registerActiveEditorFlush,
  saveDraft,
  stashDraft,
  type EditorLockHandle,
} from "@/lib/notes/drafts";
import { decideDraft, effectiveBaseRev, type DraftPageStatus } from "@/lib/notes/draftDecision";
import { syncPendingDrafts } from "@/lib/notes/draftSync";
import { loadBodyFromServer, type LoadedBody } from "@/lib/notes/data";
import { FLUSH_DRAFTS_EVENT } from "@/components/pwa/PwaManager";
import { encodeBody } from "@/lib/notes/crypto";
import {
  LIMITS,
  estimateEnvelopeBytes,
  planPageStorage,
  type DriveStatus,
  type LargePref,
} from "@/lib/notes/pageStorage";
import {
  NoteHoldError,
  createSaveController,
  type SaveController,
  type SaveStatus,
} from "@/lib/notes/saveController";
import { plainTextOf } from "@/lib/notes/excerpt";
import { listDriveConnections } from "@/lib/driveClient";
import { driveStatus } from "@/lib/googleSettings";
import { auth } from "@/lib/firebase";
import type { NotePageMeta } from "@/types";

export const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };
const asContent = (value: unknown) => value as never;
export const editorMessageOf = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

export type NoteLoadState =
  | { kind: "loading" }
  | { kind: "ready"; rev: number; store: "inline" | "drive" }
  | { kind: "offline-missing" }
  | { kind: "error"; message: string };

export type AskInfo = { storedBytes: number; chars: number; fits: boolean };

export type ConflictModalState = {
  serverContent: unknown;
  serverRev: number;
  sideBySide: boolean;
};

const toDriveStatus = (readiness: "unknown" | "connected" | "needs_reconnect" | "not_connected"): DriveStatus =>
  readiness === "connected" ? "connected" : readiness === "needs_reconnect" ? "needs_reconnect" : "none";

interface UseNoteLoadAndSaveArgs {
  uid: string;
  pageId: string;
  page: NotePageMeta | undefined;
  editor: Editor | null;
  reading: boolean;
  controllerRef: React.MutableRefObject<SaveController<unknown> | null>;
}

/**
 * Manages note body loading, cross-tab editing locks, encrypted draft recovery,
 * SaveController autosave/flush, conflict resolution, Drive storage choices, and title/tag commits.
 */
export function useNoteLoadAndSave({
  uid,
  pageId,
  page,
  editor,
  reading,
  controllerRef,
}: UseNoteLoadAndSaveArgs) {
  const router = useRouter();
  const {
    meta,
    loadPageBody,
    savePageBody,
    savePageText,
    touchPage,
    createPageWithContent,
    duplicatePage,
  } = useNotesStore();
  const { prefs, setPref } = useGeneralPrefs();
  const info = meta.get(pageId);

  const [loadState, setLoadState] = React.useState<NoteLoadState>({ kind: "loading" });
  const [status, setStatus] = React.useState<SaveStatus>("saved");
  const [title, setTitle] = React.useState(info?.title ?? "Untitled");
  const [tags, setTags] = React.useState<string[]>(info?.tags ?? []);
  const [tagInput, setTagInput] = React.useState("");
  const [askOpen, setAskOpen] = React.useState(false);
  const [askInfo, setAskInfo] = React.useState<AskInfo | null>(null);
  const [remember, setRemember] = React.useState(false);
  const [driveReady, setDriveReady] = React.useState<
    "unknown" | "connected" | "needs_reconnect" | "not_connected"
  >("unknown");
  const [restoring, setRestoring] = React.useState(false);
  const [readOnlyReason, setReadOnlyReason] = React.useState<"other-tab" | null>(null);
  const [takingOver, setTakingOver] = React.useState(false);
  const [unreadableDraftWarning, setUnreadableDraftWarning] = React.useState(false);
  const [conflictModal, setConflictModal] = React.useState<ConflictModalState | null>(null);

  const lockHandleRef = React.useRef<EditorLockHandle | null>(null);
  const disposedRef = React.useRef<Promise<void>>(Promise.resolve());
  const cloudBodyRef = React.useRef<unknown>(EMPTY_DOC);
  const recoveredDraftRef = React.useRef<unknown>(null);
  const chosenStoreRef = React.useRef<"drive" | "keep" | null>(null);
  const askDismissedRef = React.useRef(false);
  const driveReadyRef = React.useRef(driveReady);
  const prefRef = React.useRef<LargePref>(prefs.notesLargeBodies);
  const pageBodyKindRef = React.useRef<"inline" | "drive">("inline");
  const bodyRefRef = React.useRef<NotePageMeta["bodyRef"]>(undefined);
  const excerptRef = React.useRef("");
  const lastTouchRef = React.useRef(0);
  const pageStatusRef = React.useRef<DraftPageStatus>("active");
  const titleRef = React.useRef(title);

  // Keep the refs that the persister reads in sync after render (never during it).
  React.useEffect(() => {
    driveReadyRef.current = driveReady;
    prefRef.current = prefs.notesLargeBodies;
    pageStatusRef.current = page?.status === "trashed" ? "trashed" : page?.status === "archived" ? "archived" : "active";
    if (page?.bodyRef?.kind) pageBodyKindRef.current = page.bodyRef.kind;
    titleRef.current = title;
  }, [driveReady, prefs.notesLargeBodies, page?.status, page?.bodyRef?.kind, title]);

  const applyLoadedIntoEditor = React.useCallback(
    async (
      isActive: () => boolean,
      options?: { resetController?: boolean; editable?: boolean },
    ) => {
      const [bodyResult, draftResult] = await Promise.all([
        loadPageBody(uid, pageId, {
          onFresh: (fresh) => {
            if (!isActive() || fresh.content === null) return;
            const ctrl = controllerRef.current;
            if (!ctrl) return;
            const outcome = resolveNoteConflict({
              localRev: ctrl.rev(),
              serverRev: fresh.rev,
              hasLocalEdits: ctrl.hasUnsaved(),
            });
            if (outcome === "use-server") {
              cloudBodyRef.current = fresh.content;
              editor?.commands.setContent(asContent(fresh.content), { emitUpdate: false });
              ctrl.reset({ value: fresh.content, rev: fresh.rev });
              excerptRef.current = plainTextOf(fresh.content);
            } else if (outcome === "conflict") {
              setConflictModal({
                serverContent: fresh.content,
                serverRev: fresh.rev,
                sideBySide: false,
              });
            }
          },
        }).then(
          (body) => ({ ok: true as const, body }),
          (error: unknown) => ({ ok: false as const, error }),
        ),
        loadDraft(uid, pageId),
      ]);
      if (!isActive()) return null;

      let draft = draftResult.status === "ok" ? draftResult.draft : null;
      if (draftResult.status === "unreadable") {
        await stashDraft(uid, pageId).catch(() => false);
        setUnreadableDraftWarning(true);
        toast.warning("Needs your attention: an unreadable draft was set aside.", {
          id: `unreadable-draft-${pageId}`,
        });
        draft = null;
      }

      const isOfflineNow = typeof window !== "undefined" && getConnectivityState() !== "online";
      let body: LoadedBody;
      if (bodyResult.ok) {
        body = bodyResult.body;
      } else if (draft) {
        body = {
          content: null,
          rev: draft.baseRev ?? 0,
          store: page?.bodyRef?.kind ?? "inline",
          offlineUnavailable: true,
        };
      } else if (isOfflineNow) {
        editor?.setEditable(false);
        setLoadState({ kind: "offline-missing" });
        return null;
      } else {
        throw bodyResult.error;
      }

      if ((body.offlineUnavailable || body.content === null) && !draft && isOfflineNow) {
        editor?.setEditable(false);
        setLoadState({ kind: "offline-missing" });
        return null;
      }
      const cloud = body.content ?? EMPTY_DOC;
      const cloudJson = JSON.stringify(cloud);
      cloudBodyRef.current = cloud;
      pageBodyKindRef.current = body.store;
      bodyRefRef.current = page?.bodyRef;
      excerptRef.current = plainTextOf(cloud);
      lastTouchRef.current = Date.now();
      let rev = body.rev;
      let decision: ReturnType<typeof decideDraft> | null = null;
      if (draft) {
        const baseRev = effectiveBaseRev(draft.baseRev, draft.sent, body.rev, await contentDigest(cloud));
        const staleBody = baseRev !== null && baseRev > body.rev;
        if (staleBody) rev = baseRev;
        decision = decideDraft(baseRev, rev, JSON.stringify(draft.json) === cloudJson, pageStatusRef.current);
        if (decision === "copy") {
          await stashDraft(uid, pageId);
          void syncPendingDrafts(uid);
        }
        if (!isActive()) return null;
      }

      if (options?.resetController && controllerRef.current) {
        controllerRef.current.reset({ value: cloud, rev });
      }
      if (draft && (decision === "save" || decision === "keep")) {
        recoveredDraftRef.current = draft.json;
        editor?.commands.setContent(asContent(draft.json), { emitUpdate: false });
        if (options?.resetController && controllerRef.current) {
          controllerRef.current.change(draft.json);
          recoveredDraftRef.current = null;
        }
      } else {
        editor?.commands.setContent(asContent(cloud), { emitUpdate: false });
        if (draft && decision === "discard" && !isOfflineNow) {
          const draftDigest = await contentDigest(draft.json);
          void loadBodyFromServer(uid, pageId).then((server) => {
            if (server.status === "ok" && JSON.stringify(server.content) === JSON.stringify(draft.json)) {
              return clearDraft(uid, pageId, draftDigest);
            }
          });
        }
      }

      const canEdit = options?.editable ?? true;
      editor?.setEditable(canEdit);
      setLoadState({ kind: "ready", rev, store: body.store });
      markNotePerf(NOTE_PERF_MARKS.bodyShown, { fromDraft: Boolean(draft && decision === "save") });
      return { rev, store: body.store };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, pageId, editor, loadPageBody],
  );

  // Load the cloud body and apply a newer encrypted local draft so it can sync again.
  React.useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadState({ kind: "loading" });
    setStatus("saved");
    setReadOnlyReason(null);
    setUnreadableDraftWarning(false);
    recoveredDraftRef.current = null;
    setAskOpen(false);
    setAskInfo(null);
    askDismissedRef.current = false;
    chosenStoreRef.current = null;

    const lockPromise = acquireEditorLock(uid, pageId, {
      onTakeoverRequested: async () => {
        await controllerRef.current?.flush();
        if (active) setReadOnlyReason("other-tab");
      },
    });
    let unsubRelease: (() => void) | null = null;

    void (async () => {
      try {
        const lockHandle = await lockPromise;
        if (!active) {
          lockHandle.release();
          return;
        }
        lockHandleRef.current = lockHandle;
        setReadOnlyReason(lockHandle.acquired ? null : "other-tab");
        unsubRelease = lockHandle.onReleased((reason) => {
          if (!active || reason !== "closed" || lockHandle.acquired) return;
          void lockHandle.tryAcquireIfFree().then(async (won) => {
            if (!active || !won) return;
            await applyLoadedIntoEditor(() => active, { resetController: true, editable: !reading });
            if (active) setReadOnlyReason(null);
          });
        });

        await applyLoadedIntoEditor(() => active, { editable: lockHandle.acquired });
      } catch (error) {
        if (!active) return;
        editor?.setEditable(false);
        setLoadState({ kind: "error", message: editorMessageOf(error, "Couldn't load this page.") });
      }
    })();

    return () => {
      active = false;
      unsubRelease?.();
      const currentHandle = lockHandleRef.current;
      lockHandleRef.current = null;
      window.setTimeout(() => {
        void lockPromise.then(async (resolved) => {
          await disposedRef.current.catch(() => {});
          (currentHandle ?? resolved).release();
          void syncPendingDrafts(uid);
        });
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, pageId, editor, loadPageBody, applyLoadedIntoEditor]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (info && !info.failed) setTitle(info.title);
  }, [info?.title, info?.failed, info]);

  const tagsKey = info?.tags?.join("\u0000") ?? "";
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (info && !info.failed) setTags(info.tags);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagsKey, info?.failed]);

  React.useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          if (active) setDriveReady("not_connected");
          return;
        }
        const connections = await listDriveConnections(token);
        if (active) setDriveReady(driveStatus(connections));
      } catch {
        if (active) setDriveReady("not_connected");
      }
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  // The controller exists only after a successful load (B5).
  React.useEffect(() => {
    if (loadState.kind !== "ready" || !editor) return;
    const initialValue = cloudBodyRef.current;

    const controller = createSaveController<unknown>(
      {
        write: async (value, expectedRev) => {
          const encoded = await encodeBody(value);
          const storedBytes = estimateEnvelopeBytes(encoded.b.length);
          const chars = JSON.stringify(value).length;
          const fits = chars <= LIMITS.firebaseChars && storedBytes <= LIMITS.firebaseStored;
          const current: "inline" | "drive" =
            chosenStoreRef.current === "drive" ||
            (chosenStoreRef.current !== "keep" && pageBodyKindRef.current === "drive")
              ? "drive"
              : "inline";
          const plan = planPageStorage({
            storedBytes,
            chars,
            driveStatus: toDriveStatus(driveReadyRef.current),
            pref: prefRef.current,
            current,
          });

          if (plan === "ask") {
            setAskInfo({ storedBytes, chars, fits });
            if (!askDismissedRef.current) setAskOpen(true);
            throw new NoteHoldError();
          }
          if (plan === "local-only") {
            setAskInfo({ storedBytes, chars, fits });
            throw new NoteHoldError("Not saved to the cloud");
          }
          if (plan === "too-large") {
            toast.error("This page is too large; split it into smaller pages");
            throw new NoteHoldError("This page is too large");
          }

          const store = plan === "drive" ? "drive" : "inline";
          const saved = await savePageBody(uid, pageId, value, {
            expectedRev,
            store,
            queueOffline: true,
            strictRev: true,
          });
          pageBodyKindRef.current = saved.store;

          const excerpt = plainTextOf(value);
          const bodyRef = {
            kind: saved.store,
            key: saved.blobKey,
            bytes: saved.storedBytes,
            version: String(saved.rev),
          } satisfies NonNullable<NotePageMeta["bodyRef"]>;
          const previousKind = bodyRefRef.current?.kind;
          bodyRefRef.current = bodyRef;
          const now = Date.now();
          if (excerpt !== excerptRef.current || previousKind !== saved.store || now - lastTouchRef.current > 120_000) {
            excerptRef.current = excerpt;
            lastTouchRef.current = now;
            void touchPage(uid, pageId, { excerpt, bodyRef }).catch((error: unknown) => {
              toast.error(editorMessageOf(error, "Couldn't sync the note details"));
            });
          }
          return { rev: saved.rev, confirmed: saved.confirmed, ack: saved.ack };
        },
        saveDraft: (value, baseRev) => saveDraft(uid, pageId, value, baseRev),
        clearDraft: async (confirmedValue) => {
          const digest = confirmedValue !== undefined ? await contentDigest(confirmedValue) : undefined;
          await clearDraft(uid, pageId, digest);
        },
        recordSent: (value, rev) => markDraftSent(uid, pageId, value, rev),
        isOnline: () => getConnectivityState() === "online",
        onStatus: setStatus,
        now: () => Date.now(),
        setTimer: (fn, ms) => window.setTimeout(fn, ms),
        clearTimer: (handle) => window.clearTimeout(handle as number),
      },
      { value: initialValue, rev: loadState.rev }
    );

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus("saved");
    controllerRef.current = controller;
    if (recoveredDraftRef.current !== null) {
      controller.change(recoveredDraftRef.current);
      recoveredDraftRef.current = null;
    }

    const flushOnHidden = () => {
      if (document.visibilityState === "hidden") void controller.flush();
    };
    const flush = () => {
      void controller.flush();
    };

    document.addEventListener("visibilitychange", flushOnHidden);
    window.addEventListener("pagehide", flush);
    window.addEventListener("blur", flush);
    window.addEventListener(FLUSH_DRAFTS_EVENT, flush);
    const unregisterFlush = registerActiveEditorFlush(() => controller.flush());

    return () => {
      unregisterFlush();
      document.removeEventListener("visibilitychange", flushOnHidden);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("blur", flush);
      window.removeEventListener(FLUSH_DRAFTS_EVENT, flush);
      controllerRef.current = null;
      disposedRef.current = controller.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadState, editor, uid, pageId, savePageBody, touchPage]);

  // Warn before leaving only while the controller still has unsaved text.
  React.useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!controllerRef.current?.hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [controllerRef]);

  // Recover automatically if the other tab closed/crashed without delivering a broadcast.
  React.useEffect(() => {
    if (readOnlyReason !== "other-tab") return;
    const tryRecover = () => {
      const handle = lockHandleRef.current;
      if (!handle || handle.acquired) return;
      void handle.tryAcquireIfFree().then(async (won) => {
        if (!won) return;
        await applyLoadedIntoEditor(() => true, { resetController: true, editable: !reading });
        setReadOnlyReason(null);
      });
    };
    window.addEventListener("focus", tryRecover);
    return () => window.removeEventListener("focus", tryRecover);
  }, [readOnlyReason, applyLoadedIntoEditor, reading]);

  const handleTakeOver = async () => {
    const handle = lockHandleRef.current;
    if (!handle || takingOver) return;
    setTakingOver(true);
    try {
      const ok = await handle.takeOver();
      if (!ok) {
        toast.error("The other tab didn't release editing yet. Try again.");
        return;
      }
      await applyLoadedIntoEditor(() => true, { resetController: true, editable: !reading });
      setReadOnlyReason(null);
    } finally {
      setTakingOver(false);
    }
  };

  const commitTitle = async (value: string) => {
    const next = value.trim() || "Untitled";
    if (next === (info?.title ?? "")) {
      setTitle(next);
      return;
    }
    setTitle(next);
    try {
      await savePageText(uid, pageId, { title: next });
    } catch {
      setTitle(info?.title ?? "Untitled");
    }
  };

  const addTag = async () => {
    const value = tagInput.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
    setTagInput("");
    if (!value || tags.includes(value)) return;
    const previous = tags;
    const next = [...tags, value];
    setTags(next);
    try {
      await savePageText(uid, pageId, { tags: next });
    } catch {
      setTags(previous);
    }
  };

  const removeTag = async (tag: string) => {
    const previous = tags;
    const next = tags.filter((item) => item !== tag);
    setTags(next);
    try {
      await savePageText(uid, pageId, { tags: next });
    } catch {
      setTags(previous);
    }
  };

  const saveNow = () => {
    void controllerRef.current?.flush();
  };

  const connectDrive = () => {
    const value = editor?.getJSON();
    if (value) {
      const baseRev = controllerRef.current?.baseRev() ?? (loadState.kind === "ready" ? loadState.rev : 0);
      void saveDraft(uid, pageId, value, baseRev).finally(() => router.push("/settings/google#drive"));
      return;
    }
    router.push("/settings/google#drive");
  };

  const chooseDrive = () => {
    chosenStoreRef.current = "drive";
    askDismissedRef.current = false;
    setAskOpen(false);
    if (remember) void setPref("notesLargeBodies", "drive");
    controllerRef.current?.setLocalOnly(false);
  };

  const chooseKeep = () => {
    chosenStoreRef.current = "keep";
    askDismissedRef.current = false;
    setAskOpen(false);
    if (remember) void setPref("notesLargeBodies", "keep");
    controllerRef.current?.setLocalOnly(false);
  };

  const chooseLocalOnly = () => {
    askDismissedRef.current = true;
    setAskOpen(false);
    controllerRef.current?.setLocalOnly(true);
  };

  const openAsk = () => {
    askDismissedRef.current = false;
    setAskOpen(true);
  };

  const handleAskOpenChange = (open: boolean) => {
    setAskOpen(open);
    if (!open) askDismissedRef.current = true;
  };

  const loadNewerVersion = async () => {
    if (!editor || !controllerRef.current) return;
    setRestoring(true);
    try {
      await saveDraft(uid, pageId, editor.getJSON(), controllerRef.current.baseRev());
      const discardedDigest = await contentDigest(editor.getJSON());
      const server = getConnectivityState() === "online" ? await loadBodyFromServer(uid, pageId) : null;
      const body = server?.status === "ok" ? server : await loadPageBody(uid, pageId);
      const cloud = body.content ?? EMPTY_DOC;
      editor.commands.setContent(asContent(cloud), { emitUpdate: false });
      controllerRef.current.reset({ value: cloud, rev: body.rev });
      excerptRef.current = plainTextOf(cloud);
      await clearDraft(uid, pageId, discardedDigest);
      toast.success("Loaded the newer version");
    } catch (error) {
      toast.error(editorMessageOf(error, "Couldn't load the newer version"));
    } finally {
      setRestoring(false);
    }
  };

  const saveMineAsCopy = async () => {
    if (!editor || !controllerRef.current) return;
    setRestoring(true);
    try {
      const local = editor.getJSON();
      const copy = await createPageWithContent(
        uid,
        page?.parentId ?? null,
        conflictCopyTitle(titleRef.current),
        local
      );
      if (copy) await loadNewerVersion();
      else toast.error("Couldn't create the copy");
    } catch (error) {
      toast.error(editorMessageOf(error, "Couldn't create the copy"));
    } finally {
      setRestoring(false);
    }
  };

  const moveBackToFirebase = async () => {
    if (!editor || !controllerRef.current) return;
    setRestoring(true);
    try {
      await controllerRef.current.flush();
      const value = editor.getJSON();
      const saved = await savePageBody(uid, pageId, value, {
        expectedRev: controllerRef.current.rev(),
        store: "inline",
      });
      controllerRef.current.reset({ value, rev: saved.rev });
      chosenStoreRef.current = "keep";
      pageBodyKindRef.current = "inline";
      toast.success("Moved back to Firebase");
    } catch (error) {
      toast.error(editorMessageOf(error, "Couldn't move this page back to Firebase"));
    } finally {
      setRestoring(false);
    }
  };

  const openConflictComparison = async () => {
    const latest = await loadPageBody(uid, pageId).catch(() => null);
    setConflictModal({
      serverContent: latest?.content ?? cloudBodyRef.current ?? EMPTY_DOC,
      serverRev: latest?.rev ?? (loadState.kind === "ready" ? loadState.rev + 1 : 1),
      sideBySide: true,
    });
  };

  const retryOfflineMissing = () => {
    setLoadState({ kind: "loading" });
    void applyLoadedIntoEditor(() => true, { editable: lockHandleRef.current?.acquired ?? true }).catch(
      (error: unknown) =>
        setLoadState({ kind: "error", message: editorMessageOf(error, "Couldn't load this page.") }),
    );
  };

  const retryLoadError = () => {
    setLoadState({ kind: "loading" });
    void loadPageBody(uid, pageId)
      .then((body) => {
        const cloud = body.content ?? EMPTY_DOC;
        editor?.commands.setContent(asContent(cloud), { emitUpdate: false });
        editor?.setEditable(true);
        excerptRef.current = plainTextOf(cloud);
        setLoadState({ kind: "ready", rev: body.rev, store: body.store });
      })
      .catch((error: unknown) =>
        setLoadState({ kind: "error", message: editorMessageOf(error, "Couldn't load this page.") })
      );
  };

  /* eslint-disable react-hooks/refs -- these choices are written by dialog handlers, which re-render this header */
  const storedInDrive =
    chosenStoreRef.current === "drive" ||
    (chosenStoreRef.current !== "keep" && (pageBodyKindRef.current === "drive" || page?.bodyRef?.kind === "drive"));
  /* eslint-enable react-hooks/refs */
  const canMoveBack =
    storedInDrive && ((page?.bodyRef?.bytes ?? 0) === 0 || (page?.bodyRef?.bytes ?? 0) <= LIMITS.firebaseStored);
  const canSave =
    readOnlyReason === null &&
    (status === "dirty" || status === "offline" || status === "error" || status === "device");

  return {
    info,
    loadState,
    status,
    title,
    setTitle,
    titleRef,
    tags,
    tagInput,
    setTagInput,
    askOpen,
    setAskOpen,
    askInfo,
    remember,
    setRemember,
    driveReady,
    restoring,
    readOnlyReason,
    takingOver,
    unreadableDraftWarning,
    setUnreadableDraftWarning,
    conflictModal,
    setConflictModal,
    storedInDrive,
    canMoveBack,
    canSave,
    handleTakeOver,
    commitTitle,
    addTag,
    removeTag,
    saveNow,
    connectDrive,
    chooseDrive,
    chooseKeep,
    chooseLocalOnly,
    openAsk,
    handleAskOpenChange,
    loadNewerVersion,
    saveMineAsCopy,
    moveBackToFirebase,
    openConflictComparison,
    retryOfflineMissing,
    retryLoadError,
    duplicatePage,
  };
}
