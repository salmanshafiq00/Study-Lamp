import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseAiPreferences } from "./aiPreferences";

describe("parseAiPreferences", () => {
  it("defaults speechToTextEnabled to true and generatingLanguage to en", () => {
    assert.deepEqual(parseAiPreferences(undefined), {
      speechToTextEnabled: true,
      generatingLanguage: "en",
    });
    assert.deepEqual(parseAiPreferences({}), {
      speechToTextEnabled: true,
      generatingLanguage: "en",
    });
  });

  it("preserves an explicit false for speechToTextEnabled", () => {
    assert.deepEqual(parseAiPreferences({ speechToTextEnabled: false, generatingLanguage: "bn" }), {
      speechToTextEnabled: false,
      generatingLanguage: "bn",
    });
  });

  it("falls back to defaults for invalid values", () => {
    assert.deepEqual(parseAiPreferences({ speechToTextEnabled: "yes", generatingLanguage: "fr" }), {
      speechToTextEnabled: true,
      generatingLanguage: "en",
    });
  });
});
