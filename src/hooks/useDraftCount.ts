"use client";

import * as React from "react";
import { getDraftSummary, subscribeDrafts } from "@/lib/notes/drafts";

const SERVER_SUMMARY = { total: 0, attention: 0, background: 0 };

/** Live count of total, attention, and background (non-active-tab) encrypted note drafts for this user. */
export function useDraftSummary(uid: string | null | undefined): { total: number; attention: number; background: number } {
  const [summary, setSummary] = React.useState(SERVER_SUMMARY);

  React.useEffect(() => {
    if (!uid) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSummary(SERVER_SUMMARY);
      return;
    }
    let active = true;
    const refresh = () => {
      void getDraftSummary(uid)
        .then((next) => {
          if (active) setSummary(next);
        })
        .catch(() => {});
    };
    refresh();
    const unsubscribe = subscribeDrafts(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);

  return summary;
}

/** Number of unsent encrypted note drafts for this user, kept live across saves and sync. */
export function useDraftCount(uid: string | null | undefined): number {
  return useDraftSummary(uid).total;
}
