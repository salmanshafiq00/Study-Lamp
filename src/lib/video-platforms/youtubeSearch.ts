import { isBengaliText } from "@/lib/bengali";
import { errorMessage } from "@/lib/errorMessage";
import { buildQueryFallbacks } from "./youtubeQueryFallbacks";

/**
 * YouTube Data API v3 search.list (type=playlist), used to suggest
 * playlists per roadmap step (study-lamp-learning-platform-roadmap.md,
 * Phase E3). Same env var and quota-conscious, server-only style as
 * youtubeDuration.ts — this app's existing YouTube Data API usage only
 * covered `videos.list` (duration lookups) before this, so search.list is
 * new API surface on the same key.
 */

export interface YouTubePlaylistSearchResult {
  playlistId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  playlistUrl: string;
  /** Short text from the search result, used to judge relevance. */
  description: string;
}

export interface YouTubePlaylistSearchResponse {
  playlists: YouTubePlaylistSearchResult[];
  error: string | null;
}

/** Searches YouTube for playlists matching `query`. maxResults is clamped
 *  to [1, 10] — search.list's own ceiling per call, and far more than a
 *  "Suggested playlists" section under a single roadmap step should ever
 *  show. Returns an empty list with an `error` string rather than throwing,
 *  so a UI section can degrade to "no suggestions right now" instead of a
 *  hard failure. */
function normalizeReferer(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.origin}/`;
  } catch {
    return null;
  }
}

/** Turns Google's raw error text into something a learner can act on. */
export function friendlySearchError(status: number, message?: string | null): string {
  const text = (message || "").toLowerCase();
  if (text.includes("referer") || text.includes("referrer") || text.includes("permission denied") || text.includes("blocked")) {
    return "Playlist suggestions are unavailable: the server's YouTube API key is restricted. Ask the site owner to allow this site in the key's HTTP referrer list, or set YOUTUBE_API_REFERER.";
  }
  if (text.includes("quota")) {
    return "Playlist suggestions are temporarily unavailable (YouTube daily quota reached). Try again tomorrow.";
  }
  if (status === 403 || status === 401) {
    return "Playlist suggestions are unavailable: the YouTube API key was rejected.";
  }
  return `Playlist suggestions are unavailable right now (YouTube returned ${status}).`;
}

export async function searchYouTubePlaylists(
  query: string,
  maxResults = 5,
  options: { referer?: string | null; fallback?: boolean } = {}
): Promise<YouTubePlaylistSearchResponse> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return { playlists: [], error: "YOUTUBE_API_KEY is not set on the server." };

  // `fallback: false` is used by callers that already send several focused
  // queries themselves; shortened fallbacks would only add loosely related noise.
  const queries = options.fallback === false ? [(query || "").trim()].filter(Boolean) : buildQueryFallbacks(query);
  if (queries.length === 0) return { playlists: [], error: null };

  // Try the full phrase first, then simpler forms, stopping at the first one
  // that finds playlists (each search.list call costs 100 quota units, so the
  // fallbacks only run when the longer phrase found nothing). A hard error
  // (bad key, quota) is returned immediately: simpler queries cannot fix it.
  let lastError: string | null = null;
  for (const candidate of queries) {
    const attempt = await runSearch(candidate, maxResults, apiKey, options);
    if (attempt.error) {
      lastError = attempt.error;
      break;
    }
    if (attempt.playlists.length > 0) return { playlists: attempt.playlists, error: null };
  }
  return { playlists: [], error: lastError };
}

async function runSearch(
  query: string,
  maxResults: number,
  apiKey: string,
  options: { referer?: string | null }
): Promise<YouTubePlaylistSearchResponse> {
  const clampedMax = Math.min(10, Math.max(1, Math.round(maxResults) || 5));

  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "playlist");
  url.searchParams.set("q", query);
  url.searchParams.set("maxResults", String(clampedMax));
  // "moderate" is YouTube's default for a logged-out browser. "strict" hides
  // many ordinary health, nutrition and psychology playlists (the same reason
  // a signed-out browser asks for an age check on such topics), which made
  // suggestions come back empty for topics like diet and mental wellbeing.
  url.searchParams.set("safeSearch", "moderate");
  if (isBengaliText(query)) url.searchParams.set("relevanceLanguage", "bn");
  url.searchParams.set("key", apiKey);

  try {
    // API keys restricted by HTTP referrer reject server-to-server calls that
    // carry no Referer ("Permission denied" / "referer <empty> are blocked").
    // The duration lookup already sends one; search must do the same.
    const referer = normalizeReferer(options.referer) ?? normalizeReferer(process.env.YOUTUBE_API_REFERER);
    const res = await fetch(url.toString(), {
      cache: "no-store",
      headers: referer ? { Referer: referer } : undefined,
    });
    const data = await res.json();
    if (!res.ok) {
      return { playlists: [], error: friendlySearchError(res.status, data?.error?.message) };
    }

    const playlists: YouTubePlaylistSearchResult[] = (data.items || [])
      .map((item: any) => {
        const playlistId = item?.id?.playlistId;
        if (!playlistId) return null;
        return {
          playlistId,
          title: item?.snippet?.title || "Untitled playlist",
          channelTitle: item?.snippet?.channelTitle || "",
          thumbnailUrl: item?.snippet?.thumbnails?.medium?.url || item?.snippet?.thumbnails?.default?.url || "",
          playlistUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
          description: item?.snippet?.description || "",
        };
      })
      .filter((item: YouTubePlaylistSearchResult | null): item is YouTubePlaylistSearchResult => !!item);

    return { playlists, error: null };
  } catch (e: unknown) {
    return { playlists: [], error: errorMessage(e, "Network error contacting the YouTube Data API") };
  }
}
