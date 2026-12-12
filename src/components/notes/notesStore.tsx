"use client";

import * as React from "react";
import { listPages, createPage, updatePageMeta, updatePageText, deletePage, restorePage, loadBody, saveBody, listTemplates, createTemplate, loadTemplateBody, deleteTemplate } from "@/lib/notes/data";
import { NotePageMeta, NoteTemplate, NoteSearchHit } from "@/types";
import { validateDepth, getSubtreeIds, wouldExceedMaxPages, MAX_DEPTH, MAX_PAGES } from "@/lib/notes/tree";
import { decryptMetaFields } from "@/lib/notes/data";

export type NotesView = "tree" | "trash" | "search";

type PageMetaUpdates = Parameters<typeof updatePageMeta>[2];

interface NotesState {
  // Data
  pages: NotePageMeta[];
  templates: NoteTemplate[];
  searchHits: NoteSearchHit[];
  
  // UI state
  view: NotesView;
  selectedPageId: string | null;
  searchQuery: string;
  sidebarCollapsed: boolean;
  expandedPageIds: Set<string>;
  loading: boolean;
  error: string | null;
  
  // Actions
  loadPages: (uid: string) => Promise<void>;
  loadTemplates: (uid: string) => Promise<void>;
  setView: (view: NotesView) => void;
  setSelectedPageId: (pageId: string | null) => void;
  setSearchQuery: (query: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  togglePageExpanded: (pageId: string) => void;
  isPageExpanded: (pageId: string) => boolean;
  
  // Page operations
  createNewPage: (uid: string, parentId?: string | null) => Promise<string | null>;
  updatePage: (uid: string, pageId: string, updates: PageMetaUpdates) => Promise<void>;
  movePage: (uid: string, pageId: string, newParentId: string | null, newOrder: number) => Promise<void>;
  deletePage: (uid: string, pageId: string, hard?: boolean) => Promise<void>;
  restorePage: (uid: string, pageId: string) => Promise<void>;
  toggleFavorite: (uid: string, pageId: string) => Promise<void>;
  toggleArchive: (uid: string, pageId: string) => Promise<void>;
  duplicatePage: (uid: string, pageId: string) => Promise<string | null>;
  
  // Search
  performSearch: (uid: string, query: string) => Promise<void>;
  
  // Templates
  createTemplateFromPage: (uid: string, pageId: string, name: string) => Promise<void>;
  applyTemplate: (uid: string, templateId: string, pageId: string) => Promise<void>;
  deleteTemplate: (uid: string, templateId: string) => Promise<void>;
  
  // Body
  loadPageBody: (uid: string, pageId: string) => Promise<unknown | null>;
  savePageBody: (uid: string, pageId: string, content: unknown, prefs?: { notesLargeBodies: boolean; allowInlineOverflow?: boolean }) => Promise<void>;
  savePageText: (uid: string, pageId: string, fields: { title?: string; tags?: string[]; excerpt?: string }) => Promise<void>;
  createPageWithContent: (uid: string, parentId: string | null, title: string, content: unknown) => Promise<string | null>;
}

const initialState: NotesState = {
  pages: [],
  templates: [],
  searchHits: [],
  view: "tree",
  selectedPageId: null,
  searchQuery: "",
  sidebarCollapsed: false,
  expandedPageIds: new Set(),
  loading: false,
  error: null,
  
  loadPages: async () => {},
  loadTemplates: async () => {},
  setView: () => {},
  setSelectedPageId: () => {},
  setSearchQuery: () => {},
  setSidebarCollapsed: () => {},
  togglePageExpanded: () => {},
  isPageExpanded: () => false,
  createNewPage: async () => null,
  updatePage: async () => {},
  movePage: async () => {},
  deletePage: async () => {},
  restorePage: async () => {},
  toggleFavorite: async () => {},
  toggleArchive: async () => {},
  duplicatePage: async () => null,
  performSearch: async () => {},
  createTemplateFromPage: async () => {},
  applyTemplate: async () => {},
  deleteTemplate: async () => {},
  loadPageBody: async () => null,
  savePageBody: async () => {},
  savePageText: async () => {},
  createPageWithContent: async () => null,
};

const NotesContext = React.createContext<NotesState>(initialState);

export function NotesProvider({
  children,
  uid,
  initialPageId = null,
}: {
  children: React.ReactNode;
  uid: string;
  initialPageId?: string | null;
}) {
  const [state, setState] = React.useState<NotesState>(() => ({
    ...initialState,
    selectedPageId: initialPageId,
  }));
  
  const loadPages = React.useCallback(async (userId: string) => {
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      const pages = await listPages(userId);
      setState(s => ({ ...s, pages, loading: false }));
    } catch (err) {
      setState(s => ({ ...s, loading: false, error: err instanceof Error ? err.message : "Failed to load pages" }));
    }
  }, []);
  
  const loadTemplates = React.useCallback(async (userId: string) => {
    try {
      const templates = await listTemplates(userId);
      setState(s => ({ ...s, templates }));
    } catch (err) {
      console.error("Failed to load templates:", err);
    }
  }, []);
  
  const setView = React.useCallback((view: NotesView) => {
    setState(s => ({ ...s, view }));
  }, []);
  
  const setSelectedPageId = React.useCallback((pageId: string | null) => {
    setState(s => ({ ...s, selectedPageId: pageId }));
  }, []);
  
  const setSearchQuery = React.useCallback((query: string) => {
    setState(s => ({ ...s, searchQuery: query }));
  }, []);
  
  const setSidebarCollapsed = React.useCallback((collapsed: boolean) => {
    setState(s => ({ ...s, sidebarCollapsed: collapsed }));
  }, []);
  
  const togglePageExpanded = React.useCallback((pageId: string) => {
    setState(s => {
      const newExpanded = new Set(s.expandedPageIds);
      if (newExpanded.has(pageId)) {
        newExpanded.delete(pageId);
      } else {
        newExpanded.add(pageId);
      }
      return { ...s, expandedPageIds: newExpanded };
    });
  }, []);
  
  const isPageExpanded = React.useCallback((pageId: string) => {
    return state.expandedPageIds.has(pageId);
  }, [state.expandedPageIds]);
  
  const createNewPage = React.useCallback(async (userId: string, parentId: string | null = null) => {
    setState(s => ({ ...s, error: null }));
    try {
      const pages = state.pages;
      if (wouldExceedMaxPages(pages)) {
        throw new Error(`Maximum of ${MAX_PAGES} pages reached`);
      }
      
      const depth = parentId ? validateDepth(pages, parentId) : 1;
      if (depth > MAX_DEPTH) {
        throw new Error(`Maximum nesting depth of ${MAX_DEPTH} reached`);
      }
      
      const siblings = pages.filter(p => p.parentId === parentId);
      const order = siblings.length > 0 ? siblings[siblings.length - 1].order + 1000 : 0;
      
      const pageId = await createPage(userId, parentId, order, depth);
      
      // Reload to get the full page data
      await loadPages(userId);
      return pageId;
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to create page" }));
      return null;
    }
  }, [state.pages, loadPages]);
  
  const updatePage = React.useCallback(async (userId: string, pageId: string, updates: PageMetaUpdates) => {
    try {
      await updatePageMeta(userId, pageId, updates);
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to update page" }));
    }
  }, [loadPages]);
  
  const movePage = React.useCallback(async (userId: string, pageId: string, newParentId: string | null, newOrder: number) => {
    const page = state.pages.find(p => p.id === pageId);
    if (!page) return;
    
    const newDepth = validateDepth(state.pages, newParentId);
    if (newDepth > MAX_DEPTH) {
      setState(s => ({ ...s, error: `Maximum nesting depth of ${MAX_DEPTH} reached` }));
      return;
    }
    
    // Check for circular reference
    const subtreeIds = getSubtreeIds(state.pages, pageId);
    if (subtreeIds.includes(newParentId!)) {
      setState(s => ({ ...s, error: "Cannot move page into its own descendant" }));
      return;
    }
    
    try {
      await updatePageMeta(userId, pageId, { parentId: newParentId, order: newOrder });
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to move page" }));
    }
  }, [state.pages, loadPages]);
  
  const deletePage = React.useCallback(async (userId: string, pageId: string, hard = false) => {
    try {
      await deletePage(userId, pageId, hard);
      if (state.selectedPageId === pageId) {
        setState(s => ({ ...s, selectedPageId: null }));
      }
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to delete page" }));
    }
  }, [state.selectedPageId, loadPages]);
  
  const restorePage = React.useCallback(async (userId: string, pageId: string) => {
    try {
      await restorePage(userId, pageId);
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to restore page" }));
    }
  }, [loadPages]);
  
  const toggleFavorite = React.useCallback(async (userId: string, pageId: string) => {
    const page = state.pages.find(p => p.id === pageId);
    if (!page) return;
    try {
      await updatePageMeta(userId, pageId, { isFavorite: !page.isFavorite });
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to toggle favorite" }));
    }
  }, [state.pages, loadPages]);
  
  const toggleArchive = React.useCallback(async (userId: string, pageId: string) => {
    const page = state.pages.find(p => p.id === pageId);
    if (!page) return;
    try {
      await updatePageMeta(userId, pageId, { status: page.status === "archived" ? "active" : "archived" });
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to toggle archive" }));
    }
  }, [state.pages, loadPages]);
  
  const duplicatePage = React.useCallback(async (userId: string, pageId: string) => {
    const page = state.pages.find(p => p.id === pageId);
    if (!page) return null;
    
    try {
      const body = await loadBody(userId, pageId);
      const { title } = await decryptMetaFields(userId, pageId, page);
      const newPageId = await createPage(userId, page.parentId, page.order + 500, page.depth, `${title} (copy)`);
      if (body) {
        await saveBody(userId, newPageId, body);
      }
      await loadPages(userId);
      return newPageId;
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to duplicate page" }));
      return null;
    }
  }, [state.pages, loadPages]);
  
  const performSearch = React.useCallback(async (userId: string, query: string) => {
    setState(s => ({ ...s, loading: true }));
    try {
      const needle = query.trim().toLowerCase();
      if (!needle) {
        setState(s => ({ ...s, searchHits: [], loading: false }));
        return;
      }
      const hits: NoteSearchHit[] = [];
      for (const page of state.pages) {
        if (page.status !== "active") continue;
        const { title, tags, excerpt } = await decryptMetaFields(userId, page.id, page);
        const haystack = `${title} ${excerpt} ${tags.join(" ")}`.toLowerCase();
        if (haystack.includes(needle)) {
          hits.push({ pageId: page.id, title, excerpt, tags, updatedAt: page.updatedAt.toMillis() });
        }
      }
      hits.sort((a, b) => b.updatedAt - a.updatedAt);
      setState(s => ({ ...s, searchHits: hits, loading: false }));
    } catch (err) {
      setState(s => ({ ...s, searchHits: [], loading: false, error: err instanceof Error ? err.message : "Search failed" }));
    }
  }, [state.pages]);
  
  const createTemplateFromPage = React.useCallback(async (userId: string, pageId: string, name: string) => {
    try {
      const body = await loadBody(userId, pageId);
      if (body) {
        await createTemplate(userId, name, body);
        await loadTemplates(userId);
      }
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to create template" }));
    }
  }, [loadTemplates]);
  
  const applyTemplate = React.useCallback(async (userId: string, templateId: string, pageId: string) => {
    const template = state.templates.find(t => t.id === templateId);
    if (!template) return;
    try {
      const body = await loadTemplateBody(userId, template);
      await saveBody(userId, pageId, body);
      await loadPages(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to apply template" }));
    }
  }, [state.templates, loadPages]);
  
  const deleteTemplate = React.useCallback(async (userId: string, templateId: string) => {
    try {
      await deleteTemplate(userId, templateId);
      await loadTemplates(userId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to delete template" }));
    }
  }, [loadTemplates]);
  
  const loadPageBody = React.useCallback(async (userId: string, pageId: string) => {
    try {
      return await loadBody(userId, pageId);
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to load page body" }));
      return null;
    }
  }, []);
  
  const savePageBody = React.useCallback(async (
    userId: string,
    pageId: string,
    content: unknown,
    prefs: { notesLargeBodies: boolean; allowInlineOverflow?: boolean } = { notesLargeBodies: false }
  ) => {
    try {
      const saved = await saveBody(userId, pageId, content, prefs);
      // Reflect the new body location locally instead of re-reading the whole tree.
      setState(s => {
        const current = s.pages.find((page) => page.id === pageId);
        if (current?.bodyRef?.kind === saved.kind && current.bodyRef.key === saved.key) return s;
        return {
          ...s,
          pages: s.pages.map((page) =>
            page.id === pageId
              ? { ...page, bodyRef: { kind: saved.kind, key: saved.key, bytes: saved.bytes, version: saved.version ?? "1" } }
              : page
          ),
        };
      });
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to save page body" }));
      throw err;
    }
  }, []);

  const savePageText = React.useCallback(async (
    userId: string,
    pageId: string,
    fields: { title?: string; tags?: string[]; excerpt?: string }
  ) => {
    try {
      const patch = await updatePageText(userId, pageId, fields);
      // Update the local copy instead of re-reading the whole collection (Spark reads).
      setState(s => ({
        ...s,
        pages: s.pages.map(page => (page.id === pageId ? { ...page, ...patch } : page)),
      }));
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to update page details" }));
    }
  }, []);

  const createPageWithContent = React.useCallback(async (
    userId: string,
    parentId: string | null,
    title: string,
    content: unknown
  ): Promise<string | null> => {
    try {
      if (wouldExceedMaxPages(state.pages)) throw new Error(`Maximum of ${MAX_PAGES} pages reached`);
      const depth = parentId ? validateDepth(state.pages, parentId) : 1;
      if (depth > MAX_DEPTH) throw new Error(`Maximum nesting depth of ${MAX_DEPTH} reached`);
      const siblings = state.pages.filter(p => p.parentId === parentId);
      const order = siblings.length > 0 ? siblings[siblings.length - 1].order + 1000 : 0;
      const pageId = await createPage(userId, parentId, order, depth, title);
      await saveBody(userId, pageId, content, { notesLargeBodies: true });
      await loadPages(userId);
      return pageId;
    } catch (err) {
      setState(s => ({ ...s, error: err instanceof Error ? err.message : "Failed to create page from template" }));
      return null;
    }
  }, [state.pages, loadPages]);
  
  const value: NotesState = {
    ...state,
    loadPages,
    loadTemplates,
    setView,
    setSelectedPageId,
    setSearchQuery,
    setSidebarCollapsed,
    togglePageExpanded,
    isPageExpanded,
    createNewPage,
    updatePage,
    movePage,
    deletePage,
    restorePage,
    toggleFavorite,
    toggleArchive,
    duplicatePage,
    performSearch,
    createTemplateFromPage,
    applyTemplate,
    deleteTemplate,
    loadPageBody,
    savePageBody,
    savePageText,
    createPageWithContent,
  };
  
  // Load initial data
  React.useEffect(() => {
    loadPages(uid);
    loadTemplates(uid);
  }, [uid, loadPages, loadTemplates]);
  
  return (
    <NotesContext.Provider value={value}>
      {children}
    </NotesContext.Provider>
  );
}

export function useNotesStore(): NotesState {
  const context = React.useContext(NotesContext);
  if (!context) {
    throw new Error("useNotesStore must be used within a NotesProvider");
  }
  return context;
}