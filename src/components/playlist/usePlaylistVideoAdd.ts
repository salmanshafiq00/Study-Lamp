"use client";

import * as React from "react";
import type { User } from "firebase/auth";
import { toast } from "sonner";
import { addPersonalVideo, findDuplicatePersonalVideoUrl } from "@/lib/firestore/personalPlaylists";
import { clampVideoTitle, fetchVideoMetadata, type VideoMetadata } from "@/lib/video-metadata";
import {
  detectVideoProvider,
  extractExternalVideoId,
  normalizeVideoUrl,
  validateVideoUrl,
} from "@/lib/video-platforms";

interface UsePlaylistVideoAddArgs {
  user: User | null;
  ownerId: string;
  playlistId: string;
  initialOpen: boolean;
  catchSyncFailure: (error: unknown) => boolean;
  onAdded: () => void;
}

/**
 * Manages the Add Video dialog state, URL validation, metadata + YouTube duration lookup,
 * duplicate checking, and saving a new video into a personal playlist.
 */
export function usePlaylistVideoAdd({
  user,
  ownerId,
  playlistId,
  initialOpen,
  catchSyncFailure,
  onAdded,
}: UsePlaylistVideoAddArgs) {
  const [addOpen, setAddOpen] = React.useState(initialOpen);
  const [newUrl, setNewUrl] = React.useState("");
  const [newTitle, setNewTitle] = React.useState("");
  const [newThumb, setNewThumb] = React.useState("");
  const [newDescription, setNewDescription] = React.useState("");
  const [newCategoryId, setNewCategoryId] = React.useState<string | null>(null);
  const [newTagIds, setNewTagIds] = React.useState<string[]>([]);
  const [urlLookup, setUrlLookup] = React.useState<{
    url: string;
    status: "valid" | "manual";
    preview: VideoMetadata | null;
    error: string | null;
  } | null>(null);
  const [saveLoading, setSaveLoading] = React.useState(false);
  const [saveUrlError, setSaveUrlError] = React.useState<string | null>(null);

  const resetForm = React.useCallback(() => {
    setNewUrl("");
    setNewTitle("");
    setNewThumb("");
    setNewDescription("");
    setNewCategoryId(null);
    setNewTagIds([]);
    setUrlLookup(null);
    setSaveUrlError(null);
    setSaveLoading(false);
  }, []);

  const candidateUrl = newUrl.trim();
  const candidateProvider = candidateUrl ? detectVideoProvider(candidateUrl) : null;
  const candidateValid = Boolean(candidateUrl && candidateProvider && validateVideoUrl(candidateUrl));

  let urlStatus: "idle" | "checking" | "valid" | "invalid" | "manual" = "idle";
  let metadataPreview: VideoMetadata | null = null;
  let lookupError: string | null = null;
  if (candidateUrl) {
    if (!candidateValid) {
      urlStatus = "invalid";
      lookupError = "That URL could not be validated as a supported video link.";
    } else if (urlLookup?.url === candidateUrl) {
      urlStatus = urlLookup.status;
      metadataPreview = urlLookup.preview;
      lookupError = urlLookup.error;
    } else {
      urlStatus = "checking";
    }
  }
  const urlError = saveUrlError ?? lookupError;

  React.useEffect(() => {
    if (!candidateValid) return;
    let isActive = true;
    const candidate = candidateUrl;

    Promise.resolve(user?.getIdToken?.())
      .catch(() => null)
      .then((idToken) => fetchVideoMetadata(candidate, { idToken }))
      .then((meta) => {
        if (!isActive) return;
        if (meta) {
          setUrlLookup({ url: candidate, status: "valid", preview: meta, error: null });
          setNewTitle((current) => current || meta.title);
          setNewThumb((current) => current || (meta.thumbnailUrl || ""));
          setNewDescription((current) => current || (meta.description || ""));

          if (meta.durationSeconds == null && (meta.platform === "youtube" || meta.platform === "youtube-shorts")) {
            const ytId = extractExternalVideoId(candidate);
            if (ytId) {
              user?.getIdToken?.().then((idToken) =>
                fetch(`/api/youtube-duration?ids=${encodeURIComponent(ytId)}`, {
                  headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
                }).then((res) => (res.ok ? res.json() : null))
              ).then((data) => {
                const seconds = data?.durations?.[ytId];
                if (isActive && typeof seconds === "number") {
                  setUrlLookup((current) => (
                    current && current.url === candidate && current.preview
                      ? { ...current, preview: { ...current.preview, durationSeconds: seconds } }
                      : current
                  ));
                }
              }).catch(() => {});
            }
          }
        } else {
          setUrlLookup({
            url: candidate,
            status: "manual",
            preview: null,
            error: "Metadata could not be fetched automatically, but you can still save this URL manually.",
          });
        }
      })
      .catch(() => {
        if (!isActive) return;
        setUrlLookup({
          url: candidate,
          status: "manual",
          preview: null,
          error: "Metadata could not be fetched automatically, but you can still save this URL manually.",
        });
      });

    return () => { isActive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateUrl, candidateValid]);

  async function handleAddVideo() {
    const candidate = newUrl.trim();
    if (!candidate) {
      setSaveUrlError("Paste a video URL first.");
      return;
    }

    if (!validateVideoUrl(candidate)) {
      setSaveUrlError("That URL is not valid for a supported video platform.");
      return;
    }

    const duplicate = await findDuplicatePersonalVideoUrl(ownerId, playlistId, candidate);
    if (duplicate) {
      setSaveUrlError("This video is already in this playlist.");
      return;
    }

    const title = clampVideoTitle(newTitle.trim() || metadataPreview?.title);
    const normalized = normalizeVideoUrl(candidate) ?? {
      canonicalUrl: candidate,
      originalWatchUrl: candidate,
      externalVideoId: extractExternalVideoId(candidate),
      embedUrl: null,
      platform: detectVideoProvider(candidate)?.platform || "generic",
    };
    const resolvedVideoUrl = metadataPreview?.canonicalUrl || normalized.canonicalUrl || candidate;

    setSaveLoading(true);
    try {
      try {
        await addPersonalVideo(ownerId, playlistId, {
          title,
          videoUrl: resolvedVideoUrl,
          youtubeVideoId: normalized.platform === "youtube" || normalized.platform === "youtube-shorts" ? normalized.externalVideoId : null,
          thumbnailUrl: newThumb.trim() || metadataPreview?.thumbnailUrl || "",
          durationSeconds: metadataPreview?.durationSeconds ?? undefined,
          description: newDescription.trim() || metadataPreview?.description || null,
          creator: metadataPreview?.creator || null,
          publishedAt: metadataPreview?.publishedAt || null,
          platform: normalized.platform,
          categoryId: newCategoryId,
          tagIds: newTagIds,
        });
      } catch (error) {
        if (!catchSyncFailure(error)) throw error;
      }
      resetForm();
      setAddOpen(false);
      toast.success("Video added");
      onAdded();
    } catch (error: unknown) {
      const message = error instanceof Error && error.message ? error.message : "Unable to save this video.";
      setSaveUrlError(message);
      toast.error(message);
    } finally {
      setSaveLoading(false);
    }
  }

  return {
    addOpen,
    setAddOpen,
    newUrl,
    setNewUrl,
    newTitle,
    setNewTitle,
    newThumb,
    setNewThumb,
    newDescription,
    setNewDescription,
    newCategoryId,
    setNewCategoryId,
    newTagIds,
    setNewTagIds,
    urlStatus,
    metadataPreview,
    urlError,
    saveLoading,
    setSaveUrlError,
    resetForm,
    handleAddVideo,
  };
}
