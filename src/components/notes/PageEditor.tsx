"use client";

import * as React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Table, TableRow, TableCell, TableHeader } from "@tiptap/extension-table";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Details from "@tiptap/extension-details";
import DetailsContent from "@tiptap/extension-details";
import DetailsSummary from "@tiptap/extension-details";
import { TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { common, createLowlight } from "lowlight";
import { useNotesStore } from "./notesStore";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { decryptMetaFields } from "@/lib/notes/data";
import { clearDraft, loadDraft, saveDraft } from "@/lib/notes/drafts";
import { listDriveConnections } from "@/lib/driveClient";
import { driveStatus } from "@/lib/googleSettings";
import { auth } from "@/lib/firebase";
import { LargePageDialog } from "./LargePageDialog";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  Bold, Italic, Strikethrough, Code, Heading1, Heading2, Heading3, List, ListOrdered,
  Quote, Table as TableIcon, CheckSquare, Image as ImageIcon, Link as LinkIcon,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, Highlighter, MoreHorizontal, Save, Loader2,
  Heart, Archive, X, HardDrive, Flame,
} from "lucide-react";
import { SlashCommand } from "./SlashMenu";
import { FloatingMenu } from "./FloatingMenu";
import { toast } from "sonner";
import { createPersister } from "@/lib/persistThrottle";

const lowlight = createLowlight(common);

const extensions = [
  StarterKit.configure({
    codeBlock: false, // CodeBlockLowlight replaces it
  }),
  Placeholder.configure({ placeholder: "Start writing..." }),
  Link.configure({ openOnClick: false, HTMLAttributes: { class: "text-primary underline" } }),
  Image.configure({ HTMLAttributes: { class: "rounded-lg max-w-full h-auto" } }),
  Table.configure({ resizable: true }),
  TableRow,
  TableCell,
  TableHeader,
  TaskList,
  TaskItem.configure({ nested: true }),
  CodeBlockLowlight.configure({ lowlight }),
  Details,
  DetailsContent,
  DetailsSummary,
  TextStyle,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  SlashCommand,
];

interface PageEditorProps {
  uid: string;
  pageId: string;
}

const asJSON = (value: unknown) => value as never;

const rawBytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
const exceedsInline = (value: unknown) => rawBytesOf(value) > 20 * 1024;

export function PageEditor({ uid, pageId }: PageEditorProps) {
  const router = useRouter();
  const { loadPageBody, savePageBody, pages, savePageText, toggleFavorite, toggleArchive } = useNotesStore();
  const { prefs, setPref } = useGeneralPrefs();
  const page = pages.find((item) => item.id === pageId);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [lastSaved, setLastSaved] = React.useState<Date | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [tags, setTags] = React.useState<string[]>([]);
  const [tagInput, setTagInput] = React.useState("");
  const [largeOpen, setLargeOpen] = React.useState(false);
  const [largeBytes, setLargeBytes] = React.useState(0);
  const [localOnly, setLocalOnly] = React.useState(false);
  const [driveApproved, setDriveApproved] = React.useState(false);
  const [driveReady, setDriveReady] = React.useState<"unknown" | "connected" | "needs_reconnect" | "not_connected">("unknown");
  const dirtyRef = React.useRef(false);
  const pendingRef = React.useRef<unknown>(null);
  const driveApprovedRef = React.useRef(false);
  const allowInlineRef = React.useRef(false);
  const localOnlyRef = React.useRef(false);
  const titleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the preference snapshot in a ref so the autosave interval sees the latest values.
  const largePrefRef = React.useRef(prefs.notesLargeBodies);
  React.useEffect(() => {
    largePrefRef.current = prefs.notesLargeBodies;
  }, [prefs.notesLargeBodies]);

  const editor = useEditor({
    extensions,
    content: null,
    editable: true,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => {
      pendingRef.current = current.getJSON();
      dirtyRef.current = true;
      setHasUnsavedChanges(true);
      // Safety net: keep the text on this device shortly after typing stops.
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(() => {
        void saveDraft(uid, pageId, current.getJSON());
      }, 800);
    },
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none focus:outline-none min-h-[400px] p-4",
        spellcheck: "true",
      },
    },
  });

  // Load page body when the selection changes (parent remounts the editor per page).
  React.useEffect(() => {
    let mounted = true;
    (async () => {
      const [body, draft] = await Promise.all([loadPageBody(uid, pageId), loadDraft(uid, pageId)]);
      if (!mounted) return;
      const cloudJson = body ?? { type: "doc", content: [{ type: "paragraph" }] };
      const recovered = Boolean(draft) && JSON.stringify(draft!.json) !== JSON.stringify(body);
      const initial = recovered ? draft!.json : cloudJson;
      // Do not treat the initial load as an edit (would cost an unnecessary write).
      editor?.commands.setContent(asJSON(initial), { emitUpdate: false });
      if (recovered) {
        pendingRef.current = initial;
        dirtyRef.current = true;
        setHasUnsavedChanges(true);
        toast.info("Recovered unsaved text from this device");
      }
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [uid, pageId, editor, loadPageBody]);

  // Load the decrypted title/tags (metadata) for the header.
  const titleCiphertext = page?.titleCiphertext;
  const tagsCiphertext = page?.tagsCiphertext;
  const excerptCiphertext = page?.excerptCiphertext;
  React.useEffect(() => {
    let active = true;
    if (!titleCiphertext || !tagsCiphertext || !excerptCiphertext) return;
    void decryptMetaFields(uid, pageId, { titleCiphertext, tagsCiphertext, excerptCiphertext }).then((meta) => {
      if (!active) return;
      setTitle(meta.title);
      setTags(meta.tags);
    });
    return () => { active = false; };
  }, [uid, pageId, titleCiphertext, tagsCiphertext, excerptCiphertext]);

  // A page that already lives in Drive stays there (no flip-flopping).
  const pageBodyKind = page?.bodyRef?.kind;
  React.useEffect(() => {
    if (pageBodyKind === "drive") driveApprovedRef.current = true;
  }, [pageBodyKind]);

  // When the large-page dialog opens, learn whether Drive can be used right now.
  React.useEffect(() => {
    if (!largeOpen || driveReady !== "unknown") return;
    let active = true;
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          if (active) setDriveReady("not_connected");
          return;
        }
        const connections = await listDriveConnections(token);
        if (active) setDriveReady(driveStatus(connections));
      } catch {
        if (active) setDriveReady("not_connected");
      }
    })();
    return () => { active = false; };
  }, [largeOpen, driveReady]);

  // Autosave: at most every 3 s while typing, flushed on unmount/selection change.
  React.useEffect(() => {
    const persister = createPersister<unknown>({
      write: async (value) => {
        setSaving(true);
        try {
          await savePageBody(uid, pageId, value, {
            notesLargeBodies: driveApprovedRef.current,
            allowInlineOverflow: allowInlineRef.current,
          });
          setLastSaved(new Date());
          setHasUnsavedChanges(false);
          setLocalOnly(false);
          dirtyRef.current = false;
          void clearDraft(uid, pageId);
          toast.success("Saved", { duration: 1000 });
        } finally {
          setSaving(false);
        }
      },
      equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
      minIntervalMs: 10_000,
    });

    const interval = window.setInterval(() => {
      const value = pendingRef.current;
      if (!dirtyRef.current || !value) return;
      if (
        exceedsInline(value) &&
        !largePrefRef.current &&
        !allowInlineRef.current &&
        !driveApprovedRef.current
      ) {
        if (!localOnlyRef.current) {
          setLargeBytes(rawBytesOf(value));
          setLargeOpen(true);
        }
        return; // wait for the user's choice in the dialog
      }
      persister.update(value);
      dirtyRef.current = false;
    }, 1000);

    return () => {
      window.clearInterval(interval);
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      if (pendingRef.current) persister.update(pendingRef.current);
      void persister.flush();
      persister.dispose();
    };
  }, [uid, pageId, savePageBody]);

  // Warn before leaving with unsaved changes.
  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  if (!editor || loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const addLink = () => {
    const url = window.prompt("Enter URL:");
    if (url) editor.chain().focus().setLink({ href: url }).run();
  };

  const addImage = () => {
    const url = window.prompt("Enter image URL:");
    if (url) editor.chain().focus().setImage({ src: url }).run();
  };

  const commitTitle = (value: string) => {
    const next = value.trim() || "Untitled";
    setTitle(next);
    void savePageText(uid, pageId, { title: next });
  };

  const addTag = () => {
    const value = tagInput.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
    if (!value || tags.includes(value)) {
      setTagInput("");
      return;
    }
    const next = [...tags, value];
    setTags(next);
    setTagInput("");
    void savePageText(uid, pageId, { tags: next });
  };

  const removeTag = (tag: string) => {
    const next = tags.filter((item) => item !== tag);
    setTags(next);
    void savePageText(uid, pageId, { tags: next });
  };

  const storedInDrive = page?.bodyRef?.kind === "drive" || driveApproved;

  // User chose Google Drive for this large page: remember it and sync the preference.
  const chooseDrive = () => {
    driveApprovedRef.current = true;
    allowInlineRef.current = false;
    localOnlyRef.current = false;
    setDriveApproved(true);
    setLocalOnly(false);
    setLargeOpen(false);
    if (!prefs.notesLargeBodies) void setPref("notesLargeBodies", true);
    dirtyRef.current = true;
  };

  // User chose to keep it in Firebase while it fits under the inline cap.
  const chooseKeepInline = () => {
    if (largeBytes > 60_000) {
      // Too large for the inline fallback; keep it local instead of failing every save.
      localOnlyRef.current = true;
      setLocalOnly(true);
      setLargeOpen(false);
      return;
    }
    allowInlineRef.current = true;
    driveApprovedRef.current = false;
    localOnlyRef.current = false;
    setDriveApproved(false);
    setLocalOnly(false);
    setLargeOpen(false);
    dirtyRef.current = true;
  };

  const connectDrive = () => {
    // Persist a device draft first: routing away unmounts the editor and the beforeunload guard
    // does not run for client-side navigation.
    const pending = pendingRef.current;
    if (pending) {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      void saveDraft(uid, pageId, pending).finally(() => router.push("/settings/google#drive"));
      return;
    }
    router.push("/settings/google#drive");
  };

  // User chose to keep it on this device for now; nothing is sent.
  const chooseLocalOnly = () => {
    localOnlyRef.current = true;
    setLocalOnly(true);
    setLargeOpen(false);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-900">
      {/* Page header */}
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-start gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={(e) => commitTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Untitled"
            aria-label="Page title"
            className="min-w-0 flex-1 bg-transparent text-xl font-semibold outline-none placeholder:text-muted-foreground/50"
          />
          <button
            type="button"
            onClick={() => { void toggleFavorite(uid, pageId); }}
            className={cn("rounded p-1.5 transition-colors hover:bg-secondary cursor-pointer", page?.isFavorite && "text-yellow-500")}
            aria-label={page?.isFavorite ? "Remove from favorites" : "Add to favorites"}
            title="Favorite"
          >
            <Heart className={cn("h-4 w-4", page?.isFavorite && "fill-current")} />
          </button>
          <button
            type="button"
            onClick={() => { void toggleArchive(uid, pageId); }}
            className={cn("rounded p-1.5 transition-colors hover:bg-secondary cursor-pointer", page?.status === "archived" && "text-primary")}
            aria-label={page?.status === "archived" ? "Unarchive" : "Archive"}
            title={page?.status === "archived" ? "Unarchive" : "Archive"}
          >
            <Archive className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              #{tag}
              <button type="button" onClick={() => removeTag(tag)} className="cursor-pointer rounded hover:text-foreground" aria-label={`Remove tag ${tag}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              }
            }}
            placeholder="Add tag"
            aria-label="Add tag"
            className="w-28 bg-transparent text-xs outline-none placeholder:text-muted-foreground/60"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            {storedInDrive ? <HardDrive className="h-3.5 w-3.5" /> : <Flame className="h-3.5 w-3.5" />}
            Stored in: {storedInDrive ? "Google Drive" : "Firebase (encrypted)"}
          </span>
          {localOnly && <span className="text-amber-600">Not synced — kept on this device</span>}
          {saving && <span>Saving…</span>}
          {!saving && lastSaved && <span>Saved {lastSaved.toLocaleTimeString()}</span>}
        </div>
      </div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 p-2 border-b border-border bg-muted/30">
        <div className="flex items-center gap-1 border-r border-border pr-2 mr-2">
          <button onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("heading", { level: 1 }) && "bg-primary text-primary-foreground")} title="Heading 1"><Heading1 className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("heading", { level: 2 }) && "bg-primary text-primary-foreground")} title="Heading 2"><Heading2 className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("heading", { level: 3 }) && "bg-primary text-primary-foreground")} title="Heading 3"><Heading3 className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center gap-1 border-r border-border px-2">
          <button onClick={() => editor.chain().focus().toggleBold().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("bold") && "bg-primary text-primary-foreground")} title="Bold"><Bold className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleItalic().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("italic") && "bg-primary text-primary-foreground")} title="Italic"><Italic className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleStrike().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("strike") && "bg-primary text-primary-foreground")} title="Strikethrough"><Strikethrough className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleCode().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("code") && "bg-primary text-primary-foreground")} title="Inline code"><Code className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleHighlight().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("highlight") && "bg-primary text-primary-foreground")} title="Highlight"><Highlighter className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center gap-1 border-r border-border px-2">
          <button onClick={() => editor.chain().focus().toggleBulletList().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("bulletList") && "bg-primary text-primary-foreground")} title="Bullet list"><List className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleOrderedList().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("orderedList") && "bg-primary text-primary-foreground")} title="Numbered list"><ListOrdered className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleTaskList().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("taskList") && "bg-primary text-primary-foreground")} title="Task list"><CheckSquare className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().toggleBlockquote().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("blockquote") && "bg-primary text-primary-foreground")} title="Quote"><Quote className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().setCodeBlock().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("codeBlock") && "bg-primary text-primary-foreground")} title="Code block"><Code className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center gap-1 border-r border-border px-2">
          <button onClick={addLink} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("link") && "bg-primary text-primary-foreground")} title="Add link"><LinkIcon className="h-4 w-4" /></button>
          <button onClick={addImage} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("image") && "bg-primary text-primary-foreground")} title="Add image"><ImageIcon className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("table") && "bg-primary text-primary-foreground")} title="Add table"><TableIcon className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().setDetails().run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive("details") && "bg-primary text-primary-foreground")} title="Add collapsible section"><MoreHorizontal className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center gap-1 border-r border-border px-2">
          <button onClick={() => editor.chain().focus().setTextAlign("left").run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive({ textAlign: "left" }) && "bg-primary text-primary-foreground")} title="Align left"><AlignLeft className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().setTextAlign("center").run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive({ textAlign: "center" }) && "bg-primary text-primary-foreground")} title="Align center"><AlignCenter className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().setTextAlign("right").run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive({ textAlign: "right" }) && "bg-primary text-primary-foreground")} title="Align right"><AlignRight className="h-4 w-4" /></button>
          <button onClick={() => editor.chain().focus().setTextAlign("justify").run()} className={cn("p-1.5 rounded hover:bg-secondary transition-colors", editor.isActive({ textAlign: "justify" }) && "bg-primary text-primary-foreground")} title="Align justify"><AlignJustify className="h-4 w-4" /></button>
        </div>

        <div className="flex-1" />

        <div className="flex items-center gap-2">
          {hasUnsavedChanges && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
          {lastSaved && <span className="text-xs text-muted-foreground">Saved {lastSaved.toLocaleTimeString()}</span>}
          <button
            onClick={() => { pendingRef.current = editor.getJSON(); dirtyRef.current = true; }}
            disabled={saving || !hasUnsavedChanges}
            aria-label="Save now"
            title="Save now"
            className="px-3 py-1.5 text-sm font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <EditorContent editor={editor} />
      </div>

      <FloatingMenu editor={editor} />

      <LargePageDialog
        open={largeOpen}
        onOpenChange={setLargeOpen}
        onDrive={chooseDrive}
        onKeep={chooseKeepInline}
        onLocalOnly={chooseLocalOnly}
        onConnect={connectDrive}
        plainBytes={largeBytes}
        driveReady={driveReady}
      />
    </div>
  );
}
