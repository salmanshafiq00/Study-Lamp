"use client";

import * as React from "react";
import { useNotesStore } from "./notesStore";
import { cn } from "@/lib/utils";
import { Search, FileText, Star, Archive, ChevronRight } from "lucide-react";
import { toast } from "sonner";

export function SearchResults({ uid, query }: { uid: string; query: string }) {
  const {
    searchHits,
    loading,
    performSearch,
    setSelectedPageId,
    setView,
  } = useNotesStore();
  
  React.useEffect(() => {
    if (query.trim()) {
      performSearch(uid, query);
    }
  }, [uid, query, performSearch]);
  
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }
  
  if (!query.trim()) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground/50">
        <Search className="h-12 w-12 mb-2 opacity-30" />
        <p className="text-sm">Enter a search query</p>
        <p className="text-xs mt-1">Type in the search box to find pages</p>
      </div>
    );
  }
  
  if (searchHits.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground/50">
        <Search className="h-12 w-12 mb-2 opacity-30" />
        <p className="text-sm">No results for &ldquo;{query}&rdquo;</p>
        <p className="text-xs mt-1">Try a different search term</p>
      </div>
    );
  }
  
  return (
    <div className="flex-1 overflow-y-auto p-2">
      <div className="mb-3 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {searchHits.length} result{searchHits.length !== 1 ? "s" : ""} for &ldquo;{query}&rdquo;
      </div>
      {searchHits.map(hit => (
        <button
          key={hit.pageId}
          onClick={() => {
            setSelectedPageId(hit.pageId);
            setView("tree");
          }}
          className={cn(
            "w-full flex items-start gap-3 px-2 py-2 rounded-md hover:bg-secondary transition-colors text-left cursor-pointer",
            "group"
          )}
        >
          <FileText className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{hit.title}</p>
            <p className="text-xs text-muted-foreground truncate mt-0.5">{hit.excerpt}</p>
            {hit.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {hit.tags.slice(0, 5).map(tag => (
                  <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-muted text-muted-foreground">
                    #{tag}
                  </span>
                ))}
                {hit.tags.length > 5 && (
                  <span className="px-1.5 py-0.5 text-[10px] rounded bg-muted text-muted-foreground">
                    +{hit.tags.length - 5} more
                  </span>
                )}
              </div>
            )}
            <p className="text-[10px] text-muted-foreground mt-1">
              Updated {new Date(hit.updatedAt).toLocaleDateString()}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-muted-foreground flex-shrink-0" />
        </button>
      ))}
    </div>
  );
}