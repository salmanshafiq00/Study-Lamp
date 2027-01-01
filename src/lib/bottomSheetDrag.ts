/**
 * Pure gesture helpers for phone bottom-sheet drag-down-to-close behaviour.
 */

export function clampSheetDragOffset(dy: number): number {
  if (!Number.isFinite(dy)) return 0;
  return Math.max(0, dy);
}

export function canStartSheetDrag(input: {
  startedInHandle: boolean;
  hasScrolledContainer: boolean;
}): boolean {
  if (input.startedInHandle) return true;
  return !input.hasScrolledContainer;
}

export function shouldCloseSheetOnDrag(input: {
  offsetPx: number;
  heightPx: number;
  velocityPxPerMs: number;
}): boolean {
  const offset = clampSheetDragOffset(input.offsetPx);
  const safeHeight = Math.max(1, input.heightPx);
  if (offset >= Math.min(140, safeHeight * 0.3)) return true;
  if (offset >= 24 && input.velocityPxPerMs >= 0.5) return true;
  return false;
}
