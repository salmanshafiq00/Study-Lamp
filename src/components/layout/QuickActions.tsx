"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { QuickAddVideoDialog } from "@/components/video/QuickAddVideoDialog";
import { QuickAddPlaylistDialog } from "@/components/video/QuickAddPlaylistDialog";
import { useShortcutHandler } from "@/components/shortcuts/ShortcutsProvider";
import { listPersonalPlaylists } from "@/lib/firestore/personalPlaylists";
import type { PersonalPlaylist } from "@/types";

/** No visible UI: keeps the A (save video) and C (new playlist) shortcuts working without the header. */
export function QuickActions() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [videoOpen, setVideoOpen] = React.useState(false);
  const [playlistOpen, setPlaylistOpen] = React.useState(false);
  const [playlists, setPlaylists] = React.useState<PersonalPlaylist[]>([]);

  const loadPlaylists = React.useCallback(async () => {
    if (!uid) return;
    setPlaylists(await listPersonalPlaylists(uid).catch(() => [] as PersonalPlaylist[]));
  }, [uid]);

  useShortcutHandler("app.addVideo", uid ? () => { void loadPlaylists().then(() => setVideoOpen(true)); } : null);
  useShortcutHandler("app.addPlaylist", uid ? () => setPlaylistOpen(true) : null);

  if (!uid) return null;
  return (
    <>
      <QuickAddVideoDialog ownerId={uid} playlists={playlists} open={videoOpen} onOpenChange={setVideoOpen} onSaved={() => { void loadPlaylists(); }} />
      <QuickAddPlaylistDialog ownerId={uid} open={playlistOpen} onOpenChange={setPlaylistOpen} onCreated={loadPlaylists} />
    </>
  );
}
