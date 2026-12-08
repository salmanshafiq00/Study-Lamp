import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shouldUseGeminiTranscriptFallback } from "./transcriptFallbackPolicy";

describe("shouldUseGeminiTranscriptFallback", () => {
  it("runs only for Gemini with speech-to-text switched on", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", true), true);
  });

  it("does not run when the learner has not opted in", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", false), false);
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", null), false);
    assert.equal(shouldUseGeminiTranscriptFallback("gemini", undefined), false);
  });

  it("never runs for other providers, even when opted in", () => {
    assert.equal(shouldUseGeminiTranscriptFallback("openai", true), false);
    assert.equal(shouldUseGeminiTranscriptFallback(null, true), false);
  });
});
