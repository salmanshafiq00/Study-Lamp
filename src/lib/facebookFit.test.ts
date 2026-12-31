import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FACEBOOK_MAX_DISPLAY_HEIGHT,
  FACEBOOK_MAX_DISPLAY_WIDTH,
  FACEBOOK_MIN_EMBED_WIDTH,
  computePostPlayScale,
  facebookMaxHeight,
  facebookTargetWidth,
  guessRatio,
  shouldRedraw,
} from "./facebookFit";

describe("guessRatio", () => {
  it("guesses 9:16 for Reels and 16:9 for other Facebook videos", () => {
    assert.equal(guessRatio("https://www.facebook.com/reel/9876543210/"), 9 / 16);
    assert.equal(guessRatio("https://www.facebook.com/watch/?v=1234567890"), 16 / 9);
    assert.equal(guessRatio("https://web.facebook.com/Page/videos/title/1234567890/"), 16 / 9);
  });
});

describe("facebookMaxHeight", () => {
  it("takes the smallest of the 720 cap, viewport minus 64, and page max-height", () => {
    assert.equal(facebookMaxHeight({ viewportHeight: 2000 }), FACEBOOK_MAX_DISPLAY_HEIGHT);
    assert.equal(facebookMaxHeight({ viewportHeight: 500 }), 436);
    assert.equal(facebookMaxHeight({ viewportHeight: 2000, maxHeight: 600 }), 600);
    assert.equal(facebookMaxHeight({ viewportHeight: 100 }), 200);
  });
});

describe("facebookTargetWidth", () => {
  it("caps wide 16:9 videos at 1024 and follows narrower parent widths", () => {
    for (const parentWidth of [248, 320, 375, 390, 430, 768, 1024]) {
      assert.equal(facebookTargetWidth({ parentWidth, ratio: 16 / 9, viewportHeight: 1080 }), parentWidth);
    }
    for (const parentWidth of [1280, 1440, 1920]) {
      assert.equal(
        facebookTargetWidth({ parentWidth, ratio: 16 / 9, viewportHeight: 1080 }),
        FACEBOOK_MAX_DISPLAY_WIDTH,
      );
    }
  });

  it("caps 9:16 Reels by height on desktop and follows phone width on mobile", () => {
    assert.equal(facebookTargetWidth({ parentWidth: 1200, ratio: 9 / 16, viewportHeight: 1080 }), 405);
    assert.equal(facebookTargetWidth({ parentWidth: 390, ratio: 9 / 16, viewportHeight: 844 }), 390);
    assert.equal(facebookTargetWidth({ parentWidth: 248, ratio: 9 / 16, viewportHeight: 800 }), 248);
  });

  it("handles 1:1 square and 4:5 portrait ratios", () => {
    assert.equal(facebookTargetWidth({ parentWidth: 900, ratio: 1, viewportHeight: 1200 }), 720);
    assert.equal(facebookTargetWidth({ parentWidth: 900, ratio: 4 / 5, viewportHeight: 1200 }), 576);
  });

  it("shrinks width on short landscape viewports and enforces the 220px floor", () => {
    // 390px viewport height -> maxHeight = 326 -> 16:9 width = 580
    assert.equal(facebookTargetWidth({ parentWidth: 844, ratio: 16 / 9, viewportHeight: 390 }), 580);
    // 9:16 on short landscape -> 326 * 9/16 = 183 -> clamped to 220
    assert.equal(
      facebookTargetWidth({ parentWidth: 844, ratio: 9 / 16, viewportHeight: 390 }),
      FACEBOOK_MIN_EMBED_WIDTH,
    );
    assert.equal(
      facebookTargetWidth({ parentWidth: 180, ratio: 16 / 9, viewportHeight: 800 }),
      FACEBOOK_MIN_EMBED_WIDTH,
    );
  });

  it("returns null for zero or invalid dimensions", () => {
    assert.equal(facebookTargetWidth({ parentWidth: 0, ratio: 16 / 9 }), null);
    assert.equal(facebookTargetWidth({ parentWidth: 400, ratio: 0 }), null);
    assert.equal(facebookTargetWidth({ parentWidth: Number.NaN, ratio: 16 / 9 }), null);
  });
});

describe("shouldRedraw", () => {
  it("never redraws after playback starts", () => {
    assert.equal(shouldRedraw({ currentWidth: 640, targetWidth: 390, hasPlayed: true }), false);
    assert.equal(
      shouldRedraw({ currentWidth: 640, targetWidth: 500, hasPlayed: true, renderedHeight: 900, maxHeight: 720 }),
      false,
    );
  });

  it("redraws when shrinking or when a tall unplayed video overflows maxHeight", () => {
    assert.equal(shouldRedraw({ currentWidth: 640, targetWidth: 390, hasPlayed: false }), true);
    assert.equal(
      shouldRedraw({ currentWidth: 640, targetWidth: 576, hasPlayed: false, renderedHeight: 800, maxHeight: 720 }),
      true,
    );
  });

  it("redraws on growth only when gain exceeds 15%", () => {
    assert.equal(shouldRedraw({ currentWidth: 400, targetWidth: 440, hasPlayed: false }), false); // +10%
    assert.equal(shouldRedraw({ currentWidth: 400, targetWidth: 460, hasPlayed: false }), false); // +15% exact
    assert.equal(shouldRedraw({ currentWidth: 400, targetWidth: 461, hasPlayed: false }), true); // >15%
  });
});

describe("computePostPlayScale", () => {
  it("scales down only when shrinking below the drawn size and never scales up", () => {
    assert.equal(computePostPlayScale({ parentWidth: 320, drawnWidth: 640, drawnHeight: 360, viewportHeight: 800 }), 0.5);
    assert.equal(computePostPlayScale({ parentWidth: 900, drawnWidth: 400, drawnHeight: 225, viewportHeight: 1000 }), 1);
    assert.equal(computePostPlayScale({ parentWidth: 800, drawnWidth: 220, drawnHeight: 391, viewportHeight: 390 }), 326 / 391);
  });
});
