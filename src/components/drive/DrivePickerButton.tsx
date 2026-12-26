"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getDrivePickerAuth, startRedirectPicker } from "@/lib/driveClient";
import { shouldUseRedirectPicker } from "@/lib/drivePickerFlow";
import { isPwaStandalone } from "@/lib/pwa";
import { Button } from "@/components/ui/button";
import { FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { buildPickerMimeTypes, buildPickerViewSpecs, type DrivePickerKind } from "@/lib/driveMime";

declare global {
  interface Window {
    gapi?: any;
    google?: any;
  }
}

let scriptsLoadingPromise: Promise<void> | null = null;

/** Loads Google's api.js + the Picker module once per page, cached across
 *  every DrivePicker instance on the page. */
function loadPickerScripts(): Promise<void> {
  if (window.google?.picker) return Promise.resolve();
  if (scriptsLoadingPromise) return scriptsLoadingPromise;

  const loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.onload = () => {
      window.gapi.load("picker", { callback: () => resolve(), onerror: reject });
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Couldn't load Google's file picker. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  // A failed load must not stay cached, or every later attempt fails until a page reload.
  scriptsLoadingPromise = loading.catch((error) => {
    scriptsLoadingPromise = null;
    throw error;
  });
  return scriptsLoadingPromise;
}

/** Reads the public Picker config, toasting a helpful message when it is missing. */
function getPickerConfig(): { apiKey: string; fallbackAppId: string; overrideAppId: string | null } | null {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  if (!apiKey) {
    toast.error("Google Drive picker isn't configured on this deployment (missing NEXT_PUBLIC_GOOGLE_PICKER_API_KEY).");
    return null;
  }
  if (!appId) {
    toast.error("Google Drive picker isn't configured on this deployment (missing Firebase project number).");
    return null;
  }
  const overrideAppId = process.env.NEXT_PUBLIC_GOOGLE_PICKER_APP_ID?.trim() || null;
  return { apiKey, fallbackAppId: appId, overrideAppId };
}

/** Development only: shows which Cloud project number the Picker is using (a public identifier, never a secret). */
function logPickerAppId(appId: string, source: string): void {
  if (process.env.NODE_ENV !== "production") console.info(`[picker] appId=${appId} (${source}), origin=${window.location.origin}`);
}

export interface DrivePickerSelection {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
}

/**
 * "Pick from Drive" button (Phase 14). Opens Google's own Picker UI, scoped
 * to the connected Google account and the drive.file/docs scopes — the
 * Picker is itself part of how a narrow drive.file-scoped app is allowed to
 * grant access to files outside what it created: whatever the user picks
 * here, the app is granted access to, without ever requesting the broad
 * drive.readonly scope.
 */
export function DrivePickerButton({
  connectionId,
  onPicked,
  allowFolders = true,
  label = "Pick from Drive",
  kinds = ["video"],
  redirectTab,
  onOpen,
  onDismiss,
}: {
  connectionId: string;
  onPicked: (selections: DrivePickerSelection[]) => void;
  allowFolders?: boolean;
  label?: string;
  kinds?: DrivePickerKind[];
  /** Set (Study Materials only) to allow the full-page Picker on phones and installed apps. */
  redirectTab?: string;
  /** The Picker is about to show / was closed without a choice. */
  onOpen?: () => void;
  onDismiss?: () => void;
}) {
  const { user } = useAuth();
  const [opening, setOpening] = React.useState(false);

  function prefersRedirect(): boolean {
    return Boolean(redirectTab) && shouldUseRedirectPicker({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      viewportWidth: window.innerWidth,
      standalone: isPwaStandalone(navigator, window.matchMedia),
    });
  }

  // Preload so the popup opens at once. Failures are reported on click.
  React.useEffect(() => {
    void loadPickerScripts().catch(() => undefined);
  }, []);

  // Coming back with the browser's Back button can restore this page with the button still busy.
  React.useEffect(() => {
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function goToFullPagePicker() {
    if (!user || !redirectTab) return;
    window.location.assign(await startRedirectPicker(await user.getIdToken(), { connectionId, tab: redirectTab }));
  }

  async function openPicker() {
    if (!user) return;
    if (prefersRedirect()) {
      setOpening(true);
      try {
        await goToFullPagePicker(); // the page navigates away; keep the button busy
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Couldn't open the Google Drive picker.");
        setOpening(false);
      }
      return;
    }
    const config = getPickerConfig();
    if (!config) return;
    const { apiKey, fallbackAppId, overrideAppId } = config;

    setOpening(true);
    try {
      const idToken = await user.getIdToken();
      const [auth] = await Promise.all([getDrivePickerAuth(idToken, connectionId, !redirectTab), loadPickerScripts()]);
      const accessToken = auth.accessToken;
      const appId = overrideAppId ?? auth.appId ?? fallbackAppId;
      logPickerAppId(appId, overrideAppId ? "env override" : auth.appId ? "Drive OAuth client" : "Firebase sender id");

      const google = window.google;
      const hasVideo = kinds.includes("video");
      const hasDocs = kinds.some((kind) => kind !== "video");
      // One view (= one tab) per file type: Videos, PDFs, Google Docs, Google Sheets, Google Drive.
      const views = buildPickerViewSpecs(kinds).map((spec) => {
        const view = new google.picker.DocsView(google.picker.ViewId[spec.viewId])
          .setIncludeFolders(allowFolders)
          .setSelectFolderEnabled(allowFolders);
        if (spec.mimeTypes && spec.mimeTypes.length > 0) view.setMimeTypes(spec.mimeTypes.join(","));
        return view;
      });

      let picker: { setVisible: (visible: boolean) => void; dispose?: () => void } | null = null;
      const close = () => {
        picker?.setVisible(false);
        picker?.dispose?.();
      };

      const builder = new google.picker.PickerBuilder()
        .setAppId(appId)
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey)
        .setTitle(
          hasVideo && hasDocs
            ? "Choose a video, document, or folder"
            : hasVideo
              ? "Choose a video or folder"
              : "Choose a document or folder"
        )
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .setCallback((data: any) => {
          if (data.action === google.picker.Action.PICKED) {
            const selected = Array.isArray(data.docs) ? data.docs : [];
            close();
            if (selected.length === 0) return;
            onPicked(selected.map((doc: any) => ({
              id: doc.id,
              name: doc.name,
              mimeType: doc.mimeType,
              isFolder: doc.mimeType === "application/vnd.google-apps.folder",
            })));
          } else if (data.action === google.picker.Action.CANCEL) {
            close();
            onDismiss?.();
          } else if (data.action === google.picker.Action.ERROR) {
            close();
            toast.error("Google's file picker reported an error. Please try again.");
            onDismiss?.();
          }
        });

      for (const view of views) {
        builder.addView(view);
      }

      picker = builder.build();
      onOpen?.();
      picker!.setVisible(true);
    } catch (error: unknown) {
      if (redirectTab && (error as { code?: unknown })?.code === "use_redirect") {
        await goToFullPagePicker().catch(() => toast.error("Couldn't open the Google Drive picker."));
        return;
      }
      toast.error(error instanceof Error ? error.message : "Couldn't open the Google Drive picker.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={openPicker} loading={opening} loadingText="Opening…" className="gap-1.5">
      <FolderOpen className="h-4 w-4" /> {label}
    </Button>
  );
}

/**
 * Reopens the Picker scoped to ONE folder's direct children. Under the narrow
 * drive.file scope, picking a folder does not expose the files inside it; files
 * the user selects in the Picker are what grant per-file access, so this lets
 * "import a folder" still work. Multi-select is on (Ctrl/Cmd+A selects all).
 */
export async function openFolderChildrenPicker(options: {
  idToken: string;
  connectionId: string;
  folderId: string;
  folderName: string;
  kinds?: DrivePickerKind[];
  onPicked: (selections: DrivePickerSelection[]) => void;
}): Promise<void> {
  const config = getPickerConfig();
  if (!config) return;
  const [auth] = await Promise.all([getDrivePickerAuth(options.idToken, options.connectionId, true), loadPickerScripts()]);
  const accessToken = auth.accessToken;
  const appId = config.overrideAppId ?? auth.appId ?? config.fallbackAppId;

  const google = window.google;
  const mimeTypes = buildPickerMimeTypes(options.kinds ?? ["video"]);
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
    .setParent(options.folderId)
    .setIncludeFolders(false)
    .setSelectFolderEnabled(false);
  if (mimeTypes.length > 0) view.setMimeTypes(mimeTypes.join(","));

  new google.picker.PickerBuilder()
    .setAppId(appId)
    .setOAuthToken(accessToken)
    .setDeveloperKey(config.apiKey)
    .setTitle(`Select the files to import from ${options.folderName} (Ctrl/Cmd+A selects all)`)
    .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
    .addView(view)
    .setCallback((data: any) => {
      if (data.action !== google.picker.Action.PICKED) return;
      const selected = Array.isArray(data.docs) ? data.docs : [];
      if (selected.length === 0) return;
      options.onPicked(selected.map((doc: any) => ({
        id: doc.id,
        name: doc.name,
        mimeType: doc.mimeType,
        isFolder: doc.mimeType === "application/vnd.google-apps.folder",
      })));
    })
    .build()
    .setVisible(true);
}