/**
 * The Gemini-from-URL transcript fallback makes Gemini transcribe the video's
 * audio with the learner's own key and quota. That is the "Speech-to-text
 * fallback" the learner can toggle in Settings -> AI Connections, so it
 * runs ONLY when the preferred provider is Gemini AND that switch is not off.
 * On by default; when switched off, a missing caption track goes straight to
 * the "paste the transcript" prompt instead of waiting on Gemini.
 */
export function shouldUseGeminiTranscriptFallback(
  preferredProvider: string | null | undefined,
  speechToTextEnabled: boolean | null | undefined,
): boolean {
  return preferredProvider === "gemini" && speechToTextEnabled !== false;
}
