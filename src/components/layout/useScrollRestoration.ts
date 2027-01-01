"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { rememberScroll, takeRestoreTarget, markHistoryNavigation } from "@/lib/scrollMemory";

/** How long to wait for a list to load enough to reach the old position. */
const GIVE_UP_MS = 3000;

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/**
 * <main> is the scroller (not the window), so the browser cannot restore the position on Back.
 * This remembers it per path and puts it back after Back/Forward only.
 */
export function useScrollRestoration<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const pathname = usePathname();

  useIsomorphicLayoutEffect(() => {
    const onPopState = () => {
      markHistoryNavigation(window.location.pathname, Date.now());
    };
    window.addEventListener("popstate", onPopState, { capture: true });

    const nav = (window as unknown as {
      navigation?: {
        addEventListener: (type: string, fn: (e: { navigationType?: string; destination?: { url?: string } }) => void) => void;
        removeEventListener: (type: string, fn: (e: { navigationType?: string; destination?: { url?: string } }) => void) => void;
      };
    }).navigation;
    const onNavigate = (event: { navigationType?: string; destination?: { url?: string } }) => {
      if (event.navigationType !== "traverse" || !event.destination?.url) return;
      try {
        markHistoryNavigation(new URL(event.destination.url).pathname, Date.now());
      } catch {
        // ignore malformed URL
      }
    };
    nav?.addEventListener("navigate", onNavigate);

    return () => {
      window.removeEventListener("popstate", onPopState, { capture: true });
      nav?.removeEventListener("navigate", onNavigate);
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const target = takeRestoreTarget(pathname, Date.now());
    let frame = 0;
    let restoring = target !== null;
    let leaving = false;
    let lastTop = element.scrollTop;
    let lastScrollHeight = element.scrollHeight;
    const stop = () => {
      restoring = false;
      leaving = false;
      cancelAnimationFrame(frame);
    };

    const onClickCapture = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (anchor.getAttribute("target") && anchor.getAttribute("target") !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      try {
        const url = new URL(href, window.location.href);
        if (url.origin === window.location.origin && url.pathname !== pathname) {
          leaving = true;
        }
      } catch {
        // ignore invalid href
      }
    };

    const nav = (window as unknown as {
      navigation?: {
        addEventListener: (type: string, fn: (e: { destination?: { url?: string } }) => void) => void;
        removeEventListener: (type: string, fn: (e: { destination?: { url?: string } }) => void) => void;
      };
    }).navigation;
    const onNavStart = (event: { destination?: { url?: string } }) => {
      if (!event.destination?.url) return;
      try {
        const destPath = new URL(event.destination.url).pathname;
        if (destPath !== pathname) leaving = true;
      } catch {
        // ignore malformed URL
      }
    };

    if (target !== null) {
      const startedAt = Date.now();
      const attempt = () => {
        element.scrollTop = target;
        const reached = Math.abs(element.scrollTop - target) < 2;
        if (reached || Date.now() - startedAt > GIVE_UP_MS) restoring = false;
        else frame = requestAnimationFrame(attempt);
      };
      attempt();
    } else {
      element.scrollTop = 0;
    }

    // While restoring or leaving, layout/skeleton swaps must not overwrite the saved position.
    const onScroll = () => {
      if (restoring || leaving) return;
      const top = element.scrollTop;
      const sh = element.scrollHeight;
      const ch = element.clientHeight;
      const shrankClamp = top === 0 && lastTop > 0 && (sh <= ch || sh < lastScrollHeight - 100);
      if (shrankClamp) return;
      lastTop = top;
      lastScrollHeight = sh;
      rememberScroll(pathname, top);
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClickCapture, { capture: true });
    nav?.addEventListener("navigate", onNavStart);
    // The person's own scrolling wins over restoring.
    element.addEventListener("wheel", stop, { passive: true });
    element.addEventListener("touchstart", stop, { passive: true });
    element.addEventListener("pointerdown", stop, { passive: true });
    window.addEventListener("keydown", stop);

    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClickCapture, { capture: true });
      nav?.removeEventListener("navigate", onNavStart);
      element.removeEventListener("wheel", stop);
      element.removeEventListener("touchstart", stop);
      element.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [pathname]);

  return ref;
}
