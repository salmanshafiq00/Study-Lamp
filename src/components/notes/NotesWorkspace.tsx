"use client";

import * as React from "react";
import { PageTree } from "./PageTree";
import { PageEditor } from "./PageEditor";
import { TrashView } from "./TrashView";
import { SearchResults } from "./SearchResults";
import { TemplatesDialog } from "./TemplatesDialog";
import { useNotesStore } from "./notesStore";
import { cn } from "@/lib/utils";
import { Search, BookOpen, X, ChevronLeft, ChevronRight, Trash2, LayoutTemplate } from "lucide-react";

export function NotesWorkspace({ uid }: { uid: string }) {
  const {
    view,
    setView,
    selectedPageId,
    setSelectedPageId,
    searchQuery,
    setSearchQuery,
    sidebarCollapsed,
    setSidebarCollapsed,
    pages,
    loading,
    createNewPage,
  } = useNotesStore();
  const [templatesOpen, setTemplatesOpen] = React.useState(false);

  // Keep the URL shareable without a Next.js navigation (no provider remount, no extra reads).
  React.useEffect(() => {
    const target = selectedPageId ? `/notes/${selectedPageId}` : "/notes";
    if (window.location.pathname !== target) window.history.replaceState(null, "", target);
  }, [selectedPageId]);

  const selectedExists = selectedPageId
    ? pages.some((page) => page.id === selectedPageId && page.status !== "trashed")
    : false;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setView("search");
    }
  };

  return (
    <div className="flex h-full bg-background">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-card transition-all duration-200",
          sidebarCollapsed ? "w-16" : "w-72"
        )}
      >
        {/* Header */}
        <div className="flex h-14 items-center justify-between border-b border-border px-3">
          {!sidebarCollapsed && (
            <h2 className="font-semibold text-sm truncate">Note</h2>
          )}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="p-1.5 rounded hover:bg-secondary transition-colors"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Search */}
        {!sidebarCollapsed && (
          <form onSubmit={handleSearch} className="p-3 border-b border-border">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          </form>
        )}

        {/* Navigation tabs */}
        {!sidebarCollapsed && (
          <nav className="flex px-2 py-1 gap-1 border-b border-border" role="tablist">
            {[
              { id: "tree", label: "Pages", icon: BookOpen },
              { id: "trash", label: "Trash", icon: Trash2 },
            ].map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={view === tab.id}
                onClick={() => setView(tab.id === "trash" ? "trash" : "tree")}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-md transition-colors",
                  view === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground/70 hover:bg-secondary"
                )}
              >
                <tab.icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {view === "tree" && <PageTree uid={uid} />}
          {view === "trash" && <TrashView uid={uid} />}
          {view === "search" && <SearchResults uid={uid} query={searchQuery} />}
        </div>

        {/* New page button */}
        {!sidebarCollapsed && view === "tree" && (
          <div className="p-3 border-t border-border flex flex-col gap-2">
            <button
              onClick={async () => {
                const pageId = await createNewPage(uid);
                if (pageId) setSelectedPageId(pageId);
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <BookOpen className="h-4 w-4" />
              <span>New Page</span>
            </button>
            <button
              onClick={() => setTemplatesOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded-md border border-border hover:bg-secondary transition-colors cursor-pointer"
            >
              <LayoutTemplate className="h-4 w-4" />
              <span>From template</span>
            </button>
          </div>
        )}
      </aside>

      {/* Editor pane */}
      <main className="flex-1 flex flex-col min-w-0">
        {loading && pages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : selectedPageId && selectedExists ? (
          <PageEditor key={selectedPageId} uid={uid} pageId={selectedPageId} />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <div className="text-center">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg">Select a page to start writing</p>
              <p className="text-sm mt-1">Or create a new page from the sidebar</p>
            </div>
          </div>
        )}
      </main>

      <TemplatesDialog uid={uid} open={templatesOpen} onOpenChange={setTemplatesOpen} />
    </div>
  );
}