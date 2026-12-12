"use client";

import * as React from "react";
import { useNotesStore } from "./notesStore";
import { decryptMetaFields } from "@/lib/notes/data";
import { cn } from "@/lib/utils";
import { Trash2, RotateCcw, Trash, FileText, Star, Archive } from "lucide-react";
import { toast } from "sonner";

export function TrashView({ uid }: { uid: string }) {
  const {
    pages,
    restorePage,
    deletePage: hardDeletePage,
  } = useNotesStore();
  
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [titles, setTitles] = React.useState<Record<string, string>>({});
  
  const trashedPages = React.useMemo(() => {
    return pages.filter(p => p.status === "trashed").sort((a, b) => 
      (b.deletedAt?.toMillis() ?? 0) - (a.deletedAt?.toMillis() ?? 0)
    );
  }, [pages]);

  // Trash titles are encrypted too; decrypt them locally for display.
  React.useEffect(() => {
    let active = true;
    void Promise.all(
      trashedPages.map(async (page) => {
        try {
          const { title } = await decryptMetaFields(uid, page.id, page);
          return [page.id, title] as const;
        } catch {
          return [page.id, "Untitled"] as const;
        }
      })
    ).then((entries) => {
      if (active) setTitles(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [uid, trashedPages]);
  
  const handleRestore = async (pageId: string) => {
    try {
      await restorePage(uid, pageId);
      toast.success("Page restored");
    } catch (err) {
      toast.error("Failed to restore");
    }
  };
  
  const handleHardDelete = async (pageId: string) => {
    if (!confirm("Permanently delete this page? This cannot be undone.")) return;
    setDeletingId(pageId);
    try {
      await hardDeletePage(uid, pageId, true);
      toast.success("Page permanently deleted");
    } catch (err) {
      toast.error("Failed to delete");
    } finally {
      setDeletingId(null);
    }
  };
  
  if (trashedPages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground/50">
        <Trash2 className="h-12 w-12 mb-2 opacity-30" />
        <p className="text-sm">Trash is empty</p>
        <p className="text-xs mt-1">Deleted pages appear here for 30 days</p>
      </div>
    );
  }
  
  return (
    <div className="flex-1 overflow-y-auto p-2">
      <div className="mb-3 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {trashedPages.length} page{trashedPages.length !== 1 ? "s" : ""} in trash
      </div>
      {trashedPages.map(page => (
        <div
          key={page.id}
          className={cn(
            "flex items-center gap-2 px-2 py-2 rounded-md hover:bg-secondary transition-colors",
            deletingId === page.id && "opacity-50"
          )}
        >
          <FileText className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{titles[page.id] ?? "Encrypted page"}</p>
            <p className="text-xs text-muted-foreground flex items-center gap-2">
              <span>{page.deletedAt ? new Date(page.deletedAt.toMillis()).toLocaleDateString() : "Unknown date"}</span>
              {page.isFavorite && <Star className="h-3 w-3 text-yellow-500" />}
              {page.status === "archived" && <Archive className="h-3 w-3" />}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => handleRestore(page.id)}
              disabled={deletingId === page.id}
              className="p-1.5 rounded hover:bg-green-500/10 text-green-500 hover:text-green-500 transition-colors cursor-pointer disabled:opacity-50"
              title="Restore"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => handleHardDelete(page.id)}
              disabled={deletingId === page.id}
              className="p-1.5 rounded hover:bg-red-500/10 text-red-500 hover:text-red-500 transition-colors cursor-pointer disabled:opacity-50"
              title="Delete permanently"
            >
              <Trash className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}