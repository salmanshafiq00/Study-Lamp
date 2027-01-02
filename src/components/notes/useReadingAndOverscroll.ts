"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { buildOutline, type OutlineHeading } from "@/lib/notes/outline";
import { overscrollStretch } from "@/lib/notes/overscroll";
import { transitionReadingMode } from "@/lib/notes/readingFocus";
import type { SaveController } from "@/lib/notes/saveController";
import type { NoteLoadState } from "./useNoteLoadAndSave";

interface UseReadingAndOverscrollArgs {
  editor: Editor | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  controllerRef: React.RefObject<SaveController<unknown> | null>;
  loadStateKind: NoteLoadState["kind"];
  readOnlyReason: "other-tab" | null;
  reading: boolean;
  setReading: React.Dispatch<React.SetStateAction<boolean>>;
  focusMode: boolean;
  setFocusMode: (next: boolean) => void;
  isPhone: boolean;
  findOpen: boolean;
  openFindPanel: (withReplace: boolean) => void;
  closeFindPanel: () => void;
}

/**
 * Coordinates Note reading mode (transitions, scroll-position anchoring, heading outline,
 * keyboard shortcuts) and the bottom "End of note" wheel/touch overscroll stretch.
 */
export function useReadingAndOverscroll({
  editor,
  scrollRef,
  controllerRef,
  loadStateKind,
  readOnlyReason,
  reading,
  setReading,
  focusMode,
  setFocusMode,
  isPhone,
  findOpen,
  openFindPanel,
  closeFindPanel,
}: UseReadingAndOverscrollArgs) {
  const [fontScale, setFontScale] = React.useState(110);
  const [progress, setProgress] = React.useState(0);
  const [outline, setOutline] = React.useState<OutlineHeading[]>([]);
  const [endStretch, setEndStretch] = React.useState(0);
  const [hasToggledReading, setHasToggledReading] = React.useState(false);
  const [readingBarRendered, setReadingBarRendered] = React.useState(false);
  const [editChromeClosing, setEditChromeClosing] = React.useState(false);

  const progressFrameRef = React.useRef<number | null>(null);
  const overscrollDistanceRef = React.useRef(0);
  const overscrollTimerRef = React.useRef<number | null>(null);
  const wheelCooldownUntilRef = React.useRef(0);
  const touchPullStartRef = React.useRef<number | null>(null);
  const touchPullActiveRef = React.useRef(false);
  const focusBeforeReadingRef = React.useRef(false);
  const restoredReadingRef = React.useRef(false);
  const scrollAnchorRef = React.useRef<{ atTop: boolean; index: number; viewportTop: number } | null>(null);

  const applyReading = React.useCallback(
    (next: boolean) => {
      if (next) void controllerRef.current?.flush();
      const scrollEl = scrollRef.current;
      if (scrollEl) {
        if (scrollEl.scrollTop <= 2) {
          scrollAnchorRef.current = { atTop: true, index: 0, viewportTop: 0 };
        } else {
          const scrollRect = scrollEl.getBoundingClientRect();
          const children = Array.from(editor?.view.dom.children ?? []) as HTMLElement[];
          let targetIndex = 0;
          let targetTop = 0;
          for (let i = 0; i < children.length; i += 1) {
            const rect = children[i].getBoundingClientRect();
            if (rect.bottom > scrollRect.top + 8) {
              targetIndex = i;
              targetTop = rect.top;
              break;
            }
          }
          scrollAnchorRef.current = { atTop: false, index: targetIndex, viewportTop: targetTop };
        }
      }
      const nextState = transitionReadingMode({
        nextReading: next,
        currentReading: reading,
        currentFocusMode: focusMode,
        focusBeforeReading: focusBeforeReadingRef.current,
        isPhone,
      });
      focusBeforeReadingRef.current = nextState.focusBeforeReading;
      setHasToggledReading(true);
      setReading(nextState.reading);
      setFocusMode(nextState.focusMode);
      window.dispatchEvent(new CustomEvent("sl:note-reading-state", { detail: nextState.reading }));
      try {
        window.localStorage.setItem("sl:note-reading", nextState.reading ? "1" : "0");
      } catch {
        // storage can be blocked: the choice just is not remembered
      }
    },
    [editor, focusMode, isPhone, reading, setFocusMode, setReading, controllerRef, scrollRef]
  );

  // Preserve the reader's scroll position across Read <-> Edit layout transitions.
  React.useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    const scrollEl = scrollRef.current;
    if (!anchor || !scrollEl) return;
    scrollAnchorRef.current = null;
    if (anchor.atTop) {
      scrollEl.scrollTop = 0;
      return;
    }
    const children = Array.from(editor?.view.dom.children ?? []) as HTMLElement[];
    const target = children[anchor.index];
    if (!target) return;
    const newTop = target.getBoundingClientRect().top;
    const delta = newTop - anchor.viewportTop;
    if (Math.abs(delta) > 0.5) {
      scrollEl.scrollTop += delta;
    }
  }, [reading, editor, scrollRef]);

  // Keep ReadingBar mounted during its 200ms exit fade/slide, and briefly overlay closing edit chrome.
  React.useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync mounted state with reading transitions
      setReadingBarRendered(true);
      if (hasToggledReading && !reduced) {
        setEditChromeClosing(true);
        const timer = window.setTimeout(() => setEditChromeClosing(false), 200);
        return () => window.clearTimeout(timer);
      }
      setEditChromeClosing(false);
      return;
    }

    setEditChromeClosing(false);
    if (!readingBarRendered) return;
    if (!hasToggledReading || reduced) {
      setReadingBarRendered(false);
      return;
    }
    const timer = window.setTimeout(() => setReadingBarRendered(false), 200);
    return () => window.clearTimeout(timer);
  }, [reading, hasToggledReading, readingBarRendered]);

  React.useEffect(() => {
    if (isPhone && focusMode && !reading) {
      setFocusMode(false);
    }
  }, [isPhone, focusMode, reading, setFocusMode]);

  React.useEffect(() => {
    const enterReading = () => applyReading(true);
    window.addEventListener("sl:note-reading", enterReading);
    return () => window.removeEventListener("sl:note-reading", enterReading);
  }, [applyReading]);

  // Restore the last reading choice for this device only once the page is ready.
  React.useEffect(() => {
    if (loadStateKind !== "ready" || restoredReadingRef.current) return;
    restoredReadingRef.current = true;
    let saved = false;
    try {
      saved = window.localStorage.getItem("sl:note-reading") === "1";
    } catch {
      // storage can be blocked: start in edit mode
    }
    if (!saved) return;
    setReading(true);
    setFocusMode(true);
    window.dispatchEvent(new CustomEvent("sl:note-reading-state", { detail: true }));
  }, [loadStateKind, setFocusMode, setReading]);

  // Always restore the app chrome and reading broadcast when this editor unmounts.
  React.useEffect(
    () => () => {
      setFocusMode(false);
      window.dispatchEvent(new CustomEvent("sl:note-reading-state", { detail: false }));
    },
    [setFocusMode],
  );

  // Find/Replace (Ctrl/Cmd+F, Ctrl+H, Cmd+Alt+F), Alt+R (reading), Escape (find first, then reading/focus).
  React.useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-menu-content], [data-radix-popover-content]',
        )
      ) return;
      const lower = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && lower === "f") {
        event.preventDefault();
        openFindPanel(false);
        return;
      }
      if (
        (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && lower === "h") ||
        ((event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey && lower === "f")
      ) {
        event.preventDefault();
        openFindPanel(true);
        return;
      }
      if (event.key === "Escape" && findOpen) {
        event.preventDefault();
        closeFindPanel();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && lower === "r") {
        event.preventDefault();
        applyReading(!reading);
      } else if (event.key === "Escape" && reading) {
        event.preventDefault();
        applyReading(false);
      } else if (event.key === "Escape" && focusMode) {
        event.preventDefault();
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [reading, applyReading, focusMode, setFocusMode, findOpen, openFindPanel, closeFindPanel]);

  // Ctrl/Cmd+S flushes the controller (the manual save now lives here).
  React.useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void controllerRef.current?.flush();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [controllerRef]);

  // Build the reading-mode outline from the document headings, debounced.
  React.useEffect(() => {
    if (!editor || !reading) return;
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setOutline(buildOutline(editor.getJSON())), 200);
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOutline(buildOutline(editor.getJSON()));
    editor.on("update", update);
    return () => {
      window.clearTimeout(timer);
      editor.off("update", update);
    };
  }, [editor, reading]);

  const handleScroll = React.useCallback(() => {
    if (progressFrameRef.current !== null) return;
    progressFrameRef.current = window.requestAnimationFrame(() => {
      progressFrameRef.current = null;
      const element = scrollRef.current;
      if (!element) return;
      const max = element.scrollHeight - element.clientHeight;
      setProgress(max <= 0 ? 100 : Math.min(100, Math.max(0, (element.scrollTop / max) * 100)));
    });
  }, [scrollRef]);

  const clearOverscrollTimer = React.useCallback(() => {
    if (overscrollTimerRef.current !== null) {
      window.clearTimeout(overscrollTimerRef.current);
      overscrollTimerRef.current = null;
    }
  }, []);

  const springBackEndMark = React.useCallback(
    (delayMs = 0, withCooldown = false) => {
      clearOverscrollTimer();
      const finish = () => {
        overscrollDistanceRef.current = 0;
        setEndStretch(0);
        if (withCooldown) {
          wheelCooldownUntilRef.current = Date.now() + 260;
        }
      };
      if (delayMs <= 0) {
        finish();
        return;
      }
      overscrollTimerRef.current = window.setTimeout(finish, delayMs);
    },
    [clearOverscrollTimer],
  );

  const applyEndMarkDistance = React.useCallback((distance: number) => {
    const element = scrollRef.current;
    if (!element || element.scrollHeight <= element.clientHeight) return;
    if (window.getSelection()?.toString()) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setEndStretch(reduced ? 40 : overscrollStretch(distance));
  }, [scrollRef]);

  React.useEffect(() => clearOverscrollTimer, [clearOverscrollTimer]);

  const scrollToHeading = React.useCallback(
    (index: number) => {
      if (!editor) return;
      const headings = Array.from(
        editor.view.dom.querySelectorAll<HTMLElement>("h1, h2, h3")
      ).filter((element) => (element.textContent ?? "").trim() !== "");
      headings[index]?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [editor]
  );

  const onWheelOverscroll = (event: React.WheelEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element || event.deltaY <= 0 || element.scrollHeight <= element.clientHeight) return;
    if (Date.now() < wheelCooldownUntilRef.current && overscrollDistanceRef.current === 0) {
      return;
    }
    if (element.scrollTop + element.clientHeight >= element.scrollHeight - 2) {
      if (window.getSelection()?.toString()) return;
      overscrollDistanceRef.current = Math.min(320, overscrollDistanceRef.current + event.deltaY);
      applyEndMarkDistance(overscrollDistanceRef.current);
      springBackEndMark(160, true);
    }
  };

  const onTouchStartOverscroll = (event: React.TouchEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    const y = event.touches[0]?.clientY ?? null;
    clearOverscrollTimer();
    touchPullActiveRef.current = false;
    if (
      element &&
      y !== null &&
      element.scrollHeight > element.clientHeight &&
      element.scrollTop + element.clientHeight >= element.scrollHeight - 2
    ) {
      touchPullStartRef.current = y;
    } else {
      touchPullStartRef.current = null;
    }
  };

  const onTouchMoveOverscroll = (event: React.TouchEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    const current = event.touches[0]?.clientY;
    if (!element || current === undefined || element.scrollHeight <= element.clientHeight) return;
    if (window.getSelection()?.toString()) return;
    const atBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 2;
    if (!atBottom) return;
    if (touchPullStartRef.current === null) {
      touchPullStartRef.current = current;
      return;
    }
    const pull = touchPullStartRef.current - current;
    if (pull > 0) {
      touchPullActiveRef.current = true;
      applyEndMarkDistance(pull);
    }
  };

  const onTouchEndOverscroll = () => {
    touchPullStartRef.current = null;
    if (touchPullActiveRef.current) {
      touchPullActiveRef.current = false;
      springBackEndMark(0);
    }
  };

  return {
    fontScale,
    setFontScale,
    progress,
    outline,
    endStretch,
    hasToggledReading,
    readingBarRendered,
    editChromeClosing,
    applyReading,
    handleScroll,
    scrollToHeading,
    onWheelOverscroll,
    onTouchStartOverscroll,
    onTouchMoveOverscroll,
    onTouchEndOverscroll,
    canEdit: !reading && readOnlyReason === null && loadStateKind === "ready",
  };
}
