# Keyboard shortcuts

All shortcuts are defined in **one place**: `SHORTCUTS` in `src/lib/shortcuts.ts`. The key handler
(`components/shortcuts/ShortcutsProvider.tsx`) and the help dialog (press `?`) both read that list, so
changing a key there changes it everywhere. Add a test line in `src/lib/shortcuts.test.ts` if you add one.

## Keys

| Group | Key | Action |
|---|---|---|
| Video player | `Space` / `K` | Play / pause |
| | `J` / `L` | Back / forward 10 s |
| | `←` / `→` | Back / forward 5 s |
| | `Shift+↑` / `Shift+↓` | Volume up / down |
| | `M` | Mute |
| | `F` | Full screen |
| | `<` or `[` / `>` or `]` | Slower / faster |
| | `0` to `9` | Jump to 0% to 90% |
| Playlist | `Shift+N` / `Shift+P` | Next / previous video |
| Quick actions | `A` | Save a video |
| | `C` | Create a playlist |
| | `/` | Search |
| | `?` | Show the shortcut list |
| Go to | `G` then `D` `P` `L` `M` `C` `W` `F` `O` `R` `S` | Home, Playlists, Library, Study Materials, Continue Learning, Watch Later, Favorites, Goals, Roadmap, Settings |

## Rules

- Nothing fires while you type (input, textarea, select, editor). `Esc` leaves a text box.
- Nothing fires while a dialog, menu, select list or guided tour is open.
- Combos with Ctrl, Cmd or Alt are never used, so browser shortcuts keep working.
- Plain `↑` / `↓` are not used (they scroll the page). Volume is `Shift+↑` / `Shift+↓`.
- Player keys only act when a controllable player is on the page (YouTube or Google Drive video).
  Facebook / Vimeo embeds cannot be controlled from outside the iframe.
- When the user clicks **inside** the YouTube frame, the browser sends keys to YouTube, whose own
  shortcuts (K, J, L, M, F, arrows, 0-9) are the same. Click outside the frame to use the app's keys again.
- Users can switch shortcuts off in Settings > General (stored in this browser only, no Firestore write).
- Every shortcut that creates something only opens the existing dialog. Nothing is saved by a key press.
