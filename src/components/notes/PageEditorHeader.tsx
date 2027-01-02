"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import {
  Archive,
  BookOpen,
  CloudDownload,
  CloudOff,
  Copy,
  CopyPlus,
  Database,
  Download,
  Heart,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  Save,
  Share2,
  Tag,
  X,
} from "lucide-react";
import { SyncDot } from "@/components/pwa/SyncDot";
import { NoteExportMenu } from "./NoteExportMenu";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { AppTooltip } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NotePageMeta } from "@/types";

interface PageEditorHeaderProps {
  uid: string;
  pageId: string;
  page: NotePageMeta | undefined;
  editor: Editor;
  breadcrumb: string;
  title: string;
  onTitleChange: (next: string) => void;
  onTitleCommit: (value: string) => void;
  tags: string[];
  tagInput: string;
  onTagInputChange: (next: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  reading: boolean;
  hasToggledReading: boolean;
  onEnterReading: () => void;
  readOnlyReason: "other-tab" | null;
  ready: boolean;
  canSave: boolean;
  onSaveNow: () => void;
  pinnedOffline: boolean;
  onToggleFavorite: () => void;
  onTogglePinOffline: () => void;
  onDuplicateWithSubpages: () => void;
  onOpenAppearance: () => void;
  onOpenShare: () => void;
  onCopyWholeNote: () => void;
  onOpenExportSheet: () => void;
  onOpenInsertTemplate: () => void;
  onOpenSaveTemplate: () => void;
  storedInDrive: boolean;
  canMoveBack: boolean;
  restoring: boolean;
  onMoveBackToFirebase: () => void;
  onToggleArchive: () => void;
}

/** Edit-mode header bar for PageEditor: breadcrumb, title, tags, export, save, and page actions. */
export function PageEditorHeader({
  pageId,
  page,
  editor,
  breadcrumb,
  title,
  onTitleChange,
  onTitleCommit,
  tags,
  tagInput,
  onTagInputChange,
  onAddTag,
  onRemoveTag,
  focusMode,
  onToggleFocusMode,
  reading,
  hasToggledReading,
  onEnterReading,
  readOnlyReason,
  ready,
  canSave,
  onSaveNow,
  pinnedOffline,
  onToggleFavorite,
  onTogglePinOffline,
  onDuplicateWithSubpages,
  onOpenAppearance,
  onOpenShare,
  onCopyWholeNote,
  onOpenExportSheet,
  onOpenInsertTemplate,
  onOpenSaveTemplate,
  storedInDrive,
  canMoveBack,
  restoring,
  onMoveBackToFirebase,
  onToggleArchive,
}: PageEditorHeaderProps) {
  return (
    <div
      data-state={hasToggledReading ? "open" : undefined}
      className={cn(hasToggledReading && "sl-switch-bar", "border-b border-border print:hidden")}
    >
      <div className={cn("note-column-header py-2", focusMode && "md:pr-44")}>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            {breadcrumb && (
              <AppTooltip label={breadcrumb} align="start" touch>
                <p className="truncate text-xs text-muted-foreground">
                  {breadcrumb}
                </p>
              </AppTooltip>
            )}
            <div className="flex min-w-0 items-center gap-2">
              <input
                value={title}
                disabled={readOnlyReason !== null}
                onChange={(event) => onTitleChange(event.target.value)}
                onBlur={(event) => onTitleCommit(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    (event.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="Untitled"
                aria-label="Page title"
                className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:text-muted-foreground/50"
              />
              <SyncDot kind="note" id={pageId} />
              {tags.length > 0 && (
                <div className="hidden min-w-0 shrink items-center gap-1 overflow-hidden md:flex">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => onRemoveTag(tag)}
                        className="cursor-pointer rounded hover:text-foreground"
                        aria-label={`Remove tag ${tag}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <Popover>
            <AppTooltip label="Tags">
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={tags.length ? `Tags (${tags.length})` : "Tags"}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Tag className="h-4 w-4" aria-hidden />
                  {tags.length > 0 && <span className="text-xs tabular-nums">{tags.length}</span>}
                </button>
              </PopoverTrigger>
            </AppTooltip>
            <PopoverContent align="end" className="w-72 space-y-2 p-3">
              <p className="text-xs font-medium text-muted-foreground">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags yet.</span>}
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => onRemoveTag(tag)}
                      className="cursor-pointer rounded hover:text-foreground"
                      aria-label={`Remove tag ${tag}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={tagInput}
                  onChange={(event) => onTagInputChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === ",") {
                      event.preventDefault();
                      onAddTag();
                    }
                  }}
                  placeholder="Add tag"
                  aria-label="Add tag"
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs outline-none placeholder:text-muted-foreground/60"
                />
                <Button type="button" size="sm" variant="outline" disabled={!tagInput.trim()} onClick={onAddTag}>
                  Add
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <AppTooltip label={focusMode ? "Exit focus mode (Esc)" : "Focus: write without distractions"}>
            <button
              type="button"
              onClick={onToggleFocusMode}
              aria-label={focusMode ? "Exit focus mode (Esc)" : "Focus: write without distractions"}
              aria-pressed={focusMode}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground max-md:hidden"
            >
              {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              <span className="hidden lg:inline">{focusMode ? "Exit focus" : "Focus"}</span>
            </button>
          </AppTooltip>

          <AppTooltip label="Read: no editing (Alt+R)">
            <button
              type="button"
              onClick={onEnterReading}
              disabled={!ready}
              aria-label="Read: no editing (Alt+R)"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 max-md:hidden"
            >
              <BookOpen className="h-4 w-4" />
              <span className="hidden lg:inline">Read</span>
            </button>
          </AppTooltip>

          <NoteExportMenu
            pageId={pageId}
            getTitle={() => title}
            getTags={() => tags}
            getContentJson={() => editor.getJSON()}
            disabled={!ready}
          />

          <AppTooltip label="Save now (Ctrl+S)">
            <button
              type="button"
              onClick={onSaveNow}
              disabled={!canSave}
              aria-label="Save now (Ctrl+S)"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Save className="h-4 w-4" />
              <span className="hidden lg:inline">Save</span>
            </button>
          </AppTooltip>

          <DropdownMenu>
            <AppTooltip label="Page actions">
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md p-1.5 transition-colors hover:bg-secondary"
                  aria-label="Page actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
            </AppTooltip>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Page</DropdownMenuLabel>
              <DropdownMenuItem onSelect={onToggleFavorite}>
                <Heart className={cn("h-4 w-4", page?.isFavorite && "fill-current text-primary dark:text-accent")} />
                {page?.isFavorite ? "Remove from favorites" : "Add to favorites"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onTogglePinOffline}>
                {pinnedOffline ? (
                  <><CloudOff className="h-4 w-4" /> Remove from offline</>
                ) : (
                  <><CloudDownload className="h-4 w-4" /> Make available offline</>
                )}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDuplicateWithSubpages}>
                <CopyPlus className="h-4 w-4" aria-hidden /> Duplicate with subpages
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Look and share</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => { window.setTimeout(onOpenAppearance, 0); }}>
                <Palette className="h-4 w-4" /> Appearance…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { window.setTimeout(onOpenShare, 0); }} disabled={!ready}>
                <Share2 className="h-4 w-4" /> Share…
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!ready} onSelect={onCopyWholeNote}>
                <Copy className="h-4 w-4" /> Copy whole note
              </DropdownMenuItem>
              <DropdownMenuItem
                className="md:hidden"
                disabled={!ready}
                onSelect={() => { window.setTimeout(onOpenExportSheet, 0); }}
              >
                <Download className="h-4 w-4" /> Export &amp; print…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Templates</DropdownMenuLabel>
              {!reading && readOnlyReason === null && editor.isEditable && ready && (
                <DropdownMenuItem onSelect={() => { window.setTimeout(onOpenInsertTemplate, 0); }}>
                  <LayoutTemplate className="h-4 w-4" aria-hidden /> Insert template
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => { window.setTimeout(onOpenSaveTemplate, 0); }}>
                <LayoutTemplate className="h-4 w-4" aria-hidden /> Save as template
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Manage</DropdownMenuLabel>
              {storedInDrive && canMoveBack && (
                <DropdownMenuItem disabled={restoring} onSelect={onMoveBackToFirebase}>
                  <Database className="h-4 w-4" aria-hidden /> Move back to Firebase
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={onToggleArchive}>
                <Archive className="h-4 w-4" />
                {page?.status === "archived" ? "Unarchive" : "Archive"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
