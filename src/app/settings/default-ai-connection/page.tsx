import { redirect } from "next/navigation";

// This page was a byte-for-byte copy of the admin page. Kept as a redirect for old bookmarks.
export default function DefaultAiConnectionPage() {
  redirect("/admin/ai-settings");
}
