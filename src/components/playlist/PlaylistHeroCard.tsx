"use client";

import Link from "next/link";
import { Clock, Download, MoreHorizontal, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { PlaylistCover } from "@/components/playlist/PlaylistCover";
import { SharedBadge } from "@/components/share/SharedBadge";
import { TourChip } from "@/components/tour/TourChip";
import { OfflineGuard } from "@/components/pwa/OfflineGuard";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatWatchTime } from "@/lib/utils";
import type { PersonalPlaylist } from "@/types";

interface PlaylistHeroCardProps {
  playlistId: string;
  playlist: PersonalPlaylist;
  heroPlaylist: Parameters<typeof PlaylistCover>[0]["playlist"];
  playlistShare: Parameters<typeof SharedBadge>[0]["share"];
  videoCount: number;
  watchedCount: number;
  totalDurationSeconds: number;
  completionPercent: number;
  missingDurationCount: number;
  fixingDurations: boolean;
  deletingPlaylist: boolean;
  onAddVideo: () => void;
  onOpenShare: () => void;
  onOpenEditDetails: () => void;
  onDeletePlaylist: () => void;
  onFixMissingDurations: () => void;
}

/** Hero summary card at the top of a personal playlist editor page. */
export function PlaylistHeroCard({
  playlistId,
  playlist,
  heroPlaylist,
  playlistShare,
  videoCount,
  watchedCount,
  totalDurationSeconds,
  completionPercent,
  missingDurationCount,
  fixingDurations,
  deletingPlaylist,
  onAddVideo,
  onOpenShare,
  onOpenEditDetails,
  onDeletePlaylist,
  onFixMissingDurations,
}: PlaylistHeroCardProps) {
  return (
    <div className="sl-content-fade overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="grid sm:grid-cols-[200px_1fr] lg:grid-cols-[300px_1fr]" data-tour="pd-hero">
        <div className="mx-auto w-full max-w-md p-3 pb-0 sm:p-4 sm:pr-0">
          <PlaylistCover playlist={heroPlaylist} showChip={false} priority sizes="(max-width: 640px) 100vw, 300px" />
        </div>

        <div className="min-w-0 space-y-3 p-3 sm:p-4 lg:p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="min-w-0 break-words font-display text-lg font-semibold leading-tight lg:text-xl">{playlist.title}</h2>
              <SharedBadge share={playlistShare} onClick={onOpenShare} />
              <TourChip tourId="playlist-detail" />
            </div>
            {playlist.description && <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">{playlist.description}</p>}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
              <span>{watchedCount} of {videoCount} watched{totalDurationSeconds > 0 ? `, ${formatWatchTime(totalDurationSeconds)} total` : ""}</span>
              <span>{completionPercent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-success" style={{ width: `${completionPercent}%` }} />
            </div>
          </div>

          {/* Phones: one row, with "Add video" taking the free width. */}
          <div className="flex items-center gap-2">
            <Button className="flex-1 sm:flex-none" size="sm" onClick={onAddVideo} data-tour="pd-add-video">
              <Plus className="h-4 w-4" /> Add video
            </Button>
            <OfflineGuard reason="Importing playlists needs an internet connection">
              <Button variant="outline" size="sm" className="min-w-(--control-h)" asChild>
                <Link href={`/playlists/import?target=${playlistId}`} aria-label="Import playlist">
                  <Download className="h-4 w-4" /> <span className="hidden sm:inline">Import</span>
                </Link>
              </Button>
            </OfflineGuard>
            <OfflineGuard reason="Sharing playlists needs an internet connection">
              <Button variant="outline" size="sm" className="min-w-(--control-h)" onClick={onOpenShare} aria-label="Share playlist">
                <Share2 className="h-4 w-4" /> <span className="hidden sm:inline">Share</span>
              </Button>
            </OfflineGuard>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="min-w-(--control-h)" loading={deletingPlaylist} loadingText="Deleting…" aria-label="More playlist actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* Deferred so the menu closes before a dialog takes focus. */}
                <DropdownMenuItem onSelect={() => { setTimeout(onOpenEditDetails, 0); }}>
                  <Pencil className="h-3.5 w-3.5" /> Edit playlist
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setTimeout(onDeletePlaylist, 0); }} className="text-destructive focus:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" /> Delete playlist
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {missingDurationCount > 0 && (
            <OfflineGuard reason="Looking up video durations needs YouTube">
              <Button variant="ghost" size="sm" onClick={onFixMissingDurations} loading={fixingDurations} loadingText="Fixing durations…">
                <Clock className="h-4 w-4" /> {`Fix ${missingDurationCount} missing duration${missingDurationCount === 1 ? "" : "s"}`}
              </Button>
            </OfflineGuard>
          )}
        </div>
      </div>
    </div>
  );
}
