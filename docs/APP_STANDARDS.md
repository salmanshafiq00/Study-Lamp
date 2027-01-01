# App standards

The default behaviour for every app built from this one. Copy this file into a new project; a task only needs to say what is **different**.

Tags: **[target]** = the rule to follow, not yet true everywhere in Study Lamp. Untagged = matches the current code as read.

## 1. Principles
- One way to do each thing: one page shell, one header, one button, one confirm, one toast.
- The user never guesses: every action shows pending, success or failure.
- Nothing destructive without confirm or undo.
- Phone first, keyboard complete, dark mode and reduced motion from day one.

## 2. Stack and folders
- Next.js App Router, TypeScript strict, Tailwind (CSS-first tokens), Radix primitives, lucide icons, sonner, next-themes, Firebase (client SDK in UI, Admin SDK on the server only).
- `app/` routes, `components/ui` primitives, `components/layout` shell, `components/<feature>`, `lib/` pure logic with colocated `*.test.ts`, `lib/server/` server only.

## 3. Layout and breakpoints
| Width | Navigation |
|---|---|
| < 768 px | bottom bar + drawer + Create button |
| 768–1023 px | icon rail by default |
| ≥ 1024 px | expanded sidebar |
- A saved user choice beats the width default.
- **[target]** The shell lives in a route-group `layout.tsx`. Pages never render it.
- The shell is one screen high; only `<main>` scrolls.
- Pages use `<Page width="narrow|form|content|full">` and one `<PageHeader>`. Never centre a page by hand.
- Titles: no icon, no subtitle. Description goes in `info`, status in `badge`, buttons in `actions`.
- Components inside the content area respond to their **container** width, not the window.

## 4. Sidebar
- Expanded or rail; `Ctrl/⌘ + \` toggles; remembered per device and synced across tabs.
- Icons keep the same x position while collapsing. Labels fade out first and in last. 280 ms.
- Rail items have tooltips. Clicking a group in the rail expands the sidebar.
- Sub-menus open in place; the group holding the current page starts open.
- Account, notifications, sync and theme sit in the sidebar footer. No top header on desktop.
- Focus mode hides all chrome; `Esc` exits.
- Phone drawer: swipe left closes (35 % of width or a fast flick), backdrop closes, navigation closes. It does not repeat bottom-bar items.

## 5. Navigation
- At most 5 bottom-bar items **[target: Study Lamp has 6]**. Icon + short label; sliding indicator.
- One floating Create button opening a sheet; page-specific actions listed first.
- Android Back closes the top sheet or dialog before leaving the page.
- Tabs worth sharing or returning to live in the URL (`?tab=`).
- Moved routes keep a redirect.
- Detail pages have a back arrow with a named target.
- Client navigation shows a thin progress bar that completes on arrival.
- One label per destination everywhere (nav, title, browser tab).

## 6. Scroll
- A new page starts at the top. Back/Forward restores the old position; the user's own scroll cancels restoring.
- Phone: title bar and bottom bar hide on scroll down, follow the finger, return on scroll up. They overlay content, so nothing reflows.
- Bottom bar hides while the keyboard is open. Bars freeze while a menu is open.
- Title bar gains a border and shadow once content passes under it.
- Thin scrollbars that appear on hover; 3 px on touch.
- No scroll-jacking, no horizontal page scroll. Wide content scrolls inside its own box.
- Lists: limit + "load more" or virtualisation.

## 7. Buttons and controls
- Height from `--control-h`, text from `--control-text` (28/13 px mouse, 40/14 px touch). Do not set `h-7`…`h-10`.
- Variants: `default` (one per view), `secondary`/`outline`, `ghost` (toolbars), `destructive`, `link`.
- Press: scale 0.98. Colour change 150 ms. Focus: 2 px ring.
- Async: `loading` + `loadingText`; disabled while pending; never a full-page overlay.
- Labels are verbs. The same word follows through: "Save changes" → "Changes saved".
- Icon-only buttons need `aria-label` and a tooltip. Touch target ≥ 40 px.
- Use `<Button>`; a raw `<button>` only for custom widgets.

## 8. Forms
- Visible label above the field. Placeholder is an example, not the label.
- Validate on blur and submit; message under the field; focus the first error.
- Enter submits. Keep typed values after a failure.
- Settings save on change, show "Saved", roll back on failure.
- Warn before losing unsaved long text; autosave where possible.

## 9. Overlays
| Need | Use |
|---|---|
| Quick confirm next to a button | popover confirm (`useConfirm`) |
| Risky or irreversible | confirm dialog, Cancel focused, say what and how many |
| Short form | dialog (bottom sheet on phones **[target]**) |
| Long or multi-step | full page |
- Reversible actions: do it, then offer **Undo** in a toast, no confirm.
- Never `window.alert/confirm/prompt`.

## 10. Feedback
- Toasts: top-right, 3.8 s, close button. Results only, not field errors.
- Loading: skeleton shaped like the content; spinner only inside a button.
- Empty: what this is + one action.
- Error: what failed, what to do, Retry. Never show raw error text or status codes.
- Permission lost: a "Reconnect" action.
- Offline: say what works; disable the rest with the reason; queue safe writes.
- **[target]** Every route group has `loading.tsx`, `error.tsx`, `not-found.tsx`.

## 11. Theme
- All colour through tokens: background, foreground, card, popover, primary, secondary, muted, accent, destructive, success, warning, info, border, ring. No palette classes such as `bg-red-500`.
- Theme: System (default), Light, Dark. No transition while switching.
- Light: warm paper `hsl(40 20% 97%)`, pine primary `hsl(160 45% 20%)`, brass accent `hsl(38 68% 55%)`. A new app changes only the token values.
- Accent gold is for fills and decoration, not text or thin icons on white (2.3:1).
- Browser `theme-color`, manifest colours and `--background` come from the same value **[target]**.
- Radius `--radius: 8px` (cards, dialogs), md 6, sm 4; pills fully round.
- Elevation: 0 flat · 1 card `shadow-sm` · 2 popover `shadow-md` · 3 dialog `shadow-lg`.

## 12. Typography
- Display Fraunces (titles only), body Inter, Bengali Noto Sans Bengali, code IBM Plex Mono.
- Page title 18/32 semibold; card title 18; section 14 semibold; body 14; meta 12. Nothing below 12 px.
- Bengali text uses `lang="bn"` and line-height 1.7.
- Sentence case. Reading width ≤ 80 characters.

## 13. Motion
| Token | Time | Use |
|---|---|---|
| fast | 120 ms | hover, press, exit |
| base | 200 ms | page fade, popover, tab |
| slow | 280 ms | sidebar, sheet, drawer |
- Enter `cubic-bezier(0.22,1,0.36,1)`; exit `cubic-bezier(0.4,0,1,1)`, about 2/3 of enter time.
- Motion answers an action and shows where something came from. No decorative loops, no entrance animation on every card.
- Animate `transform` and `opacity`; avoid animating layout.
- Everything that enters also exits **[target]**.
- `prefers-reduced-motion`: no movement, fades or nothing.

## 14. Accessibility
- WCAG AA: 4.5:1 text, 3:1 large text and UI.
- Full keyboard use, visible focus, focus returns to the trigger after an overlay closes.
- Colour is never the only signal.
- Shortcuts are defined in one file, listed by `?`, can be turned off, and never fire while typing.

## 15. Data and security
- Every API route authenticates first, validates input, returns a generic error; log with one helper, never secrets.
- Security rules are the source of truth and have tests.
- Every list has a limit. Keep documents small.
- Writes to a user's third-party content are previewed and confirmed.
- Smallest OAuth scopes. Secrets never committed or zipped.
- Share pages: noindex, no-referrer, not cached by the service worker.

## 16. Definition of done
- `typecheck`, `lint` (zero errors), `test`, `build` pass in CI.
- Checked at 360, 768, 1024, 1280, 1536 px; light and dark; keyboard only; reduced motion.
- Loading, empty, error and offline states exist.
- Docs updated. No roadmap or prompt files committed to `docs/`.
