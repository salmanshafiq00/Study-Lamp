/**
 * Pure decision for an encrypted local note draft versus the server copy.
 * Revision and content decide whether a draft is unsent; timestamps such as
 * `updatedAt` (which also moves on rename/tag/move) are never part of it.
 */

export type DraftPageStatus = "active" | "archived" | "trashed" | "gone";

export type DraftDecision =
  /** Server is still at the draft's base revision: save the draft. */
  | "save"
  /** Server already holds the same content: the draft is safe to delete. */
  | "discard"
  /** Server moved on: keep both copies by creating an offline copy note. */
  | "copy"
  /** Page is trashed or gone: keep the draft and offer restoring it as a new note. */
  | "keep";

export type DraftAttentionReason =
  | "trashed"
  | "deleted"
  | "too-large"
  | "drive-needed"
  | "drive-reconnect"
  | "permission-denied"
  | "conflict"
  | "unreadable";

export type FailureKind =
  | { kind: "temporary"; message: string }
  | { kind: "needs-attention"; reason: DraftAttentionReason; message: string };

export const DRAFT_BACKOFF_MS = [5_000, 15_000, 60_000, 300_000] as const;

export function nextBackoffDelayMs(attempts: number): number {
  const index = Math.max(0, Math.min(DRAFT_BACKOFF_MS.length - 1, Math.floor(attempts) - 1));
  return DRAFT_BACKOFF_MS[index];
}

export function classifyDraftFailure(error: unknown): FailureKind {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code)
    : "";
  const message = error instanceof Error && error.message ? error.message : "Could not sync draft.";

  if (code === "permission-denied" || code === "invalid-argument") {
    return {
      kind: "needs-attention",
      reason: "permission-denied",
      message: "Sync was denied for this note. Save as a new note or export a copy.",
    };
  }
  if (/too large/i.test(message) || code === "too_large") {
    return {
      kind: "needs-attention",
      reason: "too-large",
      message: "This note is too large for inline storage. Use Google Drive or split it into smaller notes.",
    };
  }
  if (/reconnect google drive/i.test(message) || code === "reconnect") {
    return {
      kind: "needs-attention",
      reason: "drive-reconnect",
      message: "Reconnect Google Drive to sync this large note.",
    };
  }
  if (/connect google drive/i.test(message) || code === "no_drive") {
    return {
      kind: "needs-attention",
      reason: "drive-needed",
      message: "Connect Google Drive to sync this large note.",
    };
  }
  return { kind: "temporary", message };
}

/**
 * Derives a deterministic UUID-shaped page ID from `(draftKey, contentDigest)`
 * so retrying an interrupted conflict copy reuses the same page instead of duplicating it (S3).
 */
export async function deriveConflictCopyPageId(draftKey: string, contentDigestHex: string): Promise<string> {
  const data = new TextEncoder().encode(`conflict-copy:${draftKey}:${contentDigestHex}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function decideDraft(
  baseRev: number | null | undefined,
  serverRev: number,
  same: boolean,
  pageStatus: DraftPageStatus,
): DraftDecision {
  if (same) return "discard";
  if (pageStatus !== "active" && pageStatus !== "archived") return "keep";
  if (typeof baseRev !== "number" || !Number.isFinite(baseRev)) return "copy";
  if (serverRev === baseRev) return "save";
  return "copy";
}

/**
 * The revision a draft should be compared with. When the server's current revision
 * is one of our own unconfirmed writes, the draft is based on it. Without this,
 * typing on after a queued save would look like a change from another device.
 */
export function effectiveBaseRev(
  baseRev: number | null,
  sent: ReadonlyArray<{ rev: number; digest: string }>,
  serverRev: number,
  serverDigest: string,
): number | null {
  return sent.some((item) => item.rev === serverRev && item.digest === serverDigest) ? serverRev : baseRev;
}
