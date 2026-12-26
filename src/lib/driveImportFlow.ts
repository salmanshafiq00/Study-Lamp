import { toast } from "sonner";
import { importDriveFiles, type DriveImportTarget } from "@/lib/driveClient";
import { describeSkips, summarizeBulkImport } from "@/lib/driveImportSummary";

/**
 * Imports picked files with one toast that goes from progress to result. Lives outside any component so it
 * finishes even when the dialog that started it is closed. Returns how many items were added.
 */
export async function runDriveFileImport(
  idToken: string,
  input: { connectionId: string; fileIds: string[]; target: DriveImportTarget },
): Promise<number> {
  const count = input.fileIds.length;
  const id = toast.loading(`Importing ${count} file${count === 1 ? "" : "s"}…`);
  try {
    const result = await importDriveFiles(idToken, input);
    const added = result.addedVideos + result.addedDocuments;
    const show = added > 0 ? toast.success : toast.info;
    show(summarizeBulkImport(result), { id, description: describeSkips(result) });
    return added;
  } catch (error) {
    toast.dismiss(id);
    throw error;
  }
}
