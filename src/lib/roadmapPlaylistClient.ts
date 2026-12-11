import type { YouTubePlaylistSearchResult } from "@/lib/video-platforms/youtubeSearch";
import { buildStepSearchQueries, rankRelevantPlaylists, type StepTopic } from "@/lib/roadmapPlaylistRelevance";

export type { YouTubePlaylistSearchResult };

/** One YouTube playlist search through the authenticated server route.
 *  Mirrors quizClient.ts's idToken-bearer fetch pattern.
 *  `fallback: false` stops the server from retrying shortened versions. */
export async function searchPlaylistsForStep(
  idToken: string,
  query: string,
  maxResults = 5,
  options: { fallback?: boolean } = {}
): Promise<YouTubePlaylistSearchResult[]> {
  const fallback = options.fallback === false ? "&fallback=0" : "";
  const url = `/api/youtube-playlist-search?q=${encodeURIComponent(query)}&maxResults=${maxResults}${fallback}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Playlist search failed (${res.status})`);
  return Array.isArray(data.playlists) ? data.playlists : [];
}

export interface StepPlaylistSuggestionResult {
  playlists: YouTubePlaylistSearchResult[];
  /** The searches that were run, in order (the first is the best "open on YouTube" fallback). */
  queries: string[];
}

/**
 * Suggests playlists for a roadmap step with several focused searches (step
 * title, description, bullet details). Results are merged, de-duplicated and
 * filtered to playlists that actually match the step's subject. Searching
 * stops as soon as enough relevant playlists are found, so the extra searches
 * (100 YouTube quota units each) only run when the earlier ones fell short.
 */
export async function suggestPlaylistsForStep(
  idToken: string,
  topic: StepTopic,
  wanted = 5
): Promise<StepPlaylistSuggestionResult> {
  const queries = buildStepSearchQueries(topic);
  const pool = new Map<string, YouTubePlaylistSearchResult>();
  let relevant: YouTubePlaylistSearchResult[] = [];
  let firstError: Error | null = null;

  for (const query of queries) {
    try {
      const found = await searchPlaylistsForStep(idToken, query, 10, { fallback: false });
      for (const playlist of found) if (!pool.has(playlist.playlistId)) pool.set(playlist.playlistId, playlist);
    } catch (error: unknown) {
      // Remember the first failure but let the other searches try; a key or
      // quota problem will simply fail them all and is reported below.
      firstError ??= error instanceof Error ? error : new Error("Playlist search failed.");
      continue;
    }
    relevant = rankRelevantPlaylists([...pool.values()], topic);
    if (relevant.length >= wanted) break;
  }

  if (relevant.length === 0 && firstError) throw firstError;
  return { playlists: relevant.slice(0, wanted), queries };
}
