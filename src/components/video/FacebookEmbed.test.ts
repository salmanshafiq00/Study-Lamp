import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FacebookEmbed } from "./FacebookEmbed";
import { generateCanonicalUrl } from "@/lib/video-platforms";

describe("FacebookEmbed", () => {
  it("renders initial loading markup, attributes, guessed aspect ratio, and Open on Facebook link", () => {
    const html = renderToStaticMarkup(
      React.createElement(FacebookEmbed, {
        href: "https://www.facebook.com/watch/?v=1234567890",
        videoUrl: "https://www.facebook.com/watch/?v=1234567890",
      }),
    );

    assert.match(html, /class="fb-video"/);
    assert.match(html, /data-href="https:\/\/www\.facebook\.com\/watch\/\?v=1234567890"/);
    assert.match(html, /data-width="1024"/);
    assert.match(html, /data-show-text="false"/);
    assert.match(html, /data-allowfullscreen="true"/);
    assert.match(html, /Loading Facebook video/);
    assert.match(html, /Open on Facebook/);
  });

  it("uses 9/16 guessed ratio and narrower initial width for Reels", () => {
    const html = renderToStaticMarkup(
      React.createElement(FacebookEmbed, {
        href: "https://www.facebook.com/reel/9876543210/",
        videoUrl: "https://www.facebook.com/reel/9876543210/",
      }),
    );

    assert.match(html, /data-href="https:\/\/www\.facebook\.com\/reel\/9876543210\/"/);
    assert.match(html, /data-width="405"/);
    assert.match(html, /aspect-ratio:0\.5625/);
  });

  it("refuses to embed non-HTTPS or non-Facebook URLs and shows fallback state", () => {
    const html = renderToStaticMarkup(
      React.createElement(FacebookEmbed, {
        href: "http://www.facebook.com/watch/?v=1234567890",
        videoUrl: "http://www.facebook.com/watch/?v=1234567890",
      }),
    );

    assert.doesNotMatch(html, /class="fb-video"/);
    assert.match(html, /cannot be embedded/i);
  });

  it("derives distinct canonical keys for switching between Facebook videos", () => {
    const firstKey = generateCanonicalUrl("https://www.facebook.com/watch/?v=1234567890");
    const secondKey = generateCanonicalUrl("https://www.facebook.com/reel/9876543210/");
    assert.notEqual(firstKey, secondKey);
    assert.equal(firstKey, "https://www.facebook.com/watch/?v=1234567890");
    assert.equal(secondKey, "https://www.facebook.com/reel/9876543210/");
  });
});
