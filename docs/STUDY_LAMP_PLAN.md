# Study Lamp: review and improvement plan (1 January 2027)

## What was checked
Public `main` at `f723c6e`, about 142k lines of TypeScript.

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `npm test` | 1965 passed, 0 failed |
| `eslint .` | **96 errors, 9 warnings** (69 `set-state-in-effect`, 21 `refs`) |
| `npm run build`, browser, devices, live Google | not run |

These ran in a scratch copy using `xlsx@0.18.5`, because the SheetJS CDN was unreachable. Findings come from reading selected files and searching the rest. It is not a line-by-line audit, and behaviour was not observed in a browser.

Verdict: a strong base (tokens, offline, shortcuts, tests, reduced motion). What keeps it from being a reference app is structure and consistency.

## 1. Bugs and inconsistencies

### High
| # | Finding | Fix |
|---|---|---|
| F1 | No route layouts: pages render `AppShell` themselves, so it remounts on navigation. Sidebar group state and sidebar scroll reset (Admin reopens). | Move `RequireAuth` + `AppShell` into `app/(app)/layout.tsx`. Pages pass focus/flush through context. |
| F2 | Same cause: `RouteProgressBar` is inside the shell, so it is replaced before it can reach 100 %. | Move it to the root layout. |
| F3 | Lint fails with 96 errors. | Fix `refs` first (real render-safety risk), then effects. Add CI. |
| F4 | `.github/instructions.md` calls this a video-only app, forbids AI features and calls itself the source of truth. A coding agent can follow it. | Delete. |
| F5 | CSP is sent as Report-Only unless enforcement is switched on (`next.config.js`). | Check the deployed setting; review reports, then enforce. |

### Medium
| # | Finding | Fix |
|---|---|---|
| F6 | `ui-guidelines.md` describes Home, Playlists, Create, Materials, Note. Code has six items (with Library, Bookmarks) and a separate floating button. | Cut to 5 (move Bookmarks to the drawer). |
| F7 | No `loading.tsx`, `error.tsx`, `not-found.tsx`. A render error has no designed recovery. | Add to the route group. |
| F8 | 62 raw palette classes, mainly sync, notes, study materials. | Replace with tokens; add a lint rule. |
| F9 | 57 `catch (…: any)`, 35 `as any` outside tests. | `unknown` + one `errorMessage()` helper. |
| F10 | 252 raw `<button>` beside 551 `<Button>`; 7 fixed control heights; 11 text sizes under 12 px. | Review; add `IconButton`, `ListRowButton`. |
| F11 | Confirm popup zooms in; `Dialog` only fades in; no exit animation on dialog, dropdown, select; popover has none. | One overlay motion set (section 2). |
| F12 | Muted text on `muted` is 4.44:1 (needs 4.5). Gold on white is 2.3:1. | Darken `--muted-foreground` to `160 10% 38%`; never use gold for text. |
| F13 | Very large files: PageEditor 2038 lines, playlist page 1347, UnifiedSettingsView 1044, roadmap 1126. | Split by section and hook when next touched. |

### Low
- No import found for `Header.tsx`, `MobileLogo`, `MobileMenuButton`, `FilterBar`, `ui/separator`, `useVideoLibrary`, `continueLearningLayout`, `watchProgressIndicator`. The old guideline even requires `MobileMenuButton`. Confirm, then delete.
- README says `.env.local.example`; the file is `.env.example`. README also says Settings → Drive; it is now Settings → Google.
- Manifest colours (`#f8f5ed`, `#203d30`) differ from the viewport `themeColor` (`#f9f8f6`).
- `tsconfig.tsbuildinfo` and `next-env.d.ts` are tracked although ignored; package name is still `student-video-organizer`.
- Labels: "Note" vs "Notes"; "Bookmarks" with route alias `/saved` and tour id `nav-saved`.
- `package.json` requires Node 24.x; TypeScript 6 would reject `baseUrl` (the pinned 5.9 is fine).

Your v10.1 roadmap: files for its reader layout, viewer choice, Drive error mapping, thumbnail status/retry and preferences are present. Settings → General exists as the grouped `/settings` page. Behaviour was not verified.

## 2. Animation and transitions
In order of value:
1. **Shell stays still** (F1). The biggest smoothness win.
2. **Overlays exit too:** dialog scale 0.97 + fade, 200 in / 120 out; dropdowns grow from their trigger.
3. **Bottom sheets** on phones slide up and can be dragged down.
4. **Tabs:** sliding pill, as the bottom bar already has.
5. **Lists:** removed rows collapse with Undo; reordered rows glide; new rows highlight once.
6. **Skeleton to content:** 150 ms crossfade, same layout.
7. **Card to detail:** shared thumbnail using the View Transitions API, with plain fade as fallback.
8. **Progress:** rings and bars ease to their value; a small check on "Watched" and goal complete.
9. **Sidebar sub-menu:** children fade while the height opens.
10. **Theme switch:** keep instant.

Skip: staggered card entrances, hover lift on every card, parallax. CSS and Radix `data-state` cover this; no animation library is needed.

## 3. Modern, simpler UX
- **Fewer destinations.** Sidebar: Home, Learn (Playlists, Library, My Learning), Materials, Notes, Bookmarks, Plan (Goals, Roadmap). Shared moves under its items or the account area.
- **Command palette** (`Ctrl/⌘+K`) on the existing `cmdk` dependency: search everything and run Create actions.
- **Home answers one question:** continue what? One large resume card, today's goals, then the rest.
- **One primary button per screen**; secondary actions in `⋯`.
- **Plain words:** hide provider, quota and storage terms behind "Advanced".
- **Settings:** short groups with search; AI setup as a 3-step guide.
- **Empty states** that do the first step (paste a link right there).
- **Card density:** thumbnail, title, progress; actions on hover or long press.

## 4. Gradient in light theme
Yes, in small amounts. Keep cards solid white so text stays crisp.

```css
:root {
  --app-glow:
    radial-gradient(60rem 30rem at 100% -10%, hsl(38 68% 55% / .10), transparent 60%),
    radial-gradient(50rem 30rem at -10% 0%, hsl(160 45% 35% / .08), transparent 60%);
  --card-shadow: 0 1px 2px hsl(160 30% 10% / .05), 0 8px 24px -12px hsl(160 30% 10% / .12);
}
.dark { --app-glow: none; --card-shadow: none; }
body { background-image: var(--app-glow); background-repeat: no-repeat; }
```

- The shell and `<main>` are transparent today, so the body glow should show; check in a browser.
- Use a pine gradient only on one hero (the resume card) and progress bars.
- Do not put gradients on every card, button or heading.

## 5. Phases
| Phase | Work | Done when |
|---|---|---|
| 0 | Docs cleanup, delete dead code, README fixes, CI running typecheck, lint, test, build | Repo is clean and CI runs |
| 1 | Route-group layout, progress bar, loading/error/not-found (F1, F2, F7) | Sidebar state survives navigation |
| 2 | Lint to zero, `unknown` errors (F3, F9) | CI green |
| 3 | Tokens, contrast, buttons, type sizes (F8, F10, F12) | Lint rule blocks regressions |
| 4 | Motion set and sheets (section 2) | Reduced motion still clean |
| 5 | Navigation simplification, command palette, Home | 5 bottom items |
| 6 | Gradient and elevation, CSP enforce | Checked in both themes |
| 7 | Split large files; add Playwright smoke tests (login, add video, open note, offline) and axe checks | Used as reference |

Phase 1 touches every page: do it alone, on its own branch.

Prompt for a coding agent:
> Read AGENTS.md and docs/APP_STANDARDS.md. Do Phase N of docs/STUDY_LAMP_PLAN.md only. Smallest change. Run typecheck, lint, test and build and report the real output. List what you could not verify.

Delete this file once the phases are done.

## 6. How this app helps your next one
| Reuse | Where |
|---|---|
| Rules, so you never repeat them | `docs/APP_STANDARDS.md` |
| Theme tokens, control sizes | `app/globals.css` (take the token and base parts only) |
| Primitives | `components/ui/*` |
| Shell, sidebar, bottom nav, page header, scroll restore | `components/layout/*`, `lib/navigation/*` |
| Auth guard, authed API route, error logging | `components/auth`, `lib/server` |
| Confirm, toasts, shortcuts, tour | providers |
| PWA and offline patterns | `public/sw*.js`, `components/pwa` |
| Security rules and tests | `firestore.rules`, `scripts/` |

After phases 0–3, copy those into a separate **starter repository**: shell, auth, settings, theme, UI kit, CI and the standards, with no video, note or AI code. Start new apps from it and change the nav config, tokens and name. Copying Study Lamp itself would carry all its features along.
