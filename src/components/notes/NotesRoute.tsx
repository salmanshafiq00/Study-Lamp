"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { NotesProvider } from "./notesStore";
import { NotesWorkspace } from "./NotesWorkspace";
import { parseDynamicRouteFromUrl } from "@/lib/offline/offlineRouter";

/** Shared route body for /notes and /notes/[pageId]; resolves dynamic id on the client so cached /notes HTML serves any /notes/<id> offline. */
export function NotesRoute({ initialPageId = null }: { initialPageId?: string | null }) {
  const { user, loading } = useAuth();
  const [mounted, setMounted] = React.useState(false);
  const [clientPageId, setClientPageId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const parsed = parseDynamicRouteFromUrl(window.location.pathname, window.location.search);
    setClientPageId(parsed?.section === "notes" ? parsed.id : null);
    setMounted(true);
  }, []);

  if (loading || !mounted || !user) {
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
