"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { redirect } from "next/navigation";
import { NotesProvider } from "./notesStore";
import { NotesWorkspace } from "./NotesWorkspace";

/** Shared shell for /notes and /notes/[pageId]; both routes use the same workspace. */
export function NotesRoute({ initialPageId = null }: { initialPageId?: string | null }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    redirect("/auth");
  }

  return (
    <NotesProvider uid={user.uid} initialPageId={initialPageId}>
      <NotesWorkspace uid={user.uid} />
    </NotesProvider>
  );
}
