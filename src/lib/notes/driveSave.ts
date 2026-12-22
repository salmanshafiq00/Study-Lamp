/**
 * Pure Drive-backed note body save orchestration (v17 Stage 1c, D4).
 * Separated from Firebase singletons so conflict rejection, blob key rotation,
 * and post-confirmation cleanup are unit-tested with fakes.
 */

const BLOB_KEY_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

/** Builds a fresh Drive blob key `{pageId}_{12 random chars}` fitting BLOB_KEY_PATTERN (<= 80 chars). */
export function newDriveBlobKey(pageId: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += BLOB_KEY_ALPHABET[bytes[i] % BLOB_KEY_ALPHABET.length];
  }
  return `${pageId.slice(0, 67)}_${suffix}`;
}

export interface DriveBodySnapshot {
  rev: number;
  kind: "inline" | "drive";
  key?: string;
}

export interface DriveSaveDeps {
  pageId: string;
  expectedRev: number;
  strictRev: boolean;
  isOnline: () => boolean;
  isPermissionDenied: (err: unknown) => boolean;
  createConflictError: () => Error;
  getServerSnapshot: () => Promise<DriveBodySnapshot | null>;
  getCachedSnapshot: () => Promise<DriveBodySnapshot | null>;
  putBlob: (blobKey: string, rev: number) => Promise<{ ok: true } | { ok: false; code: string }>;
  deleteBlob: (blobKey: string) => Promise<void>;
  setBodyDoc: (blobKey: string, rev: number) => Promise<{ confirmed: boolean; ack?: Promise<void> }>;
  saveOffline: (rev: number) => Promise<void>;
}

export interface DriveSaveOutcome {
  rev: number;
  blobKey: string;
  confirmed: boolean;
  ack?: Promise<void>;
}

export async function saveDriveBodyWithDeps(deps: DriveSaveDeps): Promise<DriveSaveOutcome> {
  let expectedRev = deps.expectedRev;
  let previousDriveKey: string | null = null;

  const snap = deps.isOnline()
    ? await deps.getServerSnapshot().catch(() => deps.getCachedSnapshot().catch(() => null))
    : await deps.getCachedSnapshot().catch(() => null);
  if (snap) {
    if (deps.strictRev && snap.rev > expectedRev) throw deps.createConflictError();
    if (snap.kind === "drive" && typeof snap.key === "string") previousDriveKey = snap.key;
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const rev = expectedRev + 1;
    const blobKey = newDriveBlobKey(deps.pageId);
    try {
      const uploaded = await deps.putBlob(blobKey, rev);
      if (!uploaded.ok) {
        throw new Error(
          uploaded.code === "reconnect" || uploaded.code === "no_drive"
            ? "Reconnect Google Drive to save this page."
            : "Google Drive did not accept the page",
        );
      }

      const writeRes = await deps.setBodyDoc(blobKey, rev);
      if (writeRes.confirmed) {
        if (previousDriveKey && previousDriveKey !== blobKey) {
          void deps.deleteBlob(previousDriveKey).catch(() => {});
        }
      } else if (writeRes.ack) {
        const supersededKey = previousDriveKey;
        writeRes.ack.then(
          () => {
            if (supersededKey && supersededKey !== blobKey) {
              void deps.deleteBlob(supersededKey).catch(() => {});
            }
          },
          () => {
            void deps.deleteBlob(blobKey).catch(() => {});
          },
        );
      }

      await deps.saveOffline(rev).catch(() => {});
      return { rev, blobKey, confirmed: writeRes.confirmed, ack: writeRes.ack };
    } catch (err) {
      void deps.deleteBlob(blobKey).catch(() => {});
      if (!deps.isPermissionDenied(err)) throw err;
      if (deps.strictRev) throw deps.createConflictError();
      const current = await deps.getServerSnapshot().catch(() => null);
      const currentRev = current?.rev ?? 0;
      if (currentRev <= expectedRev) throw err;
      expectedRev = currentRev;
      previousDriveKey = current?.kind === "drive" && typeof current.key === "string" ? current.key : null;
    }
  }

  throw deps.createConflictError();
}
