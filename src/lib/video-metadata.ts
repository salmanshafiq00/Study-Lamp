import {
  detectVideoProvider,
  extractExternalVideoId,
  generateCanonicalUrl,
  validateVideoUrl,
} from "@/lib/video-platforms";
import type { VideoPlatform } from "@/types";

/** Matches `optionalString(data, 'title', 500)` in `firestore.rules`. */
export const VIDEO_TITLE_MAX = 500;

function sliceCodePoints(text: string, maxUnits: number): string {
  if (text.length <= maxUnits) return text;
  let out = "";
  for (const ch of text) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  return out;
}

/**
 * Clamps a video title to `VIDEO_TITLE_MAX` UTF-16 code units so social posts
 * whose caption doubles as a page title never trip Firestore's 500-char rule.
 * Preserves a trailing `" | Author"` suffix when shortening.
 */
export function clampVideoTitle(rawTitle: string | null | undefined, fallback = "Untitled video"): string {
  const trimmed = (rawTitle ?? "").trim();
  if (!trimmed) return fallback;
  if (trimmed.length <= VIDEO_TITLE_MAX) return trimmed;

  const normalized = trimmed.replace(/\s+/g, " ");
  if (normalized.length <= VIDEO_TITLE_MAX) return normalized;

  const sep = normalized.lastIndexOf(" | ");
  if (sep > 0) {
    const suffix = normalized.slice(sep);
    if (suffix.length <= 120) {
      const budget = VIDEO_TITLE_MAX - suffix.length - 1;
      if (budget >= 40) {
        return `${sliceCodePoints(normalized, budget).trimEnd()}…${suffix}`;
      }
    }
  }
  return `${sliceCodePoints(normalized, VIDEO_TITLE_MAX - 1).trimEnd()}…`;
}

export interface VideoMetadata {
  title: string;
  description: string | null;
  creator: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: string | null;
  platform: VideoPlatform;
  canonicalUrl: string;
  originalWatchUrl: string;
}

interface OEmbedResponse {
  title?: string;
  author_name?: string;
  author_url?: string;
  thumbnail_url?: string;
  description?: string;
  duration?: number;
  upload_date?: string;
  provider_name?: string;
}

const youTubeOEmbedUrl = (url: string) => `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
const vimeoOEmbedUrl = (url: string) => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;

async function fetchOEmbed(url: string, endpoint: string): Promise<OEmbedResponse | null> {
  try {
    const res = await fetch(endpoint, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as OEmbedResponse;
    if (!data || typeof data !== "object") return null;
    return data;
  } catch {
    return null;
  }
}

export interface FetchVideoMetadataOptions {
  /** Required for the Facebook branch — its Graph API call runs behind an
   *  authenticated server route (see /api/facebook-video), the same way
   *  the YouTube duration backfill is authenticated. Omit for YouTube/Vimeo,
   *  which use fully public oEmbed endpoints and need no token. */
  idToken?: string | null;
}

export async function fetchVideoMetadata(rawUrl: string, options: FetchVideoMetadataOptions = {}): Promise<VideoMetadata | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed || !validateVideoUrl(trimmed)) return null;

  const provider = detectVideoProvider(trimmed);
  if (!provider) return null;

  const canonicalUrl = generateCanonicalUrl(trimmed) ?? trimmed;
  const originalWatchUrl = canonicalUrl;

  if (provider.platform === "youtube" || provider.platform === "youtube-shorts") {
    try {
      const oEmbed = await fetchOEmbed(trimmed, youTubeOEmbedUrl(canonicalUrl));
      if (!oEmbed) return null;

      return {
        title: clampVideoTitle(oEmbed.title),
        description: oEmbed.description ?? null,
        creator: oEmbed.author_name ?? null,
        thumbnailUrl: oEmbed.thumbnail_url ?? null,
        durationSeconds: null,
        publishedAt: oEmbed.upload_date ?? null,
        platform: provider.platform,
        canonicalUrl,
        originalWatchUrl,
      };
    } catch {
      return null;
    }
  }

  if (provider.platform === "vimeo") {
    try {
      const oEmbed = await fetchOEmbed(trimmed, vimeoOEmbedUrl(canonicalUrl));
      if (!oEmbed) return null;

      return {
        title: clampVideoTitle(oEmbed.title),
        description: oEmbed.description ?? null,
        creator: oEmbed.author_name ?? null,
        thumbnailUrl: oEmbed.thumbnail_url ?? null,
        durationSeconds: typeof oEmbed.duration === "number" ? Math.max(0, Math.round(oEmbed.duration)) : null,
        publishedAt: oEmbed.upload_date ?? null,
        platform: provider.platform,
        canonicalUrl,
        originalWatchUrl,
      };
    } catch {
      return null;
    }
  }

  // Facebook has no public, unauthenticated metadata endpoint (see
  // facebookGraph.ts) — fetching title/thumbnail/author requires the Graph
  // API's oEmbed edge with an app access token, so that call happens
  // server-side behind /api/facebook-video instead of directly here.
  // Without a signed-in session (no idToken) there's nothing to call, so
  // this falls straight through to the manual-entry UX, same as before.
  if (provider.platform === "facebook") {
    if (!options.idToken) return null;
    try {
      const res = await fetch(`/api/facebook-video?url=${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${options.idToken}` },
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.metadata) return null;

      return {
        title: clampVideoTitle(data.metadata.title),
        description: null,
        creator: data.metadata.authorName ?? null,
        thumbnailUrl: data.metadata.thumbnailUrl ?? null,
        durationSeconds: null,
        publishedAt: null,
        platform: "facebook",
        canonicalUrl: data.canonicalUrl || canonicalUrl,
        originalWatchUrl: data.canonicalUrl || originalWatchUrl,
      };
    } catch {
      return null;
    }
  }

  // Generic/other video URLs have no metadata endpoint at all — the UI
  // keeps the user in the manual-save flow.
  if (provider.platform === "generic") {
    return null;
  }

  return null;
}

export function fallbackTitleFromVideoUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "Untitled video";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, "").trim();
    return host || "Untitled video";
  } catch {
    return "Untitled video";
  }
}

export function summarizeVideoMetadata(rawUrl: string, metadata: VideoMetadata | null) {
  const videoId = extractExternalVideoId(rawUrl);
  return {
    title: clampVideoTitle(metadata?.title),
    thumbnailUrl: metadata?.thumbnailUrl || null,
    platform: detectVideoProvider(rawUrl)?.platform || "generic",
    externalVideoId: videoId,
  };
}
