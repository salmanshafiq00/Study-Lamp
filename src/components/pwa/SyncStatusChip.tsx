"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/confirm-provider";
import { useConnectivity } from "@/hooks/useConnectivity";
import { usePendingWrites } from "@/hooks/usePendingWrites";
import { useAuth } from "@/components/auth/AuthProvider";
import { derivePendingState, waitForFirestorePendingWrites } from "@/lib/firestore/offlineWrite";
import {
  flushOutbox,
  listFailed,
  listOutbox,
  removeFailed,
  removeOutbox,
  retryFailed,
  type FailedEntry,
  type OutboxEntry,
} from "@/lib/offline/outbox";
import {
  clearDraftByKey,
  isNoteOpenInTab,
  listDrafts,
  listUnreadableDrafts,
  type DraftAttentionState,
} from "@/lib/notes/drafts";
import { decryptMetaFields, getPage } from "@/lib/notes/data";
import { resolveBlockedDraft, retryPendingDrafts } from "@/lib/notes/draftSync";
import { downloadNoteExport } from "@/lib/notes/exportNote";
import { flushLocalBlobs } from "@/lib/blobClientBrowser";
import { clearAllUnsyncedIds, getUnsyncedIdsSnapshot } from "@/lib/offline/syncIds";

interface DraftInspectorItem {
  draftKey: string;
  pageId: string;
  title: string;
  pageStatus: "active" | "archived" | "trashed" | "gone";
  stashed: boolean;
  openInTab: boolean;
  savedAt: number;
  unreadable: boolean;
  json?: unknown;
  attention?: DraftAttentionState;
}

function describeDraftReason(item: DraftInspectorItem): string {
  if (item.unreadable) {
    return "Could not decrypt this draft on this device. You can discard it once you no longer need it.";
  }
  if (item.attention) {
    return item.attention.message;
  }
  if (item.pageStatus === "trashed") {
    return "Note is in Trash — restore as a new note, export, or discard.";
  }
  if (item.pageStatus === "gone") {
    return "Original note was deleted — restore as a new note, export, or discard.";
  }
  if (item.openInTab) {
    return "Waiting while this note is open in the editor.";
  }
  if (item.stashed) {
    return "Conflicting offline copy queued to save as a separate note.";
  }
  return "Saved on this device, waiting to upload.";
}

export function SyncStatusChip() {
  const { state, isOffline, probe } = useConnectivity();
  const {
    firestorePending,
    firestoreBooleanPending,
    outboxPending,
    draftPending,
    backgroundDraftPending,
    attentionDraftCount,
    failedCount,
  } = usePendingWrites();
  const { user } = useAuth();
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const [failedItems, setFailedItems] = React.useState<FailedEntry[]>([]);
  const [outboxItems, setOutboxItems] = React.useState<OutboxEntry[]>([]);
  const [draftItems, setDraftItems] = React.useState<DraftInspectorItem[]>([]);
  const [unsyncedIds, setUnsyncedIds] = React.useState<string[]>([]);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [syncingAll, setSyncingAll] = React.useState(false);

  const uid = user?.uid ?? null;

  const fetchDetails = React.useCallback(async () => {
    const [failed, outbox, drafts, unreadable] = await Promise.all([
      listFailed(),
      listOutbox(),
      uid ? listDrafts(uid) : Promise.resolve([]),
      uid ? listUnreadableDrafts(uid) : Promise.resolve([]),
    ]);

    const resolveMeta = async (pageId: string) => {
      let title = "Untitled";
      let pageStatus: DraftInspectorItem["pageStatus"] = "gone";
      if (uid) {
        const page = await getPage(uid, pageId).catch(() => null);
        if (page) {
          pageStatus =
            page.status === "trashed"
              ? "trashed"
              : page.status === "archived"
                ? "archived"
                : "active";
          try {
            title = (await decryptMetaFields(uid, pageId, page)).title.trim() || "Untitled";
          } catch {
            title = "Untitled";
          }
        }
      }
      return { title, pageStatus };
    };

    const enrichedDrafts = await Promise.all([
      ...drafts.map(async (draft): Promise<DraftInspectorItem> => {
        const { title, pageStatus } = await resolveMeta(draft.pageId);
        return {
          draftKey: draft.draftKey,
          pageId: draft.pageId,
          title,
          pageStatus,
          stashed: draft.stashed,
          openInTab: uid ? isNoteOpenInTab(uid, draft.pageId) : false,
          savedAt: draft.savedAt,
          unreadable: false,
          json: draft.json,
          attention: draft.attention,
        };
      }),
      ...unreadable.map(async (entry): Promise<DraftInspectorItem> => {
        const { title, pageStatus } = await resolveMeta(entry.pageId);
        return {
          draftKey: entry.draftKey,
          pageId: entry.pageId,
          title,
          pageStatus,
          stashed: entry.stashed,
          openInTab: uid ? isNoteOpenInTab(uid, entry.pageId) : false,
          savedAt: entry.savedAt,
          unreadable: true,
        };
      }),
    ]);

    enrichedDrafts.sort((a, b) => {
      const aAttn = Boolean(a.attention || a.unreadable || a.pageStatus === "trashed" || a.pageStatus === "gone");
      const bAttn = Boolean(b.attention || b.unreadable || b.pageStatus === "trashed" || b.pageStatus === "gone");
      if (aAttn !== bAttn) return aAttn ? -1 : 1;
      return b.savedAt - a.savedAt;
    });

    return {
      failed,
      outbox,
      drafts: enrichedDrafts,
      unsyncedIds: getUnsyncedIdsSnapshot(),
    };
  }, [uid]);

  const loadDetails = React.useCallback(async () => {
    const details = await fetchDetails();
    setFailedItems(details.failed);
    setOutboxItems(details.outbox);
    setDraftItems(details.drafts);
    setUnsyncedIds(details.unsyncedIds);
  }, [fetchDetails]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchDetails().then((details) => {
      if (!active) return;
      setFailedItems(details.failed);
      setOutboxItems(details.outbox);
      setDraftItems(details.drafts);
      setUnsyncedIds(details.unsyncedIds);
    });
    return () => {
      active = false;
    };
  }, [open, failedCount, outboxPending, draftPending, firestorePending, firestoreBooleanPending, fetchDetails]);

  const totalAttention = failedCount + attentionDraftCount;
  const display = derivePendingState(
    {
      firestoreCount: firestorePending,
      firestoreBooleanPending,
      outboxCount: outboxPending,
      draftCount: isOffline ? draftPending : backgroundDraftPending,
      failedCount: totalAttention,
    },
    state,
  );

  // Brief grace period before surfacing normal online background syncing in the global header
  // so quick writes don't flicker while typing; offline and failed states show immediately.
  const [syncingVisible, setSyncingVisible] = React.useState(false);
  React.useEffect(() => {
    if (display.mode !== "syncing") return;
    const timer = window.setTimeout(() => setSyncingVisible(true), 2_000);
    return () => {
      window.clearTimeout(timer);
      setSyncingVisible(false);
    };
  }, [display.mode]);

  // Hide cleanly when idle, or during brief (<2s) online saves, unless inspector dialog is open.
  if ((display.mode === "idle" || (display.mode === "syncing" && !syncingVisible)) && !open) {
    return null;
  }

  const getToken = async () => (user ? user.getIdToken() : null);

  const syncAllNow = async () => {
    setSyncingAll(true);
    try {
      await probe(true);
      await Promise.allSettled([
        flushLocalBlobs(),
        flushOutbox({ getToken, currentUid: uid ?? undefined, force: true }),
        uid ? retryPendingDrafts(uid) : Promise.resolve(),
        waitForFirestorePendingWrites(3_000),
      ]);
      await loadDetails();
    } finally {
      setSyncingAll(false);
    }
  };

  let tone = "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  let icon: React.ReactNode = <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden />;

  if (display.mode === "failed" || totalAttention > 0) {
    tone = "border-destructive/40 bg-destructive/10 text-destructive";
    icon = <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  } else if (display.mode === "syncing") {
    tone = "border-border bg-secondary text-foreground";
    icon = <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />;
  } else if (display.mode === "idle") {
    tone = "border-border bg-secondary text-foreground";
    icon = <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  }

  const hasAnythingPending =
    failedItems.length > 0 ||
    outboxItems.length > 0 ||
    draftItems.length > 0 ||
    firestorePending > 0 ||
    firestoreBooleanPending;

  const pillLabel =
    totalAttention > 0 || display.mode === "failed"
      ? "Needs attention"
      : display.mode === "idle"
        ? "Synced"
        : display.label;
  const pillTitle =
    totalAttention > 0 || display.mode === "failed"
      ? `Needs attention (${totalAttention})`
      : display.mode === "idle"
        ? "All changes synced"
        : display.mode === "offline" && hasAnythingPending
          ? `${display.label} — unsynced changes saved on this device`
          : display.label;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isOffline) void probe(true);
          setOpen(true);
        }}
        title={pillTitle}
        aria-label={pillTitle}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors sm:px-2.5 ${tone}`}
      >
        {icon}
        <span className="hidden sm:inline">{pillLabel}</span>
        {display.mode !== "idle" && display.mode !== "failed" && display.count !== null && display.count > 0 && (
          <span className="inline sm:hidden">{display.count}</span>
        )}
        {(display.mode === "failed" || totalAttention > 0) && (
          <span className="inline sm:hidden">{totalAttention}</span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {totalAttention > 0 || display.mode === "failed"
                ? "Needs attention"
                : display.mode === "idle"
                  ? "All synced"
                  : display.mode === "syncing"
                    ? "Syncing changes"
                    : display.label}
            </DialogTitle>
            <DialogDescription>
              {totalAttention > 0 || display.mode === "failed"
                ? "Some changes could not sync automatically. Review each item below to retry, save a copy, export, or discard."
                : display.mode === "idle"
                  ? "All local changes have reached your account."
                  : display.mode === "syncing"
                    ? "Sending your local changes to your account."
                    : hasAnythingPending
                      ? "Changes are saved on this device and will sync automatically when connected."
                      : "You're offline. Any edits you make will be saved on this device until you reconnect."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-80 space-y-4 overflow-y-auto pr-1">
            {hasAnythingPending && (
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncingAll}
                  onClick={() => void syncAllNow()}
                >
                  {syncingAll ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {isOffline ? "Check connection & sync" : "Sync now"}
                </Button>
              </div>
            )}

            {failedItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-destructive">Failed ({failedItems.length})</p>
                <ul className="space-y-2">
                  {failedItems.map((item) => (
                    <li key={item.id} className="rounded-md border border-border p-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.label}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {item.entry && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === item.id}
                              onClick={async () => {
                                setBusyId(item.id);
                                try {
                                  await retryFailed(item.id, getToken);
                                  await loadDetails();
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                            >
                              <RefreshCw className="mr-1 h-3 w-3" /> Retry
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Discard failed change"
                            disabled={busyId === item.id}
                            onClick={async () => {
                              const ok = await confirm({
                                title: "Discard this unsynced change?",
                                description: `This will permanently remove "${item.label}" from your device queue.`,
                                confirmLabel: "Discard",
                                tone: "danger",
                              });
                              if (!ok) return;
                              setBusyId(item.id);
                              try {
                                await removeFailed(item.id);
                                await loadDetails();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {draftItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Note drafts ({draftItems.length})</p>
                <ul className="space-y-2">
                  {draftItems.map((item) => {
                    const isBlocked = Boolean(
                      item.attention ||
                        item.unreadable ||
                        item.pageStatus === "trashed" ||
                        item.pageStatus === "gone",
                    );
                    const isBusy = busyId === item.draftKey;
                    return (
                      <li
                        key={item.draftKey}
                        className={`rounded-md border p-3 text-sm ${
                          isBlocked ? "border-destructive/40 bg-destructive/5" : "border-border"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="flex min-w-0 items-center gap-1.5 font-medium">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate">{item.title}</span>
                            </p>
                            <span
                              className={`shrink-0 text-[11px] font-medium ${
                                isBlocked ? "text-destructive" : "text-muted-foreground"
                              }`}
                            >
                              {isBlocked ? "Needs attention" : "Saved on this device"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{describeDraftReason(item)}</p>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {!item.unreadable && uid && (
                            <>
                              {item.attention?.reason === "drive-needed" ||
                              item.attention?.reason === "drive-reconnect" ? (
                                <Button type="button" variant="outline" size="sm" asChild>
                                  <Link href="/settings/google#drive" onClick={() => setOpen(false)}>
                                    <ExternalLink className="mr-1 h-3 w-3" /> Google Drive
                                  </Link>
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(item.draftKey);
                                  try {
                                    await resolveBlockedDraft(uid, item.pageId, item.draftKey, {
                                      forceDrive: item.attention?.reason === "drive-needed",
                                    });
                                    await loadDetails();
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                <RefreshCw className="mr-1 h-3 w-3" /> Retry
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(item.draftKey);
                                  try {
                                    const res = await resolveBlockedDraft(uid, item.pageId, item.draftKey, {
                                      asNewNote: true,
                                    });
                                    if (res === "copied") toast.success("Saved as a new note");
                                    await loadDetails();
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                <FilePlus2 className="mr-1 h-3 w-3" /> Save as new note
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => {
                                  try {
                                    const exported = downloadNoteExport("markdown", item.json, {
                                      pageId: item.pageId,
                                      title: item.title,
                                      tags: [],
                                    });
                                    toast.success(`Exported ${exported.filename}`);
                                  } catch {
                                    toast.error("Could not export this draft.");
                                  }
                                }}
                              >
                                <Download className="mr-1 h-3 w-3" /> Export
                              </Button>
                            </>
                          )}
                          {(item.pageStatus === "active" || item.pageStatus === "archived") && (
                            <Button type="button" variant="outline" size="sm" asChild>
                              <Link href={`/notes/${encodeURIComponent(item.pageId)}`} onClick={() => setOpen(false)}>
                                <ExternalLink className="mr-1 h-3 w-3" /> Open
                              </Link>
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            aria-label="Discard note draft"
                            disabled={isBusy}
                            onClick={async () => {
                              const ok = await confirm({
                                title: "Discard local note draft?",
                                description: `This permanently deletes the unsent local edits for "${item.title}" on this device.`,
                                confirmLabel: "Discard",
                                tone: "danger",
                              });
                              if (!ok || !uid) return;
                              setBusyId(item.draftKey);
                              try {
                                await clearDraftByKey(uid, item.pageId, item.draftKey);
                                await loadDetails();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            <Trash2 className="mr-1 h-3 w-3" /> Discard
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {outboxItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Queued updates ({outboxItems.length})</p>
                <ul className="space-y-2">
                  {outboxItems.map((entry) => {
                    const wrongAccount = Boolean(uid && entry.uid !== uid);
                    return (
                      <li key={entry.id} className="rounded-md border border-border p-3 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {entry.label ?? `${entry.method} ${entry.path}`}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {wrongAccount
                                ? "Queued under a different signed-in account."
                                : entry.attempts > 0
                                  ? `Attempt ${entry.attempts} failed — waiting to retry.`
                                  : "Waiting to send."}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {!wrongAccount && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyId === entry.id}
                                onClick={async () => {
                                  setBusyId(entry.id);
                                  try {
                                    await flushOutbox({ getToken, currentUid: uid ?? undefined, force: true });
                                    await loadDetails();
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                              >
                                <RefreshCw className="mr-1 h-3 w-3" /> Retry
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Discard queued update"
                              disabled={busyId === entry.id}
                              onClick={async () => {
                                const label = entry.label ?? `${entry.method} ${entry.path}`;
                                const ok = await confirm({
                                  title: "Discard this queued update?",
                                  description: `This permanently removes "${label}" from the device queue.`,
                                  confirmLabel: "Discard",
                                  tone: "danger",
                                });
                                if (!ok) return;
                                setBusyId(entry.id);
                                try {
                                  await removeOutbox(entry.id);
                                  await loadDetails();
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {(firestorePending > 0 || firestoreBooleanPending) && (
              <div className="rounded-md border border-border p-3 text-sm">
                <p className="font-medium">Cloud database sync</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {firestorePending > 0
                    ? `${firestorePending} write${firestorePending === 1 ? "" : "s"} waiting for Firestore server confirmation.`
                    : "Firestore has local writes waiting for server confirmation."}
                </p>
                {unsyncedIds.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Items marked on device: {unsyncedIds.length}
                  </p>
                )}
              </div>
            )}

            {!hasAnythingPending && (
              <div className="space-y-3 py-4 text-center text-sm text-muted-foreground">
                <p>No pending or failed changes.</p>
                {unsyncedIds.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      clearAllUnsyncedIds(true);
                      void loadDetails();
                    }}
                  >
                    Clear stale device badges ({unsyncedIds.length})
                  </Button>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
