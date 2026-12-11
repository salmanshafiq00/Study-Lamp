import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isImageUrl, toImageSrc } from "./imageUrl";
import { toSummaryHtml } from "./summaryHtml";

describe("isImageUrl", () => {
  it("accepts direct image addresses", () => {
    assert.equal(isImageUrl("https://example.com/a/photo.jpg"), true);
    assert.equal(isImageUrl("https://example.com/a/photo.PNG?width=400"), true);
    assert.equal(isImageUrl("https://images.unsplash.com/photo-123?w=800"), true);
    assert.equal(isImageUrl("https://example.com/img?format=webp"), true);
  });

  it("upgrades http to https", () => {
    assert.equal(toImageSrc("http://example.com/a.png"), "https://example.com/a.png");
  });

  it("keeps ordinary pages and unsafe values as non-images", () => {
    assert.equal(isImageUrl("https://example.com/blog/post"), false);
    assert.equal(isImageUrl("https://www.youtube.com/watch?v=abc"), false);
    assert.equal(isImageUrl("https://i.imgur.com/"), false);
    assert.equal(isImageUrl("javascript:alert(1).png"), false);
    assert.equal(isImageUrl("data:image/png;base64,AAAA"), false);
    assert.equal(isImageUrl("two words.png"), false);
    assert.equal(isImageUrl(""), false);
  });
});

describe("saved notes with image addresses", () => {
  it("shows a link whose text is an image address as the picture", () => {
    const html = toSummaryHtml('<p><a href="https://example.com/a.png">https://example.com/a.png</a></p>');
    assert.match(html, /<img src="https:\/\/example\.com\/a\.png"/);
    assert.doesNotMatch(html, /<a /);
  });

  it("keeps a deliberate link with its own wording", () => {
    const html = toSummaryHtml('<p><a href="https://example.com/a.png">see the diagram</a></p>');
    assert.match(html, /<a href=/);
    assert.doesNotMatch(html, /<img/);
  });

  it("shows a plain-text line that is only an image address as the picture", () => {
    assert.match(toSummaryHtml("https://example.com/a.jpg"), /^<img src="https:\/\/example\.com\/a\.jpg"/);
  });
});
