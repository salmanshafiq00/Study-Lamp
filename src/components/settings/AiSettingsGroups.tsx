"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  CalendarRange,
  Gauge,
  GripVertical,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SettingsCard, SettingsRow, type SettingsGroup } from "@/components/settings/SettingsLayout";
import { PROVIDER_LABELS, StatusBadge } from "@/components/settings/SettingsControls";
import { SortableList } from "@/components/dnd/SortableList";
import { GuideCard, GuideList, GuideSection } from "@/components/shared/GuideCard";
import { OfflineGuard } from "@/components/pwa/OfflineGuard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AiPreferences, AiQuotaSummary } from "@/lib/aiPreferencesClient";
import type { AiConnectionSummary } from "@/types";

interface UseAiSettingsGroupsArgs {
  aiLoading: boolean;
  connections: AiConnectionSummary[];
  testingId: string | null;
  deletingId: string | null;
  defaultLanguage: "en" | "bn";
  languageSaving: boolean;
  savingPreference: boolean;
  aiPreferences: AiPreferences;
  aiQuota: AiQuotaSummary | null;
  openCreate: () => void;
  openEdit: (connection: AiConnectionSummary) => void;
  handleReorder: (newOrder: AiConnectionSummary[]) => Promise<void>;
  handleToggleActive: (connection: AiConnectionSummary) => Promise<void>;
  handleTest: (connection: AiConnectionSummary) => Promise<void>;
  handleDelete: (connection: AiConnectionSummary) => Promise<void>;
  changeLanguage: (language: "en" | "bn") => Promise<void>;
  handleSpeechToTextChange: (enabled: boolean) => Promise<void>;
}

/** Builds the AI settings sections for UnifiedSettingsView. */
export function useAiSettingsGroups({
  aiLoading,
  connections,
  testingId,
  deletingId,
  defaultLanguage,
  languageSaving,
  savingPreference,
  aiPreferences,
  aiQuota,
  openCreate,
  openEdit,
  handleReorder,
  handleToggleActive,
  handleTest,
  handleDelete,
  changeLanguage,
  handleSpeechToTextChange,
}: UseAiSettingsGroupsArgs): SettingsGroup[] {
  return React.useMemo(
    () => [
      {
        id: "ai-connections",
        section: "AI",
        label: "AI Connections",
        description: "Your personal AI provider keys, tried from #1 down the list.",
        icon: Sparkles,
        badge: !aiLoading && connections.length > 0
          ? <Badge variant="secondary" className="px-1.5 py-0 text-xs">{connections.length}</Badge>
          : undefined,
        keywords: ["api key", "gemini", "openai", "anthropic", "openrouter", "groq", "provider", "model", "reorder", "test", "ai"],
        render: () => (
          <Card className="overflow-hidden rounded-xl">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <h3 className="font-display text-base font-semibold">AI Connections</h3>
                    <p className="text-sm text-muted-foreground">
                      Add your own AI provider key so Study Lamp can generate summaries, quizzes, and roadmaps on your account. Your
                      key is encrypted and stored on Study Lamp&apos;s server — it&apos;s never sent to any browser, and
                      AI requests are made from the server, not your device.
                    </p>
                  </div>
                </div>
                <OfflineGuard reason="Managing AI connections needs an internet connection">
                  <Button size="sm" className="gap-1.5" onClick={openCreate} data-tour="ai-add">
                    <Plus className="h-4 w-4" /> Add Connection
                  </Button>
                </OfflineGuard>
              </div>

              {aiLoading && (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              )}

              {!aiLoading && connections.length === 0 && (
                <div className="space-y-1 rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">No AI connections yet</p>
                  <p>You&apos;re using Study Lamp&apos;s shared AI, which has a small daily limit. Click <strong>Add Connection</strong>, paste a key from your AI provider, then press <strong>Test</strong>.</p>
                </div>
              )}

              {!aiLoading && connections.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Drag to reorder. Study Lamp uses the top usable connection first and falls back down the list if it fails.
                </p>
              )}

              {!aiLoading && connections.length > 0 && (
                <div data-tour="ai-list" className="sl-content-fade">
                  <SortableList
                    items={connections}
                    getId={(c) => c.id}
                    onReorder={handleReorder}
                    className="space-y-2"
                    renderItem={(connection, dragHandleProps, index) => (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span {...dragHandleProps} className="cursor-grab p-1 text-muted-foreground" aria-label="Drag to reorder">
                                <GripVertical className="h-4 w-4" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>Drag to change priority — #1 is tried first</TooltipContent>
                          </Tooltip>
                          <Badge variant="outline" className="shrink-0 font-mono">#{index + 1}</Badge>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{connection.label}</span>
                              <Badge variant="outline">{PROVIDER_LABELS[connection.provider] || connection.provider}</Badge>
                              <StatusBadge status={connection.status} />
                              {!connection.isActive && <Badge variant="secondary">Disabled</Badge>}
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {connection.model} · Key: {connection.maskedKey}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Switch
                            checked={connection.isActive}
                            onCheckedChange={() => void handleToggleActive(connection)}
                            aria-label={connection.isActive ? "Disable connection" : "Enable connection"}
                          />
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span>
                                <OfflineGuard reason="Testing AI keys needs an internet connection">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => void handleTest(connection)}
                                    loading={testingId === connection.id}
                                    loadingText="Testing…"
                                  >
                                    Test
                                  </Button>
                                </OfflineGuard>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs" touch>Checks that the saved key works. Doesn&apos;t generate anything.</TooltipContent>
                          </Tooltip>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(connection)} aria-label="Edit connection">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => void handleDelete(connection)} aria-label="Delete connection" loading={deletingId === connection.id}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        ),
      },
      {
        id: "ai-preferences",
        section: "AI",
        label: "AI Preferences",
        description: "Default output language and speech-to-text transcript fallback.",
        icon: SlidersHorizontal,
        keywords: ["language", "english", "bengali", "speech", "stt", "transcript", "fallback", "captions", "gemini"],
        render: () => (
          <SettingsCard title="Generation & Transcripts">
            <SettingsRow
              label="Generating language"
              hint="Default language for everything the AI generates. You can change it for a single generation next to each Generate button."
            >
              <Select
                value={defaultLanguage}
                onValueChange={(value) => {
                  if (value === "en" || value === "bn") void changeLanguage(value);
                }}
                disabled={languageSaving || savingPreference}
              >
                <SelectTrigger className="w-24" aria-label="Generating language">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">EN</SelectItem>
                  <SelectItem value="bn">BN</SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>
            <SettingsRow
              label="Speech-to-text fallback"
              hint="If YouTube captions can't be fetched, let Gemini transcribe the video's audio using your Gemini key and quota. On by default; Gemini connections only. When off, you are asked to paste the transcript instead."
            >
              <Switch
                checked={aiPreferences.speechToTextEnabled}
                onCheckedChange={(checked) => void handleSpeechToTextChange(checked)}
                disabled={savingPreference}
                aria-label="Enable speech-to-text fallback"
              />
            </SettingsRow>
          </SettingsCard>
        ),
      },
      {
        id: "ai-system",
        section: "AI",
        label: "System AI & Usage",
        description: "Shared daily fallback allowance when none of your keys are usable.",
        icon: Gauge,
        keywords: ["system ai", "quota", "usage", "daily limit", "allowance", "fallback"],
        render: () => (
          <Card className="overflow-hidden rounded-xl" data-tour="ai-system">
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-semibold">System AI usage</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    System-provided AI requests reset daily. This shared allowance is only used when none of your own connections can be used. Your own connections never count against it.
                  </p>
                </div>
                <Badge variant={aiQuota?.systemAiEnabled ? "success" : "destructive"}>
                  {aiQuota?.systemAiEnabled ? "Available" : "Disabled"}
                </Badge>
              </div>
              {aiQuota && (
                <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
                  <span>Used today</span>
                  <span className="font-medium">{aiQuota.usedToday} / {aiQuota.dailyLimit}</span>
                </div>
              )}
            </CardContent>
          </Card>
        ),
      },
      {
        id: "ai-guide",
        section: "AI",
        label: "AI Guide & Google",
        description: "How AI connection priority, fallback, and Google sync fit together.",
        icon: BookOpenCheck,
        keywords: ["guide", "help", "how it works", "google", "drive", "calendar", "tasks"],
        render: () => (
          <>
            <GuideCard id="ai" title="How AI connections work" tourAnchor="ai-guide" forceOpen>
              <GuideSection title="Why add a connection?">
                <GuideList items={[
                  <>AI features use it: <strong>starter summaries, quizzes, roadmaps, goal suggestions</strong> and spelling help for topics.</>,
                  <>Without one, Study Lamp uses its <strong>shared system AI</strong>, which has a small daily limit for every user (see &quot;System AI &amp; Usage&quot;) and may be turned off by an admin.</>,
                  <>With your own key you use <strong>your provider&apos;s limits</strong>, not the shared quota — and you choose the model.</>,
                  <>Some providers have a <strong>free tier</strong> (for example Google&apos;s Gemini API through Google AI Studio). Limits differ per model and can change, so check your provider&apos;s dashboard. Free tiers may use your prompts to improve their products, so avoid private material.</>,
                  <>Your key is <strong>encrypted on Study Lamp&apos;s server</strong> and never sent back to your browser; AI requests are made from the server.</>,
                ]} />
              </GuideSection>

              <GuideSection title="How to add one">
                <GuideList ordered items={[
                  <>Create an API key on your provider&apos;s website (Gemini, OpenAI, Anthropic, OpenRouter or Groq). For Gemini, sign in at <a className="font-medium text-primary hover:underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> and choose &quot;Create API key&quot;. Copy it.</>,
                  <>Click <strong>Add Connection</strong>, pick the provider, give it a label you will recognise, and paste the key.</>,
                  <>Choose a <strong>model</strong> (use &quot;Refresh models&quot; to load the list your key can access), then save.</>,
                  <>Press <strong>Test</strong> on the new row to confirm it works.</>,
                ]} />
              </GuideSection>

              <GuideSection title="Using more than one (and how fallback works)">
                <GuideList items={[
                  <>Connections are used in list order: <strong>#1 first</strong>, then #2, and so on. Only connections that are <strong>enabled</strong>, not <strong>Invalid key</strong> and not in <strong>Cooldown</strong> are considered.</>,
                  <>If the one being used fails because the key was rejected, the provider&apos;s <strong>rate limit or quota</strong> was reached, or it timed out / had a network or server error, Study Lamp <strong>automatically tries the next one</strong> for that same request — you just get your result.</>,
                  <>A rejected key becomes <strong>Invalid key</strong> and is skipped until you fix it (edit the key, or Test it successfully). A rate limit puts it in <strong>Cooldown for about a minute</strong>, then it is tried again on its own.</>,
                  <>Other problems (for example a request the provider refuses) are shown to you instead of being retried elsewhere.</>,
                  <>If <strong>none</strong> of your connections can be used, Study Lamp falls back to the shared <strong>system AI</strong> (daily limit, if enabled). If that is unavailable too, you get a message asking you to add or fix a key.</>,
                  <>Good setup: your favourite/cheapest provider at #1, a second provider at #2 as a safety net.</>,
                ]} />
              </GuideSection>

              <GuideSection title="Reorder, disable, test, edit">
                <GuideList items={[
                  <><strong>Reorder:</strong> drag the grip handle (⋮⋮) on a row. The top row is #1; the new order is saved immediately.</>,
                  <><strong>Disable:</strong> the switch skips a connection without deleting it — handy for a backup you only want sometimes.</>,
                  <><strong>Test:</strong> runs a light check with the saved key (it does not generate anything, so it barely uses quota). Passed → <em>Active</em>; the provider rejects the key → <em>Invalid key</em>; a network hiccup changes nothing. It checks the <em>key</em>, not whether your chosen model still has quota.</>,
                  <><strong>Edit:</strong> change the label or model, or refresh the model list, without re-entering the key. Leave the key box empty to keep the stored key; paste a new one to replace it.</>,
                  <><strong>Delete</strong> removes the connection and its stored key.</>,
                ]} />
              </GuideSection>
            </GuideCard>

            <SettingsCard>
              <SettingsRow
                icon={CalendarRange}
                label="Google"
                hint="Connect Google Drive, Calendar and Tasks. Calendar and Tasks keep your study goals in step: they read to check for changes and write only after you confirm."
              >
                <Button asChild variant="outline" size="sm">
                  <Link href="/settings/google">Open Google settings</Link>
                </Button>
              </SettingsRow>
            </SettingsCard>
          </>
        ),
      },
    ],
    [
      aiLoading,
      connections,
      testingId,
      deletingId,
      defaultLanguage,
      languageSaving,
      savingPreference,
      aiPreferences.speechToTextEnabled,
      aiQuota,
      openCreate,
      openEdit,
      handleReorder,
      handleToggleActive,
      handleTest,
      handleDelete,
      changeLanguage,
      handleSpeechToTextChange,
    ],
  );
}
