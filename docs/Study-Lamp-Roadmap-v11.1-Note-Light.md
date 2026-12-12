# Study Lamp — Roadmap v11.1 (Note: the Light Version)

Replaces the **scope** of v11. Architecture, security and free-tier decisions from v11 stay; the feature list is cut down to what fits Study Lamp, the Firebase free plan and Google Drive. v8–v10.1 stay valid.

**Basis:** the repo was cloned and read (`main`, commit `bdb7711`). **No code was changed and nothing was run** (no install, `tsc`, tests, build, browser, emulator or Google call). Every **(verify)** item needs a check on your machine.

---

## 1. What changed from v11, and why

You said: lighter than Notion, a sidebar entry called **Note**, and completely separate from video notes. So:

| v11 item | v11.1 | Reason |
|---|---|---|
| Sidebar label "Notes" | **"Note"** | Your wording. Route stays `/notes` (one-line change if you want `/note`). |
| Link notes to videos / study materials (N11) | **Removed** | You want the module fully separate. No `source` field, no source cards, no "create note from video". |
| Inline database + Kanban (N12) | **Removed** (later, optional) | Biggest complexity, not needed for a light notes app. Plain tables and checklists cover trackers. |
| Equations, table of contents, YouTube/video embed, bookmark link preview | **Removed** (later, optional) | Each adds a package or a server route (the bookmark route needs SSRF protection). |
| Cover images, emoji picker library | **Simplified** | Emoji icon from a small built-in list; no covers. |
| Page-tree drag and drop, block drag handle | **Replaced** by "Move to…" dialog, Up/Down, indent/outdent, and keyboard block moves | Works on phones and keyboards, needs no tree-DnD code. Drag and drop is an optional step later (L9). |
| 21 built-in templates | **7 templates** + your own | Quality over quantity. |
| Delta sync, AI groundwork step, rules emulator as mandatory | **Optional / folded in** | Keep the app small. |
| Existing per-video notes | **Untouched, unrelated** | Different collection (`users/{uid}/notes`), different pages, different editor. |

**Kept (the valuable core):** nested pages, a modern block editor with a `/` menu and a selection toolbar, checklists, tables, code blocks, callouts, toggles, images by URL, templates, favorites, recents, tags, archive and trash, search, safe autosave, **encryption in Firebase**, and **"ask to save in Google Drive" for big pages**.

---

## 2. Facts from your repo that shape this (unchanged from v11)

| Fact | Consequence |
|---|---|
| Next **16.5.1**, React **19.3.1**, Tailwind **4.3.5**, Tiptap **3.31.4**, Firebase **13**. `AGENTS.md`: this Next.js differs from older versions, read `node_modules/next/dist/docs/` first | Step L0 |
| `users/{uid}/notes/{videoId}` = video/document notes, `content` ≤ 50,000, admin can read | **Never reuse** that path |
| `RichTextEditor` stores sanitized HTML with a small vocabulary | New `PageEditor` storing JSON; `RichTextEditor` untouched |
| `inlineLimit.ts` (20 KB rule), `largeText.ts` (Drive overflow), `driveBlobStore.ts` ("Study Lamp data" folder, kinds, caps), `blobClient.ts` (IndexedDB first, 3 s throttle, retry, flush on page hide) | Reuse for big pages and local drafts; add one kind `page` |
| `aiEncryption.ts` (AES-256-GCM, previous-key support) | Same style, **separate key** for notes |
| `persistThrottle.ts`, `readCache.ts`, `instrumented.ts`, `AppShell` focus mode, `generalPrefs` store | Reuse |
| No Firebase Storage in the project | Images by https URL only |
| `/tags` is shared and admin-managed | Notes get private tags |
| Hosted on **Vercel and Hostinger**, one Firebase project | `NOTES_ENCRYPTION_KEY` must be identical on both |
| Tests are pure `node:test` files, no DOM test library | Pure-logic tests; headless editor tests need dev-only `happy-dom` |
| Tailwind 4 buttons default to `cursor: default` (**verify `globals.css`**) | Add explicit pointer cursors |

---

## 3. Final decisions (v11.1)

- **D41** Sidebar label **"Note"**, route `/notes`, icon `NotebookPen` (**verify** it exists in lucide 0.400; otherwise `StickyNote`).
- **D42** Collections: `users/{uid}/notePages` (metadata), `notePageBodies` (body), `noteTemplates`, `noteKeys` (server only). Never `notes`.
- **D43** Metadata and body are separate documents; renaming/moving never rewrites a body.
- **D44** Body = Tiptap JSON → gzip (when supported) → AES-256-GCM, in the browser. Titles, tags and the search excerpt are encrypted too. Structure fields (`parentId`, `order`, flags, timestamps, sizes) stay plaintext.
- **D45** Per-user random data key, wrapped by `NOTES_ENCRYPTION_KEY`, delivered over HTTPS once per session, kept in memory only. This is defense in depth (protects against database browsing, leaked admin access, a rules mistake), **not** zero-knowledge: whoever controls the app's environment variables controls the master key. Lose the master key and encrypted Firebase notes are unreadable. Keep an offline copy.
- **D46** Size rules (stored bytes): ≤ 16 KB inline; 16–20 KB inline with a hint; **> 20 KB asks the user** (Save in Google Drive / Connect Google Drive / Keep in Firebase); Firebase fallback up to 60,000 characters; above that the page stays **local-only with a visible warning**; hard cap 5 MB. The Drive copy is plaintext JSON in the user's own "Study Lamp data" folder.
- **D47** Owner-only rules (admins cannot read notes). Body updates require `rev == old rev + 1`, so a stale tab is rejected by Firestore.
- **D48** Search = title, tags and first 1,000 characters in memory, plus an on-device index of pages that were opened. No server search.
- **D49** Images are https URLs (existing rule). No file upload in this version.
- **D50** Every step leaves the app working. Nothing existing is modified except: Sidebar (one nav item), `driveBlobStore`/blob client (one new kind), `firestore.rules`/indexes (additions), `generalPrefs` whitelist (one key).

---

## 4. Architecture (short form)

### 4.1 Data

```
users/{uid}/notePages/{pageId}
  m: string            // ENCRYPTED { title, icon, tags[], excerpt }   (≤ 12,000 chars)
  v: int               // key/envelope version
  parentId: string | null
  order: number        // midpoint ordering, one write per move
  isFavorite, isArchived, isDeleted: bool
  deletedAt: timestamp | null
  store: "inline" | "drive"
  bytes: int
  createdAt, updatedAt: timestamp

users/{uid}/notePageBodies/{pageId}
  b: string | null     // ENCRYPTED (gzip, then AES-GCM); null when store == "drive"
  store, comp ("gz"|"none"), schema: 1, rev: int, bytes: int, v: int, updatedAt

users/{uid}/noteTemplates/{id}      // your own templates (encrypted name + body), max 30
users/{uid}/noteKeys/main           // server-only wrapped data key
users/{uid}/blobs/page__{pageId}    // existing pointer collection, for Drive-backed bodies
```

### 4.2 Where a body lives

| Stored size | Behaviour |
|---|---|
| ≤ 16 KB | Firestore, encrypted, silent |
| 16–20 KB | Firestore, small hint "getting large" |
| > 20 KB | **Dialog:** "Keep this page's text in your Google Drive (recommended)?" → *Save in Google Drive* / *Connect Google Drive* / *Keep in Firebase*, with "remember my choice" |
| Keep in Firebase chosen, or Drive unavailable | Firestore up to 60,000 characters |
| Over that, no Drive | **Local-only** (IndexedDB) + banner "Not saved to the cloud. Connect Google Drive." Typing is never blocked and nothing is dropped |
| > 5 MB | Refused, suggest splitting the page |

Compression first stretches the limit a lot, so most pages never need Drive.

### 4.3 Save pipeline

1. Every change → local IndexedDB draft immediately (`dirty`).
2. Cloud save after 2 s idle, at most once per 10 s (≤ 6 writes/min), only if changed.
3. Flush on blur, route change, tab hidden, page hide.
4. Body write sends `rev + 1`; if Firestore rejects it (another tab/device wrote first) → **conflict banner**: "Load newer version / Save mine as a copy". Never silently overwrites.
5. "Last edited" and excerpt touch on metadata: at most once per 2 minutes and on flush.
6. Failures retry with backoff; status chip shows Saved / Saving / Offline / Conflict / Error / Not saved to cloud.

### 4.4 Free-tier cost (Spark: ~50,000 reads and 20,000 writes per day)

| Action | Reads | Writes |
|---|---|---|
| Open `/notes` (tree, ≤ 500 pages, cached 10 min) | ≤ 500 + 1 key request | 0 |
| Open a page | 1 (+1 Drive call if Drive-backed) | 0 |
| Typing 10 min | 0 | typically 20–40, ≤ 60 |
| Rename / move / favorite / trash / restore | 0 | 1 |

A heavy 3-hour writing day ≈ 700 writes (~3.5 % of the limit).

### 4.5 Rules and index (additions only)

Owner-only `notePages`, `notePageBodies` (with `rev == old + 1`), `noteTemplates`, and `noteKeys` (`allow read, write: if false`), each with `keys().hasOnly([...])` and size caps. Cycle prevention cannot be done in rules, so the code prevents it and the UI repairs any cycle it finds (those pages become roots). **One index:** `notePages` `isDeleted ASC, deletedAt DESC` (Trash).

---

## 5. Steps at a glance

| Step | Title | Risk | Depends on |
|---|---|---|---|
| L0 | Preflight: key, dependencies, baseline | none | none |
| L1 | Crypto module + key service | medium | L0 |
| L2 | Data model, rules, index, tree logic, data layer | medium | L1 |
| L3 | "Note" sidebar item, workspace, page tree, trash | medium | L2 |
| L4 | Editor, autosave, conflict handling | high | L3 |
| L5 | Big pages → Google Drive (ask + connect) | high | L4 |
| L6 | `/` menu, selection toolbar, blocks (table, tasks, code, callout, toggle, image) | high | L4 |
| L7 | Templates, favorites, recents, tags, archive, duplicate, search | medium | L4 |
| L8 | Hardening, docs, deploy | low | all |
| L9 | *Optional later:* drag and drop, extras | medium | L8 |

**Order:** L0 → L1 → L2 → L3 → L4 → **L5 → L6 → L7** → L8. After **L5** you already have a usable encrypted, Drive-aware note app. L6 and L7 touch different files and can run in either order.

---

## 6. Global Rules block (paste once per session)

```
You are working in the existing Study Lamp repo: Next.js 16.5.1 (App Router), React 19, Tailwind 4, Tiptap 3.31.x,
Firebase Auth + Firestore on the FREE Spark plan, Radix UI, sonner. Source is under src/. Before writing code read AGENTS.md
and the relevant guide in node_modules/next/dist/docs/ (this Next.js differs from older versions).

FINAL decisions (v11.1):
- The module is called "Note" in the sidebar, route /notes. It is a LIGHT notes app, not a Notion clone.
- It is completely separate from per-video notes. Never read, write or link users/{uid}/notes. Never modify RichTextEditor or the
  summary sanitizer.
- Collections: users/{uid}/notePages, notePageBodies, noteTemplates, noteKeys.
- All note text (title, tags, excerpt, body) is encrypted in the browser before it reaches Firestore. Structure fields stay plaintext.
- Drive only through the existing blob store (folder "Study Lamp data", drive.file scope). Never widen scopes.
- Free tier: documents under 20 KB, every list has limit(), every step states its read/write cost.
- No new state library, no second editor, no Firebase Storage, no paid Tiptap extensions.

Rules:
1. READ FIRST. Open every file under "Read first". Never invent paths or APIs; say so when something is missing.
2. Smallest change that satisfies the task. No unrelated refactors.
3. Never use the client Firebase SDK in src/app/api/** or src/lib/server/**. Routes use withAuthedRoute and authenticate before touching data.
4. Never log or print note titles, note text, keys, tokens or Google response bodies. Use logServerError(label, err).
5. No `as any` and no `catch (e: any)` on request/response/Google/Firestore boundaries (use `unknown`).
6. A failed save is never shown as saved. Unsynced text is never discarded.
7. Keep all @tiptap/* packages on ONE version (match @tiptap/core). After installs run `npm ls @tiptap/core @tiptap/pm prosemirror-view`.
8. Clickable controls: cursor-pointer. Icon buttons: aria-label + tooltip. Touch targets >= 40 px.
9. UI work: list the widths checked (360, 768, 1024, 1280, 1536 px; app sidebar open/closed; light and dark).
10. Unit-test pure logic (node:test via tsx, *.test.ts). Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; report REAL output.
11. (verify) items depend on a browser or live service; say what you could not check.
12. End with: files changed (by folder structure) / manual test steps / read-write cost / anything unsure / real command output.
```

---

## STEP L0 — Preflight (manual, ~30 minutes)

1. Confirm `.env.local` and `.env*.old` are git-ignored and were never committed (`git log --all -- .env.local`). The repo is public.
2. Baseline: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Save the output.
3. Read the Next.js guide the repo points to (`node_modules/next/dist/docs/`): route handlers, dynamic params, caching.
4. Create the key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Set `NOTES_ENCRYPTION_KEY` in `.env.local`, **and the same value** on Vercel and Hostinger (server-side, no `NEXT_PUBLIC_`). Keep an offline copy in a password manager.
5. Packages (all MIT): `@tiptap/pm`, `@tiptap/suggestion`, `@tiptap/extension-list` (TaskList/TaskItem), `@tiptap/extension-table`, `@tiptap/extension-code-block-lowlight` + `lowlight`, `@tiptap/extension-details`, `@tiptap/extension-text-style` (Color), `@tiptap/extension-highlight`, `@tiptap/extension-text-align`, plus `@floating-ui/dom` only if the menu components require it (verify). Run `npm view <pkg>@3.31.4 version` for each; if all exist install exactly 3.31.4. If any is missing, move **every** `@tiptap/*` package together to one newer 3.x (the registry latest was 3.35.2) and run `npm test`.
6. `npm ls @tiptap/core @tiptap/pm prosemirror-view` must show one copy of each.
7. Optional dev packages: `happy-dom` (headless editor tests).

---

## STEP L1 — Crypto module + key service

**Cost:** 1 Firestore read per session for the key (+1 write the first time).

```
TASK L1 — encrypt note text before it reaches Firestore.
Read first: src/lib/server/aiEncryption.ts (+ test), scripts/reencrypt.ts, src/lib/server/routeHelpers.ts (withAuthedRoute),
src/lib/server/firebase-admin.ts, src/lib/server/rateLimit.ts, src/lib/firebase.ts, firestore.rules (aiConnections block).

1. src/lib/notes/crypto.ts — isomorphic, WebCrypto only (globalThis.crypto.subtle; no Node "crypto" import):
   encryptString(key, plaintext, aad) -> "n1.<keyId>.<iv>.<ct>" (base64url, random 96-bit IV); decryptString(key, envelope, aad) throws a generic
   NoteCryptoError (never contains plaintext or key); encodeBody(json) -> { b, comp, bytes } with gzip when CompressionStream exists (else comp "none");
   decodeBody; importDataKey(base64) -> non-extractable AES-GCM CryptoKey. AAD = `${uid}|${pageId}|${field}` with field m | b | tpl.
2. src/lib/server/noteKeys.ts (server only): getOrCreateUserDataKey(uid). 32 random bytes, stored WRAPPED (AES-GCM, wrapping key = HKDF-SHA256 of
   NOTES_ENCRYPTION_KEY, info "notes-kek-v1") in users/{uid}/noteKeys/main via the Admin SDK. Support NOTES_ENCRYPTION_KEY_PREVIOUS like aiEncryption.
   Missing/invalid env var -> clear config error (logged without the value).
3. GET /api/notes/key: withAuthedRoute, scope "notes:key", node runtime, force-dynamic, Cache-Control: no-store. Returns { keyId, key } for the signed-in user only.
4. src/lib/notes/noteKeyClient.ts: getNoteKey() fetches once, dedupes in-flight calls, holds the CryptoKey in memory only, clearNoteKey() on sign-out
   (same place clearLocalBlobs is called). Never writes the key to any storage.
5. firestore.rules: `match /noteKeys/{keyId} { allow read, write: if false; }` under /users/{uid}.
6. scripts/rewrapNoteKeys.ts: re-wraps users/*/noteKeys/main from the previous to the current master key (dry-run by default).
7. Tests: round trip; wrong key / wrong AAD / tampered ciphertext fail; unknown version rejected; gzip + "none" fallback; previous-key unwrap; no plaintext in errors.
```

**Test:** unit tests pass; the network tab shows `/api/notes/key` once per session.

---

## STEP L2 — Data model, rules, index, tree logic, data layer

**Cost:** none until used.

```
TASK L2 — the notes data layer (no UI).
Read first: firestore.rules (helpers like optionalString; the notes block for style), firestore.indexes.json, src/lib/firestore/instrumented.ts,
src/lib/firestore/inlineLimit.ts, src/lib/readCache.ts, src/types/index.ts.

1. Types for the decrypted page view (id, title, icon, tags, excerpt, parentId, order, flags, store, bytes, timestamps) and the stored shapes from section 4.1.
2. Pure src/lib/notes/tree.ts: buildTree, childrenOf, descendantsOf, depthOf, breadcrumb, MAX_DEPTH = 8, MAX_PAGES = 500, wouldCreateCycle, canMove (cycle, depth, page cap),
   orderBetween(prev, next), needsRebalance (gap < 1e-6) + rebalance, repairCycles (cyclic pages become roots), isEffectivelyDeleted (an ancestor is in Trash).
3. src/lib/notes/envelope.ts: encryptMeta/decryptMeta ({title, icon, tags, excerpt}), encryptBody/decryptBody using L1. A page that cannot be decrypted returns a safe
   placeholder state ("Can't decrypt this page"), never throws into the UI.
4. src/lib/firestore/notePages.ts (instrumented wrappers): listPages (isDeleted == false, limit 500, readCache 10 min, invalidated on own writes), listTrash (limit 50),
   createPage, updateMeta, moveAndReorder, softDelete (one write on the root page; descendants are hidden by isEffectivelyDeleted), restore, purge (body + page + Drive blob,
   chunked batches <= 400), getBody, saveBody (rev check).
5. firestore.rules: notePages, notePageBodies, noteTemplates exactly as in section 4.5 (owner-only, hasOnly key lists, size caps, rev == old + 1). Change nothing existing.
6. firestore.indexes.json: add the Trash composite index only.
7. Tests: every tree function (self-parent, deep chains, 500 pages under 50 ms, midpoint/rebalance, trash inheritance), envelope round trips, undecryptable page, cache invalidation.
```

---

## STEP L3 — "Note" in the sidebar, workspace, page tree, trash

**Cost:** one tree query per session (≤ 500 reads, cached).

```
TASK L3 — the Note entry, the layout and the page tree. Title-only pages for now.
Read first: src/components/layout/Sidebar.tsx (studentNav), AppShell.tsx (focusMode), src/app/study-materials/page.tsx (page conventions, skeletons, empty states),
src/components/ui/* (dialog, dropdown-menu, tooltip, popover), @tanstack/react-virtual usage in the repo, src/app/globals.css (button cursor under Tailwind 4).

1. Sidebar: add { href: "/notes", label: "Note", icon: NotebookPen } to studentNav (after Study Materials). Active for /notes and /notes/*.
2. src/app/notes/layout.tsx with a NotesProvider (tree, selection, expanded set in localStorage per uid, optimistic updates with rollback).
   Routes: /notes (recent pages + empty state) and /notes/[pageId].
3. Left panel (collapsible; a drawer below md): New page, Favorites, Recent, Templates (appears when L7 lands), Trash, and the page tree with expand/collapse, inline rename, favorite star, and a
   row menu: New subpage, Rename, Favorite, Move to…, Move up, Move down, Indent, Outdent, Move to Trash. "Move to…" is a dialog with search that excludes the page and its descendants.
   Never render a button that does nothing. Virtualize above 100 visible rows.
4. On narrow desktops offer "Hide app sidebar" using AppShell focusMode so the app sidebar and the notes tree don't both take space.
5. Trash: list (limit 50), Restore, Delete permanently (confirm, states how many pages), Empty trash (confirm).
6. Empty states, loading skeletons, error state with Retry, sonner toasts, confirm dialogs for destructive actions, pointer cursor on every clickable control.
7. Tests: provider reducers as pure functions (create, rename, move, indent/outdent, soft delete, restore, favorite, rollback on failure).
```

**Test (browser):** create, nest, rename, move, trash, restore, delete permanently at the five widths, light and dark. The "Video notes" features still work exactly as before.

---

## STEP L4 — Editor, autosave, conflict handling

**Cost:** ≤ 6 body writes per minute while typing; metadata touch ≤ 1 per 2 minutes.

```
TASK L4 — the page editor and loss-proof autosave.
Read first: src/components/ui/RichTextEditor.tsx (copy its SAFETY choices only: link config, https-only images, paste/drop handling, Placeholder), ResizableImage.ts,
src/lib/richTextUrls.ts, src/lib/persistThrottle.ts, src/lib/blobClient.ts, blobClientBrowser.ts, src/lib/server/driveBlobStore.ts, src/app/api/blobs/[kind]/[key]/route.ts, L2.

1. Add blob kind "page" (client BlobKind union + server BLOB_KINDS, BLOB_NAME_PATTERN, BLOB_MAX_BYTES page = 5 MB, and any kind validation in the route). Existing kinds unchanged.
2. src/components/notes/PageEditor.tsx (client, next/dynamic with ssr false, immediatelyRender false): StarterKit (headings 1–3, underline on, link http/https/mailto, new tab, noopener),
   Placeholder, ResizableImage (https only), TaskList/TaskItem (nested), TextStyle + Color, Highlight, TextAlign. Output editor.getJSON(). Styling reuses the .rich-text-content look.
3. Page header: editable title, icon (small built-in emoji list, no library), breadcrumb, save-status chip, "Last edited <time>", page menu with only working actions.
4. Save controller (pure core in src/lib/notes/saveController.ts with injected clock/storage/network): local draft first (IndexedDB kind "page", dirty) -> 2 s idle debounce, <= 1 write per 10 s ->
   encodeBody + encrypt -> saveBody(rev + 1) -> mark clean. Flush on blur, route change, visibilitychange hidden, pagehide. beforeunload prompt only when unsynced. Backoff retry; offline -> "Offline" then sync.
   A rules rejection on a stale rev -> conflict banner ("Load newer version" / "Save mine as a copy"). Metadata touch (updatedAt + encrypted excerpt of the first 1,000 plain characters)
   at most every 2 minutes and on flush, only when the excerpt changed.
5. Web Locks / BroadcastChannel: a second tab on the same page shows "Open in another tab".
6. Empty documents are valid. Bodies over 200 KB JSON show a performance hint. Store schema: 1.
7. Tests (fake clock/network): debounce and max rate, no write when unchanged, flush paths, backoff, offline then online, conflict, draft recovery after a failed save, excerpt and plain-text extraction, envelope round trip.
```

**Test (browser):** type, reload, still there; cut the network while typing, reconnect, saved; edit in two tabs, the second shows the conflict banner and nothing is lost. Firestore console shows ciphertext only.

---

## STEP L5 — Big pages → Google Drive (ask + connect)

**Cost:** Drive page = 1 Firestore read + 1 blob GET to open; saving = 1 pointer write + 1 Drive call (throttled to 3 s by the existing client).

```
TASK L5 — when a page body is too big, offer to keep it in the user's Google Drive.
Read first: src/lib/firestore/inlineLimit.ts, largeText.ts, src/lib/server/driveBlobStore.ts, driveBlobApi.ts, blobRouteHandlers.ts, blobRouteDeps.ts, src/lib/blobClient.ts,
src/lib/driveClient.ts, src/lib/server/driveErrors.ts (code "reconnect"), src/components/google/DriveCard.tsx, src/lib/generalPrefs.ts + src/lib/server/generalPrefs.ts, L4.

1. Pure planner src/lib/notes/pageStorage.ts: planPageStorage({ bytes, chars, driveStatus: connected | needs_reconnect | none, pref: ask | drive | keep, current: inline | drive })
   -> inline | hint | ask | drive | fallback-inline | local-only | too-large. Thresholds from section 4.2. A page already in Drive stays there (no flip-flopping).
2. Dialog (not a toast): "This page is getting large. Keep its text in your Google Drive (recommended) so it doesn't fill your Firebase storage?"
   Buttons: Save in Google Drive (when connected) | Connect Google Drive (-> /settings/google#drive; the local draft is kept and the page reopens afterwards) | Keep in Firebase (up to 60,000 characters).
   "Remember my choice" saves generalPrefs.notesLargeBodies ("ask" | "drive" | "keep"; add it to the server whitelist). needs_reconnect shows "Reconnect Google Drive".
3. Switch order: (a) write the PLAINTEXT page JSON to the Drive blob (kind "page", key = pageId) via the existing blob client; (b) only after success write the body doc
   { store: "drive", b: null, bytes, rev + 1 } and the meta store/bytes; (c) never remove the inline copy until (a) and (b) succeeded. If (a) fails: stay inline when <= 60,000 chars,
   otherwise local-only with the banner.
4. Drive-backed saves: the blob is the body; skip per-save body-doc writes. If PUT /api/blobs has no expected-version check, add an optional one so a stale tab gets 409
   (verify blobRouteHandlers.ts) and reuse the conflict banner.
5. Opening a Drive page: body doc -> blob GET (IndexedDB first). A failed read shows "Couldn't load this page from Google Drive. Check your connection or reconnect Google." with Retry,
   never an empty editor that could overwrite the page.
6. Page menu: shows "Stored in: Firebase (encrypted) / Google Drive" and "Move back to Firebase" when it fits. Deleting/purging a Drive page trashes its blob (existing deleteRemoteBlob).
7. Tests: planner table (every threshold edge x pref x drive status); switch ordering with fakes; a failed Drive write leaves the inline copy intact; consent remembered; reconnect path; hysteresis.
```

**Test (throwaway Google account):** paste a very large text, the dialog appears, "Save in Google Drive" creates `page-<id>.json` in "Study Lamp data" and Firestore shows `store: "drive"` with no `b`. Disconnect Google, reload: clear error with Retry, no data loss.

---

## STEP L6 — `/` menu, selection toolbar and blocks

**Cost:** 0 extra Firestore.

```
TASK L6 — the modern editing experience, kept small.
Read first: PageEditor (L4), @tiptap/suggestion in node_modules, src/components/ui/popover.tsx and cmdk usage, @tiptap/react menus (BubbleMenu / FloatingMenu import path in v3 — verify).

1. src/lib/notes/slashCommands.ts (pure data + filter): id, title, description, keywords, group (Basic / Lists / Insert), icon, run(editor, range).
   Commands: text, heading 1–3, bullet list, numbered list, todo, quote, callout, divider, code block, table, toggle, image (URL). filterCommands(query) scores title, keywords and
   description; "/heading 1" works (allowSpaces).
2. SlashCommand extension on @tiptap/suggestion with ReactRenderer: opens at an empty block start or after a space, never inside a code block; popover near the caret with groups,
   icon + name + one-line description, instant filtering, Up/Down/Enter/Escape, mouse hover, aria roles (listbox, aria-activedescendant), flips above near the bottom, respects
   visualViewport on mobile. A visible "+" button on empty lines (FloatingMenu) opens the same list so nobody has to memorize commands.
3. Selection toolbar (BubbleMenu): bold, italic, underline, strike, code, link (with Open/Remove), text color, highlight, headings, alignment. On touch, a compact toolbar above the keyboard.
   Undo/redo buttons and shortcuts.
4. Blocks: table (@tiptap/extension-table, resizable columns; toolbar in a table: add/remove row/column, header row, alignment, delete table; Tab navigation; paste from Sheets/Excel — verify),
   toggle (@tiptap/extension-details), callout (small custom node: emoji + tone, content "block+"), code block (code-block-lowlight with ~10 languages registered explicitly, language
   picker, copy button), divider, nested checklists, image by https URL (existing ResizableImage).
5. Keyboard block moves: Alt+Shift+Up/Down moves the current block (custom command), Mod+Shift+D duplicates it, "Turn into…" lives in the "+"/block menu via a shared convertBlock helper.
6. Tests: filterCommands (ranking, multi-word, no match), each command's run() on a headless editor (happy-dom), convertBlock, moveBlock up/down/boundaries, slash allowed/disallowed
   contexts, JSON round trip (JSON -> editor -> JSON) for every block type, URL validators.
```

**Test (desktop and phone):** `/` opens at the caret and filters, Enter inserts, Escape closes; the "+" button works without typing; table, toggle, callout, code and checklist survive reload and a Drive switch (L5).

---

## STEP L7 — Templates, favorites, recents, tags, archive, duplicate, search

**Cost:** 0 extra reads (except the optional "Index all pages", which shows its read count first).

```
TASK L7 — organization that respects encryption and the free tier.
Read first: L3 provider, L2 data layer, docs/keyboard-shortcuts.md and the shortcut provider (avoid conflicts before binding a search shortcut),
src/lib/defaultTaxonomy.ts (style of static data).

1. Templates, static code in src/lib/notes/templates/: General Study Notes, Lecture Notes, Meeting Notes, Daily Journal, Weekly Planner, To-do List, Project Planner.
   Each { id, name, description, icon, build(ctx) -> Tiptap JSON } using only existing blocks; Daily Journal/Weekly Planner fill dates with date-fns.
   Template gallery dialog (sidebar "Templates" + "New page -> From template"): preview and "Use template". Using a template ALWAYS creates a NEW page; it never touches existing pages.
   "Save as template" (page menu): encrypted copy in noteTemplates (max 30, 20 KB each, clear message otherwise); rename and delete your templates.
2. Favorites and Recent (top 10 by updatedAt) from the in-memory tree, no queries.
3. Tags: private, free-form, stored in the encrypted meta; chips on the page, filter in the sidebar. Nothing to do with the shared /tags collection.
4. Archive (isArchived): hidden from the tree, own view, Restore. Trash retention 30 days: opening /notes purges at most 20 expired items.
5. Duplicate: page only, or page + subpages (cap 50). Decrypt then re-encrypt with the new id (AAD binding); Drive-backed bodies are copied through the blob route. The copy is titled "<title> (copy)".
6. Search dialog: (a) titles, tags, excerpts instantly in memory; (b) "Search inside pages" uses an on-device index (IndexedDB, cleared on sign-out) of pages you opened;
   (c) "Index all pages" shows "This reads N pages once", asks to confirm, then builds the index. Results show title, breadcrumb and a snippet. Keyboard: Up/Down/Enter/Escape.
7. Tests: every template builds a valid document (headless), unique ids, < 20 KB; instantiate does not mutate the source; search scoring; tag filter; purge selection (expired only, max 20);
   duplicate id remap + re-encryption.
```

---

## STEP L8 — Hardening, docs, deploy

```
TASK L8 — close the gaps.
Read first: docs/firestore-budget.md, docs/security.md, docs/deploy.md, docs/google-workspace.md, docs/keyboard-shortcuts.md, firebase.json, scripts/firestoreSizes.ts.

1. Rules tests (optional but recommended): @firebase/rules-unit-testing run with `firebase emulators:exec --only firestore "npm run test:rules"`; needs Java (verify; if missing say so).
   Cases: owner CRUD; another user denied; signed-out denied; ADMIN denied; stale rev rejected; unknown field rejected; oversize rejected; noteKeys always denied;
   the existing users/{uid}/notes (video notes) rules unchanged.
2. Regression: per-video note save/load (src/lib/firestore/notes.ts) behaves exactly as before; the video, summary, study-material pages are untouched.
3. Performance (report numbers): 500-page tree, 200 KB document, 5,000 words; the editor chunk loads lazily (the main bundle does not grow); lowlight loads only when used.
4. Fill the Note rows in docs/firestore-budget.md from window.__fsUsage() on a real session (numbers, not guesses).
5. Docs: security.md (threat model, key handling, what is plaintext), deploy.md (new env var and deploy order), google-workspace.md (page blobs), keyboard-shortcuts.md.
6. grep for `as any` / `catch (e: any)` in every new file and fix.
7. Run typecheck, lint, test, build and report real output.
```

**Deploy (in this order):**

```
# 1. Rules and index first (new collections are denied until rules exist, so this is safe before the app)
firebase login
firebase use <your-project-id>
firebase deploy --only firestore:rules,firestore:indexes

# 2. NOTES_ENCRYPTION_KEY on BOTH hosts, same value
#    Vercel: Project -> Settings -> Environment Variables (Production + Preview), then redeploy
#    Hostinger: add it to the Node app environment, then restart

# 3. Deploy the app, then smoke-test: sign in -> Note -> new page -> type -> reload
#    -> Firestore console shows ciphertext only
```

The Trash index can take a few minutes to build; the Trash view should show "still preparing" until it is ready. **Rollback:** redeploy the previous app version; data stays, and only the owner can read it.

---

## STEP L9 — Optional later (only if you miss them)

Each is independent; none blocks the module.

- Drag and drop for the page tree (dnd-kit, before/inside/after zones) and a block drag handle (`@tiptap/extension-drag-handle-react`).
- Table of contents, YouTube embed (needs CSP `frame-src` for `youtube-nocookie.com`), equations (KaTeX).
- Bookmark link previews (needs a hardened server route that blocks private addresses).
- A small database/kanban block.
- Linking a Note page to a video or study material (you said keep them separate, so only if you change your mind).

---

## 7. Manual test checklist

1. Sidebar shows **Note**; create nested pages, rename, favorite, Move to…, Up/Down, indent/outdent, trash, restore, delete permanently; try moving a page into its own child (refused).
2. Type for several minutes, reload, cut and restore the network, edit the same page in two tabs (conflict banner, nothing lost).
3. Firestore console: titles, tags, excerpts and bodies are unreadable ciphertext; an admin account cannot read them.
4. Paste a very long text: the Drive dialog appears; test "Save in Drive", "Keep in Firebase", and "Connect Google Drive" with Google disconnected.
5. Every block: `/` menu, "+" button, selection toolbar, table, toggle, callout, code, checklist, image URL.
6. Templates create new pages; save and delete your own; search finds by title, tag and excerpt.
7. Video notes, summaries and study materials behave exactly as before.
8. 360, 768, 1024, 1280, 1536 px, light and dark, phone keyboard with the `/` menu.

## 8. Definition of done (every step)

1. `npm run typecheck` zero errors, `npm test` green, `npm run lint` runs, `npm run build` succeeds.
2. The step's manual test passes; nothing existing regressed.
3. No scope widened; no secret, key or note text logged or committed; no second editor; no new state library.
4. The report lists files changed (by folder structure), read/write cost, real command output and anything uncertain.

## 9. Quick summary

- **"Note" in the sidebar**, route `/notes`, fully separate from video notes (different collections, no links).
- **Light feature set:** nested pages, `/` menu, selection toolbar, checklists, tables, code, callouts, toggles, image URLs, 7 templates, favorites, recents, private tags, archive, trash, search.
- **Free plan:** metadata and bodies are separate documents; tree ≤ 500 reads per session (cached); 1 read per page; ≤ 6 writes per minute while typing.
- **Google Drive:** pages over about 20 KB trigger an ask-first dialog (Save in Drive / Connect Google Drive / Keep in Firebase); never blocks typing and never loses text.
- **Encryption:** titles, tags, excerpts and bodies are encrypted in the browser with a per-user key wrapped by `NOTES_ENCRYPTION_KEY`, which must be identical on Vercel and Hostinger.
- **Cut for now:** database/kanban, equations, TOC, embeds, bookmark previews, covers, drag and drop, links to videos.
