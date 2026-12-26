import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shouldUseGeminiTranscriptFallback } from "./transcriptFallbackPolicy";

describe("shouldUseGeminiTranscriptFallback", () => {
  it("runs for Gemini when speech-to-text is enabled or unset (default on)", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", true), true);
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", null), true);
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", undefined), true);
  });

  it("does not run when the learner explicitly switched it off", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", false), false);
  });

  it("never runs for other providers, even when enabled", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("openai", true), false);
    assert.equal(shouldUseGeminiTranscriptFallback(null, true), false);
  });
});
