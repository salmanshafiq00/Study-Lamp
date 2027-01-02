import { getVideoWatchHref } from "@/lib/videoRoutes";
import type {
  Goal,
  LearningRoadmap,
  LinkBookmark,
  Playlist,
  VideoWithState,
} from "@/types";
import type {
  LoadedDocumentItem,
  LoadedNoteItem,
  LoadedPersonalPlaylist,
} from "@/lib/loadedSearchCache";

export type CommandItemGroup = "Create" | "Navigate" | "Loaded items";
export type CommandLoadedKind = "video" | "playlist" | "note" | "document" | "bookmark" | "goal" | "roadmap";

export interface CommandPaletteItem {
  id: string;
  group: CommandItemGroup;
  label: string;
  subtitle?: string;
  keywords?: string[];
  href?: string;
  externalUrl?: string;
  actionId?: "add-video" | "add-playlist";
  iconKey: string;
  loadedKind?: CommandLoadedKind;
  disabled?: boolean;
  disabledHint?: string;
}

export interface ShortcutKeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/** True only for plain Ctrl+K / Cmd+K (never Ctrl+Shift+K, Ctrl+Alt+K, etc.). */
export function isCommandPaletteShortcut(event: ShortcutKeyLike): boolean {
  if (!(event.ctrlKey || event.metaKey)) return false;
  if (event.altKey || event.shiftKey) return false;
  return event.key.toLowerCase() === "k";
}

export function canToggleCommandPalette(opts: {
  hasUser: boolean;
  paletteOpen: boolean;
  otherOverlayOpen: boolean;
}): boolean {
  if (!opts.hasUser) return false;
  if (opts.paletteOpen) return true;
  return !opts.otherOverlayOpen;
}

export interface NavEntryLike {
  href: string;
  label: string;
  shortLabel?: string;
  adminOnly?: boolean;
}

export interface AdminNavGroupLike {
  section: string;
  items: NavEntryLike[];
}

export interface BuildCommandIndexInput {
  isAdmin: boolean;
  isOnline: boolean;
  studentNav: readonly NavEntryLike[];
  settingsNav: readonly NavEntryLike[];
  adminNav: readonly AdminNavGroupLike[];
  videos: readonly VideoWithState[];
  sharedPlaylists: readonly Playlist[];
  personalPlaylists: readonly LoadedPersonalPlaylist[];
  goals: readonly Goal[];
  roadmaps: readonly LearningRoadmap[];
  links: readonly LinkBookmark[];
  documents: readonly LoadedDocumentItem[];
  notes: readonly LoadedNoteItem[];
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function buildCommandIndex(input: BuildCommandIndexInput): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];

  // 1. Create actions (matching CreateSheet + QuickActions).
  items.push(
    {
      id: "create:video",
      group: "Create",
      label: "Add video",
      subtitle: "Save a YouTube, Facebook, Vimeo, or Drive video",
      keywords: ["save video", "new video", "add", "youtube"],
      actionId: "add-video",
      iconKey: "video-add",
    },
    {
      id: "create:playlist",
      group: "Create",
      label: "Create playlist",
      subtitle: "Start a new personal playlist",
      keywords: ["new playlist", "course"],
      actionId: "add-playlist",
      iconKey: "playlist-add",
    },
    {
      id: "create:import-playlist",
      group: "Create",
      label: "Import playlist",
      subtitle: "Bring in a whole YouTube or Facebook playlist",
      keywords: ["bulk import", "youtube playlist"],
      href: "/playlists/import",
      iconKey: "import-playlist",
      disabled: !input.isOnline,
      disabledHint: "Offline",
    },
    {
      id: "create:note",
      group: "Create",
      label: "Create note",
      subtitle: "Open a blank encrypted note",
      keywords: ["new note", "write", "page"],
      href: "/notes?new=1",
      iconKey: "note-add",
    },
    {
      id: "create:bookmark",
      group: "Create",
      label: "Add bookmark",
      subtitle: "Save a web page or article",
      keywords: ["save link", "new bookmark", "url"],
      href: "/bookmarks?add=1",
      iconKey: "bookmark-add",
    },
    {
      id: "create:import-bookmarks",
      group: "Create",
      label: "Import bookmarks",
      subtitle: "Import browser bookmarks HTML",
      keywords: ["html", "bookmarks"],
      href: "/bookmarks?import=1",
      iconKey: "import-bookmarks",
    },
    {
      id: "create:material",
      group: "Create",
      label: "Add study material",
      subtitle: "Import a PDF, Word, PowerPoint, or Excel file",
      keywords: ["upload", "pdf", "docx", "xlsx", "drive", "document"],
      href: "/study-materials?add=1",
      iconKey: "material-add",
      disabled: !input.isOnline,
      disabledHint: "Offline",
    },
    {
      id: "create:goal",
      group: "Create",
      label: "Add goal",
      subtitle: "Set a learning target with a deadline",
      keywords: ["new goal", "target", "deadline"],
      href: "/goals?add=1",
      iconKey: "goal-add",
    },
  );

  // 2. Navigation destinations (preserving all URLs).
  for (const item of input.studentNav) {
    items.push({
      id: `nav:${item.href}`,
      group: "Navigate",
      label: item.label,
      subtitle: item.shortLabel && item.shortLabel !== item.label ? item.shortLabel : undefined,
      keywords: item.shortLabel ? [item.shortLabel] : undefined,
      href: item.href,
      iconKey: `nav:${item.href}`,
    });
  }
  items.push({
    id: "nav:/notifications",
    group: "Navigate",
    label: "Notifications",
    href: "/notifications",
    iconKey: "nav:/notifications",
  });
  for (const item of input.settingsNav) {
    if (item.adminOnly && !input.isAdmin) continue;
    items.push({
      id: `nav:${item.href}`,
      group: "Navigate",
      label: `Settings: ${item.label}`,
      keywords: ["settings", item.label],
      href: item.href,
      iconKey: "nav:/settings",
    });
  }
  if (input.isAdmin) {
    for (const group of input.adminNav) {
      for (const item of group.items) {
        items.push({
          id: `nav:${item.href}`,
          group: "Navigate",
          label: `Admin: ${item.label}`,
          subtitle: group.section,
          keywords: ["admin", group.section, item.label],
          href: item.href,
          iconKey: "nav:/admin",
        });
      }
    }
  }

  // 3. Already-loaded items (zero Firestore reads).
  const seenPlaylists = new Set<string>();
  for (const playlist of input.personalPlaylists) {
    if (!playlist.id || seenPlaylists.has(`personal:${playlist.id}`)) continue;
    seenPlaylists.add(`personal:${playlist.id}`);
    items.push({
      id: `item:playlist:personal:${playlist.id}`,
      group: "Loaded items",
      loadedKind: "playlist",
      label: playlist.title,
      subtitle:
        typeof playlist.videoCount === "number"
          ? `Playlist · ${playlist.videoCount} video${playlist.videoCount === 1 ? "" : "s"}`
          : "Playlist",
      href: `/playlists/${playlist.id}`,
      iconKey: "item:playlist",
    });
  }
  for (const video of input.videos) {
    if (video.source === "personal" && video.playlistId && !seenPlaylists.has(`personal:${video.playlistId}`)) {
      seenPlaylists.add(`personal:${video.playlistId}`);
      items.push({
        id: `item:playlist:personal:${video.playlistId}`,
        group: "Loaded items",
        loadedKind: "playlist",
        label: video.playlistTitle || "Playlist",
        subtitle: "Playlist",
        href: `/playlists/${video.playlistId}`,
        iconKey: "item:playlist",
      });
    }
  }
  for (const playlist of input.sharedPlaylists) {
    if (!playlist.id || seenPlaylists.has(`shared:${playlist.id}`)) continue;
    seenPlaylists.add(`shared:${playlist.id}`);
    items.push({
      id: `item:playlist:shared:${playlist.id}`,
      group: "Loaded items",
      loadedKind: "playlist",
      label: playlist.title,
      subtitle: "Shared playlist",
      href: `/library?playlist=${encodeURIComponent(playlist.id)}`,
      iconKey: "item:playlist",
    });
  }

  for (const video of input.videos) {
    items.push({
      id: `item:video:${video.source ?? "shared"}:${video.id}`,
      group: "Loaded items",
      loadedKind: "video",
      label: video.title,
      subtitle: video.playlistTitle ? `Video · ${video.playlistTitle}` : "Video",
      keywords: [video.playlistTitle ?? "", video.creatorName ?? ""].filter(Boolean),
      href: getVideoWatchHref(video),
      iconKey: "item:video",
    });
  }

  for (const note of input.notes) {
    items.push({
      id: `item:note:${note.id}`,
      group: "Loaded items",
      loadedKind: "note",
      label: note.title || "Untitled",
      subtitle: note.tags && note.tags.length > 0 ? `Note · ${note.tags.join(", ")}` : "Note",
      keywords: note.tags,
      href: `/notes/${note.id}`,
      iconKey: "item:note",
    });
  }

  for (const doc of input.documents) {
    items.push({
      id: `item:doc:${doc.id}`,
      group: "Loaded items",
      loadedKind: "document",
      label: doc.title,
      subtitle: `Material · ${doc.fileType.toUpperCase()}`,
      keywords: [doc.fileType],
      href: `/study-materials/${doc.id}`,
      iconKey: "item:document",
    });
  }

  for (const link of input.links) {
    const host = hostOf(link.url);
    items.push({
      id: `item:link:${link.id}`,
      group: "Loaded items",
      loadedKind: "bookmark",
      label: link.title || link.url,
      subtitle: host ? `Bookmark · ${host}` : "Bookmark",
      keywords: [link.url, ...(link.tags ?? [])],
      externalUrl: link.url,
      href: "/bookmarks",
      iconKey: "item:bookmark",
    });
  }

  for (const goal of input.goals) {
    items.push({
      id: `item:goal:${goal.id}`,
      group: "Loaded items",
      loadedKind: "goal",
      label: goal.title,
      subtitle: goal.completed
        ? "Goal · Completed"
        : goal.targetDate
          ? `Goal · Due ${goal.targetDate}`
          : "Goal · Active",
      href: `/goals?goal=${encodeURIComponent(goal.id)}`,
      iconKey: "item:goal",
    });
  }

  for (const roadmap of input.roadmaps) {
    if (roadmap.archivedAt) continue;
    const firstStep = roadmap.steps?.[0]?.title;
    items.push({
      id: `item:roadmap:${roadmap.id}`,
      group: "Loaded items",
      loadedKind: "roadmap",
      label: firstStep ? `Roadmap (${roadmap.level}) — ${firstStep}` : `Roadmap (${roadmap.level})`,
      subtitle: `${roadmap.steps?.length ?? 0} steps`,
      keywords: roadmap.steps?.map((step) => step.title).slice(0, 6),
      href: "/roadmap",
      iconKey: "item:roadmap",
    });
  }

  return items;
}

function scoreMatch(item: CommandPaletteItem, tokens: string[]): number {
  const label = item.label.toLowerCase();
  const subtitle = (item.subtitle ?? "").toLowerCase();
  const keywords = (item.keywords ?? []).join(" ").toLowerCase();
  const haystack = `${label} ${subtitle} ${keywords}`;

  for (const token of tokens) {
    if (!haystack.includes(token)) return 0;
  }

  let score = 1;
  const full = tokens.join(" ");
  if (label === full) score += 100;
  else if (label.startsWith(full)) score += 60;
  else if (label.includes(full)) score += 35;

  for (const token of tokens) {
    if (label.startsWith(token)) score += 15;
    else if (label.includes(token)) score += 8;
    else if (subtitle.includes(token)) score += 3;
  }

  return score;
}

export interface GroupedCommandResults {
  create: CommandPaletteItem[];
  navigate: CommandPaletteItem[];
  loaded: CommandPaletteItem[];
}

export function filterCommandItems(
  items: readonly CommandPaletteItem[],
  query: string,
  options?: { emptyNavLimit?: number; maxLoaded?: number; maxActions?: number },
): GroupedCommandResults {
  const emptyNavLimit = options?.emptyNavLimit ?? 8;
  const maxLoaded = options?.maxLoaded ?? 20;
  const maxActions = options?.maxActions ?? 12;

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return {
      create: items.filter((item) => item.group === "Create").slice(0, maxActions),
      navigate: items.filter((item) => item.group === "Navigate").slice(0, emptyNavLimit),
      loaded: items.filter((item) => item.group === "Loaded items").slice(0, 6),
    };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: CommandPaletteItem; score: number }> = [];
  for (const item of items) {
    const score = scoreMatch(item, tokens);
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);

  const create: CommandPaletteItem[] = [];
  const navigate: CommandPaletteItem[] = [];
  const loaded: CommandPaletteItem[] = [];

  for (const entry of scored) {
    if (entry.item.group === "Create" && create.length < maxActions) create.push(entry.item);
    else if (entry.item.group === "Navigate" && navigate.length < maxActions) navigate.push(entry.item);
    else if (entry.item.group === "Loaded items" && loaded.length < maxLoaded) loaded.push(entry.item);
  }

  return { create, navigate, loaded };
}
