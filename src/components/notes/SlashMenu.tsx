"use client";

import { Extension } from "@tiptap/core";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import type { Editor } from "@tiptap/react";

interface SlashItem {
  title: string;
  icon: string;
  command: (editor: Editor) => void;
  keywords: string;
}

const SLASH_ITEMS: SlashItem[] = [
  { title: "Heading 1", icon: "H1", command: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), keywords: "h1 heading large" },
  { title: "Heading 2", icon: "H2", command: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), keywords: "h2 heading medium" },
  { title: "Heading 3", icon: "H3", command: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), keywords: "h3 heading small" },
  { title: "Bullet List", icon: "•", command: (e) => e.chain().focus().toggleBulletList().run(), keywords: "ul list bullets" },
  { title: "Numbered List", icon: "1.", command: (e) => e.chain().focus().toggleOrderedList().run(), keywords: "ol list numbers" },
  { title: "Task List", icon: "☑", command: (e) => e.chain().focus().toggleTaskList().run(), keywords: "todo checklist tasks" },
  { title: "Quote", icon: "❝", command: (e) => e.chain().focus().toggleBlockquote().run(), keywords: "blockquote" },
  { title: "Code Block", icon: "{ }", command: (e) => e.chain().focus().setCodeBlock().run(), keywords: "code pre" },
  { title: "Table", icon: "▦", command: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), keywords: "grid table" },
  { title: "Collapsible Section", icon: "▸", command: (e) => e.chain().focus().setDetails().run(), keywords: "details summary accordion" },
  { title: "Horizontal Rule", icon: "—", command: (e) => e.chain().focus().setHorizontalRule().run(), keywords: "hr divider line" },
  { title: "Link", icon: "🔗", command: (e) => { const url = window.prompt("Enter URL:"); if (url) e.chain().focus().setLink({ href: url }).run(); }, keywords: "url hyperlink" },
  { title: "Image", icon: "🖼", command: (e) => { const url = window.prompt("Enter image URL:"); if (url) e.chain().focus().setImage({ src: url }).run(); }, keywords: "img photo picture" },
];

function filterItems(query: string): SlashItem[] {
  const q = query.toLowerCase();
  return SLASH_ITEMS.filter((item) => item.title.toLowerCase().includes(q) || item.keywords.includes(q));
}

interface MenuState {
  menu: HTMLDivElement | null;
  items: SlashItem[];
  selected: number;
  command: (item: SlashItem) => void;
  position: (rect: DOMRect | null) => void;
}

function paintMenu(state: MenuState) {
  if (!state.menu) return;
  state.menu.innerHTML = "";
  if (state.items.length === 0) {
    state.menu.remove();
    state.menu = null;
    return;
  }
  state.items.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.index = String(index);
    button.className =
      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors " +
      (index === state.selected ? "bg-secondary" : "hover:bg-secondary/60");
    const icon = document.createElement("span");
    icon.className = "w-5 shrink-0 text-center text-xs text-muted-foreground";
    icon.textContent = item.icon;
    const label = document.createElement("span");
    label.textContent = item.title;
    button.append(icon, label);
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      state.command(item);
      state.menu?.remove();
      state.menu = null;
    });
    state.menu!.appendChild(button);
  });
}

/** Slash menu as a real Tiptap extension (Suggestion returns a ProseMirror plugin, not a React component). */
export const SlashCommand = Extension.create({
  name: "slashCommand",
  addProseMirrorPlugins() {
    const editor = this.editor;
    const state: MenuState = {
      menu: null,
      items: [],
      selected: 0,
      command: () => {},
      position: () => {},
    };

    return [
      Suggestion<SlashItem>({
        editor,
        char: "/",
        startOfLine: true,
        allowSpaces: false,
        items: ({ query }) => filterItems(query),
        command: ({ editor: currentEditor, range, props }) => {
          currentEditor.chain().focus().deleteRange(range).run();
          props.command(currentEditor);
        },
        render: () => ({
          onStart: (props: SuggestionProps<SlashItem>) => {
            state.items = props.items;
            state.selected = 0;
            state.command = (item) => props.command(item);
            state.menu = document.createElement("div");
            state.menu.className =
              "fixed z-50 min-w-[200px] rounded-md border border-border bg-popover p-1 shadow-lg";
            state.menu.setAttribute("role", "listbox");
            state.position = (rect) => {
              if (!state.menu || !rect) return;
              state.menu.style.left = `${rect.left}px`;
              state.menu.style.top = `${rect.bottom + 4}px`;
            };
            state.position(props.clientRect?.() ?? null);
            document.body.appendChild(state.menu);
            paintMenu(state);
          },
          onUpdate: (props: SuggestionProps<SlashItem>) => {
            state.items = props.items;
            state.selected = 0;
            state.command = (item) => props.command(item);
            state.position(props.clientRect?.() ?? null);
            paintMenu(state);
          },
          onKeyDown: ({ event }) => {
            if (event.key === "Escape") {
              state.menu?.remove();
              state.menu = null;
              return true;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              if (state.items.length === 0) return false;
              state.selected =
                (state.selected + (event.key === "ArrowDown" ? 1 : -1) + state.items.length) % state.items.length;
              paintMenu(state);
              return true;
            }
            if (event.key === "Enter") {
              const item = state.items[state.selected];
              if (item) {
                state.command(item);
                state.menu?.remove();
                state.menu = null;
                return true;
              }
            }
            return false;
          },
          onExit: () => {
            state.menu?.remove();
            state.menu = null;
          },
        }),
      }),
    ];
  },
});
