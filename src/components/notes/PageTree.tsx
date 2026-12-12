"use client";

import * as React from "react";
import { useNotesStore } from "./notesStore";
import { buildForest, getOrderBetween, TreePage } from "@/lib/notes/tree";
import { decryptMetaFields } from "@/lib/notes/data";
import { cn } from "@/lib/utils";
import { ChevronRight, Star, Archive, GripVertical, FileText, Plus, Trash2, Copy, Heart, FolderOpen } from "lucide-react";

interface PageTreeNodeProps {
  page: TreePage;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
  onToggleExpand: (pageId: string) => void;
  onSelect: (pageId: string) => void;
  onCreateChild: (parentId: string) => void;
  onDuplicate: (pageId: string) => void;
  onDelete: (pageId: string) => void;
  onToggleFavorite: (pageId: string) => void;
  onToggleArchive: (pageId: string) => void;
  selectedPageId: string | null;
  isDragging: boolean;
}

function PageTreeNode({
  page,
  depth,
  hasChildren,
  isExpanded,
  onToggleExpand,
  onSelect,
  onCreateChild,
  onDuplicate,
  onDelete,
  onToggleFavorite,
  onToggleArchive,
  selectedPageId,
  isDragging,
}: PageTreeNodeProps) {
  const isSelected = selectedPageId === page.id;
  
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(page.id);
    } else if (e.key === "ArrowRight" && hasChildren) {
      e.preventDefault();
      onToggleExpand(page.id);
    } else if (e.key === "ArrowLeft" && hasChildren) {
      e.preventDefault();
      onToggleExpand(page.id);
    }
  };
  
  return (
    <div className="select-none">
      <div
        className={cn(
          "group flex items-center gap-1 px-2 py-1.5 rounded-md transition-colors cursor-pointer",
          isSelected ? "bg-primary/20 text-primary" : "text-foreground/80 hover:bg-secondary",
          isDragging && "opacity-50"
        )}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
        onClick={() => onSelect(page.id)}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-level={depth + 1}
      >
        {hasChildren && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleExpand(page.id); }}
            className="p-0.5 rounded hover:bg-secondary/50 transition-colors flex-shrink-0"
            aria-label={isExpanded ? "Collapse" : "Expand"}
          >
            <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", isExpanded && "rotate-90")} />
          </button>
        )}
        {!hasChildren && <span className="w-5 flex-shrink-0" />}
        
        <GripVertical className="h-4 w-4 text-muted-foreground/50 hover:text-muted-foreground flex-shrink-0 cursor-grab" />
        
        {page.isFavorite && <Star className="h-3.5 w-3.5 text-yellow-500 flex-shrink-0" />}
        {page.status === "archived" && <Archive className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />}
        
        <FileText className={cn("h-3.5 w-3.5 flex-shrink-0", page.status === "archived" && "text-muted-foreground")} />
        
        <span className="truncate flex-1 min-w-0 text-sm">{page.title}</span>
        
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => { e.stopPropagation(); onCreateChild(page.id); }}
            className="p-1 rounded hover:bg-secondary transition-colors"
            aria-label="Add child page"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDuplicate(page.id); }}
            className="p-1 rounded hover:bg-secondary transition-colors"
            aria-label="Duplicate page"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(page.id); }}
            className={cn("p-1 rounded hover:bg-secondary transition-colors", page.isFavorite && "text-yellow-500")}
            aria-label={page.isFavorite ? "Remove from favorites" : "Add to favorites"}
          >
            <Heart className={cn("h-3.5 w-3.5", page.isFavorite && "fill-current")} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleArchive(page.id); }}
            className="p-1 rounded hover:bg-secondary transition-colors"
            aria-label={page.status === "archived" ? "Unarchive" : "Archive"}
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(page.id); }}
            className="p-1 rounded hover:bg-secondary transition-colors text-destructive"
            aria-label="Move to trash"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      
    </div>
  );
}

export function PageTree({ uid }: { uid: string }) {
  const {
    pages,
    selectedPageId,
    setSelectedPageId,
    togglePageExpanded,
    isPageExpanded,
    createNewPage,
    movePage,
    deletePage: deletePageAction,
    toggleFavorite,
    toggleArchive,
    duplicatePage,
  } = useNotesStore();
  
  const [dragState, setDragState] = React.useState<{
    draggingId: string | null;
    dragOverId: string | null;
    dragPosition: "before" | "after" | "inside" | null;
  }>({ draggingId: null, dragOverId: null, dragPosition: null });
  
  const [treePages, setTreePages] = React.useState<TreePage[]>([]);
  
  // Decrypt the titles already loaded by the provider. No extra Firestore reads.
  React.useEffect(() => {
    let mounted = true;
    void Promise.all(
      pages.map(async (page) => {
        try {
          const { title } = await decryptMetaFields(uid, page.id, page);
          return {
            id: page.id,
            parentId: page.parentId,
            order: page.order,
            depth: page.depth,
            title,
            isFavorite: page.isFavorite,
            status: page.status,
          } satisfies TreePage;
        } catch {
          return {
            id: page.id,
            parentId: page.parentId,
            order: page.order,
            depth: page.depth,
            title: "Untitled",
            isFavorite: page.isFavorite,
            status: page.status,
          } satisfies TreePage;
        }
      })
    ).then((result) => {
      if (mounted) setTreePages(result);
    });
    return () => { mounted = false; };
  }, [uid, pages]);
  
  const childrenMap = React.useMemo(() => buildForest(treePages), [treePages]);
  const rootPages = childrenMap.get("root") ?? [];
  
  const handleDragStart = (e: React.DragEvent, pageId: string) => {
    e.dataTransfer.effectAllowed = "move";
    setDragState({ draggingId: pageId, dragOverId: null, dragPosition: null });
  };
  
  const handleDragOver = (e: React.DragEvent, pageId: string, position: "before" | "after" | "inside") => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragState.draggingId !== pageId) {
      setDragState(s => ({ ...s, dragOverId: pageId, dragPosition: position }));
    }
  };
  
  const handleDragLeave = () => {
    setDragState(s => ({ ...s, dragOverId: null, dragPosition: null }));
  };
  
  const handleDrop = async (e: React.DragEvent, targetId: string, position: "before" | "after" | "inside") => {
    e.preventDefault();
    e.stopPropagation();
    const { draggingId, dragOverId } = dragState;
    if (!draggingId || draggingId === targetId) {
      setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
      return;
    }
    
    // Can't drop into own descendant
    const subtreeIds = getSubtreeIds(treePages, draggingId);
    if (subtreeIds.includes(targetId)) {
      setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
      return;
    }
    
    let newParentId: string | null = null;
    let newOrder = 0;
    
    const targetPage = treePages.find(p => p.id === targetId);
    if (!targetPage) {
      setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
      return;
    }
    
    if (position === "inside") {
      newParentId = targetId;
      const children = childrenMap.get(targetId) ?? [];
      newOrder = children.length > 0 ? children[children.length - 1].order + 1000 : 0;
    } else {
      newParentId = targetPage.parentId;
      const siblings = childrenMap.get(newParentId ?? "root") ?? [];
      const targetIndex = siblings.findIndex(p => p.id === targetId);
      if (position === "before") {
        const prevOrder = targetIndex > 0 ? siblings[targetIndex - 1].order : null;
        newOrder = getOrderBetween(prevOrder, targetPage.order);
      } else {
        const nextOrder = targetIndex < siblings.length - 1 ? siblings[targetIndex + 1].order : null;
        newOrder = getOrderBetween(targetPage.order, nextOrder);
      }
    }
    
    await movePage(uid, draggingId, newParentId, newOrder);
    setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
  };
  
  const handleDragEnd = () => {
    setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
  };
  
  function renderPageTree(pages: TreePage[], depth: number) {
    return pages.map(page => {
      const children = childrenMap.get(page.id) ?? [];
      const expanded = isPageExpanded(page.id);
      const hasChildren = children.length > 0;
      const isSelected = selectedPageId === page.id;
      const isDragging = dragState.draggingId === page.id;
      const isDragOver = dragState.dragOverId === page.id && dragState.dragPosition === "inside";
      const isDragOverBefore = dragState.dragOverId === page.id && dragState.dragPosition === "before";
      const isDragOverAfter = dragState.dragOverId === page.id && dragState.dragPosition === "after";
      
      return (
        <div key={page.id}>
          {isDragOverBefore && (
            <div className="h-0.5 bg-primary w-full mx-2 my-1" role="presentation" />
          )}
          <div
            className={cn(
              "relative",
              isDragOver && "bg-primary/10"
            )}
            draggable
            onDragStart={(e) => handleDragStart(e, page.id)}
            onDragOver={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
              handleDragOver(e, page.id, ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside");
            }}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, page.id, dragState.dragOverId === page.id ? dragState.dragPosition ?? "inside" : "inside")}
            onDragEnd={handleDragEnd}
          >
            <PageTreeNode
              page={page}
              depth={depth}
              hasChildren={hasChildren}
              isExpanded={expanded}
              onToggleExpand={togglePageExpanded}
              onSelect={setSelectedPageId}
              onCreateChild={async (parentId) => {
                const pageId = await createNewPage(uid, parentId);
                if (pageId) setSelectedPageId(pageId);
              }}
              onDuplicate={(pageId) => { void duplicatePage(uid, pageId); }}
              onDelete={(pageId) => { void deletePageAction(uid, pageId); }}
              onToggleFavorite={(pageId) => { void toggleFavorite(uid, pageId); }}
              onToggleArchive={(pageId) => { void toggleArchive(uid, pageId); }}
              selectedPageId={selectedPageId}
              isDragging={isDragging}
            />
            {hasChildren && expanded && (
              <div role="group" aria-label={`${page.title} children`}>
                {renderPageTree(children, depth + 1)}
              </div>
            )}
          </div>
          {isDragOverAfter && (
            <div className="h-0.5 bg-primary w-full mx-2 my-1" role="presentation" />
          )}
        </div>
      );
    });
  }
  
  return (
    <div className="flex-1 overflow-y-auto p-2" role="tree" aria-label="Note pages">
      {rootPages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full text-muted-foreground/50">
          <FolderOpen className="h-12 w-12 mb-2 opacity-30" />
          <p className="text-sm">No pages yet</p>
          <p className="text-xs mt-1">Click &ldquo;New Page&rdquo; to get started</p>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          onDrop={(e) => {
            e.preventDefault();
            const dragged = dragState.draggingId;
            setDragState({ draggingId: null, dragOverId: null, dragPosition: null });
            if (!dragged) return;
            const last = rootPages[rootPages.length - 1];
            void movePage(uid, dragged, null, last ? last.order + 1000 : 0);
          }}
        >
          {renderPageTree(rootPages, 0)}
        </div>
      )}
    </div>
  );
}

function getSubtreeIds(pages: TreePage[], pageId: string): string[] {
  const result = [pageId];
  for (const page of pages) {
    if (page.parentId === pageId) {
      result.push(...getSubtreeIds(pages, page.id));
    }
  }
  return result;
}