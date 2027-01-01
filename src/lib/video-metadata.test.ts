import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clampVideoTitle, fallbackTitleFromVideoUrl, summarizeVideoMetadata, VIDEO_TITLE_MAX } from "./video-metadata";

describe("video-metadata helpers", () => {
  it("falls back to clean hostname when offline or metadata unavailable", () => {
    assert.equal(fallbackTitleFromVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "youtube.com");
    assert.equal(fallbackTitleFromVideoUrl("https://vimeo.com/123456"), "vimeo.com");
    assert.equal(fallbackTitleFromVideoUrl("not a url"), "Untitled video");
    assert.equal(fallbackTitleFromVideoUrl("   "), "Untitled video");
  });

  it("summarizes video metadata with sensible defaults", () => {
    const empty = summarizeVideoMetadata("https://www.youtube.com/watch?v=dQw4w9WgXcQ", null);
    assert.equal(empty.title, "Untitled video");
    assert.equal(empty.externalVideoId, "dQw4w9WgXcQ");
    assert.equal(empty.platform, "youtube");
  });

  it("clamps long titles (such as Facebook Reel captions) within Firestore's 500-char limit", () => {
    assert.equal(clampVideoTitle(""), "Untitled video");
    assert.equal(clampVideoTitle("  Short title  "), "Short title");

    const longCaption = `${"🚨 ".repeat(400)}End caption | Exgirlfriendtech`;
    const clamped = clampVideoTitle(longCaption);
    assert.ok(clamped.length <= VIDEO_TITLE_MAX);
    assert.ok(clamped.endsWith("… | Exgirlfriendtech"));
    // Never leave an unpaired UTF-16 surrogate when truncating around emojis.
    assert.equal(clamped, clamped.toWellFormed());

    const longNoAuthor = "a".repeat(800);
    const clampedNoAuthor = clampVideoTitle(longNoAuthor);
    assert.equal(clampedNoAuthor.length, VIDEO_TITLE_MAX);
    assert.ok(clampedNoAuthor.endsWith("…"));
  });
});
