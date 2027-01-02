"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  BookmarkPlus,
  BookOpenCheck,
  Compass,
  FilePlus2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Library,
  Link2,
  ListPlus,
  ListVideo,
  NotebookPen,
  PlayCircle,
  Settings,
  ShieldCheck,
  Target,
  Upload,
  Youtube,
  Bell,
  Share2,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useAuth } from "@/components/auth/AuthProvider";
import { usePlan } from "@/components/plan/PlanProvider";
import { useAllVideosContext } from "@/components/video/AllVideosProvider";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useQuickActions } from "./QuickActions";
import { adminNav, settingsNav, studentNav } from "@/lib/navigation/navConfig";
import {
  getLoadedSearchSnapshot,
  subscribeLoadedSearchCache,
} from "@/lib/loadedSearchCache";
import {
  buildCommandIndex,
  canToggleCommandPalette,
  filterCommandItems,
  isCommandPaletteShortcut,
  type CommandPaletteItem,
} from "@/lib/commandSearch";

function iconFor(key: string) {
  switch (key) {
    case "video-add": return Youtube;
    case "playlist-add": return ListPlus;
    case "import-playlist": return Upload;
    case "note-add":
    case "item:note":
    case "nav:/notes":
      return NotebookPen;
    case "bookmark-add": return BookmarkPlus;
    case "import-bookmarks": return Link2;
    case "material-add": return FilePlus2;
    case "goal-add":
    case "item:goal":
    case "nav:/goals":
      return Target;
    case "nav:/dashboard": return LayoutDashboard;
    case "nav:/playlists":
    case "item:playlist":
      return ListVideo;
    case "nav:/library": return Library;
    case "nav:/bookmarks":
    case "item:bookmark":
      return Bookmark;
    case "nav:/study-materials":
    case "item:document":
      return FileText;
    case "nav:/shared": return Share2;
    case "nav:/learning": return GraduationCap;
    case "nav:/roadmap":
    case "item:roadmap":
      return BookOpenCheck;
    case "nav:/notifications": return Bell;
    case "nav:/settings": return Settings;
    case "nav:/admin": return ShieldCheck;
    case "item:video": return PlayCircle;
    default: return Compass;
  }
}

function hasOtherOpenOverlay(): boolean {
  return (
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"], .driver-popover',
    ) !== null
  );
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBeforeOpen?: () => void;
}

export function CommandPalette({ open, onOpenChange, onBeforeOpen }: CommandPaletteProps) {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const { isOnline } = useConnectivity();
  const quick = useQuickActions();
  const allVideos = useAllVideosContext();
  const plan = usePlan();
  const uid = user?.uid;

  const loadedCache = React.useSyncExternalStore(
    subscribeLoadedSearchCache,
    () => getLoadedSearchSnapshot(uid),
    () => getLoadedSearchSnapshot(undefined),
  );

  const [query, setQuery] = React.useState("");
  const openRef = React.useRef(open);
  const hasUserRef = React.useRef(Boolean(uid));
  const onBeforeOpenRef = React.useRef(onBeforeOpen);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) setQuery("");
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  React.useEffect(() => {
    openRef.current = open;
    hasUserRef.current = Boolean(uid);
    onBeforeOpenRef.current = onBeforeOpen;
  }, [open, uid, onBeforeOpen]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || !isCommandPaletteShortcut(event)) return;
      const canToggle = canToggleCommandPalette({
        hasUser: hasUserRef.current,
        paletteOpen: openRef.current,
        otherOverlayOpen: hasOtherOpenOverlay(),
      });
      if (!canToggle) return;
      event.preventDefault();
      if (openRef.current) {
        handleOpenChange(false);
      } else {
        onBeforeOpenRef.current?.();
        handleOpenChange(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [handleOpenChange]);

  const videos = React.useMemo(
    () => (uid && allVideos.uid === uid ? allVideos.videos : []),
    [uid, allVideos.uid, allVideos.videos],
  );
  const sharedPlaylists = React.useMemo(
    () => (uid && allVideos.uid === uid ? allVideos.playlists : []),
    [uid, allVideos.uid, allVideos.playlists],
  );
  const planData = plan.data.uid === uid ? plan.data : null;

  const allItems = React.useMemo(
    () =>
      buildCommandIndex({
        isAdmin,
        isOnline,
        studentNav,
        settingsNav,
        adminNav,
        videos,
        sharedPlaylists,
        personalPlaylists: loadedCache.personalPlaylists,
        goals: planData?.goals ?? [],
        roadmaps: planData?.roadmaps ?? [],
        links: planData?.links ?? [],
        documents: loadedCache.documents,
        notes: loadedCache.notes,
      }),
    [
      isAdmin,
      isOnline,
      videos,
      sharedPlaylists,
      loadedCache.personalPlaylists,
      loadedCache.documents,
      loadedCache.notes,
      planData?.goals,
      planData?.roadmaps,
      planData?.links,
    ],
  );

  const grouped = React.useMemo(() => filterCommandItems(allItems, query), [allItems, query]);

  const runItem = React.useCallback(
    (item: CommandPaletteItem) => {
      if (item.disabled) return;
      handleOpenChange(false);

      if (item.actionId === "add-video") {
        window.setTimeout(() => quick.openAddVideo(), 0);
        return;
      }
      if (item.actionId === "add-playlist") {
        window.setTimeout(() => quick.openAddPlaylist(), 0);
        return;
      }
      if (item.externalUrl) {
        window.open(item.externalUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (item.href) {
        router.push(item.href);
      }
    },
    [handleOpenChange, quick, router],
  );

  const renderGroup = (heading: string, entries: CommandPaletteItem[]) => {
    if (entries.length === 0) return null;
    return (
      <CommandGroup heading={heading}>
        {entries.map((item) => {
          const Icon = iconFor(item.iconKey);
          return (
            <CommandItem
              key={item.id}
              value={item.id}
              disabled={item.disabled}
              onSelect={() => runItem(item)}
            >
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
              {item.subtitle && (
                <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
                  {item.subtitle}
                </span>
              )}
              {item.disabled && item.disabledHint && (
                <span className="shrink-0 text-xs text-muted-foreground">{item.disabledHint}</span>
              )}
            </CommandItem>
          );
        })}
      </CommandGroup>
    );
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      commandProps={{ shouldFilter: false, label: "Command palette", loop: true }}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Type a page, create action, or loaded item…"
        aria-label="Search commands and loaded items"
      />
      <CommandList>
        <CommandEmpty>No matching commands or loaded items.</CommandEmpty>
        {renderGroup("Create", grouped.create)}
        {grouped.create.length > 0 && grouped.navigate.length > 0 && <CommandSeparator />}
        {renderGroup("Navigate", grouped.navigate)}
        {(grouped.create.length > 0 || grouped.navigate.length > 0) && grouped.loaded.length > 0 && (
          <CommandSeparator />
        )}
        {renderGroup("Loaded items", grouped.loaded)}
      </CommandList>
      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span>Searches loaded items without extra reads</span>
        <span className="hidden sm:inline">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">Ctrl+K</kbd> to toggle
        </span>
      </div>
    </CommandDialog>
  );
}
