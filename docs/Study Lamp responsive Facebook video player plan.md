# Study Lamp: responsive Facebook video player plan

Repository salmanshafiq00/Study-Lamp, branch `dev` at `ce13482` · 1 January 2027

## Summary

Study Lamp already has an official-SDK Facebook player (`FacebookEmbed.tsx`, `facebookSdk.ts`, `facebookFit.ts`). The work is to fix and harden it, not to build a new one.

The most serious problem found is outside the player: shared links appear to send Facebook videos to the YouTube player. Fix that first.

## What exists today

| File | Role |
| --- | --- |
| `src/components/video/VideoPlayer.tsx` | Picks the player. Facebook goes to `FacebookEmbed`, keyed by canonical URL, only when `youtubeVideoId` is empty |
| `src/components/video/FacebookEmbed.tsx` | Renders `fb-video` with `data-width="auto"`, then scales it with a CSS transform. Falls back after 6 s without an iframe |
| `src/lib/facebookSdk.ts` | Loads the SDK once and calls `FB.init` with the optional `NEXT_PUBLIC_FACEBOOK_APP_ID` |
| `src/lib/facebookFit.ts` | Caps the displayed player at 640 px wide and 720 px tall |
| `src/lib/video-platforms/providers.ts` | Detects URLs; Reels become `/reel/{id}/`, other videos `/watch/?v={id}` |
| `WatchLayout.tsx` and the two watch pages | Full-bleed player on phones, `xl:max-h-[72vh]`, no sticky player for Facebook |
| `src/app/share/[type]/[token]/page.tsx` | Shared video and shared playlist playback |

No native `<video>` element is used for Facebook, and `embed_html` is not used for playback. Native `<video>` serves Google Drive only.

## Problems found

| # | Problem | Effect | Priority |
| --- | --- | --- | --- |
| 1 | The share page passes `extractExternalVideoId()` as `youtubeVideoId`. That function also returns Facebook and Vimeo IDs | Shared Facebook videos load in the YouTube player | High |
| 2 | “Add to my playlists” on the share page saves the same value | Imported records can hold a Facebook ID as `youtubeVideoId`, so they keep failing on watch pages | High |
| 3 | A failed SDK script tag is never removed | A retry waits on a script that will not load again; the loader promise never settles | High |
| 4 | Success is judged by “an iframe exists after 6 s” | A slow network gets a permanent fallback; a private video may show an iframe and no external link | Medium |
| 5 | The player is sized with a CSS transform, and can be scaled up | Meta advises against CSS sizing; upscaling can blur | Medium |
| 6 | The placeholder is always 16:9 | A large layout jump for Reels | Medium |
| 7 | `/{page}/videos/{title}/{id}/` and `web.facebook.com` links are not parsed | Valid links are rejected when added | Medium |
| 8 | A short link (`fb.watch`, `/share/v/`) stays unresolved if the metadata lookup fails | The raw short link is embedded and may not play | Low |
| 9 | Verbose console logs, including the container’s HTML | Noise in production | Low |

Problems 1 to 6 come from reading the code; reproduce them in a browser before fixing. Problem 7 was confirmed by running the URL functions.

## Sizing strategy

The component root always takes 100% of its parent. The player inside is centered and sized through Meta’s `data-width`.

`width = max(220, min(parentWidth, 640, maxHeight × ratio))`

- `ratio` is width divided by height. Before the first render, guess 9/16 for `/reel/` URLs and 16/9 for everything else.
- `maxHeight` is the smallest of 720, the viewport height minus 64, and the page’s own max-height.
- After the player is ready, measure the iframe. If it is taller than `maxHeight`, redraw it once at a narrower width, before playback starts. Square and 4:5 videos are handled by this step.
- If the column shrinks before playback, redraw (debounced by 300 ms). After playback starts, scale down only, so the video does not restart.
- If the column grows, keep the player centered and never scale it up. Redraw only if it has not been played and the gain exceeds 15%.
- React to changes in frame width, not height alone, so a phone’s collapsing address bar does not resize the player.

The temporary downscale is the one exception to Meta’s no-CSS advice. It trades strict compliance for uninterrupted playback.

**Decision for you:** the brief asks for 100% of the parent width, but the current code deliberately caps at 640 px because Facebook’s controls grow with the player. This plan keeps the cap. For true full width, raise `FACEBOOK_MAX_DISPLAY_WIDTH`; tall videos will still be limited by height.

## Implementation steps

### 0. Reproduce and measure

On an HTTPS preview deployment (not localhost), test one public 16:9 video, one Reel, one square video and one private video, with and without the App ID. Record the iframe’s width and height and whether `xfbml.ready` fires. The sizing design depends on Facebook reporting a usable height, so confirm that before step 4.

### 1. Fix shared links

Add one helper in `src/lib/video-platforms/index.ts`:

```ts
export function extractYouTubeVideoId(url: string): string | null {
  const platform = detectVideoPlatform(url);
  return platform === "youtube" || platform === "youtube-shorts"
    ? extractExternalVideoId(url)
    : null;
}
```

- Use it at all three places in the share page (playback twice, import once).
- In `VideoPlayer.tsx`, choose Facebook from the URL before looking at `youtubeVideoId`. This also repairs playback of records already saved wrongly.
- Check `VideoCard.tsx` and the `stickyPlayer` conditions, which also trust a stored `youtubeVideoId`.

### 2. Tighten URL handling

- Move `isAllowedFacebookUrl` into a client-safe module and require it before embedding (HTTPS, Facebook hosts only).
- Accept `web.facebook.com` and slugged `/videos/{title}/{id}/` paths.
- Treat `?v=` as a video only when the value is numeric.

### 3. Harden the SDK loader

- On error or a 10 s timeout, remove the script tag, restore `fbAsyncInit`, clear the cached promise and reject.
- Call `FB.init` with `xfbml: false`, so nothing is parsed before the ready listener is attached.
- Extend the `Window.FB` type with `Event.subscribe` and `Event.unsubscribe`.
- Keep loading lazy, so only pages that show a Facebook video request the SDK.

### 4. Update the player component

Give each `fb-video` element a unique `id` from `React.useId()`, then listen for Meta’s ready event:

```ts
const onReady = (msg: FacebookReadyMessage) => {
  if (msg.type !== "video" || msg.id !== playerId) return;
  setStatus("ready");
  msg.instance.subscribe("startedPlaying", () => { hasPlayed.current = true; });
};
window.FB.Event.subscribe("xfbml.ready", onReady);
window.FB.XFBML.parse(stage);
// cleanup: window.FB.Event.unsubscribe("xfbml.ready", onReady)
```

- Keep `key={href}` for switching videos. Redraw by changing a key that includes the render width.
- Release player event subscriptions and clear timers on unmount.
- Keep `data-show-text="false"` and `data-allowfullscreen="true"`.
- Remove the diagnostic logs.

### 5. Loading and fallback states

| State | What the viewer sees |
| --- | --- |
| `loading` | Themed placeholder at the guessed ratio and target width |
| `ready` | The player |
| `slow` (8 s without ready) | Placeholder stays, with a note; the player can still appear |
| `failed` (SDK error or timeout) | Message, Retry button and Facebook link |

Show an “Open on Facebook” link below the player in every state. It is the dependable way out for private, deleted or restricted videos.

### 6. Sizing functions

Replace `computeFacebookScale` with pure functions such as `guessRatio(href)`, `facebookTargetWidth(...)` and `shouldRedraw(...)`. Keep the two limits in `facebookFit.ts`.

## Tests

The project runs `node:test` through `tsx`, with no DOM library. Extend that setup and add no dependency.

| Area | Test |
| --- | --- |
| URL detection | Every accepted shape, rejected hosts, `http`, look-alike domains, non-numeric `v` |
| Shared links | `extractYouTubeVideoId` returns null for Facebook and Vimeo |
| Sizing | 16:9, 9:16, 1:1, 4:5; parent widths from 248 to 1920; short landscape screens |
| SDK loader | With a fake `window` and `document`: one script for concurrent calls, clean retry after error and after timeout |
| Rendering and fallback | `renderToStaticMarkup` for initial markup and attributes |
| Switching videos | Different URLs give different keys; confirm cleanup by hand |

Rendering after effects run cannot be tested well without a DOM. If you want automated switching tests, adding `jsdom` as a dev dependency is the trade-off.

## Manual verification

Check 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px on both watch pages and the share page, with the playlist sidebar shown and hidden.

- No horizontal scroll, and no part of the player clipped.
- Player width equals the column up to the cap; a Reel fits within the screen height.
- Rotation during playback does not restart the video.
- Fullscreen works on iOS Safari and Android Chrome.
- Previous and Next switch videos without a reload.
- Light and dark themes look right.
- With `connect.facebook.net` blocked, the fallback and Retry work.
- YouTube, Drive, Vimeo and offline playback are unchanged.
- The console shows no CSP violations for Facebook.

## Baseline checks

- The 28 tests in the Facebook fit, provider and Graph test files passed on Node 22. The project asks for Node 26.
- The full test suite and production build were not completed: the `xlsx` package host was unreachable from the analysis environment.
- ESLint on `src/components/video`, `src/lib` and the share page reported 10 errors and 1 warning. The errors are in `VideoPlayer.tsx`, `AllVideosProvider.tsx` and `QuickAddVideoDialog.tsx`, so the lint requirement may already fail before this work.

## Platform limitations

- The video must be public.
- Meta’s plugin page describes video posts; it does not explicitly promise Reels support, so test Reels on the live site.
- Meta does not expose the source dimensions to this page, so the ratio is a guess until the player draws.
- Ad blockers and privacy settings can block the SDK.
- A code comment says the player is unreliable without an App ID. I did not verify that, so set the variable and test both ways.
- Meta’s player API offers position, duration and play events. Watch-progress tracking could use it later, but it is outside this scope.

## Delivery order

1. Shared-link fix, as its own small pull request.
2. SDK loader and URL handling, with tests.
3. Sizing and player states.
4. Manual verification and a final report with files changed, results and remaining limits.

## References

- [Meta: Embedded Video Player](https://developers.facebook.com/docs/plugins/embedded-video-player/)
- [Meta: Embedded Video Player API](https://developers.facebook.com/docs/plugins/embedded-video-player/api/)
