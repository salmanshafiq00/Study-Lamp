/** Toast text for a bulk import: "Imported 3 videos, 2 documents (1 skipped/duplicate)". */
export function summarizeBulkImport(result: {
  addedVideos: number;
  addedDocuments: number;
  skipped: readonly unknown[];
  duplicates: number;
}): string {
  const parts: string[] = [];
  if (result.addedVideos) parts.push(`${result.addedVideos} video${result.addedVideos === 1 ? "" : "s"}`);
  if (result.addedDocuments) parts.push(`${result.addedDocuments} document${result.addedDocuments === 1 ? "" : "s"}`);
  const ignored = result.skipped.length + result.duplicates;
  const ignoredText = ignored ? ` (${ignored} skipped/duplicate${ignored === 1 ? "" : "s"})` : "";
  if (parts.length === 0) return ignored ? `Nothing new to import (${ignored} skipped/duplicate${ignored === 1 ? "" : "s"}).` : "Nothing to import.";
  return `Imported ${parts.join(", ")}${ignoredText}`;
}

const SKIP_REASON_TEXT: Record<string, string> = {
  inaccessible: "Study Lamp can't open it. Check that you picked it with the connected Google account.",
  unsupported_type: "This file type isn't supported.",
  folder: "Folders can't be added here.",
  not_a_document: "It isn't a document.",
  not_a_video: "It isn't a video.",
};

/** Why files were left out, for the toast's second line. Undefined when everything was added. */
export function describeSkips(result: { skipped: ReadonlyArray<{ reason: string }>; duplicates: number }): string | undefined {
  const lines = [...new Set(result.skipped.map((item) => SKIP_REASON_TEXT[item.reason] ?? "A file was skipped."))];
  if (result.duplicates > 0) lines.push(result.duplicates === 1 ? "1 file is already in your library." : `${result.duplicates} files are already in your library.`);
  return lines.length ? lines.join(" ") : undefined;
}
