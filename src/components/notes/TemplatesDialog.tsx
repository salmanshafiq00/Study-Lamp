"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NOTE_TEMPLATES } from "@/lib/notes/templates";
import { useNotesStore } from "./notesStore";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface TemplatesDialogProps {
  uid: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TemplatesDialog({ uid, open, onOpenChange }: TemplatesDialogProps) {
  const { createPageWithContent, setSelectedPageId, setView } = useNotesStore();
  const [creating, setCreating] = React.useState<string | null>(null);

  const applyTemplate = async (templateId: string) => {
    const template = NOTE_TEMPLATES.find((item) => item.id === templateId);
    if (!template) return;
    setCreating(templateId);
    try {
      const pageId = await createPageWithContent(uid, null, template.name, template.build());
      if (pageId) {
        setSelectedPageId(pageId);
        setView("tree");
        onOpenChange(false);
        toast.success(`Created “${template.name}”`);
      } else {
        toast.error("Could not create the page");
      }
    } finally {
      setCreating(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New page from a template</DialogTitle>
          <DialogDescription>Using a template always creates a new page; nothing existing is changed.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {NOTE_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => { void applyTemplate(template.id); }}
              disabled={creating !== null}
              className={cn(
                "flex items-start gap-3 rounded-lg border border-border p-3 text-left transition-colors cursor-pointer",
                "hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60"
              )}
            >
              <span className="text-2xl" aria-hidden>{template.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {template.name}
                  {creating === template.id ? " …" : ""}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{template.description}</span>
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
