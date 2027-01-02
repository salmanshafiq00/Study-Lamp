"use client";

import { ArrowUpDown, CheckCircle2, ListFilter, MoreHorizontal, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PersonalPlaylistSortMode } from "@/types";

export type PlaylistFilterMode = "all" | "watched" | "unwatched" | "favorites" | "priority";

export const PERSONAL_PLAYLIST_SORT_LABELS: Record<PersonalPlaylistSortMode, string> = {
  custom: "Custom",
  newest: "Newest added",
  oldest: "Oldest added",
  "title-asc": "Title A-Z",
  "title-desc": "Title Z-A",
  "title-natural": "Title (numeric-aware)",
  "advanced-keywords": "Advanced (custom keywords)",
  "watched-first": "Watched first",
  "unwatched-first": "Unwatched first",
  priority: "Priority",
  duration: "Duration",
};

interface PlaylistControlsBarProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  autoPlay: boolean;
  onToggleAutoPlay: (checked: boolean) => void;
  filterMode: PlaylistFilterMode;
  onFilterModeChange: (value: PlaylistFilterMode) => void;
  sortMode: PersonalPlaylistSortMode;
  onSortModeChange: (value: PersonalPlaylistSortMode) => void;
  sortKeywords: string[];
  isSorting: boolean;
  onEditKeywords: () => void;
  onSaveAsCustomOrder: () => void;
  selectedCount: number;
  allVisibleSelected: boolean;
  allSelectedWatched: boolean;
  bulkActionKey: string | null;
  onClearSelection: () => void;
  onSelectAllVisible: () => void;
  onBulkMarkWatched: () => void;
  onBulkDeleteSelected: () => void;
  onBulkToggleFavorite: (value: boolean) => void;
  onBulkWatchLater: (value: boolean) => void;
  onBulkSetPriority: (value: "high" | "medium" | "low" | null) => void;
}

/** Sticky search/filter/sort/autoplay toolbar and multi-select bulk actions bar for a playlist. */
export function PlaylistControlsBar({
  searchQuery,
  onSearchQueryChange,
  autoPlay,
  onToggleAutoPlay,
  filterMode,
  onFilterModeChange,
  sortMode,
  onSortModeChange,
  sortKeywords,
  isSorting,
  onEditKeywords,
  onSaveAsCustomOrder,
  selectedCount,
  allVisibleSelected,
  allSelectedWatched,
  bulkActionKey,
  onClearSelection,
  onSelectAllVisible,
  onBulkMarkWatched,
  onBulkDeleteSelected,
  onBulkToggleFavorite,
  onBulkWatchLater,
  onBulkSetPriority,
}: PlaylistControlsBarProps) {
  return (
    <div className="sticky top-[var(--app-header-offset)] z-10 -mx-3 space-y-2 border-b border-border bg-background px-3 py-2 md:-mx-4 md:px-4">
      <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
        <div className="relative order-1 min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search videos"
            className="w-full pl-9"
            aria-label="Search within playlist"
          />
        </div>

        <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3" data-tour="pd-autoplay">
          <label htmlFor="autoplay-toggle" className="text-xs text-muted-foreground">Autoplay</label>
          <Switch id="autoplay-toggle" checked={autoPlay} onCheckedChange={onToggleAutoPlay} aria-label="Auto-play next video" />
        </div>

        <div className="order-3 grid w-full grid-cols-2 gap-2 lg:order-2 lg:flex lg:w-auto">
          <Select value={filterMode} onValueChange={(value) => onFilterModeChange(value as PlaylistFilterMode)}>
            <SelectTrigger className="min-w-0 justify-start gap-2 lg:w-[170px] [&>svg:last-child]:ml-auto" aria-label="Filter videos">
              <ListFilter className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <SelectValue placeholder="Filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All videos</SelectItem>
              <SelectItem value="watched">Watched</SelectItem>
              <SelectItem value="unwatched">Unwatched</SelectItem>
              <SelectItem value="favorites">Favorites</SelectItem>
              <SelectItem value="priority">Priority</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortMode} onValueChange={(value) => onSortModeChange(value as PersonalPlaylistSortMode)}>
            <SelectTrigger className="min-w-0 justify-start gap-2 lg:w-[190px] [&>svg:last-child]:ml-auto" data-tour="pd-sort" aria-label="Sort videos">
              <ArrowUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PERSONAL_PLAYLIST_SORT_LABELS) as PersonalPlaylistSortMode[]).map((mode) => (
                <SelectItem key={mode} value={mode}>{PERSONAL_PLAYLIST_SORT_LABELS[mode]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {sortMode !== "custom" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border px-3 py-2">
          <p className="text-xs text-muted-foreground">
            {sortMode === "advanced-keywords" && sortKeywords.length > 0 && (
              <>Sorting by <strong>{sortKeywords.join(" → ")}</strong>. </>
            )}
            <span className="hidden sm:inline">Drag-to-reorder is only available in <strong>Custom</strong> sort. Looks right? Save it instead of dragging every video.</span>
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            {sortMode === "advanced-keywords" && (
              <Button size="sm" variant="outline" onClick={onEditKeywords}>
                Edit keywords
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onSaveAsCustomOrder} loading={isSorting} loadingText="Saving order…">
              Save this order as Custom
            </Button>
          </div>
        </div>
      )}

      {selectedCount > 0 && (
        <div className="flex items-center gap-1.5 rounded-md border border-primary/40 bg-card p-1.5">
          <Button variant="ghost" size="icon" onClick={onClearSelection} aria-label="Clear selection" title="Clear selection">
            <X className="h-4 w-4" />
          </Button>
          <span className="whitespace-nowrap text-sm font-medium" aria-live="polite">{selectedCount} selected</span>
          {!allVisibleSelected && (
            <Button variant="ghost" size="sm" className="px-2" onClick={onSelectAllVisible}>
              Select all
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="min-w-9"
              onClick={onBulkMarkWatched}
              disabled={!!bulkActionKey}
              loading={bulkActionKey === "watched"}
              loadingText="Updating…"
              aria-label={allSelectedWatched ? "Mark unwatched" : "Mark watched"}
            >
              <CheckCircle2 className="h-4 w-4" /> <span className="hidden sm:inline">{allSelectedWatched ? "Mark unwatched" : "Mark watched"}</span>
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="min-w-9"
              onClick={onBulkDeleteSelected}
              disabled={!!bulkActionKey}
              loading={bulkActionKey === "delete"}
              loadingText="Deleting…"
              aria-label="Delete selected"
            >
              <Trash2 className="h-4 w-4" /> <span className="hidden sm:inline">Delete</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-w-9"
                  disabled={!!bulkActionKey}
                  loading={!!bulkActionKey && bulkActionKey !== "watched" && bulkActionKey !== "delete"}
                  loadingText="Updating…"
                  aria-label="More actions for selected videos"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onBulkToggleFavorite(true)}>Favorite</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkToggleFavorite(false)}>Unfavorite</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkWatchLater(true)}>Add to Watch Later</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkWatchLater(false)}>Remove from Watch Later</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onBulkSetPriority("high")}>High priority</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkSetPriority("medium")}>Medium priority</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkSetPriority("low")}>Low priority</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBulkSetPriority(null)}>Clear priority</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}
    </div>
  );
}
