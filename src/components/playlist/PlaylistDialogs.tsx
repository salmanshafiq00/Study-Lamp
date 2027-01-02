"use client";

import { ShareDialog } from "@/components/share/ShareDialog";
import { TagCategoryPicker } from "@/components/shared/TagCategoryPicker";
import { VideoThumbnail } from "@/components/video/VideoThumbnail";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDuration } from "@/lib/utils";
import { VIDEO_TITLE_MAX, type VideoMetadata } from "@/lib/video-metadata";
import type { PersonalPlaylist, PersonalPlaylistSortMode, PersonalVideo } from "@/types";

interface PlaylistDialogsProps {
  ownerId: string;
  playlistId: string;
  playlist: PersonalPlaylist | null;
  videos: PersonalVideo[];
  personalPlaylists: PersonalPlaylist[];
  moveVideo: PersonalVideo | null;
  onCloseMoveVideo: () => void;
  moveTarget: string;
  onMoveTargetChange: (value: string) => void;
  movingVideo: boolean;
  onMoveToPlaylist: () => void;
  addDialog: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    newUrl: string;
    onNewUrlChange: (value: string) => void;
    newTitle: string;
    onNewTitleChange: (value: string) => void;
    newThumb: string;
    onNewThumbChange: (value: string) => void;
    newDescription: string;
    onNewDescriptionChange: (value: string) => void;
    newCategoryId: string | null;
    onNewCategoryChange: (value: string | null) => void;
    newTagIds: string[];
    onNewTagsChange: (value: string[]) => void;
    urlStatus: "idle" | "checking" | "valid" | "invalid" | "manual";
    metadataPreview: VideoMetadata | null;
    urlError: string | null;
    saveLoading: boolean;
    onResetForm: () => void;
    onAddVideo: () => void;
  };
  detailsOpen: boolean;
  onDetailsOpenChange: (open: boolean) => void;
  detailTitle: string;
  onDetailTitleChange: (value: string) => void;
  detailDescription: string;
  onDetailDescriptionChange: (value: string) => void;
  detailCategoryId: string | null;
  onDetailCategoryChange: (value: string | null) => void;
  detailTagIds: string[];
  onDetailTagsChange: (value: string[]) => void;
  savingDetails: boolean;
  onSaveDetails: () => void;
  editing: PersonalVideo | null;
  onEditingChange: (video: PersonalVideo | null) => void;
  savingEdit: boolean;
  onSaveEdit: () => void;
  keywordDialogOpen: boolean;
  onKeywordDialogOpenChange: (open: boolean) => void;
  keywordDraft: string;
  onKeywordDraftChange: (value: string) => void;
  sortKeywords: string[];
  sortMode: PersonalPlaylistSortMode;
  onResetSortModeCustom: () => void;
  onApplyKeywordSort: () => void;
  shareOpen: boolean;
  onShareOpenChange: (open: boolean) => void;
}

/** Dialogs and share modal for the personal playlist editor page. */
export function PlaylistDialogs({
  ownerId,
  playlistId,
  playlist,
  videos,
  personalPlaylists,
  moveVideo,
  onCloseMoveVideo,
  moveTarget,
  onMoveTargetChange,
  movingVideo,
  onMoveToPlaylist,
  addDialog,
  detailsOpen,
  onDetailsOpenChange,
  detailTitle,
  onDetailTitleChange,
  detailDescription,
  onDetailDescriptionChange,
  detailCategoryId,
  onDetailCategoryChange,
  detailTagIds,
  onDetailTagsChange,
  savingDetails,
  onSaveDetails,
  editing,
  onEditingChange,
  savingEdit,
  onSaveEdit,
  keywordDialogOpen,
  onKeywordDialogOpenChange,
  keywordDraft,
  onKeywordDraftChange,
  sortKeywords,
  sortMode,
  onResetSortModeCustom,
  onApplyKeywordSort,
  shareOpen,
  onShareOpenChange,
}: PlaylistDialogsProps) {
  return (
    <>
      <Dialog open={!!moveVideo} onOpenChange={(open) => { if (!open) onCloseMoveVideo(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add to Playlist</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Choose where to move “{moveVideo?.title}”.</p>
          <Select value={moveTarget} onValueChange={onMoveTargetChange}>
            <SelectTrigger><SelectValue placeholder="Select a playlist" /></SelectTrigger>
            <SelectContent>
              {personalPlaylists.filter((p) => p.id !== playlistId && !p.isUnsorted).map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={onCloseMoveVideo}>Cancel</Button>
            <Button onClick={onMoveToPlaylist} disabled={!moveTarget} loading={movingVideo} loadingText="Moving…">Move video</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addDialog.open} onOpenChange={(open) => {
        addDialog.onOpenChange(open);
        if (!open) addDialog.onResetForm();
      }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Add Video</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Video URL</Label>
              <Input
                value={addDialog.newUrl}
                onChange={(e) => addDialog.onNewUrlChange(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
              />
              {addDialog.urlStatus === "checking" && <p className="text-xs text-muted-foreground">Checking this video…</p>}
              {addDialog.urlStatus === "valid" && addDialog.metadataPreview && <p className="text-xs text-success">Metadata detected successfully.</p>}
              {addDialog.urlStatus === "manual" && <p className="text-xs text-warning">Metadata unavailable; you can still save manually.</p>}
              {addDialog.urlError && <p className="text-xs text-destructive">{addDialog.urlError}</p>}
            </div>
            <TagCategoryPicker
              suggestFrom={{ title: addDialog.metadataPreview?.title ?? "" }}
              userId={ownerId}
              categoryId={addDialog.newCategoryId}
              tagIds={addDialog.newTagIds}
              onCategoryChange={addDialog.onNewCategoryChange}
              onTagsChange={addDialog.onNewTagsChange}
            />

            {addDialog.metadataPreview && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
                <div className="flex gap-3">
                  {addDialog.metadataPreview.thumbnailUrl && (
                    <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-md bg-secondary">
                      <VideoThumbnail
                        src={addDialog.metadataPreview.thumbnailUrl}
                        alt={addDialog.metadataPreview.title}
                        videoUrl={addDialog.metadataPreview.canonicalUrl}
                        sizes="128px"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium text-foreground">{addDialog.metadataPreview.title}</p>
                    {addDialog.metadataPreview.creator && <p className="text-xs text-muted-foreground">By {addDialog.metadataPreview.creator}</p>}
                    {addDialog.metadataPreview.durationSeconds && (
                      <p className="text-xs text-muted-foreground">Duration: {formatDuration(addDialog.metadataPreview.durationSeconds)}</p>
                    )}
                    {addDialog.metadataPreview.description && (
                      <p className="line-clamp-3 text-xs text-muted-foreground">{addDialog.metadataPreview.description}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input maxLength={VIDEO_TITLE_MAX} value={addDialog.newTitle} onChange={(e) => addDialog.onNewTitleChange(e.target.value)} placeholder="Video title" />
            </div>

            <div className="space-y-1.5">
              <Label>Thumbnail URL</Label>
              <Input value={addDialog.newThumb} onChange={(e) => addDialog.onNewThumbChange(e.target.value)} placeholder="https://..." />
            </div>

            <div className="space-y-1.5">
              <Label>Description (optional)</Label>
              <textarea
                value={addDialog.newDescription}
                onChange={(e) => addDialog.onNewDescriptionChange(e.target.value)}
                placeholder="Optional notes for this video"
                className="min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                addDialog.onResetForm();
                addDialog.onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button onClick={addDialog.onAddVideo} disabled={addDialog.saveLoading || addDialog.urlStatus === "checking" || !addDialog.newUrl.trim()}>
              {addDialog.saveLoading ? "Adding…" : "Add video"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailsOpen} onOpenChange={onDetailsOpenChange}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Playlist Details</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input value={detailTitle} onChange={(e) => onDetailTitleChange(e.target.value)} placeholder="Playlist title" />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <textarea
                value={detailDescription}
                onChange={(e) => onDetailDescriptionChange(e.target.value)}
                className="min-h-[90px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Optional playlist description"
              />
            </div>
            <TagCategoryPicker
              suggestFrom={{ title: detailTitle, description: detailDescription }}
              userId={ownerId}
              categoryId={detailCategoryId}
              tagIds={detailTagIds}
              onCategoryChange={onDetailCategoryChange}
              onTagsChange={onDetailTagsChange}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onDetailsOpenChange(false)}>Cancel</Button>
            <Button onClick={onSaveDetails} loading={savingDetails} loadingText="Saving…">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => !open && onEditingChange(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Video</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input maxLength={VIDEO_TITLE_MAX} value={editing.title} onChange={(e) => onEditingChange({ ...editing, title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Video URL</Label>
                <Input value={editing.videoUrl} onChange={(e) => onEditingChange({ ...editing, videoUrl: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Thumbnail URL</Label>
                <Input value={editing.thumbnailUrl} onChange={(e) => onEditingChange({ ...editing, thumbnailUrl: e.target.value })} />
              </div>
              <TagCategoryPicker
                suggestFrom={{ title: editing.title }}
                userId={ownerId}
                categoryId={editing.categoryId}
                tagIds={editing.tagIds || []}
                onCategoryChange={(value) => onEditingChange({ ...editing, categoryId: value })}
                onTagsChange={(value) => onEditingChange({ ...editing, tagIds: value })}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => onEditingChange(null)}>Cancel</Button>
            <Button onClick={onSaveEdit} loading={savingEdit} loadingText="Saving…">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={keywordDialogOpen}
        onOpenChange={(open) => {
          onKeywordDialogOpenChange(open);
          if (!open && sortKeywords.length === 0 && sortMode === "advanced-keywords") {
            onResetSortModeCustom();
          }
        }}
      >
        <DialogContent>
          <DialogHeader><DialogTitle>Advanced sort — sort by keywords</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Type the words that appear in this playlist&apos;s video titles, in priority order. For titles
              like <em>&quot;Chapter 3 - Unit 2&quot;</em>, enter <strong>Chapter, Unit</strong> — videos are grouped by the
              Chapter number first, then by Unit number as a tiebreaker. Titles with no match are placed
              alphabetically at the end.
            </p>
            <div className="space-y-1.5">
              <Label>Keywords, in priority order (comma-separated)</Label>
              <Input
                value={keywordDraft}
                onChange={(e) => onKeywordDraftChange(e.target.value)}
                placeholder="e.g. Chapter, Unit, Page"
                onKeyDown={(e) => {
                  if (e.key === "Enter") onApplyKeywordSort();
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onKeywordDialogOpenChange(false)}>Cancel</Button>
            <Button onClick={onApplyKeywordSort}>Apply sort</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ShareDialog
        open={shareOpen}
        onOpenChange={onShareOpenChange}
        item={playlist ? { type: "playlist", playlist, videos } : null}
      />
    </>
  );
}
