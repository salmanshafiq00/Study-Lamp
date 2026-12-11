import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeImageUrl, normalizeLinkUrl, parseImageDimension } from "@/lib/richTextUrls";
import { toSummaryHtml } from "@/lib/summaryHtml";
import { isEmptyEditorHtml } from "@/lib/richText";

describe("rich text URLs", () => {
  it("normalizes links and rejects unsafe schemes", () => {
    assert.equal(normalizeLinkUrl("example.com/a"), "https://example.com/a");
    assert.equal(normalizeLinkUrl("http://example.com"), "http://example.com/");
    assert.equal(normalizeLinkUrl("me@example.com"), "mailto:me@example.com");
    assert.equal(normalizeLinkUrl("javascript:alert(1)"), null);
    assert.equal(normalizeLinkUrl("data:text/html,hi"), null);
    assert.equal(normalizeLinkUrl("not a url"), null);
    assert.equal(normalizeLinkUrl(""), null);
  });

  it("only accepts https images", () => {
    assert.equal(normalizeImageUrl("https://img.example.com/a.png"), "https://img.example.com/a.png");
    assert.equal(normalizeImageUrl("example.com/a.png"), "https://example.com/a.png");
    assert.equal(normalizeImageUrl("http://example.com/a.png"), null);
    assert.equal(normalizeImageUrl("data:image/png;base64,AAAA"), null);
  });

  it("parses image sizes", () => {
    assert.equal(parseImageDimension("320"), 320);
    assert.equal(parseImageDimension("5"), null);
    assert.equal(parseImageDimension("abc"), null);
  });
});

describe("sanitizer with links and images", () => {
  it("keeps safe links and forces a new tab", () => {
    const html = toSummaryHtml('<p><a href="https://example.com/x?a=1&amp;b=2" onclick="evil()">site</a></p>');
    assert.match(html, /<a href="https:\/\/example\.com\/x\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">site<\/a>/);
    assert.doesNotMatch(html, /onclick/);
  });

  it("drops javascript: hrefs but keeps the text", () => {
    const html = toSummaryHtml('<p><a href="javascript:alert(1)">click</a></p>');
    assert.doesNotMatch(html, /javascript/);
    assert.match(html, /click/);
  });

  it("keeps https images with a size and removes everything else", () => {
    const html = toSummaryHtml('<p><img src="https://i.example.com/a.png" width="320" height="200" alt="a" onerror="x()"></p>');
    assert.match(html, /<img src="https:\/\/i\.example\.com\/a\.png" alt="a" width="320" height="200" referrerpolicy="no-referrer">/);
    assert.doesNotMatch(html, /onerror/);
    assert.equal(toSummaryHtml('<p><img src="http://x.com/a.png"></p>'), "<p></p>");
    assert.equal(toSummaryHtml('<p><img src="data:image/png;base64,AAAA"></p>'), "<p></p>");
  });

  it("does not treat an image-only note as empty", () => {
    assert.equal(isEmptyEditorHtml('<p><img src="https://a.com/x.png"></p>'), false);
    assert.equal(isEmptyEditorHtml("<p></p>"), true);
  });
});
