import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCommandIndex,
  canToggleCommandPalette,
  filterCommandItems,
  isCommandPaletteShortcut,
} from "./commandSearch";
import type { Goal, LearningRoadmap, LinkBookmark, Playlist, VideoWithState } from "@/types";

describe("isCommandPaletteShortcut", () => {
  it("matches Ctrl+K and Cmd+K only without Shift or Alt", () => {
    assert.equal(isCommandPaletteShortcut({ key: "k", ctrlKey: true }), true);
    assert.equal(isCommandPaletteShortcut({ key: "K", metaKey: true }), true);
    assert.equal(isCommandPaletteShortcut({ key: "k", ctrlKey: true, shiftKey: true }), false);
    assert.equal(isCommandPaletteShortcut({ key: "k", metaKey: true, altKey: true }), false);
    assert.equal(isCommandPaletteShortcut({ key: "k" }), false);
    assert.equal(isCommandPaletteShortcut({ key: "\\", ctrlKey: true }), false);
  });
});

describe("canToggleCommandPalette", () => {
  it("requires a signed-in user and respects other open overlays unless already open", () => {
    assert.equal(canToggleCommandPalette({ hasUser: false, paletteOpen: false, otherOverlayOpen: false }), false);
    assert.equal(canToggleCommandPalette({ hasUser: true, paletteOpen: false, otherOverlayOpen: true }), false);
    assert.equal(canToggleCommandPalette({ hasUser: true, paletteOpen: true, otherOverlayOpen: true }), true);
    assert.equal(canToggleCommandPalette({ hasUser: true, paletteOpen: false, otherOverlayOpen: false }), true);
  });
});

describe("buildCommandIndex and filterCommandItems", () => {
  const sampleVideos = [
    {
      id: "v1",
      playlistId: "p1",
      playlistTitle: "React Course",
      title: "Hooks Deep Dive",
      source: "personal",
    },
    {
      id: "v2",
      playlistId: "p2",
      playlistTitle: "Algorithms",
      title: "Binary Search Trees",
      source: "shared",
    },
  ] as unknown as VideoWithState[];

  const sampleSharedPlaylists = [
    { id: "p2", title: "Algorithms" },
  ] as unknown as Playlist[];

  const sampleGoals = [
    { id: "g1", title: "Finish React Course", completed: false, targetDate: "2027-02-01" },
  ] as unknown as Goal[];

  const sampleLinks = [
    { id: "l1", title: "MDN Web Docs", url: "https://developer.mozilla.org/en-US/", tags: ["web"] },
  ] as unknown as LinkBookmark[];

  const sampleRoadmaps = [
    { id: "r1", categoryId: "cat1", level: "basic", steps: [{ title: "JSX Basics", order: 0 }] },
  ] as unknown as LearningRoadmap[];

  const index = buildCommandIndex({
    isAdmin: false,
    isOnline: true,
    studentNav: [
      { href: "/dashboard", label: "Home" },
      { href: "/bookmarks", label: "Bookmarks" },
    ],
    settingsNav: [
      { href: "/settings", label: "General" },
      { href: "/settings/tags", label: "Tags", adminOnly: true },
    ],
    adminNav: [
      { section: "Admin", items: [{ href: "/admin", label: "All Users" }] },
    ],
    videos: sampleVideos,
    sharedPlaylists: sampleSharedPlaylists,
    personalPlaylists: [{ id: "p1", title: "React Course", videoCount: 4 }],
    goals: sampleGoals,
    roadmaps: sampleRoadmaps,
    links: sampleLinks,
    documents: [{ id: "d1", title: "Linear Algebra Notes.pdf", fileType: "pdf" }],
    notes: [{ id: "n1", title: "Graph Theory Summary", tags: ["cs"] }],
  });

  it("excludes admin-only settings and admin routes when not admin", () => {
    assert.equal(index.some((item) => item.href === "/settings/tags"), false);
    assert.equal(index.some((item) => item.href === "/admin"), false);
  });

  it("deduplicates personal playlists against video-derived playlists and routes videos accurately", () => {
    const p1Items = index.filter((item) => item.id === "item:playlist:personal:p1");
    assert.equal(p1Items.length, 1);
    const v1 = index.find((item) => item.id === "item:video:personal:v1");
    assert.equal(v1?.href, "/playlists/p1/v1");
    const v2 = index.find((item) => item.id === "item:video:shared:v2");
    assert.equal(v2?.href, "/video/v2?playlist=p2");
  });

  it("filters loaded items, navigation, and create actions without async calls", () => {
    const hooks = filterCommandItems(index, "hooks");
    assert.equal(hooks.loaded[0]?.id, "item:video:personal:v1");

    const mdn = filterCommandItems(index, "developer.mozilla.org");
    assert.equal(mdn.loaded[0]?.id, "item:link:l1");

    const createNote = filterCommandItems(index, "create note");
    assert.equal(createNote.create[0]?.id, "create:note");

    const bookmarks = filterCommandItems(index, "bookmarks");
    assert.ok(bookmarks.navigate.some((item) => item.href === "/bookmarks"));
  });

  it("marks online-only create actions disabled when offline", () => {
    const offlineIndex = buildCommandIndex({
      isAdmin: false,
      isOnline: false,
      studentNav: [],
      settingsNav: [],
      adminNav: [],
      videos: [],
      sharedPlaylists: [],
      personalPlaylists: [],
      goals: [],
      roadmaps: [],
      links: [],
      documents: [],
      notes: [],
    });
    const importPl = offlineIndex.find((item) => item.id === "create:import-playlist");
    const addMaterial = offlineIndex.find((item) => item.id === "create:material");
    assert.equal(importPl?.disabled, true);
    assert.equal(addMaterial?.disabled, true);
  });
});
