/**
 * Page tree logic for Notes feature.
 * Uses midpoint ordering for stable tree ordering.
 * Max depth 8, max 500 pages per user.
 */

export const MAX_DEPTH = 8;
export const MAX_PAGES = 500;

/** Minimal fields the tree helpers need; NotePageMeta is structurally compatible. */
export interface PageTreeFields {
  id: string;
  parentId: string | null;
  order: number;
  depth: number;
  status: "active" | "archived" | "trashed";
}

export interface TreePage extends PageTreeFields {
  title: string;
  isFavorite: boolean;
}

export function buildForest(pages: TreePage[]): Map<string, TreePage[]> {
  const childrenMap = new Map<string, TreePage[]>();
  for (const page of pages) {
    const parentKey = page.parentId ?? "root";
    const arr = childrenMap.get(parentKey) ?? [];
    arr.push(page);
    childrenMap.set(parentKey, arr);
  }
  for (const arr of childrenMap.values()) {
    arr.sort((a, b) => a.order - b.order);
  }
  return childrenMap;
}

export function flattenForest(childrenMap: Map<string, TreePage[]>): TreePage[] {
  const result: TreePage[] = [];
  function visit(parentId: string | null) {
    const key = parentId ?? "root";
    const children = childrenMap.get(key) ?? [];
    for (const child of children) {
      result.push(child);
      visit(child.id);
    }
  }
  visit(null);
  return result;
}

export function getOrderBetween(prev: number | null, next: number | null): number {
  if (prev === null && next === null) return 0;
  if (prev === null) return next! / 2;
  if (next === null) return prev + 1000;
  return (prev + next) / 2;
}

export function validateDepth(pages: PageTreeFields[], parentId: string | null, maxDepth = MAX_DEPTH): number {
  if (!parentId) return 1;
  const parent = pages.find((p) => p.id === parentId);
  if (!parent) return 1;
  return parent.depth + 1;
}

export function countDescendants(pages: PageTreeFields[], pageId: string): number {
  let count = 0;
  for (const page of pages) {
    if (page.parentId === pageId) {
      count++;
      count += countDescendants(pages, page.id);
    }
  }
  return count;
}

export function getSubtreeIds(pages: PageTreeFields[], pageId: string): string[] {
  const result = [pageId];
  for (const page of pages) {
    if (page.parentId === pageId) {
      result.push(...getSubtreeIds(pages, page.id));
    }
  }
  return result;
}

export function wouldExceedMaxPages(pages: PageTreeFields[], addCount = 1): boolean {
  return pages.length + addCount > MAX_PAGES;
}

export function findAvailableParent(pages: PageTreeFields[], preferredParent: string | null): string | null {
  if (!preferredParent) return null;
  const parent = pages.find((p) => p.id === preferredParent);
  if (!parent) return null;
  if (parent.status === "trashed") return null;
  if (parent.depth >= MAX_DEPTH) return null;
  return preferredParent;
}
