"use client";

import * as React from "react";
import { Editor } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { Bold, Italic, Strikethrough, Code, Highlighter, Link as LinkIcon, X } from "lucide-react";

interface FloatingMenuProps {
  editor: Editor | null;
}

export function FloatingMenu({ editor }: FloatingMenuProps) {
  const [visible, setVisible] = React.useState(false);
  const [position, setPosition] = React.useState({ x: 0, y: 0 });
  
  React.useEffect(() => {
    if (!editor) return;
    
    const handleSelectionUpdate = () => {
      const { state } = editor;
      const { selection } = state;
      const { empty, from, to } = selection;
      
      if (empty) {
        setVisible(false);
        return;
      }
      
      // Check if selection is in a text node
      const $from = state.doc.resolve(from);
      if ($from.parent.type.name !== "paragraph" && $from.parent.type.name !== "heading") {
        setVisible(false);
        return;
      }
      
      try {
        const coords = editor.view.coordsAtPos(from);
        setPosition({ x: coords.left, y: coords.top });
        setVisible(true);
      } catch {
        setVisible(false);
      }
    };
    
    const handleClick = () => {
      if (!editor.view.hasFocus()) {
        setVisible(false);
      }
    };
    
    editor.on("selectionUpdate", handleSelectionUpdate);
    document.addEventListener("mousedown", handleClick);
    
    return () => {
      editor.off("selectionUpdate", handleSelectionUpdate);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [editor]);
  
  if (!visible || !editor) return null;
  
  const addLink = () => {
    const url = window.prompt("Enter URL:");
    if (url) {
      editor.chain().focus().setLink({ href: url }).run();
    }
    setVisible(false);
  };
  
  const removeLink = () => {
    editor.chain().focus().unsetLink().run();
    setVisible(false);
  };
  
  const isLinkActive = editor.isActive("link");
  
  return (
    <div
      className={cn(
        "fixed z-50 flex items-center gap-1 rounded-md border border-border bg-popover p-1 shadow-lg",
        "dark:bg-popover"
      )}
      style={{
        left: position.x,
        top: position.y - 44,
      }}
      role="menu"
      aria-orientation="horizontal"
    >
      <button
        onClick={() => editor.chain().focus().toggleBold().run()}
        className={cn("p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer", editor.isActive("bold") && "bg-primary text-primary-foreground")}
        role="menuitem"
        aria-label="Bold"
      >
        <Bold className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => editor.chain().focus().toggleItalic().run()}
        className={cn("p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer", editor.isActive("italic") && "bg-primary text-primary-foreground")}
        role="menuitem"
        aria-label="Italic"
      >
        <Italic className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => editor.chain().focus().toggleStrike().run()}
        className={cn("p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer", editor.isActive("strike") && "bg-primary text-primary-foreground")}
        role="menuitem"
        aria-label="Strikethrough"
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => editor.chain().focus().toggleCode().run()}
        className={cn("p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer", editor.isActive("code") && "bg-primary text-primary-foreground")}
        role="menuitem"
        aria-label="Inline code"
      >
        <Code className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => editor.chain().focus().toggleHighlight().run()}
        className={cn("p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer", editor.isActive("highlight") && "bg-primary text-primary-foreground")}
        role="menuitem"
        aria-label="Highlight"
      >
        <Highlighter className="h-3.5 w-3.5" />
      </button>
      <div className="w-px h-6 bg-border mx-1" />
      {isLinkActive ? (
        <>
          <button
            onClick={removeLink}
            className="p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer text-destructive"
            role="menuitem"
            aria-label="Remove link"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      ) : (
        <button
          onClick={addLink}
          className="p-1.5 rounded hover:bg-secondary transition-colors cursor-pointer"
          role="menuitem"
          aria-label="Add link"
        >
          <LinkIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}