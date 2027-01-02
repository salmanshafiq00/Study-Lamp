"use client";

import { Page, PageHeader } from "@/components/layout/PageHeader";
import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useOfflineRouteParams, resolveRouteParam } from "@/hooks/useOfflineRouteParams";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useThumbnailHealing } from "@/hooks/useThumbnailHealing";
import { computePlaylistSummary } from "@/lib/playlistSummary";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { ShareSyncNotice } from "@/components/share/ShareSyncNotice";
import { useMyShares } from "@/components/share/MySharesProvider";
import { SortableList } from "@/components/dnd/SortableList";
import { PlaylistHeroCard } from "@/components/playlist/PlaylistHeroCard";
import { PlaylistControlsBar, type PlaylistFilterMode } from "@/components/playlist/PlaylistControlsBar";
import { PlaylistDialogs } from "@/components/playlist/PlaylistDialogs";
import { usePlaylistVideoAdd } from "@/components/playlist/usePlaylistVideoAdd";
import {
  bulkRemovePersonalVideos, bulkSetPersonalVideosWatched, bulkSetPersonalVideoPriority,
  bulkTogglePersonalVideoFavorite, bulkTogglePersonalVideoWatchLater, bulkSetPersonalVideoDurations, deletePersonalPlaylist,
  getPersonalPlaylist, listPersonalVideos, movePersonalVideo,
  listPersonalPlaylists, movePersonalVideoToPlaylist,
  removePersonalVideo, reorderPersonalVideos, renamePersonalPlaylist, setPersonalPlaylistSortMode,
  setPersonalPlaylistAutoPlay, setPersonalPlaylistSortKeywords, setPersonalVideoPriority, setPersonalVideoWatched,
  syncPersonalPlaylistTotalDuration, togglePersonalVideoFavorite, togglePersonalVideoWatchLater, updatePersonalVideoMeta,
  recomputePlaylistSummary,
} from "@/lib/firestore/personalPlaylists";
import { PlaylistVideoRow } from "@/components/video/PlaylistVideoRow";
import { isShareSyncError, syncShareChecked } from "@/lib/firestore/shares";
import { summarizeShareBadge } from "@/lib/shareSummary";
import { clampVideoTitle } from "@/lib/video-metadata";
import { compareLessonPartPage } from "@/lib/lessonPartPageSort";
import { compareByKeywords, parseKeywordInput } from "@/lib/keywordSort";
import type { PersonalPlaylist, PersonalPlaylistSortMode, PersonalVideo, PriorityLevel } from "@/types";
import { toast } from "sonner";

const naturalTitleCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export default function PersonalPlaylistEditorPage() {
  const params = useParams<{ playlistId: string }>();
  const { mounted, primaryId } = useOfflineRouteParams();
  const playlistId = resolveRouteParam(params?.playlistId, primaryId);
  const { isOnline } = useConnectivity();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const confirm = useConfirm();
  const { getShare, loading: sharesLoading } = useMyShares();
  const ownerId = user?.uid || "";

  const [playlist, setPlaylist] = React.useState<PersonalPlaylist | null>(null);
  const [videos, setVideos] = React.useState<PersonalVideo[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PersonalVideo | null>(null);
  const [detailTitle, setDetailTitle] = React.useState("");
  const [detailDescription, setDetailDescription] = React.useState("");
  const [detailCategoryId, setDetailCategoryId] = React.useState<string | null>(null);
  const [detailTagIds, setDetailTagIds] = React.useState<string[]>([]);
  const [sortMode, setSortMode] = React.useState<PersonalPlaylistSortMode>("custom");
  const [sortKeywords, setSortKeywords] = React.useState<string[]>([]);
  const [keywordDialogOpen, setKeywordDialogOpen] = React.useState(false);
  const [keywordDraft, setKeywordDraft] = React.useState("");
  const [isSorting, setIsSorting] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [syncFailed, setSyncFailed] = React.useState(false);
  const [retryingSync, setRetryingSync] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterMode, setFilterMode] = React.useState<PlaylistFilterMode>("all");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [personalPlaylists, setPersonalPlaylists] = React.useState<PersonalPlaylist[]>([]);
  const [moveVideo, setMoveVideo] = React.useState<PersonalVideo | null>(null);
  const [moveTarget, setMoveTarget] = React.useState("");
  const [movingVideo, setMovingVideo] = React.useState(false);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [savingDetails, setSavingDetails] = React.useState(false);
  const [deletingPlaylist, setDeletingPlaylist] = React.useState(false);
  const [fixingDurations, setFixingDurations] = React.useState(false);
  const [bulkActionKey, setBulkActionKey] = React.useState<string | null>(null);

  const catchSyncFailure = React.useCallback((error: unknown): boolean => {
    if (!isShareSyncError(error)) return false;
    setSyncFailed(true);
    return true;
  }, []);

  async function handleRetrySync() {
    if (!ownerId || !playlistId) return;
    setRetryingSync(true);
    try {
      await syncShareChecked(ownerId, playlistId);
      setSyncFailed(false);
      toast.success("Shared copy updated");
    } catch (error) {
      if (!catchSyncFailure(error)) toast.error("Couldn't update the shared copy. Try again.");
    } finally {
      setRetryingSync(false);
    }
  }

  const fetchPlaylistData = React.useCallback(async (targetOwnerId: string, targetPlaylistId: string) => {
    return Promise.all([
      getPersonalPlaylist(targetOwnerId, targetPlaylistId),
      listPersonalVideos(targetOwnerId, targetPlaylistId),
      listPersonalPlaylists(targetOwnerId),
    ]);
  }, []);

  const load = React.useCallback(async () => {
    if (!mounted) return;
    if (!ownerId || !playlistId) {
      if (ownerId) setLoading(false);
      return;
    }
    setLoading(true);
    const [p, vids, allPlaylists] = await fetchPlaylistData(ownerId, playlistId);
    setPlaylist(p);
    setVideos(vids);
    setPersonalPlaylists(allPlaylists);
    setLoading(false);
  }, [mounted, ownerId, playlistId, fetchPlaylistData]);

  const videoAdd = usePlaylistVideoAdd({
    user,
    ownerId,
    playlistId,
    initialOpen: searchParams.get("add") === "1",
    catchSyncFailure,
    onAdded: () => { void load(); },
  });

  React.useEffect(() => {
    if (!mounted || !ownerId || !playlistId) return;
    let active = true;
    void (async () => {
      const [p, vids, allPlaylists] = await fetchPlaylistData(ownerId, playlistId);
      if (!active) return;
      setPlaylist(p);
      setVideos(vids);
      setPersonalPlaylists(allPlaylists);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [mounted, ownerId, playlistId, fetchPlaylistData]);

  const autoSyncedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (loading || sharesLoading || !playlist || !user || !playlistId) return;
    const key = `${user.uid}:${playlistId}`;
    if (autoSyncedRef.current === key) return;
    autoSyncedRef.current = key;
    void syncShareChecked(user.uid, playlistId).catch((error) => { catchSyncFailure(error); });
  }, [loading, sharesLoading, playlist, user, playlistId, catchSyncFailure]);

  const healable = React.useMemo(
    () => videos.map((v) => ({ id: v.id, playlistId: v.playlistId, videoUrl: v.videoUrl, thumbnailUrl: v.thumbnailUrl, source: "personal" as const })),
    [videos],
  );
  useThumbnailHealing(user, healable, (videoUrl, thumbnailUrl) => {
    setVideos((current) => current.map((v) => (v.videoUrl === videoUrl ? { ...v, thumbnailUrl } : v)));
  }, () => setSyncFailed(true));

  React.useEffect(() => {
    if (loading || !playlist || !user) return;
    let cancelled = false;
    void recomputePlaylistSummary(ownerId, playlist, videos)
      .then((summary) => {
        if (cancelled) return;
        if (summary !== playlist.summary || playlist.summaryStale) {
          setPlaylist((p) => (p ? { ...p, summary, summaryStale: false } : p));
        }
      })
      .catch(() => { /* bookkeeping only — never block the page */ });
    return () => { cancelled = true; };
  }, [loading, playlist, videos, user, ownerId]);

  const [prevPlaylist, setPrevPlaylist] = React.useState(playlist);
  if (prevPlaylist !== playlist) {
    setPrevPlaylist(playlist);
    if (playlist) {
      setDetailTitle(playlist.title);
      setDetailDescription(playlist.description || "");
      setDetailCategoryId(playlist.categoryId || null);
      setDetailTagIds(playlist.tagIds || []);
      setSortMode(playlist.sortMode || "custom");
      setSortKeywords(playlist.sortKeywords || []);
    }
  }

  const sortedVideos = React.useMemo(() => {
    const source = [...videos];
    const customOrder = playlist?.sortOrder ?? [];
    if (sortMode === "custom") {
      const indexMap = new Map(customOrder.map((id, index) => [id, index]));
      const fallback = source.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return fallback.sort((a, b) => {
        const aIndex = indexMap.get(a.id);
        const bIndex = indexMap.get(b.id);
        if (aIndex !== undefined && bIndex !== undefined) return aIndex - bIndex;
        if (aIndex !== undefined) return -1;
        if (bIndex !== undefined) return 1;
        return (a.order ?? 0) - (b.order ?? 0);
      });
    }
    if (sortMode === "newest") return source.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    if (sortMode === "oldest") return source.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
    if (sortMode === "title-asc") return source.sort((a, b) => a.title.localeCompare(b.title));
    if (sortMode === "title-desc") return source.sort((a, b) => b.title.localeCompare(a.title));
    if (sortMode === "watched-first") return source.sort((a, b) => Number(b.status === "completed") - Number(a.status === "completed") || (a.order ?? 0) - (b.order ?? 0));
    if (sortMode === "unwatched-first") return source.sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed") || (a.order ?? 0) - (b.order ?? 0));
    if (sortMode === "priority") return source.sort((a, b) => {
      const priorityRank = { high: 3, medium: 2, low: 1, null: 0 } as const;
      const diff = (priorityRank[(b.priority ?? "null") as keyof typeof priorityRank] ?? 0) - (priorityRank[(a.priority ?? "null") as keyof typeof priorityRank] ?? 0);
      return diff || (a.order ?? 0) - (b.order ?? 0);
    });
    if (sortMode === "title-natural") return source.sort((a, b) => naturalTitleCollator.compare(a.title, b.title));
    if (sortMode === "advanced-keywords") return source.sort((a, b) => compareByKeywords(a.title, b.title, sortKeywords));
    if (sortMode === "duration") return source.sort((a, b) => (b.durationSeconds ?? 0) - (a.durationSeconds ?? 0));
    return source.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [videos, sortMode, sortKeywords, playlist?.sortOrder]);

  const filteredVideos = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return sortedVideos.filter((video) => {
      const matchesQuery = !query || video.title.toLowerCase().includes(query) || video.videoUrl.toLowerCase().includes(query);
      const matchesFilter = (() => {
        if (filterMode === "watched") return video.status === "completed";
        if (filterMode === "unwatched") return video.status !== "completed";
        if (filterMode === "favorites") return !!video.isFavorite;
        if (filterMode === "priority") return !!video.priority;
        return true;
      })();
      return matchesQuery && matchesFilter;
    });
  }, [sortedVideos, searchQuery, filterMode]);

  const watchedCount = videos.filter((video) => video.status === "completed").length;
  const completionPercent = videos.length > 0 ? Math.round((watchedCount / videos.length) * 100) : 0;
  const totalDurationSeconds = React.useMemo(
    () => videos.reduce((sum, v) => sum + (v.durationSeconds || 0), 0),
    [videos]
  );

  React.useEffect(() => {
    if (!playlist || loading) return;
    if ((playlist.totalDurationSeconds || 0) !== totalDurationSeconds) {
      syncPersonalPlaylistTotalDuration(ownerId, playlistId, totalDurationSeconds)
        .then(() => setPlaylist((p) => (p ? { ...p, totalDurationSeconds } : p)))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, totalDurationSeconds]);

  const heroPlaylist = React.useMemo(() => {
    const { lastWatchedAtMs: _ignored, ...rollup } = computePlaylistSummary(videos, playlist?.sortOrder ?? []);
    return {
      title: playlist?.title || "Playlist",
      videoCount: videos.length,
      totalDurationSeconds: playlist?.totalDurationSeconds,
      summary: { ...rollup, lastWatchedAt: null },
    };
  }, [videos, playlist?.sortOrder, playlist?.title, playlist?.totalDurationSeconds]);

  const selectedVideos = videos.filter((video) => selectedIds.includes(video.id));
  const allVisibleSelected = filteredVideos.length > 0 && filteredVideos.every((video) => selectedIds.includes(video.id));
  const allSelectedWatched = selectedVideos.length > 0 && selectedVideos.every((video) => video.status === "completed");
  const missingDurationCount = React.useMemo(
    () => videos.filter((v) => !v.durationSeconds && v.youtubeVideoId).length,
    [videos]
  );

  async function handleReorder(newOrder: PersonalVideo[]) {
    if (sortMode !== "custom") return;
    const visibleIds = new Set(newOrder.map((v) => v.id));
    const positions = videos.reduce<number[]>((acc, v, i) => {
      if (visibleIds.has(v.id)) acc.push(i);
      return acc;
    }, []);
    const merged = [...videos];
    positions.forEach((pos, i) => { merged[pos] = newOrder[i]; });

    setVideos(merged);
    setPlaylist((p) => (p ? { ...p, sortOrder: merged.map((v) => v.id) } : p));
    setIsSorting(true);
    try {
      await reorderPersonalVideos(ownerId, playlistId, merged.map((v) => v.id));
    } catch (error) {
      if (!catchSyncFailure(error)) {
        setIsSorting(false);
        throw error;
      }
    }
    setIsSorting(false);
  }

  const handleMoveVideo = async (videoId: string, direction: "up" | "down") => {
    if (sortMode !== "custom") return;
    const currentIndex = videos.findIndex((video) => video.id === videoId);
    if (currentIndex === -1) return;

    const nextIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (nextIndex < 0 || nextIndex >= videos.length) return;

    const updated = [...videos];
    const [moved] = updated.splice(currentIndex, 1);
    updated.splice(nextIndex, 0, moved);
    setVideos(updated);
    setPlaylist((p) => (p ? { ...p, sortOrder: updated.map((v) => v.id) } : p));
    setIsSorting(true);
    try {
      await movePersonalVideo(ownerId, playlistId, videoId, direction);
    } catch (error) {
      if (!catchSyncFailure(error)) {
        setIsSorting(false);
        throw error;
      }
    }
    setIsSorting(false);
  };

  async function handleFixMissingDurations() {
    const missing = videos.filter((v) => !v.durationSeconds && v.youtubeVideoId);
    if (missing.length === 0) {
      toast.success("Every video already has a duration.");
      return;
    }
    setFixingDurations(true);
    try {
      const idToken = await user?.getIdToken?.();
      const durations: Record<string, number> = {};
      let lastError: string | null = null;
      for (let start = 0; start < missing.length; start += 50) {
        const batch = missing.slice(start, start + 50);
        const ids = batch.map((v) => v.youtubeVideoId as string).join(",");
        const res = await fetch(`/api/youtube-duration?ids=${encodeURIComponent(ids)}`, {
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          lastError = data?.error || `Request failed (${res.status})`;
          continue;
        }
        Object.assign(durations, data?.durations || {});
        if (data?.error) lastError = data.error;
      }

      const byDocId: Record<string, number> = {};
      missing.forEach((v) => {
        if (v.youtubeVideoId && durations[v.youtubeVideoId] !== undefined) byDocId[v.id] = durations[v.youtubeVideoId];
      });

      const fixedCount = Object.keys(byDocId).length;
      if (fixedCount === 0) {
        toast.error(lastError ? `Couldn't fetch durations: ${lastError}` : "Couldn't fetch durations — check that YOUTUBE_API_KEY is configured.");
        return;
      }

      try {
        await bulkSetPersonalVideoDurations(ownerId, playlistId, byDocId);
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      setVideos((current) => current.map((v) => (byDocId[v.id] !== undefined ? { ...v, durationSeconds: byDocId[v.id] } : v)));
      const skipped = missing.length - fixedCount;
      toast.success(`Fixed duration for ${fixedCount} of ${missing.length} video${missing.length === 1 ? "" : "s"}.${skipped > 0 && lastError ? ` ${skipped} skipped: ${lastError}` : ""}`);
    } finally {
      setFixingDurations(false);
    }
  }

  async function handleSaveEdit() {
    if (!editing) return;
    setSavingEdit(true);
    try {
      try {
        await updatePersonalVideoMeta(ownerId, playlistId, editing.id, {
          title: clampVideoTitle(editing.title), videoUrl: editing.videoUrl, thumbnailUrl: editing.thumbnailUrl,
          categoryId: editing.categoryId || null, tagIds: editing.tagIds || [],
        });
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      setEditing(null);
      toast.success("Video updated");
      void load();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSortModeChange(nextMode: PersonalPlaylistSortMode) {
    if (!playlist) return;

    if (nextMode === "advanced-keywords") {
      if (sortKeywords.length > 0) {
        setSortMode(nextMode);
        try {
          await setPersonalPlaylistSortMode(ownerId, playlistId, nextMode);
        } catch (error) {
          if (!catchSyncFailure(error)) throw error;
        }
        setVideos((current) => [...current].sort((a, b) => compareByKeywords(a.title, b.title, sortKeywords)));
        return;
      }
      setKeywordDraft("");
      setKeywordDialogOpen(true);
      return;
    }

    setSortMode(nextMode);
    try {
      await setPersonalPlaylistSortMode(ownerId, playlistId, nextMode);
    } catch (error) {
      if (!catchSyncFailure(error)) throw error;
    }
    if (nextMode === "custom") {
      const ordered = [...videos].sort((a, b) => {
        const order = playlist.sortOrder ?? [];
        const aIndex = order.indexOf(a.id);
        const bIndex = order.indexOf(b.id);
        if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
        if (aIndex !== -1) return -1;
        if (bIndex !== -1) return 1;
        return (a.order ?? 0) - (b.order ?? 0);
      });
      setVideos(ordered);
      return;
    }

    const sorted = [...videos].sort((a, b) => {
      if (nextMode === "newest") return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      if (nextMode === "oldest") return (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0);
      if (nextMode === "title-asc") return a.title.localeCompare(b.title);
      if (nextMode === "title-desc") return b.title.localeCompare(a.title);
      if (nextMode === "watched-first") return Number(b.status === "completed") - Number(a.status === "completed") || (a.order ?? 0) - (b.order ?? 0);
      if (nextMode === "unwatched-first") return Number(a.status === "completed") - Number(b.status === "completed") || (a.order ?? 0) - (b.order ?? 0);
      if (nextMode === "priority") {
        const priorityRank = { high: 3, medium: 2, low: 1, null: 0 } as const;
        return ((priorityRank[(b.priority ?? "null") as keyof typeof priorityRank] ?? 0) - (priorityRank[(a.priority ?? "null") as keyof typeof priorityRank] ?? 0)) || (a.order ?? 0) - (b.order ?? 0);
      }
      if (nextMode === "duration") return (b.durationSeconds ?? 0) - (a.durationSeconds ?? 0);
      if (nextMode === "title-natural") return naturalTitleCollator.compare(a.title, b.title);
      if (nextMode === "lesson-part-page") return compareLessonPartPage(a.title, b.title);
      return (a.order ?? 0) - (b.order ?? 0);
    });
    setVideos(sorted);
  }

  async function handleApplyKeywordSort() {
    if (!playlist) return;
    const keywords = parseKeywordInput(keywordDraft);
    if (keywords.length === 0) {
      toast.error("Enter at least one keyword to sort by");
      return;
    }
    setSortKeywords(keywords);
    setSortMode("advanced-keywords");
    setKeywordDialogOpen(false);
    try {
      await setPersonalPlaylistSortKeywords(ownerId, playlistId, keywords);
    } catch (error) {
      if (!catchSyncFailure(error)) throw error;
    }
    setVideos((current) => [...current].sort((a, b) => compareByKeywords(a.title, b.title, keywords)));
    toast.success(`Sorted by ${keywords.join(" → ")}`);
  }

  async function handleSaveAsCustomOrder() {
    if (!playlist || sortMode === "custom") return;
    const ids = videos.map((v) => v.id);
    setIsSorting(true);
    try {
      try {
        await reorderPersonalVideos(ownerId, playlistId, ids);
        await setPersonalPlaylistSortMode(ownerId, playlistId, "custom");
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      setPlaylist((p) => (p ? { ...p, sortOrder: ids, sortMode: "custom" } : p));
      setSortMode("custom");
      toast.success("Saved this order as the playlist's Custom order");
    } finally {
      setIsSorting(false);
    }
  }

  async function handleRowToggleFavorite(v: PersonalVideo) {
    const next = !v.isFavorite;
    setVideos((current) => current.map((video) => (video.id === v.id ? { ...video, isFavorite: next } : video)));
    await togglePersonalVideoFavorite(ownerId, playlistId, v.id, next);
  }

  async function handleRowToggleWatchLater(v: PersonalVideo) {
    const next = !v.isWatchLater;
    setVideos((current) => current.map((video) => (video.id === v.id ? { ...video, isWatchLater: next } : video)));
    await togglePersonalVideoWatchLater(ownerId, playlistId, v.id, next);
  }

  async function handleRowSetPriority(v: PersonalVideo, priority: PriorityLevel) {
    setVideos((current) => current.map((video) => (video.id === v.id ? { ...video, priority } : video)));
    await setPersonalVideoPriority(ownerId, playlistId, v.id, priority);
  }

  async function handleRowToggleWatched(v: PersonalVideo) {
    const next = v.status !== "completed";
    setVideos((current) => current.map((video) => (
      video.id === v.id ? { ...video, status: next ? "completed" : "not_started", watchedPercentage: next ? 100 : 0 } : video
    )));
    await setPersonalVideoWatched(ownerId, playlistId, v.id, next);
  }

  async function handleToggleAutoPlay(checked: boolean) {
    setPlaylist((p) => (p ? { ...p, autoPlay: checked } : p));
    await setPersonalPlaylistAutoPlay(ownerId, playlistId, checked);
    toast.success(checked ? "Autoplay turned on for this playlist" : "Autoplay turned off");
  }

  async function handleSavePlaylistDetails() {
    if (!playlist) return;
    setSavingDetails(true);
    try {
      try {
        await renamePersonalPlaylist(
          ownerId,
          playlistId,
          detailTitle.trim() || "Untitled playlist",
          detailDescription.trim(),
          detailCategoryId,
          detailTagIds,
        );
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      setDetailsOpen(false);
      toast.success("Playlist updated");
      void load();
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleRemove(v: PersonalVideo) {
    if (!(await confirm({
      title: "Remove video?",
      description: `Remove "${v.title}" from this playlist?`,
      confirmLabel: "Remove",
      tone: "danger",
    }))) return;
    try {
      await removePersonalVideo(ownerId, playlistId, v.id);
    } catch (error) {
      if (!catchSyncFailure(error)) throw error;
    }
    toast.success("Video removed");
    void load();
  }

  async function handleMoveToPlaylist() {
    if (!moveVideo || !moveTarget) return;
    setMovingVideo(true);
    try {
      let moved = true;
      try {
        moved = await movePersonalVideoToPlaylist(ownerId, playlistId, moveTarget, moveVideo.id);
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      if (!moved) {
        toast.error("That video is already in the selected playlist, or could not be moved.");
        return;
      }
      setMoveVideo(null); setMoveTarget("");
      toast.success("Video added to playlist");
      void load();
    } finally {
      setMovingVideo(false);
    }
  }

  async function handleDeletePlaylist() {
    if (!(await confirm({
      title: "Delete playlist?",
      description: `Delete "${playlist?.title}" and all its videos? This can't be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    }))) return;
    setDeletingPlaylist(true);
    try {
      await deletePersonalPlaylist(ownerId, playlistId);
      toast.success("Playlist deleted");
      window.location.href = "/playlists";
    } catch (error) {
      setDeletingPlaylist(false);
      throw error;
    }
  }

  // Deep links from the Playlists page card menu: ?edit=1 opens the details dialog, ?share=1 the share dialog.
  const [modalDeepLinkDone, setModalDeepLinkDone] = React.useState(false);
  const wantsEdit = searchParams.get("edit") === "1";
  const wantsShare = searchParams.get("share") === "1";
  if (!loading && playlist && !modalDeepLinkDone && (wantsEdit || wantsShare)) {
    setModalDeepLinkDone(true);
    if (wantsEdit) setDetailsOpen(true);
    if (wantsShare) setShareOpen(true);
  }
  React.useEffect(() => {
    if (loading || !playlist) return;
    if (!wantsEdit && !wantsShare) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("edit");
    url.searchParams.delete("share");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [loading, playlist, wantsEdit, wantsShare]);

  const backHref = "/playlists";

  const handleBulkDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!(await confirm({
      title: "Remove selected videos?",
      description: `Remove ${selectedIds.length} selected video${selectedIds.length > 1 ? "s" : ""} from this playlist?`,
      confirmLabel: "Remove",
      tone: "danger",
    }))) return;
    setBulkActionKey("delete");
    try {
      try {
        await bulkRemovePersonalVideos(ownerId, playlistId, selectedIds);
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      setSelectedIds([]);
      await load();
    } finally {
      setBulkActionKey(null);
    }
  };

  const handleBulkMarkWatched = async () => {
    if (selectedVideos.length === 0) return;
    setBulkActionKey("watched");
    try {
      const nextValue = allSelectedWatched ? false : true;
      await bulkSetPersonalVideosWatched(ownerId, playlistId, selectedIds, nextValue);
      setSelectedIds([]);
      await load();
    } finally {
      setBulkActionKey(null);
    }
  };

  const handleBulkToggleFavorite = async (value: boolean) => {
    if (selectedIds.length === 0) return;
    setBulkActionKey(value ? "favorite" : "unfavorite");
    try {
      await bulkTogglePersonalVideoFavorite(ownerId, playlistId, selectedIds, value);
      setSelectedIds([]);
      await load();
    } finally {
      setBulkActionKey(null);
    }
  };

  const handleBulkWatchLater = async (value: boolean) => {
    if (selectedIds.length === 0) return;
    setBulkActionKey(value ? "watch-later-add" : "watch-later-remove");
    try {
      await bulkTogglePersonalVideoWatchLater(ownerId, playlistId, selectedIds, value);
      setSelectedIds([]);
      await load();
    } finally {
      setBulkActionKey(null);
    }
  };

  const handleBulkSetPriority = async (value: "high" | "medium" | "low" | null) => {
    if (selectedIds.length === 0) return;
    setBulkActionKey(`priority-${value ?? "clear"}`);
    try {
      await bulkSetPersonalVideoPriority(ownerId, playlistId, selectedIds, value);
      setSelectedIds([]);
      await load();
    } finally {
      setBulkActionKey(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const playlistShare = getShare("playlist", playlistId);
  const playlistIsShared = summarizeShareBadge(playlistShare).shared;

  return (
    <>
      <Page width="content">
        <PageHeader
          title="Playlist"
          back={{ href: backHref, label: "Back to Playlists" }}
        />
        {syncFailed && <ShareSyncNotice onRetry={handleRetrySync} retrying={retryingSync} className="mb-3" />}

        {!mounted || loading ? (
          <Skeleton className="h-28 w-full rounded-lg" />
        ) : !playlist ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center">
            <p className="font-display text-lg font-medium">
              {isOnline ? "Playlist not found." : "This playlist is not available offline yet"}
            </p>
            {!isOnline && (
              <p className="mt-1 text-sm text-muted-foreground">
                Open this playlist while connected to save it on this device.
              </p>
            )}
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link href={backHref}>Back to Playlists</Link>
            </Button>
          </div>
        ) : (
          <PlaylistHeroCard
            playlistId={playlistId}
            playlist={playlist}
            heroPlaylist={heroPlaylist}
            playlistShare={playlistShare}
            videoCount={videos.length}
            watchedCount={watchedCount}
            totalDurationSeconds={totalDurationSeconds}
            completionPercent={completionPercent}
            missingDurationCount={missingDurationCount}
            fixingDurations={fixingDurations}
            deletingPlaylist={deletingPlaylist}
            onAddVideo={() => videoAdd.setAddOpen(true)}
            onOpenShare={() => setShareOpen(true)}
            onOpenEditDetails={() => setDetailsOpen(true)}
            onDeletePlaylist={() => { void handleDeletePlaylist(); }}
            onFixMissingDurations={() => { void handleFixMissingDurations(); }}
          />
        )}

        {!loading && (
          <PlaylistControlsBar
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            autoPlay={!!playlist?.autoPlay}
            onToggleAutoPlay={(checked) => { void handleToggleAutoPlay(checked); }}
            filterMode={filterMode}
            onFilterModeChange={setFilterMode}
            sortMode={sortMode}
            onSortModeChange={(value) => { void handleSortModeChange(value); }}
            sortKeywords={sortKeywords}
            isSorting={isSorting}
            onEditKeywords={() => {
              setKeywordDraft(sortKeywords.join(", "));
              setKeywordDialogOpen(true);
            }}
            onSaveAsCustomOrder={() => { void handleSaveAsCustomOrder(); }}
            selectedCount={selectedIds.length}
            allVisibleSelected={allVisibleSelected}
            allSelectedWatched={allSelectedWatched}
            bulkActionKey={bulkActionKey}
            onClearSelection={() => setSelectedIds([])}
            onSelectAllVisible={() => setSelectedIds((current) => [...new Set([...current, ...filteredVideos.map((v) => v.id)])])}
            onBulkMarkWatched={() => { void handleBulkMarkWatched(); }}
            onBulkDeleteSelected={() => { void handleBulkDeleteSelected(); }}
            onBulkToggleFavorite={(value) => { void handleBulkToggleFavorite(value); }}
            onBulkWatchLater={(value) => { void handleBulkWatchLater(value); }}
            onBulkSetPriority={(value) => { void handleBulkSetPriority(value); }}
          />
        )}

        {loading ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>
        ) : filteredVideos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-12 text-center text-sm text-muted-foreground">No matching videos in this playlist.</p>
        ) : (
          <SortableList
            items={filteredVideos}
            getId={(v) => v.id}
            onReorder={(newOrder) => {
              setSelectedIds([]);
              handleReorder(newOrder);
            }}
            className="sl-content-fade space-y-1.5"
            renderItem={(v, dragHandleProps, index) => (
              <PlaylistVideoRow
                tourAnchor={index === 0 ? "pd-first-row" : undefined}
                video={v}
                watchHref={`/playlists/${playlistId}/${v.id}`}
                inSharedPlaylist={playlistIsShared}
                onOpenPlaylistShare={() => setShareOpen(true)}
                selected={selectedIds.includes(v.id)}
                selectionMode={selectedIds.length > 0}
                onToggleSelect={() => toggleSelect(v.id)}
                dragHandleProps={dragHandleProps}
                canDrag={sortMode === "custom"}
                isSorting={isSorting}
                canMoveUp={sortMode === "custom" && index > 0}
                canMoveDown={sortMode === "custom" && index < filteredVideos.length - 1}
                onMoveUp={() => handleMoveVideo(v.id, "up")}
                onMoveDown={() => handleMoveVideo(v.id, "down")}
                onEdit={() => setEditing(v)}
                onRemove={() => handleRemove(v)}
                onToggleFavorite={() => handleRowToggleFavorite(v)}
                onToggleWatchLater={() => handleRowToggleWatchLater(v)}
                onSetPriority={(p) => handleRowSetPriority(v, p)}
                onToggleWatched={() => handleRowToggleWatched(v)}
                onAddToPlaylist={playlist?.isUnsorted ? () => setMoveVideo(v) : undefined}
              />
            )}
          />
        )}
      </Page>

      <PlaylistDialogs
        ownerId={ownerId}
        playlistId={playlistId}
        playlist={playlist}
        videos={videos}
        personalPlaylists={personalPlaylists}
        moveVideo={moveVideo}
        onCloseMoveVideo={() => { setMoveVideo(null); setMoveTarget(""); }}
        moveTarget={moveTarget}
        onMoveTargetChange={setMoveTarget}
        movingVideo={movingVideo}
        onMoveToPlaylist={() => { void handleMoveToPlaylist(); }}
        addDialog={{
          open: videoAdd.addOpen,
          onOpenChange: videoAdd.setAddOpen,
          newUrl: videoAdd.newUrl,
          onNewUrlChange: (value) => { videoAdd.setNewUrl(value); videoAdd.setSaveUrlError(null); },
          newTitle: videoAdd.newTitle,
          onNewTitleChange: videoAdd.setNewTitle,
          newThumb: videoAdd.newThumb,
          onNewThumbChange: videoAdd.setNewThumb,
          newDescription: videoAdd.newDescription,
          onNewDescriptionChange: videoAdd.setNewDescription,
          newCategoryId: videoAdd.newCategoryId,
          onNewCategoryChange: videoAdd.setNewCategoryId,
          newTagIds: videoAdd.newTagIds,
          onNewTagsChange: videoAdd.setNewTagIds,
          urlStatus: videoAdd.urlStatus,
          metadataPreview: videoAdd.metadataPreview,
          urlError: videoAdd.urlError,
          saveLoading: videoAdd.saveLoading,
          onResetForm: videoAdd.resetForm,
          onAddVideo: () => { void videoAdd.handleAddVideo(); },
        }}
        detailsOpen={detailsOpen}
        onDetailsOpenChange={setDetailsOpen}
        detailTitle={detailTitle}
        onDetailTitleChange={setDetailTitle}
        detailDescription={detailDescription}
        onDetailDescriptionChange={setDetailDescription}
        detailCategoryId={detailCategoryId}
        onDetailCategoryChange={setDetailCategoryId}
        detailTagIds={detailTagIds}
        onDetailTagsChange={setDetailTagIds}
        savingDetails={savingDetails}
        onSaveDetails={() => { void handleSavePlaylistDetails(); }}
        editing={editing}
        onEditingChange={setEditing}
        savingEdit={savingEdit}
        onSaveEdit={() => { void handleSaveEdit(); }}
        keywordDialogOpen={keywordDialogOpen}
        onKeywordDialogOpenChange={setKeywordDialogOpen}
        keywordDraft={keywordDraft}
        onKeywordDraftChange={setKeywordDraft}
        sortKeywords={sortKeywords}
        sortMode={sortMode}
        onResetSortModeCustom={() => setSortMode("custom")}
        onApplyKeywordSort={() => { void handleApplyKeywordSort(); }}
        shareOpen={shareOpen}
        onShareOpenChange={setShareOpen}
      />
    </>
  );
}
