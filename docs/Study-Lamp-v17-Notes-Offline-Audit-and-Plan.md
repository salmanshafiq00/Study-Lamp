# Study Lamp v17: Offline notes, Stage 0 audit and implementation plan

No project code was changed. Stop here until you approve the decisions in section 5.

**Evidence labels**

- **[Run]**: reproduced with a small script against the real module, using stubs or a fake IndexedDB.
- **[Code]**: found by reading the code.
- **[Verify]**: needs a browser, a real Firebase project, Drive or the emulator.

**Baseline (scratch copy, `xlsx` removed because it was not installable from its usual source)**

| Command | Result |
|---|---|
| `npm run typecheck` | 11 errors, all from the missing `xlsx` |
| `npm test` | 1720 of 1723 pass. The 3 failing files are `documentViewerUtils`, `pdfAssets`, `documentText` (install was without `xlsx` and install scripts) |
| `npm run lint` | 111 problems (103 errors, 8 warnings) across the repo |
| `npm run build` | Not run |

Run all four on your machine before Stage 1 to get the true baseline.

---

## 1. Verdict

The v16 foundation is good: encrypted drafts, revision checks, a background sender and conflict copies all exist. Do not rebuild it.

It can still lose text in five ways, and unpinned notes stay readable offline through **three** caches, not one.

| Cache | Holds | Unpinned notes today |
|---|---|---|
| `offlineBodies` (your IndexedDB) | Device-encrypted bodies | Up to 30 kept automatically |
| Firestore persistent cache | Encrypted bodies, queued writes | Every body ever read, until evicted |
| Blob client local store | Drive-backed envelopes | Every Drive note ever opened |

## 2. How it works today

1. **Open:** `PageEditor` takes `holdOpenNote`, then loads the body and the draft together.
2. **Load:** `loadBody` reads `offlineBodies`, then the Firestore cache, then the server. Drive bodies go through `blobClient.readThrough` (local copy first).
3. **Autosave:** `SaveController` writes a draft 600 ms after typing stops, and saves to the server after 2 s idle, at most every 10 s.
4. **Local protection:** drafts and bodies use AES-GCM with a non-extractable device key. The note key is cached encrypted with it.
5. **Offline writes:** `awaitFirestoreWrite` returns "queued"; the draft is kept until confirmed.
6. **Background send:** `DraftSyncManager` calls `syncPendingDrafts` on start, reconnect, visibility and "Firestore settled".
7. **Pinning:** page IDs in `localStorage`; `OfflineNotesManager` downloads and refreshes them.
8. **Sharing:** read-only encrypted snapshots. There is no co-editing, so no offline edits of other people's notes.

## 3. Findings

### 3.1 What already works (keep)

- Drafts are encrypted and are not deleted because of age.
- The sender works without reopening the note, while the app is open.
- Draft decisions use revision and content, not `updatedAt`.
- Firestore rules require `rev + 1` for inline bodies.
- Conflicts produce a copy. Trashed or deleted pages offer "Restore as new note".
- "Remove offline copies" keeps drafts.
- Per-page Web Locks serialize draft work.

### 3.2 Incorrect: can lose or overwrite text

| ID | Problem | Cause | Evidence |
|---|---|---|---|
| **D1** | Continuous typing writes no draft. A crash loses everything since the last 600 ms pause | `change()` restarts the timer on every keystroke | [Run] 30 s of typing every 300 ms: 0 drafts |
| **D2** | Leaving the page while offline does not force the draft to disk. This includes "Reload" for an app update | `flush()` returns on offline without `saveDraft` | [Run] 0 drafts after `flush()` |
| **D3** | Two tabs on one note: tab B overwrites tab A's draft, and A's confirmed save then deletes B's | One key `uid:pageId`; `clearDraft` does not compare content | [Run] B's draft ended as `null` |
| **D4** | Drive-backed note: a stale device can overwrite newer text **and report success** | The blob is written before the revision rule runs. After the rejection, `saveBody` re-reads the blob, sees its own text and returns `confirmed: true` | [Code] `saveBody`; [Verify] with two devices |
| **D5** | Drive-backed note can open old content labelled with the new revision; the next save overwrites the newer text | `readThrough` returns the local blob without comparing versions | [Code] `blobClient.ts`, `decodeNoteBodySnapshot` |
| **D6** | A different account signing in deletes the previous user's unsent drafts with no prompt, for example after a session expired | `wipeIfAccountChanged` uses `keepDrafts: false` | [Code] |
| **D7** | Signing out online never tries to send drafts, then asks you to lose them | `waitForPendingBeforeWipe` skips `syncPendingDrafts` | [Code] |
| **D8** | If a draft cannot be decrypted or read, the editor shows server text, and typing overwrites the draft | `loadDraft` returns `null` for both "none" and "failed" | [Code] |

A Drive blob left dirty after a failed save is also re-uploaded later with no revision check (part of D4).

### 3.3 Incorrect: background sync

| ID | Problem | Evidence |
|---|---|---|
| **S1** | A draft that cannot be sent retries every 5 s for as long as the app is open. The sender's own "settled" event schedules the next run | [Run] 62 server reads in about 305 simulated seconds for one deleted-page draft. That is about 17,000 a day per open app, against 50,000 free reads |
| **S2** | A draft too large for inline storage is rejected by rules and retried forever, with no message | [Code] the sender ignores `planPageStorage` |
| **S3** | A conflict copy can be duplicated after a crash, or leave empty "(offline copy)" pages after a failed save | [Code] random page ID each attempt |
| **S4** | The copy save has no time limit while the browser says online, and holds the lock | [Code] `queueOffline: false` |
| **S5** | After the state becomes "unreachable", sync may wait until you switch tabs or the browser fires `online` | [Code]; [Verify] |

### 3.4 Incorrect or incomplete: selective offline

| ID | Problem |
|---|---|
| **C1** | `AUTO_CACHE_NOTES_LIMIT = 30` keeps unpinned notes offline by default |
| **C2** | Firestore and blob caches also serve unpinned notes (table in section 1) |
| **C3** | Unpinning does not delete the local copy. Turning off "all notes" keeps every copy |
| **C4** | The 100 MB cap can evict **pinned** notes silently |
| **C5** | A Drive note that is offline and uncached shows an error, even when a draft exists |
| **C6** | A new subpage of a pinned note is not pinned |
| **C7** | A full wipe leaves note pin IDs and the "all notes" flag in `localStorage` |

### 3.5 Security gaps

- **X1:** legacy drafts in the `json` field stay plaintext until rewritten.
- **X2:** share keys read with `getDoc` are likely kept in the Firestore persistent cache beside the ciphertext, so a revoked share could stay readable on that device. [Verify]
- **X3:** drafts rely on best-effort browser storage. Persistent storage is requested only by a manual button.

## 4. Needs testing before any claim

- Real browser restart while offline, with Android and iPhone PWA cold start.
- Two devices editing one Drive-backed note (confirms D4 and D5).
- Draft survival when the tab is killed by the OS.
- Shared-device mode: a note created offline loses its page record on reload because Firestore is memory-only there.
- Rules tests for revoked, expired and wrong-email shares.

## 5. Decisions for you to approve

| # | Question | Recommendation | Alternative and cost |
|---|---|---|---|
| Q1 | How to block unpinned notes offline? | An app-level check. It is a product rule, not a security boundary: ciphertext remains in Firestore's cache | A second memory-only Firestore instance: stronger, but more auth and sync complexity |
| Q2 | Two tabs, one note? | One editing tab. Others are read-only with "Edit here" | A draft per tab: both can type, more conflict copies |
| Q3 | How to make Drive saves safe? | A new blob per save, `pageId_random`; Firestore `key` points to it | A version check in the blob API: still not atomic with Firestore |
| Q4 | Another account signs in with drafts present? | Wipe caches but keep the other user's encrypted drafts and device key. Shared-device mode wipes after a warning | Delete as now, with a warning (impossible if the session already expired) |
| Q5 | Excerpts of unpinned notes offline? | Keep them: the list needs them. Say so in Settings | Hide excerpts offline |
| Q6 | Add `fake-indexeddb` as a test-only dependency? | Yes. It is not a storage layer | Hand-written fakes |

One change to your order: **D4 and D5 are conflict work, but they silently destroy text, so I put them in Stage 1.**

---

## 6. Staged plan

Each stage is one pull request. Do not start the next until its "Done when" passes.

### Stage 1: Draft durability and data loss

**1a. Draft writes (D1, D2, D8)**

Files: `saveController.ts`, `saveController.test.ts`, `drafts.ts`, `PageEditor.tsx`

- Change the draft timer to a throttle: start it only when none is pending, so a draft is written at least every 600 ms.
- Make `flush()` persist the latest draft **first**, before waiting on `busy` or checking the connection. The throttle is the real guarantee, because `pagehide` does not wait for async work.
- Make `loadDraft` return `none`, `ok` or `unreadable`. On `unreadable`, stash the record untouched and show "Needs your attention".
- Request persistent storage on the first draft write (X3).

**1b. One writer and safe delete (D3)**

Files: `drafts.ts`, `saveController.ts`, `PageEditor.tsx`, `draftSync.ts`

- Replace the shared open-note lock with an exclusive editor lock. A second tab is read-only; "Edit here" asks the owner to flush and release.
- `clearDraft` takes the digest of the confirmed content and deletes only on a match.
- Without Web Locks, the digest check still protects the draft.

**1c. Drive-backed saves (D4, D5)**

Files: `data.ts`, `blobClient.ts`, `blobClientBrowser.ts`

- Write each save to a new key such as `{pageId}_{12 random chars}`. This fits the existing `BLOB_KEY_PATTERN` (80 characters, no dots) and the current rules.
- Order: upload, then `setDoc` with `rev + 1`, then delete the old blob only after the server confirms.
- On rejection, delete your new blob and raise `NoteConflictError`. Never compare against a blob you just wrote.
- Existing notes with `key = pageId` still open. Read them from Drive when the cached version differs from `body.version`.
- Permanent delete and draft recovery must use `bodyRef.key`, not `pageId`.

**1d. Sign-out and account switch (D6, D7)**

Files: `wipe.ts`, `AuthProvider.tsx`, `drafts.ts`

- Before sign-out: flush the editor, run `syncPendingDrafts`, then count again.
- Apply your Q4 choice. Never let the 4 s timeout race delete drafts.

**Regressions to watch:** more IndexedDB writes while typing (measure on a low-end phone); leftover Drive blobs if a delete fails; the second-tab read-only state getting stuck.

**Tests:** continuous typing; offline `flush()`; two-tab overwrite; stale Drive save rejected and the other text intact; old `pageId` blob opens; sign-out sends first; account switch keeps drafts.

**Done when:** all new tests pass, and on two real devices a stale Drive edit produces "(offline copy)" with both texts present.

### Stage 2: Selective offline availability

Files: `offlineNotes.ts`, `drafts.ts`, `data.ts`, `blobClient.ts`, `offlineNotesSync.ts`, `notesStore.tsx`, `PageTree.tsx`, `PageEditor.tsx`, `OfflineCenterCard.tsx`

- Add one pure rule: `isOfflineAllowed = pinned || makeAllEnabled`.
- Apply it inside `saveOfflineBody`, so every caller follows it. Bodies of other notes stay only in memory for the session.
- In `loadBody`, when not online and not allowed, return "not available offline" without using the Firestore or blob cache. A draft, when present, is still shown.
- When online, keep the cache-first paint so v16 loading speed does not regress.
- Remove `AUTO_CACHE_NOTES_LIMIT` eviction.
- Unpin and "all notes off": delete the unpinned copies and clean blob copies. Never touch drafts or dirty blobs.
- The cap never evicts pinned notes. It refuses the new download and says why.
- New subpages of a pinned note inherit the pin.
- One-time migration: delete existing unpinned copies, with a short notice.
- Clear note pins and the flag on a full wipe (C7).

**Regressions:** people used to "recent notes work offline" will see less; the open editor must keep working when the network drops; duplicate, export and share need a clear message when the source is unavailable (today duplicate can create an empty copy).

**Done when:** after a fresh offline start, a pinned note opens and edits; an unpinned one says it is not available; an unpinned note with a draft shows the draft.

### Stage 3: Sync and conflicts

Files: `draftSync.ts`, `draftDecision.ts`, `DraftSyncManager.tsx`, `connectivity.ts`, `offlineWrite.ts`

- **Stop the loop (S1):** the sender must not reschedule itself from its own "settled" event.
- Back off per draft: 5 s, 15 s, 60 s, 5 min. Reset on reconnect or a manual retry.
- Classify failures: *temporary* (retry) or *needs attention* (too large, permission denied, deleted page). The second kind waits for the user.
- Run `planPageStorage` in the sender. For too-large drafts, offer Drive (S2).
- Derive the copy's page ID from the draft key and content digest. `createPage` already accepts `pageId`, so a rerun reuses the page (S3).
- Delete the draft only after the copy's page **and** body are confirmed. Use a 5 s limit (S4).
- While "unreachable", probe again with backoff (S5).

**Regressions:** a real temporary error waiting too long; old empty copies are not cleaned up automatically.

**Done when:** one permanently failing draft causes no repeated reads while idle; killing the app mid-copy yields exactly one copy.

### Stage 4: Status UI, security and PWA

Files: `SyncStatusChip.tsx`, `NoteStatusBar.tsx`, `PageTree.tsx`, `noteShares.ts`, `drafts.ts`, `OfflineCenterCard.tsx`, `public/sw.js` only if a test fails

- Three states everywhere: **Saved**, **Saved on this device**, **Needs attention**.
- Per-note icon: available offline, downloading, not downloaded.
- List each blocked draft with its reason and actions: retry, save as new note, export. Discarding needs a confirmation.
- Re-encrypt legacy plaintext drafts on read (X1).
- Read shares and share keys from the server only, and confirm what stays cached (X2).

**Done when:** every draft state is visible and has an action, at 360 px and on desktop.

### Stage 5: Testing and documentation

| Scenario from your brief | Automated | Manual |
|---|---|---|
| Pinned note offline read and edit | policy tests | yes |
| Unpinned note, network drops while editing | controller tests | yes |
| Refresh and restart offline | fake IndexedDB | yes |
| Sync without reopening | sender tests | yes |
| Failed and duplicate uploads | sender tests | |
| Revision conflicts | decision and Drive tests | two devices |
| Shared-note permissions | emulator rules tests [Verify] | yes |
| Drive-backed notes | blob client tests | real Drive |
| Sign-out and account switch | wipe tests | yes |
| PWA cold start and update while editing | | Android, iPhone, desktop |

Then run `typecheck`, `lint`, `test`, `build`, report real output, and add an "implemented" section to the v16 document: retained, fixed, new, files, decisions, results, limitations.

---

## 7. Limitations that will remain

- Drafts sync only while the app is open. The service worker has no access to the sign-in or note keys, and this plan keeps it that way.
- The browser or OS can still delete site storage.
- Text typed in the last fraction of a second before a crash can be lost.
- A revoked share cannot remove copies someone already saved.
- Offline restrictions on unpinned notes are behaviour, not protection against someone with developer tools.

## 8. To start

Reply with "approve, start Stage 1", or list the decisions (Q1 to Q6) you want changed.
