"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSignedDriveUrls } from "@/lib/driveClient";
import { parseDriveThumbnailMarker } from "@/lib/driveThumbnailMarker";

/**
 * Resolves a persisted Drive thumbnail marker (`/api/drive/thumbnail/{fileId}?connectionId=…`)
 * to a short-lived signed URL, because <img> cannot send an Authorization
 * header. Non-marker values (YouTube/Facebook URLs, data URLs) pass through
 * unchanged; `undefined` means "still resolving", `null` means "failed".
 */
export function useSignedDriveThumbnail(src?: string | null): string | null | undefined {
  const { user } = useAuth();
  const isDriveMarker = Boolean(src && src.includes("/api/drive/thumbnail/"));
  const requestKey = isDriveMarker && user ? `${user.uid}:${src}` : null;
  const [resolvedState, setResolvedState] = React.useState<{ key: string; value: string | null } | null>(null);

  React.useEffect(() => {
    if (!requestKey || !src || !user) return;
    const marker = parseDriveThumbnailMarker(src, typeof window === "undefined" ? undefined : window.location.origin);
    let active = true;
    const signedRequest = async () => {
      try {
        if (!marker) throw new Error("Invalid Drive thumbnail marker.");
        const idToken = await user.getIdToken();
        const [signedUrl] = await getSignedDriveUrls(idToken, user.uid, [{
          fileId: marker.fileId,
          connectionId: marker.connectionId,
          purpose: "thumb",
        }]);
        if (active) setResolvedState({ key: requestKey, value: signedUrl });
      } catch {
        if (active) setResolvedState({ key: requestKey, value: null });
      }
    };
    void signedRequest();
    return () => { active = false; };
  }, [requestKey, src, user]);

  if (!isDriveMarker || !user) return src;
  return resolvedState?.key === requestKey ? resolvedState.value : undefined;
}
