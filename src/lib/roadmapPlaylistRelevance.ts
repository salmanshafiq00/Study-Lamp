import { STOP_WORDS } from "@/lib/video-platforms/youtubeQueryFallbacks";

/**
 * Builds several focused YouTube searches for one roadmap step and keeps only
 * playlists that are actually about it.
 *
 * Why not one query: a step has a title, a description and bullet details, and
 * each says something different ("Nutrition and Mental Health" / "balanced diet
 * and mental wellbeing" / "carbohydrate, protein, fat"). One squeezed keyword
 * string either matches nothing or matches loosely related things (cattle
 * feed, duck feed). Several focused searches, then a relevance check on the
 * results, give far better suggestions.
 */

export interface StepTopic {
  title: string;
  description?: string;
  details?: string[];
  category?: string;
}

export interface PlaylistCandidate {
  playlistId: string;
  title: string;
  channelTitle: string;
  description?: string;
}

// Words that describe the *kind* of step rather than its subject.
const GENERIC_WORDS = new Set([
  // Bengali
  "তালিকা", "ধারণা", "মৌলিক", "প্রাথমিক", "ভিত্তি", "তৈরি", "করা", "করুন", "জানুন", "প্রতিদিন", "দৈনিক", "অন্তত", "পর্যাপ্ত", "ঠিক", "রাখতে", "রাখুন",
  "চেষ্টা", "অভ্যাস", "পরিকল্পনা", "ব্যবহার", "বিষয়টি", "লিখে", "শুরু", "সপ্তাহ", "ধাপ", "বাংলা", "টিউটোরিয়াল", "ক্লাস", "পর্ব", "কোর্স",
  // English
  "week", "step", "basics", "basic", "introduction", "intro", "guide", "tutorial", "course", "class", "learn", "learning", "understand", "understanding",
  "practice", "start", "starting", "daily", "using", "use", "full", "complete", "playlist", "bangla", "bengali", "e.g", "eg",
]);

const BN_SUFFIXES = ["গুলোর", "গুলো", "গুলি", "দের", "েরা", "য়ের", "ের", "কে", "তে", "টি", "টা", "র", "ে"];

function tokenize(text: string): string[] {
  return (text || "")
    .replace(/[\u200c\u200d]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((token) => token.length >= 2 && !/^\p{N}+$/u.test(token));
}

/** Rough stem: removes common Bengali case endings and English plural "s". */
export function stem(token: string): string {
  for (const suffix of BN_SUFFIXES) {
    if (token.length - suffix.length >= 3 && token.endsWith(suffix)) return token.slice(0, -suffix.length);
  }
  if (/^[a-z]+$/.test(token) && token.length > 4 && token.endsWith("s")) return token.slice(0, -1);
  return token;
}

function topicWords(text: string): string[] {
  return tokenize(text).filter((token) => !STOP_WORDS.has(token) && !GENERIC_WORDS.has(token));
}

/** Removes "Week 2 —" style prefixes and "e.g., …" examples/parentheses. */
function cleanStepText(text: string): string {
  return (text || "")
    .replace(/^\s*(?:week|সপ্তাহ)\s*\d+\s*[—–:\-.]*\s*/i, "")
    .replace(/\(([^)]*)\)/g, " $1 ")
    .replace(/\be\.g\.?,?.*$/i, " ")
    .trim();
}

function unique(words: string[]): string[] {
  return [...new Set(words)];
}

/** Up to three focused searches: title, description, then the bullet details. */
export function buildStepSearchQueries(topic: StepTopic): string[] {
  const titleWords = unique(topicWords(cleanStepText(topic.title)));
  const descriptionWords = unique(topicWords(cleanStepText(topic.description ?? "")));
  const detailWords = unique((topic.details ?? []).slice(0, 2).flatMap((line) => topicWords(cleanStepText(line))));
  const categoryWords = topicWords(topic.category ?? "");

  // A one- or two-word title is too vague alone ("Basics"); anchor it to the category.
  const titleQueryWords = titleWords.length >= 3 ? titleWords : unique([...titleWords, ...categoryWords]);

  const candidates = [
    titleQueryWords.slice(0, 5).join(" "),
    descriptionWords.slice(0, 4).join(" "),
    detailWords.slice(0, 4).join(" "),
  ];

  const seen = new Set<string>();
  const queries: string[] = [];
  for (const candidate of candidates) {
    const key = candidate.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    queries.push(candidate.trim());
  }
  return queries;
}

interface TopicToken {
  stem: string;
  weight: number;
}

/** Subject words of the step with a weight: title 3, description 2, other 1. */
function weightedTopicTokens(topic: StepTopic): TopicToken[] {
  const weights = new Map<string, number>();
  const add = (text: string | undefined, weight: number) => {
    for (const word of topicWords(cleanStepText(text ?? ""))) {
      const key = stem(word);
      weights.set(key, Math.max(weights.get(key) ?? 0, weight));
    }
  };
  add(topic.title, 3);
  add(topic.description, 2);
  for (const line of topic.details ?? []) add(line, 1);
  add(topic.category, 1);
  return [...weights].map(([key, weight]) => ({ stem: key, weight }));
}

function stemsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = shorter === a ? b : a;
  return shorter.length >= 4 && longer.startsWith(shorter);
}

/** How strongly a playlist's title/description matches the step's subject. */
export function relevanceScore(playlist: PlaylistCandidate, topic: StepTopic): number {
  const tokens = weightedTopicTokens(topic);
  const playlistStems = unique(
    tokenize(`${playlist.title} ${playlist.description ?? ""}`)
      .filter((token) => !STOP_WORDS.has(token))
      .map(stem)
  );
  // Each word of the playlist counts once, at the weight of the best step word
  // it matches. Otherwise one word ("খাদ্য") that matches several related step
  // words (খাদ্যাভ্যাস, খাদ্যের) would be counted several times.
  let score = 0;
  for (const candidate of playlistStems) {
    let best = 0;
    for (const token of tokens) {
      if (token.weight > best && stemsMatch(candidate, token.stem)) best = token.weight;
    }
    score += best;
  }
  return score;
}

/** Minimum score to be shown: roughly one title word plus another matching word, or several description words. */
export const MIN_RELEVANCE = 4;

/** Keeps playlists that match the step, best first (YouTube order breaks ties). */
export function rankRelevantPlaylists<T extends PlaylistCandidate>(playlists: T[], topic: StepTopic): T[] {
  return playlists
    .map((playlist, index) => ({ playlist, index, score: relevanceScore(playlist, topic) }))
    .filter((entry) => entry.score >= MIN_RELEVANCE)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.playlist);
}
