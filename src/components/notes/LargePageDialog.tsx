"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HardDrive, Flame, CloudOff } from "lucide-react";

export type DriveReadiness = "unknown" | "connected" | "needs_reconnect" | "not_connected";

interface LargePageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Keep the text in Google Drive. */
  onDrive: () => void;
  /** Keep the text in Firebase (up to 60,000 characters). */
  onKeep: () => void;
  /** Keep only on this device for now. */
  onLocalOnly: () => void;
  /** Open Settings → Google to connect or reconnect Drive. */
  onConnect: () => void;
  plainBytes: number;
  driveReady: DriveReadiness;
}

const kb = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;

export function LargePageDialog({
  open,
  onOpenChange,
  onDrive,
  onKeep,
  onLocalOnly,
  onConnect,
  plainBytes,
  driveReady,
}: LargePageDialogProps) {
  const canUseDrive = driveReady === "connected";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>This page is getting large</DialogTitle>
          <DialogDescription>
            Its text is {kb(plainBytes)}. Keep it in your Google Drive (recommended) so it doesn&apos;t fill your
            Firebase storage, or keep it in Firebase while it stays under 60,000 characters.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {canUseDrive ? (
            <button
              type="button"
              onClick={onDrive}
              className="flex items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-secondary cursor-pointer"
            >
              <HardDrive className="h-5 w-5 text-primary" />
              <span>
                <span className="block text-sm font-medium">Save in Google Drive (recommended)</span>
                <span className="block text-xs text-muted-foreground">Encrypted in your browser before it leaves the device.</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={driveReady === "unknown"}
              className="flex items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-secondary cursor-pointer disabled:cursor-wait disabled:opacity-60"
            >
              <HardDrive className="h-5 w-5 text-primary" />
              <span>
                <span className="block text-sm font-medium">
                  {driveReady === "needs_reconnect" ? "Reconnect Google Drive" : "Connect Google Drive"}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {driveReady === "unknown"
                    ? "Checking your Google connection…"
                    : "Your unsaved text stays on this device until you come back and save."}
                </span>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onKeep}
            className="flex items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-secondary cursor-pointer"
          >
            <Flame className="h-5 w-5 text-amber-500" />
            <span>
              <span className="block text-sm font-medium">Keep in Firebase</span>
              <span className="block text-xs text-muted-foreground">Allowed up to 60,000 characters per page.</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onLocalOnly}
            className="flex items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-secondary cursor-pointer"
          >
            <CloudOff className="h-5 w-5 text-muted-foreground" />
            <span>
              <span className="block text-sm font-medium">Keep on this device for now</span>
              <span className="block text-xs text-muted-foreground">Not synced; the page stays a draft until it is saved.</span>
            </span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
