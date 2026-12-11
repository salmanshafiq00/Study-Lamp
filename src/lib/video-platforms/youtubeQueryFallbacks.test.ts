import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildQueryFallbacks } from "./youtubeQueryFallbacks";

describe("buildQueryFallbacks", () => {
  it("falls back from the full Bengali phrase to its core topic", () => {
    assert.deepEqual(buildQueryFallbacks("সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার"), [
      "সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার",
      "সুষম খাদ্যাভ্যাস মানসিক সুস্থতার",
      "সুষম খাদ্যাভ্যাস",
    ]);
  });

  it("drops English joining words", () => {
    assert.deepEqual(buildQueryFallbacks("Introduction to the React hooks"), [
      "Introduction to the React hooks",
      "Introduction React hooks",
      "Introduction React",
    ]);
  });

  it("returns a single query when there is nothing to simplify", () => {
    assert.deepEqual(buildQueryFallbacks("জাভাস্ক্রিপ্ট"), ["জাভাস্ক্রিপ্ট"]);
    assert.deepEqual(buildQueryFallbacks("React hooks"), ["React hooks"]);
  });

  it("returns nothing for a blank query and never exceeds three attempts", () => {
    assert.deepEqual(buildQueryFallbacks("   "), []);
    assert.ok(buildQueryFallbacks("a b c d e f g h").length <= 3);
  });
});
