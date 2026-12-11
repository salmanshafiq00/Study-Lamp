/**
 * Progressively simpler versions of a search phrase.
 *
 * YouTube matches playlists on (nearly) every word of a query. A long,
 * naturally-worded phrase such as "সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার" can
 * therefore return nothing while its core, "সুষম খাদ্যাভ্যাস", returns plenty.
 * The search tries the full phrase first and only falls back to the shorter
 * forms when the longer one finds nothing, so the extra API quota is spent
 * only when it is needed.
 */

// Joining words that carry no topic of their own.
export const STOP_WORDS = new Set([
  // Bengali
  "এবং", "ও", "আর", "এর", "এই", "ওই", "সাথে", "সঙ্গে", "জন্য", "থেকে", "করে", "করা", "হিসেবে", "হিসাবে", "বা", "কিংবা", "তে", "যে", "যা", "কী", "কি",
  // English
  "a", "an", "the", "and", "or", "of", "for", "to", "in", "on", "with", "your", "my", "how", "about",
]);

const MAX_ATTEMPTS = 3;

function words(text: string): string[] {
  return text
    .replace(/[\u200c\u200d]/g, "") // zero-width joiners break exact matching of Bengali words
    .replace(/[“”"'‘’()[\]{}.,;:!?।|/\\]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Ordered, de-duplicated list of queries to try, most specific first (max 3). */
export function buildQueryFallbacks(query: string): string[] {
  const all = words(query);
  if (all.length === 0) return [];

  const full = (query || "").trim();
  const topical = all.filter((word) => !STOP_WORDS.has(word.toLowerCase()));
  const content = topical.length > 0 ? topical : all;
  const core = content.slice(0, 2);

  const candidates = [full, content.join(" "), core.join(" ")];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (!candidate || seen.has(key)) continue;
    seen.add(key);
    result.push(candidate);
    if (result.length === MAX_ATTEMPTS) break;
  }
  return result;
}
