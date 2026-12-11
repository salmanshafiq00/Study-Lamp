import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { searchYouTubePlaylists } from "./youtubeSearch";

type FetchArgs = Parameters<typeof fetch>;

describe("searchYouTubePlaylists", () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.YOUTUBE_API_KEY;
  let mockImpl: (url: string) => Promise<Response>;
  let lastInit: RequestInit | undefined;
  let lastUrl: string | undefined;

  before(() => {
    globalThis.fetch = ((...args: FetchArgs) => {
      lastUrl = String(args[0]);
      lastInit = args[1];
      return mockImpl(lastUrl);
    }) as typeof fetch;
  });

  after(() => {
    globalThis.fetch = originalFetch;
    process.env.YOUTUBE_API_KEY = originalKey;
  });

  beforeEach(() => {
    process.env.YOUTUBE_API_KEY = "test-key";
  });

  function jsonResponse(body: unknown, ok = true) {
    return new Response(JSON.stringify(body), { status: ok ? 200 : 500 });
  }

  it("maps search.list playlist items into a flat, UI-ready shape", async () => {
    mockImpl = async () =>
      jsonResponse({
        items: [
          {
            id: { playlistId: "PL123" },
            snippet: {
              title: "React Hooks Crash Course",
              channelTitle: "Frontend Masters",
              thumbnails: { medium: { url: "https://img.example/1.jpg" } },
            },
          },
        ],
      });

    const result = await searchYouTubePlaylists("react hooks", 5);
    assert.equal(result.error, null);
    assert.deepEqual(result.playlists, [
      {
        playlistId: "PL123",
        title: "React Hooks Crash Course",
        channelTitle: "Frontend Masters",
        thumbnailUrl: "https://img.example/1.jpg",
        playlistUrl: "https://www.youtube.com/playlist?list=PL123",
        description: "",
      },
    ]);
  });

  it("skips items with no playlistId instead of throwing", async () => {
    mockImpl = async () =>
      jsonResponse({ items: [{ id: {}, snippet: { title: "No id" } }] });

    const result = await searchYouTubePlaylists("react hooks", 5);
    assert.equal(result.error, null);
    assert.deepEqual(result.playlists, []);
  });

  it("returns a friendly error instead of throwing on a non-OK response", async () => {
    mockImpl = async () => jsonResponse({ error: { message: "quota exceeded" } }, false);

    const result = await searchYouTubePlaylists("react hooks", 5);
    assert.deepEqual(result.playlists, []);
    assert.match(result.error ?? "", /quota/i);
    assert.doesNotMatch(result.error ?? "", /^quota exceeded$/);
  });

  it("explains a referrer-restricted key instead of echoing Google's raw message", async () => {
    mockImpl = async () => jsonResponse({ error: { message: "Requests from referer <empty> are blocked." } }, false);

    const result = await searchYouTubePlaylists("react hooks", 5);
    assert.match(result.error ?? "", /restricted/i);
    assert.doesNotMatch(result.error ?? "", /<empty>/);
  });

  it("sends the caller's origin as Referer", async () => {
    mockImpl = async () => jsonResponse({ items: [] });

    await searchYouTubePlaylists("react hooks", 5, { referer: "https://study.example.com/roadmap?x=1" });
    assert.deepEqual(lastInit?.headers, { Referer: "https://study.example.com/" });
  });

  it("prioritizes Bengali playlist results for Bengali search terms", async () => {
    mockImpl = async () => jsonResponse({ items: [] });

    await searchYouTubePlaylists("জাভাস্ক্রিপ্ট", 5);

    assert.equal(new URL(lastUrl!).searchParams.get("relevanceLanguage"), "bn");
  });

  it("retries a shorter query when the long phrase finds nothing, using moderate safe search", async () => {
    const seen: string[] = [];
    mockImpl = async (url) => {
      const params = new URL(url).searchParams;
      seen.push(params.get("q") ?? "");
      assert.equal(params.get("safeSearch"), "moderate");
      return params.get("q") === "সুষম খাদ্যাভ্যাস"
        ? jsonResponse({ items: [{ id: { playlistId: "PLbn" }, snippet: { title: "খাদ্যাভ্যাস" } }] })
        : jsonResponse({ items: [] });
    };

    const result = await searchYouTubePlaylists("সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার", 5);
    assert.deepEqual(seen, [
      "সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার",
      "সুষম খাদ্যাভ্যাস মানসিক সুস্থতার",
      "সুষম খাদ্যাভ্যাস",
    ]);
    assert.equal(result.playlists[0]?.playlistId, "PLbn");
  });

  it("does not retry after a hard API error", async () => {
    let calls = 0;
    mockImpl = async () => {
      calls += 1;
      return jsonResponse({ error: { message: "quota" } }, false);
    };
    const result = await searchYouTubePlaylists("one two three four", 5);
    assert.equal(calls, 1);
    assert.equal(result.playlists.length, 0);
    assert.ok(result.error);
  });

  it("returns an empty result without calling fetch when the query is blank", async () => {
    let called = false;
    mockImpl = async () => {
      called = true;
      return jsonResponse({ items: [] });
    };

    const result = await searchYouTubePlaylists("   ", 5);
    assert.deepEqual(result, { playlists: [], error: null });
    assert.equal(called, false);
  });

  it("reports a clear error when YOUTUBE_API_KEY is missing", async () => {
    delete process.env.YOUTUBE_API_KEY;
    const result = await searchYouTubePlaylists("react hooks", 5);
    assert.deepEqual(result.playlists, []);
    assert.match(result.error || "", /YOUTUBE_API_KEY/);
  });
});
