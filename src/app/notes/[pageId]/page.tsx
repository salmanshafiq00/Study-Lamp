import { NotesRoute } from "@/components/notes/NotesRoute";

export default async function NotesPageDetail({ params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  return <NotesRoute initialPageId={pageId} />;
}
