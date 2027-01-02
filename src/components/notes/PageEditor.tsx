"use client";

import * as React from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { toast } from "sonner";
import { AlertTriangle, Minimize2, Paintbrush, WifiOff } from "lucide-react";
import { useNotesStore } from "./notesStore";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { TouchLinkBar } from "./TouchLinkBar";
import { EditorSkeleton } from "./NoteSkeletons";
import { copyWholeNoteToClipboard } from "@/lib/notes/copyNote";
import { SelectionToolbar } from "./SelectionToolbar";
import { EditorToolbar } from "./EditorToolbar";
import { BlockToolbar } from "./BlockToolbar";
import { InsertPlusButton } from "./InsertPlusButton";
import { TableAddHandles } from "./TableAddHandles";
import { TableRowResizeHandle } from "./TableRowResizeHandle";
import { ReadingBar } from "./ReadingBar";
import { OutlineRail } from "./OutlineRail";
import { NoteScrollThumb } from "./NoteScrollThumb";
import { NoteStatusBar } from "./NoteStatusBar";
import { FindReplacePanel } from "./FindReplacePanel";
import { PageEditorHeader } from "./PageEditorHeader";
import { PageEditorBanners, PageEditorModals } from "./PageEditorBannersAndModals";
import {
  EMPTY_DOC,
  editorMessageOf,
  useNoteLoadAndSave,
} from "./useNoteLoadAndSave";
import { useReadingAndOverscroll } from "./useReadingAndOverscroll";
import { useAppChrome } from "@/components/layout/AppChromeContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { createNoteExtensions } from "@/lib/notes/editorExtensions";
import { describeStyle, getPainterStorage } from "@/lib/notes/formatPainter";
import { encodeBody } from "@/lib/notes/crypto";
import { LIMITS, estimateEnvelopeBytes } from "@/lib/notes/pageStorage";
import type { SaveController } from "@/lib/notes/saveController";
import {
  buildApplyTemplateTransaction,
  isNoteDocEmpty,
  resolveAppliedPageTitle,
  type TemplatePlacement,
} from "@/lib/notes/templateApply";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { NotePageMeta } from "@/types";

const asContent = (value: unknown) => value as never;

interface PageEditorProps {
  uid: string;
  pageId: string;
}

export function PageEditor({ uid, pageId }: PageEditorProps) {
  const {
    pages,
    meta,
    setSelectedPageId,
    savePageText,
    createTemplateFromPage,
    toggleFavorite,
    toggleArchive,
    duplicatePage,
    pinnedNoteIds,
    togglePinOffline,
  } = useNotesStore();
  const { prefs } = useGeneralPrefs();
  const { focusMode, setFocusMode, setScrollElement } = useAppChrome();
  const page = pages.find((item) => item.id === pageId);

  const extensions = React.useMemo(() => createNoteExtensions(), []);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const controllerRef = React.useRef<SaveController<unknown> | null>(null);
  const isPhone = useMediaQuery("(max-width: 767.98px)");

  // Reading mode is a view state, never data (D60). Restored after mount so SSR and initial render match.
  const [reading, setReading] = React.useState(false);
  const [templateOpen, setTemplateOpen] = React.useState(false);
  const [insertTemplateOpen, setInsertTemplateOpen] = React.useState(false);
  const [findOpen, setFindOpen] = React.useState(false);
  const [findReplaceExpanded, setFindReplaceExpanded] = React.useState(false);
  const [findFocusTick, setFindFocusTick] = React.useState(0);
  const [findPrefill, setFindPrefill] = React.useState<string | null>(null);
  const [appearanceOpen, setAppearanceOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [exportSheetOpen, setExportSheetOpen] = React.useState(false);
  const [templateName, setTemplateName] = React.useState("");
  const [templateSaving, setTemplateSaving] = React.useState(false);
  const [painterInfo, setPainterInfo] = React.useState<{ armed: boolean; label: string }>({
    armed: false,
    label: "",
  });

  const editor = useEditor({
    extensions,
    content: null,
    editable: false,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => {
      controllerRef.current?.change(current.getJSON());
    },
    editorProps: {
      attributes: {
        class: "note-content focus:outline-none min-h-[400px]",
        spellcheck: "true",
        "aria-label": "Note content",
      },
      handlePaste: (_view, event) => {
        const html = event.clipboardData?.getData("text/html") ?? "";
        // Never accept data: images from the clipboard (M1).
        if (/<img[^>]+src=["']?\s*data:/i.test(html)) {
          toast.error("Images must use an https:// address");
          return true;
        }
        return false;
      },
    },
  });

  const note = useNoteLoadAndSave({
    uid,
    pageId,
    page,
    editor,
    reading,
    controllerRef,
  });

  React.useEffect(() => {
    const element = scrollRef.current;
    setScrollElement(element);
    return () => setScrollElement(null);
  }, [setScrollElement, note.loadState.kind]);

  // The editor is only editable when the page is ready, not reading, and this tab owns the lock.
  React.useEffect(() => {
    if (!editor || note.loadState.kind !== "ready") return;
    const canEdit = !reading && note.readOnlyReason === null;
    editor.setEditable(canEdit);
    if (!canEdit) {
      editor.commands.cancelPainter();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- close insert dialog if page becomes non-editable
      setInsertTemplateOpen(false);
      setFindReplaceExpanded(false);
    }
  }, [editor, reading, note.readOnlyReason, note.loadState.kind]);

  const openFindPanel = React.useCallback(
    (withReplace: boolean) => {
      if (note.loadState.kind !== "ready" || !editor) return;
      const allowReplace = !reading && note.readOnlyReason === null && editor.isEditable;
      const { from, to, empty } = editor.state.selection;
      let prefill: string | null = null;
      if (!empty) {
        const selected = editor.state.doc.textBetween(from, to, " ");
        if (selected.trim().length > 0 && !selected.includes("\n") && selected.length <= 200) {
          prefill = selected;
        }
      }
      setFindPrefill(prefill);
      setFindFocusTick((n) => n + 1);
      setFindReplaceExpanded(allowReplace && withReplace);
      setFindOpen(true);
    },
    [
      note.loadState.kind,
      editor,
      reading,
      note.readOnlyReason,
      setFindPrefill,
      setFindFocusTick,
      setFindReplaceExpanded,
      setFindOpen,
    ],
  );

  const closeFindPanel = React.useCallback(() => {
    setFindOpen(false);
    setFindPrefill(null);
    editor?.commands.clear();
    editor?.commands.focus();
  }, [editor, setFindOpen, setFindPrefill]);

  React.useEffect(() => {
    const onOpenReplace = () => openFindPanel(true);
    window.addEventListener("sl:note-find-replace", onOpenReplace);
    return () => window.removeEventListener("sl:note-find-replace", onOpenReplace);
  }, [openFindPanel]);

  React.useEffect(() => {
    const openInsertTemplate = () => {
      if (reading || note.readOnlyReason !== null || note.loadState.kind !== "ready" || !editor?.isEditable) return;
      setInsertTemplateOpen(true);
    };
    window.addEventListener("sl:open-insert-template", openInsertTemplate);
    return () => window.removeEventListener("sl:open-insert-template", openInsertTemplate);
  }, [reading, note.readOnlyReason, note.loadState.kind, editor]);

  // Keep the format painter status chip and cursor state in sync.
  React.useEffect(() => {
    if (!editor) return;
    const sync = () => {
      const state = getPainterStorage(editor);
      setPainterInfo({
        armed: state.armed && editor.isEditable,
        label: describeStyle(state.snapshot),
      });
    };
    sync();
    editor.on("transaction", sync);
    return () => {
      editor.off("transaction", sync);
    };
  }, [editor]);

  const readingCtrl = useReadingAndOverscroll({
    editor,
    scrollRef,
    controllerRef,
    loadStateKind: note.loadState.kind,
    readOnlyReason: note.readOnlyReason,
    reading,
    setReading,
    focusMode,
    setFocusMode,
    isPhone,
    findOpen,
    openFindPanel,
    closeFindPanel,
  });

  const saveAsTemplate = async () => {
    const name = templateName.trim();
    if (!name) return;
    setTemplateSaving(true);
    try {
      await controllerRef.current?.flush();
      await createTemplateFromPage(uid, pageId, name);
      setTemplateOpen(false);
      setTemplateName("");
      toast.success(`Saved “${name}” as a template`);
    } catch {
      // the store already showed the error
    } finally {
      setTemplateSaving(false);
    }
  };

  const handleApplyTemplate = async ({
    name,
    content,
    placement,
  }: {
    name: string;
    content: unknown;
    placement: TemplatePlacement;
  }): Promise<boolean> => {
    if (!editor || reading || note.readOnlyReason !== null || !editor.isEditable) return false;
    let tr: ReturnType<typeof buildApplyTemplateTransaction>;
    try {
      tr = buildApplyTemplateTransaction(editor.state, content, placement);
    } catch {
      toast.error("This template could not be inserted into the page.");
      return false;
    }
    if (!tr) {
      toast.error("This template is empty.");
      return false;
    }

    const nextJson = tr.doc.toJSON();
    const encoded = await encodeBody(nextJson);
    const storedBytes = estimateEnvelopeBytes(encoded.b.length);
    if (storedBytes > LIMITS.hard) {
      toast.error("This page would exceed the 5 MB limit; split it into smaller pages.");
      return false;
    }

    const wasEmpty = isNoteDocEmpty(editor.state.doc);
    editor.view.dispatch(tr.scrollIntoView());
    editor.commands.focus();

    if (wasEmpty) {
      const nextTitle = resolveAppliedPageTitle(note.titleRef.current, name);
      if (nextTitle !== note.titleRef.current) {
        note.setTitle(nextTitle);
        void savePageText(uid, pageId, { title: nextTitle }).catch(() => {
          note.setTitle(note.info?.title ?? "Untitled");
        });
      }
    }
    toast.success(`Inserted “${name}”`);
    return true;
  };

  if (!editor || note.loadState.kind === "loading") {
    return <EditorSkeleton />;
  }

  if (note.loadState.kind === "offline-missing") {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md text-center">
          <WifiOff className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-lg font-medium">This note is not available offline yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect to the internet to open it, or choose &ldquo;Make available offline&rdquo; from the page menu while connected.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => setSelectedPageId(null)}>
              Back to notes
            </Button>
            <Button onClick={note.retryOfflineMissing}>Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  if (note.loadState.kind === "error") {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md text-center">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-destructive" />
          <p className="text-lg font-medium">Couldn&apos;t open this page</p>
          <p className="mt-1 text-sm text-muted-foreground">{note.loadState.message}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Editing is disabled so nothing can overwrite the saved text.
          </p>
          <Button className="mt-4" onClick={note.retryLoadError}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const ready = note.loadState.kind === "ready";
  const breadcrumb = breadcrumbOf(page, pages, meta);

  const handleCopyWholeNote = async () => {
    try {
      const json = editor?.getJSON();
      if (!json) {
        toast.error("This note isn't available offline yet.");
        return;
      }
      const method = await copyWholeNoteToClipboard(json, {
        pageId,
        title: note.title,
        tags: note.tags,
      });
      toast.success(
        method === "clipboard-item"
          ? "Copied whole note (rich text & Markdown)"
          : "Copied whole note as Markdown",
      );
    } catch {
      toast.error("Could not copy note to clipboard.");
    }
  };

  const findPanelNode = (
    <FindReplacePanel
      editor={editor}
      scrollRef={scrollRef}
      open={findOpen}
      replaceExpanded={findReplaceExpanded}
      onReplaceExpandedChange={setFindReplaceExpanded}
      canReplace={!reading && note.readOnlyReason === null && editor.isEditable}
      focusTick={findFocusTick}
      prefillQuery={findPrefill}
      onClose={closeFindPanel}
    />
  );

  const readingBarMounted = reading || readingCtrl.readingBarRendered;

  return (
    <div
      className="note-surface page-enter-fade relative flex h-full min-w-0 flex-col"
      data-note-bg={prefs.noteBg}
      data-note-width={prefs.noteWidth}
      data-note-font={prefs.noteFont}
      data-reading={reading ? "true" : readingCtrl.hasToggledReading ? "false" : undefined}
      data-painting={!reading && painterInfo.armed ? "true" : undefined}
      style={{ "--note-reading-scale": readingCtrl.fontScale / 100 } as React.CSSProperties}
    >
      {readingBarMounted && (
        <div
          inert={!reading || undefined}
          aria-hidden={!reading || undefined}
          className={cn(
            "absolute inset-x-0 top-[var(--app-header-offset)] z-30 print:hidden",
            !reading && "pointer-events-none",
          )}
        >
          <ReadingBar
            title={note.title}
            progress={readingCtrl.progress}
            fontScale={readingCtrl.fontScale}
            onFontScale={readingCtrl.setFontScale}
            onCopyWholeNote={() => void handleCopyWholeNote()}
            copyDisabled={!ready}
            onExportPrint={() => setExportSheetOpen(true)}
            exportDisabled={!ready}
            findOpen={findOpen}
            onToggleFind={() => {
              if (findOpen) closeFindPanel();
              else openFindPanel(false);
            }}
            state={readingCtrl.hasToggledReading ? (reading ? "open" : "closing") : undefined}
            onExit={() => readingCtrl.applyReading(false)}
          >
            {reading ? findPanelNode : null}
          </ReadingBar>
        </div>
      )}

      {reading && readingCtrl.editChromeClosing && (
        <div
          aria-hidden="true"
          inert
          data-state="closing"
          className="sl-switch-bar pointer-events-none absolute inset-x-0 top-[var(--app-header-offset)] z-25 border-b border-border bg-card/95 backdrop-blur-sm print:hidden"
        >
          <div className="note-column-header py-2">
            <p className="truncate text-lg font-semibold text-foreground">{note.title || "Untitled"}</p>
          </div>
          {note.readOnlyReason === null && (
            <div className="h-10 border-t border-border bg-card/90" />
          )}
        </div>
      )}

      {focusMode && !reading && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="fixed right-3 top-3 z-[80] hidden min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-background/95 px-4 text-sm font-medium shadow-lg backdrop-blur md:inline-flex print:hidden"
        >
          <Minimize2 className="h-4 w-4" />
          Exit focus (Esc)
        </button>
      )}

      {/* Printable title & tags header (only rendered when printing) */}
      <div className="hidden print:block print:mb-4 print:border-b print:border-border print:pb-3">
        {breadcrumb && <p className="text-xs text-muted-foreground">{breadcrumb}</p>}
        <h1 className="mt-1 text-2xl font-bold text-foreground">{note.title || "Untitled"}</h1>
        {note.tags.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">{note.tags.map((t) => `#${t}`).join(" ")}</p>
        )}
      </div>

      {/* Header and formatting toolbar scroll with the note; the toolbar sticks to the top. */}
      <div className="flex min-h-0 flex-1 print:block print:overflow-visible">
        <div className="relative flex min-h-0 min-w-0 flex-1 print:block print:overflow-visible">
          <div
            ref={scrollRef}
            onScroll={readingCtrl.handleScroll}
            onWheel={readingCtrl.onWheelOverscroll}
            onTouchStart={readingCtrl.onTouchStartOverscroll}
            onTouchMove={readingCtrl.onTouchMoveOverscroll}
            onTouchEnd={readingCtrl.onTouchEndOverscroll}
            onTouchCancel={readingCtrl.onTouchEndOverscroll}
            className="note-scroll relative min-w-0 flex-1 overflow-auto overscroll-y-contain [overflow-anchor:none] scroll-pt-14 print:overflow-visible"
          >
            {!reading && (
              <PageEditorHeader
                uid={uid}
                pageId={pageId}
                page={page}
                editor={editor}
                breadcrumb={breadcrumb}
                title={note.title}
                onTitleChange={note.setTitle}
                onTitleCommit={(value) => void note.commitTitle(value)}
                tags={note.tags}
                tagInput={note.tagInput}
                onTagInputChange={note.setTagInput}
                onAddTag={() => void note.addTag()}
                onRemoveTag={(tag) => void note.removeTag(tag)}
                focusMode={focusMode}
                onToggleFocusMode={() => setFocusMode(!focusMode)}
                reading={reading}
                hasToggledReading={readingCtrl.hasToggledReading}
                onEnterReading={() => readingCtrl.applyReading(true)}
                readOnlyReason={note.readOnlyReason}
                ready={ready}
                canSave={note.canSave}
                onSaveNow={note.saveNow}
                pinnedOffline={pinnedNoteIds.has(pageId)}
                onToggleFavorite={() => void toggleFavorite(uid, pageId)}
                onTogglePinOffline={() => void togglePinOffline(uid, pageId)}
                onDuplicateWithSubpages={() => void duplicatePage(uid, pageId, { withSubpages: true })}
                onOpenAppearance={() => setAppearanceOpen(true)}
                onOpenShare={() => setShareOpen(true)}
                onCopyWholeNote={() => void handleCopyWholeNote()}
                onOpenExportSheet={() => setExportSheetOpen(true)}
                onOpenInsertTemplate={() => setInsertTemplateOpen(true)}
                onOpenSaveTemplate={() => {
                  setTemplateName(note.title);
                  setTemplateOpen(true);
                }}
                storedInDrive={note.storedInDrive}
                canMoveBack={note.canMoveBack}
                restoring={note.restoring}
                onMoveBackToFirebase={() => void note.moveBackToFirebase()}
                onToggleArchive={() => void toggleArchive(uid, pageId)}
              />
            )}

            <PageEditorBanners
              readOnlyReason={note.readOnlyReason}
              takingOver={note.takingOver}
              onTakeOver={() => void note.handleTakeOver()}
              unreadableDraftWarning={note.unreadableDraftWarning}
              onDismissUnreadableDraft={() => note.setUnreadableDraftWarning(false)}
              status={note.status}
              restoring={note.restoring}
              onOpenConflictComparison={() => void note.openConflictComparison()}
              onLoadNewerVersion={() => void note.loadNewerVersion()}
              onSaveMineAsCopy={() => void note.saveMineAsCopy()}
              driveReady={note.driveReady}
              onOpenAsk={note.openAsk}
              onConnectDrive={note.connectDrive}
            />

            {!reading && note.readOnlyReason === null ? (
              <EditorToolbar
                editor={editor}
                findOpen={findOpen}
                switchState={readingCtrl.hasToggledReading ? "open" : undefined}
                onToggleFind={() => {
                  if (findOpen) closeFindPanel();
                  else openFindPanel(false);
                }}
              >
                {findPanelNode}
              </EditorToolbar>
            ) : !reading && note.readOnlyReason !== null ? (
              <div className="sticky top-[var(--app-header-offset)] z-20 print:hidden">
                {findPanelNode}
              </div>
            ) : null}

            {!reading && painterInfo.armed && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-center gap-2 border-b border-primary/30 bg-primary/10 px-3 py-1 text-xs text-foreground"
              >
                <Paintbrush className="h-3.5 w-3.5 text-primary" aria-hidden />
                <span>
                  Painting style (<strong>{painterInfo.label}</strong>) · select text to apply · Esc to cancel
                </span>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().cancelPainter().run()}
                  className="cursor-pointer rounded border border-border bg-background px-2 py-0.5 text-xs hover:bg-secondary"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="note-column">
              <EditorContent editor={editor} />
              <div
                aria-hidden
                className="end-of-note-mark"
                style={{
                  "--end-note-stretch": `${readingCtrl.endStretch}px`,
                  "--end-note-ratio": `${Math.min(1, readingCtrl.endStretch / 40)}`,
                  opacity: readingCtrl.endStretch > 0 ? Math.min(1, 0.25 + (readingCtrl.endStretch / 40) * 0.75) : 0,
                } as React.CSSProperties}
              >
                End of note
              </div>
            </div>
          </div>
          <NoteScrollThumb scrollRef={scrollRef} hasToolbar={!reading && note.readOnlyReason === null} />
        </div>
        {reading && (
          <div className="page-enter-fade print:hidden">
            <OutlineRail headings={readingCtrl.outline} onSelect={readingCtrl.scrollToHeading} />
          </div>
        )}
      </div>

      {!reading && note.readOnlyReason === null && <div className="print:hidden"><BlockToolbar editor={editor} /></div>}
      {!reading && note.readOnlyReason === null && <div className="print:hidden"><InsertPlusButton editor={editor} /></div>}
      {!reading && note.readOnlyReason === null && <div className="print:hidden"><TableAddHandles editor={editor} /></div>}
      {!reading && note.readOnlyReason === null && <div className="print:hidden"><TableRowResizeHandle editor={editor} /></div>}
      {!reading && (
        <div className="print:hidden">
          <NoteStatusBar
            editor={editor}
            status={note.status}
            hasAttention={note.unreadableDraftWarning}
            storageInDrive={note.storedInDrive}
            lastEditedAt={page?.updatedAt?.toMillis?.() ?? null}
          />
        </div>
      )}
      {!reading && note.readOnlyReason === null && <div className="print:hidden"><SelectionToolbar editor={editor} /></div>}
      <div className="print:hidden">
        <TouchLinkBar editor={editor} editable={!reading && note.readOnlyReason === null} />
      </div>

      <PageEditorModals
        uid={uid}
        pageId={pageId}
        editor={editor}
        title={note.title}
        tags={note.tags}
        ready={ready}
        askOpen={note.askOpen}
        onAskOpenChange={note.handleAskOpenChange}
        askInfo={note.askInfo}
        driveReady={note.driveReady}
        remember={note.remember}
        onRememberChange={note.setRemember}
        onChooseDrive={note.chooseDrive}
        onChooseKeep={note.chooseKeep}
        onChooseLocalOnly={note.chooseLocalOnly}
        onConnectDrive={note.connectDrive}
        appearanceOpen={appearanceOpen}
        onAppearanceOpenChange={setAppearanceOpen}
        exportSheetOpen={exportSheetOpen}
        onExportSheetOpenChange={setExportSheetOpen}
        shareOpen={shareOpen}
        onShareOpenChange={setShareOpen}
        onBeforePublishShare={async () => {
          await controllerRef.current?.flush();
          return !controllerRef.current?.hasUnsaved();
        }}
        conflictModal={note.conflictModal}
        onCloseConflictModal={() => note.setConflictModal(null)}
        onShowSideBySideConflict={() =>
          note.setConflictModal((prev) => (prev ? { ...prev, sideBySide: true } : prev))
        }
        restoring={note.restoring}
        onLoadNewerVersion={note.loadNewerVersion}
        onSaveMineAsCopy={note.saveMineAsCopy}
        insertTemplateOpen={insertTemplateOpen}
        onInsertTemplateOpenChange={setInsertTemplateOpen}
        onApplyTemplate={handleApplyTemplate}
        templateOpen={templateOpen}
        onTemplateOpenChange={setTemplateOpen}
        templateName={templateName}
        onTemplateNameChange={setTemplateName}
        templateSaving={templateSaving}
        onSaveAsTemplate={() => void saveAsTemplate()}
      />
    </div>
  );
}

function breadcrumbOf(
  page: NotePageMeta | undefined,
  pages: NotePageMeta[],
  meta: ReadonlyMap<string, { title: string; failed?: boolean }>
): string {
  if (!page?.parentId) return "";
  const parts: string[] = [];
  const byId = new Map(pages.map((item) => [item.id, item]));
  let current: string | null = page.parentId;
  for (let guard = 0; current && guard < 8; guard += 1) {
    const info = meta.get(current);
    if (info) parts.unshift(info.failed ? "Encrypted page" : info.title);
    current = byId.get(current)?.parentId ?? null;
  }
  return parts.join(" / ");
}
