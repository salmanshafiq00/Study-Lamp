"use client";

import * as React from "react";
import { canStartSheetDrag, clampSheetDragOffset, shouldCloseSheetOnDrag } from "@/lib/bottomSheetDrag";

interface DragSession {
  startX: number;
  startY: number;
  lastY: number;
  startTime: number;
  lockedAxis: "x" | "y" | null;
  startedInHandle: boolean;
  height: number;
}

function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== root) {
    if (node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return (root?.scrollTop ?? 0) > 0;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

/**
 * Adds touch drag-down-to-close handlers for phone bottom sheets without
 * interfering with inner scrolling or losing input focus/values.
 */
export function useBottomSheetDrag(enabled: boolean, onDismiss: () => void) {
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<DragSession | null>(null);

  const clearInlineStyles = React.useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.style.animation = "";
    el.style.transition = "";
    el.style.transform = "";
  }, []);

  const onTouchStart = React.useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled || event.touches.length !== 1) return;
      if (isEditableTarget(event.target)) return;
      const root = sheetRef.current;
      const startedInHandle = event.target instanceof Element && Boolean(event.target.closest("[data-sheet-handle]"));
      if (!canStartSheetDrag({ startedInHandle, hasScrolledContainer: hasScrolledAncestor(event.target, root) })) {
        return;
      }
      const touch = event.touches[0];
      dragRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastY: touch.clientY,
        startTime: performance.now(),
        lockedAxis: null,
        startedInHandle,
        height: root?.offsetHeight || 400,
      };
    },
    [enabled],
  );

  const onTouchMove = React.useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;
      drag.lastY = touch.clientY;

      if (drag.lockedAxis === null) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) || dy <= 0) {
          dragRef.current = null;
          return;
        }
        if (!canStartSheetDrag({ startedInHandle: drag.startedInHandle, hasScrolledContainer: hasScrolledAncestor(event.target, sheetRef.current) })) {
          dragRef.current = null;
          return;
        }
        drag.lockedAxis = "y";
      }

      if (drag.lockedAxis !== "y") return;
      const root = sheetRef.current;
      if (!root) return;
      const offset = clampSheetDragOffset(dy);
      root.style.animation = "none";
      root.style.transition = "none";
      root.style.transform = `translate3d(0, ${offset}px, 0)`;
    },
    [],
  );

  const finishDrag = React.useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.lockedAxis !== "y") return;
    const root = sheetRef.current;
    if (!root) return;

    const offset = clampSheetDragOffset(drag.lastY - drag.startY);
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = (drag.lastY - drag.startY) / elapsed;

    if (shouldCloseSheetOnDrag({ offsetPx: offset, heightPx: drag.height, velocityPxPerMs: velocity })) {
      root.style.setProperty("--sheet-drag-y", `${offset}px`);
      clearInlineStyles(root);
      onDismiss();
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      clearInlineStyles(root);
      return;
    }

    root.style.transition = "transform var(--motion-base) var(--ease-enter)";
    root.style.transform = "translate3d(0, 0, 0)";
    const cleanup = (event: TransitionEvent) => {
      if (event.target !== root || event.propertyName !== "transform") return;
      root.removeEventListener("transitionend", cleanup);
      clearInlineStyles(root);
    };
    root.addEventListener("transitionend", cleanup);
  }, [clearInlineStyles, onDismiss]);

  return {
    sheetRef,
    dragHandlers: enabled
      ? {
          onTouchStart,
          onTouchMove,
          onTouchEnd: finishDrag,
          onTouchCancel: finishDrag,
        }
      : {},
  };
}
