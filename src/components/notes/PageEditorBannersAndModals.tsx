"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { Loader2 } from "lucide-react";
import { LargePageDialog } from "./LargePageDialog";
import { NoteAppearanceDialog } from "./NoteAppearanceMenu";
import { NoteExportSheet } from "./NoteExportSheet";
import { NoteShareDialog } from "./NoteShareDialog";
import { TemplatesDialog } from "./TemplatesDialog";
import { plainTextOf } from "@/lib/notes/excerpt";
import { isNoteDocEmpty, type TemplatePlacement } from "@/lib/notes/templateApply";
import type { SaveStatus } from "@/lib/notes/saveController";
import type { AskInfo, ConflictModalState } from "./useNoteLoadAndSave";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface PageEditorBannersProps {
  readOnlyReason: "other-tab" | null;
  takingOver: boolean;
  onTakeOver: () => void;
  unreadableDraftWarning: boolean;
  onDismissUnreadableDraft: () => void;
  status: SaveStatus;
  restoring: boolean;
  onOpenConflictComparison: () => void;
  onLoadNewerVersion: () => void;
  onSaveMineAsCopy: () => void;
  driveReady: "unknown" | "connected" | "needs_reconnect" | "not_connected";
  onOpenAsk: () => void;
  onConnectDrive: () => void;
}

/** Status banners above the note toolbar for multi-tab locks, unreadable drafts, conflicts, and local-only holds. */
export function PageEditorBanners({
  readOnlyReason,
  takingOver,
  onTakeOver,
  unreadableDraftWarning,
  onDismissUnreadableDraft,
  status,
  restoring,
  onOpenConflictComparison,
  onLoadNewerVersion,
  onSaveMineAsCopy,
  driveReady,
  onOpenAsk,
  onConnectDrive,
}: PageEditorBannersProps) {
  return (
    <>
      {readOnlyReason === "other-tab" && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 border-b border-warning/35 bg-warning/10 px-4 py-2 text-xs text-warning"
        >
          <span className="flex-1">
            Editing is open in another tab. This tab is read-only so edits cannot overwrite each other.
          </span>
          <Button size="sm" variant="outline" disabled={takingOver} onClick={onTakeOver}>
            {takingOver ? "Switching…" : "Edit here"}
          </Button>
        </div>
      )}

      {unreadableDraftWarning && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          <span className="flex-1">
            Needs your attention: an earlier encrypted draft on this device could not be read and was set aside so nothing overwrites it.
          </span>
          <Button size="sm" variant="outline" onClick={onDismissUnreadableDraft}>
            Dismiss
          </Button>
        </div>
      )}

      {status === "conflict" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-xs">
          <span className="flex-1 text-destructive">
            This page changed elsewhere. Choose how to keep both versions without losing your edits.
          </span>
          <Button size="sm" variant="outline" disabled={restoring} onClick={onOpenConflictComparison}>
            Open both side by side
          </Button>
          <Button size="sm" variant="outline" disabled={restoring} onClick={onLoadNewerVersion}>
            Use theirs
          </Button>
          <Button size="sm" variant="outline" disabled={restoring} onClick={onSaveMineAsCopy}>
            Keep mine as a copy
          </Button>
        </div>
      )}

      {status === "local-only" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-warning/35 bg-warning/10 px-4 py-2 text-xs text-warning">
          <span className="flex-1">
            {driveReady === "connected"
              ? "Not saved to the cloud yet. Choose where this page should live."
              : "Not saved to the cloud. Connect Google Drive to sync this large page."}
          </span>
          <Button size="sm" variant="outline" onClick={onOpenAsk}>
            Choose where to save
          </Button>
          {driveReady !== "connected" && (
            <Button size="sm" variant="outline" onClick={onConnectDrive}>
              Connect Google Drive
            </Button>
          )}
        </div>
      )}
    </>
  );
}

interface PageEditorModalsProps {
  uid: string;
  pageId: string;
  editor: Editor;
  title: string;
  tags: string[];
  ready: boolean;
  askOpen: boolean;
  onAskOpenChange: (open: boolean) => void;
  askInfo: AskInfo | null;
  driveReady: "unknown" | "connected" | "needs_reconnect" | "not_connected";
  remember: boolean;
  onRememberChange: (next: boolean) => void;
  onChooseDrive: () => void;
  onChooseKeep: () => void;
  onChooseLocalOnly: () => void;
  onConnectDrive: () => void;
  appearanceOpen: boolean;
  onAppearanceOpenChange: (open: boolean) => void;
  exportSheetOpen: boolean;
  onExportSheetOpenChange: (open: boolean) => void;
  shareOpen: boolean;
  onShareOpenChange: (open: boolean) => void;
  onBeforePublishShare: () => Promise<boolean>;
  conflictModal: ConflictModalState | null;
  onCloseConflictModal: () => void;
  onShowSideBySideConflict: () => void;
  restoring: boolean;
  onLoadNewerVersion: () => Promise<void>;
  onSaveMineAsCopy: () => Promise<void>;
  insertTemplateOpen: boolean;
  onInsertTemplateOpenChange: (open: boolean) => void;
  onApplyTemplate: (input: { name: string; content: unknown; placement: TemplatePlacement }) => Promise<boolean>;
  templateOpen: boolean;
  onTemplateOpenChange: (open: boolean) => void;
  templateName: string;
  onTemplateNameChange: (next: string) => void;
  templateSaving: boolean;
  onSaveAsTemplate: () => void;
}

/** Dialogs and sheets owned by PageEditor. */
export function PageEditorModals({
  uid,
  pageId,
  editor,
  title,
  tags,
  ready,
  askOpen,
  onAskOpenChange,
  askInfo,
  driveReady,
  remember,
  onRememberChange,
  onChooseDrive,
  onChooseKeep,
  onChooseLocalOnly,
  onConnectDrive,
  appearanceOpen,
  onAppearanceOpenChange,
  exportSheetOpen,
  onExportSheetOpenChange,
  shareOpen,
  onShareOpenChange,
  onBeforePublishShare,
  conflictModal,
  onCloseConflictModal,
  onShowSideBySideConflict,
  restoring,
  onLoadNewerVersion,
  onSaveMineAsCopy,
  insertTemplateOpen,
  onInsertTemplateOpenChange,
  onApplyTemplate,
  templateOpen,
  onTemplateOpenChange,
  templateName,
  onTemplateNameChange,
  templateSaving,
  onSaveAsTemplate,
}: PageEditorModalsProps) {
  return (
    <>
      <LargePageDialog
        open={askOpen}
        onOpenChange={onAskOpenChange}
        onDrive={onChooseDrive}
        onKeep={onChooseKeep}
        onLocalOnly={onChooseLocalOnly}
        onConnect={onConnectDrive}
        storedBytes={askInfo?.storedBytes ?? 0}
        chars={askInfo?.chars ?? 0}
        fitsInline={askInfo?.fits ?? true}
        driveReady={driveReady}
        remember={remember}
        onRememberChange={onRememberChange}
      />

      <NoteAppearanceDialog open={appearanceOpen} onOpenChange={onAppearanceOpenChange} />
      <NoteExportSheet
        open={exportSheetOpen}
        onOpenChange={onExportSheetOpenChange}
        pageId={pageId}
        getTitle={() => title}
        getTags={() => tags}
        getContentJson={() => editor.getJSON()}
        disabled={!ready}
      />
      <NoteShareDialog
        open={shareOpen}
        onOpenChange={onShareOpenChange}
        uid={uid}
        pageId={pageId}
        title={title}
        onBeforePublish={onBeforePublishShare}
      />

      <Dialog open={Boolean(conflictModal)} onOpenChange={(open) => { if (!open && !restoring) onCloseConflictModal(); }}>
        <DialogContent className={conflictModal?.sideBySide ? "max-w-3xl" : "max-w-md"}>
          <DialogHeader>
            <DialogTitle>This note was edited on another device</DialogTitle>
            <DialogDescription>
              Nothing was overwritten. Keep your edits as a separate copy, switch to the newer cloud version, or compare both side by side.
            </DialogDescription>
          </DialogHeader>
          {conflictModal?.sideBySide && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-border p-3">
                <p className="mb-1 text-xs font-semibold text-foreground">Your version (this device)</p>
                <p className="max-h-56 overflow-y-auto whitespace-pre-wrap text-xs text-muted-foreground">
                  {plainTextOf(editor.getJSON()) || "(empty)"}
                </p>
              </div>
              <div className="rounded-md border border-border p-3">
                <p className="mb-1 text-xs font-semibold text-foreground">Server version (rev {conflictModal.serverRev})</p>
                <p className="max-h-56 overflow-y-auto whitespace-pre-wrap text-xs text-muted-foreground">
                  {plainTextOf(conflictModal.serverContent) || "(empty)"}
                </p>
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            {!conflictModal?.sideBySide && (
              <Button
                type="button"
                variant="outline"
                disabled={restoring}
                onClick={onShowSideBySideConflict}
              >
                Open both side by side
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={restoring}
              onClick={async () => {
                await onLoadNewerVersion();
                onCloseConflictModal();
              }}
            >
              Use theirs
            </Button>
            <Button
              type="button"
              disabled={restoring}
              onClick={async () => {
                await onSaveMineAsCopy();
                onCloseConflictModal();
              }}
            >
              Keep mine as a copy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TemplatesDialog
        uid={uid}
        open={insertTemplateOpen}
        onOpenChange={onInsertTemplateOpenChange}
        mode="apply-to-page"
        pageIsEmpty={isNoteDocEmpty(editor.state.doc)}
        onApplyTemplate={onApplyTemplate}
      />

      <Dialog open={templateOpen} onOpenChange={onTemplateOpenChange}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
            <DialogDescription>
              Creates an encrypted template from this page&apos;s current text. Using it always creates a new page.
            </DialogDescription>
          </DialogHeader>
          <input
            value={templateName}
            onChange={(event) => onTemplateNameChange(event.target.value)}
            placeholder="Template name"
            aria-label="Template name"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => onTemplateOpenChange(false)} disabled={templateSaving}>
              Cancel
            </Button>
            <Button onClick={onSaveAsTemplate} disabled={templateSaving || !templateName.trim()}>
              {templateSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
