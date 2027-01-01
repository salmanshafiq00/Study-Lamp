"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { NotesProvider } from "./notesStore";
import { NotesWorkspace } from "./NotesWorkspace";
import { parseDynamicRouteFromUrl } from "@/lib/offline/offlineRouter";

function subscribeNoop() {
  return () => {};
}

function readClientPageId(): string | null {
  const parsed = parseDynamicRouteFromUrl(window.location.pathname, window.location.search);
  return parsed?.section === "notes" ? parsed.id : null;
}

/** Shared route body for /notes and /notes/[pageId]; resolves dynamic id on the client so cached /notes HTML serves any /notes/<id> offline. */
export function NotesRoute({ initialPageId = null }: { initialPageId?: string | null }) {
  const { user, loading } = useAuth();
  const clientPageId = React.useSyncExternalStore(subscribeNoop, readClientPageId, () => undefined);

  if (loading || clientPageId === undefined || !user) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const effectivePageId =
    initialPageId && initialPageId !== "__shell" ? initialPageId : clientPageId;

  return (
    <NotesProvider uid={user.uid} initialPageId={effectivePageId}>
      <React.Suspense
        fallback={
          <div className="flex h-full items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        }
      >
        <NotesWorkspace uid={user.uid} />
      </React.Suspense>
    </NotesProvider>
  );
}
