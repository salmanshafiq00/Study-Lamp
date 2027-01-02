"use client";

import * as React from "react";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { SettingsRow } from "@/components/settings/SettingsLayout";
import { useNoteToolbarLayout } from "@/hooks/useNoteToolbarLayout";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VIEWER_COPY, VIEWER_LABELS, type ViewerPrefKey } from "@/lib/documentViewer";
import type { GeneralPrefs } from "@/lib/generalPrefs";
import { TOOLBAR_POSITION_OPTIONS, type NoteToolbarPosition } from "@/lib/notes/toolbarPosition";
import type { AiConnectionSummary } from "@/types";

export const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
  groq: "Groq",
};

const STATUS_HELP = {
  active: "Working. Used in list order.",
  invalid: "The provider rejected this key, so it's skipped. Edit the key or press Test to bring it back.",
  cooldown: "Hit a rate limit. Skipped for about a minute, then tried again automatically.",
} as const;

export function StatusBadge({ status }: { status: AiConnectionSummary["status"] }) {
  const badge =
    status === "active" ? <Badge variant="success">Active</Badge>
    : status === "invalid" ? <Badge variant="destructive">Invalid key</Badge>
    : <Badge variant="outline">Cooldown</Badge>;
  const help = STATUS_HELP[status === "active" || status === "invalid" ? status : "cooldown"];
  return (
    <Tooltip>
      <TooltipTrigger asChild><span className="cursor-help">{badge}</span></TooltipTrigger>
      <TooltipContent className="max-w-xs" touch>{help}</TooltipContent>
    </Tooltip>
  );
}

export function PrefSelect<K extends keyof GeneralPrefs>({
  prefKey, label, options, valueOf, parse, width = "w-44",
}: {
  prefKey: K;
  label: string;
  options: Array<{ value: string; label: string }>;
  valueOf: (value: GeneralPrefs[K]) => string;
  parse: (value: string) => GeneralPrefs[K];
  width?: string;
}) {
  const { prefs, setPref } = useGeneralPrefs();
  return (
    <Select value={valueOf(prefs[prefKey])} onValueChange={(value) => void setPref(prefKey, parse(value))}>
      <SelectTrigger className={width} aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function ToolbarPositionRow() {
  const { preference, setPreference } = useNoteToolbarLayout();
  return (
    <SettingsRow
      label="Toolbar position"
      hint="Where the text selection toolbar appears. Auto docks it above the keyboard on phones and tablets, and floats it on desktop. Kept in this browser."
    >
      <Select
        value={preference}
        onValueChange={(value) => {
          if (value === "auto" || value === "top" || value === "bottom" || value === "floating") {
            setPreference(value as NoteToolbarPosition);
          }
        }}
      >
        <SelectTrigger className="w-36" aria-label="Toolbar position"><SelectValue /></SelectTrigger>
        <SelectContent>
          {TOOLBAR_POSITION_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}

export function ViewerRow({ prefKey, title, previewKind, previewLabel }: {
  prefKey: ViewerPrefKey; title: string; previewKind: "drive-preview" | "google-preview"; previewLabel: string;
}) {
  const { prefs, setPref } = useGeneralPrefs();
  const value: string = prefs[prefKey];
  return (
    <div className="space-y-2.5 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium">{title}</p>
        <Select value={value} onValueChange={(next) => void setPref(prefKey, next as GeneralPrefs[ViewerPrefKey])}>
          <SelectTrigger className="w-48" aria-label={`Default viewer for ${title}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="reader">{VIEWER_LABELS.reader} (default)</SelectItem>
            <SelectItem value={previewKind}>{previewLabel}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2 rounded-lg bg-muted/40 p-2.5 text-xs text-muted-foreground sm:grid-cols-2">
        <div>
          <p className="font-medium text-foreground">{VIEWER_LABELS.reader}</p>
          <p>+ {VIEWER_COPY.reader.pros}</p>
          <p>− {VIEWER_COPY.reader.cons}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">{previewLabel}</p>
          <p>+ {VIEWER_COPY.preview.pros}</p>
          <p>− {VIEWER_COPY.preview.cons}</p>
        </div>
      </div>
    </div>
  );
}
