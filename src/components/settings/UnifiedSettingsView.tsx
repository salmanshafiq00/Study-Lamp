"use client";

import * as React from "react";
import { Check, Loader2, Menu, PanelLeftOpen } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/components/auth/AuthProvider";
import { useAiLanguageContext } from "@/components/ai/AiLanguageProvider";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { AiConnectionDialog } from "@/components/settings/AiConnectionDialog";
import { SettingsLayout, type SettingsGroup } from "@/components/settings/SettingsLayout";
import { useAiSettings } from "@/components/settings/useAiSettings";
import { useGeneralSettingsGroups } from "@/components/settings/GeneralSettingsGroups";
import { useAiSettingsGroups } from "@/components/settings/AiSettingsGroups";
import { TourChip } from "@/components/tour/TourChip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function UnifiedSettingsView({ defaultGroupId = "appearance" }: { defaultGroupId?: string }) {
  return (
    <React.Suspense
      fallback={
        <Page width="content">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </Page>
      }
    >
      <UnifiedSettingsContent defaultGroupId={defaultGroupId} />
    </React.Suspense>
  );
}

function UnifiedSettingsContent({ defaultGroupId }: { defaultGroupId: string }) {
  const { user } = useAuth();
  const { saveState } = useGeneralPrefs();
  const { defaultLanguage, setDefaultLanguage } = useAiLanguageContext();
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  const mounted = React.useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  const ai = useAiSettings({
    user,
    defaultLanguage,
    setDefaultLanguage,
  });

  const generalGroups = useGeneralSettingsGroups({
    mounted,
    defaultLanguage,
    languageSaving: ai.languageSaving,
    changeLanguage: ai.changeLanguage,
  });

  const aiGroups = useAiSettingsGroups({
    aiLoading: ai.aiLoading,
    connections: ai.connections,
    testingId: ai.testingId,
    deletingId: ai.deletingId,
    defaultLanguage,
    languageSaving: ai.languageSaving,
    savingPreference: ai.savingPreference,
    aiPreferences: ai.aiPreferences,
    aiQuota: ai.aiQuota,
    openCreate: ai.openCreate,
    openEdit: ai.openEdit,
    handleReorder: ai.handleReorder,
    handleToggleActive: ai.handleToggleActive,
    handleTest: ai.handleTest,
    handleDelete: ai.handleDelete,
    changeLanguage: ai.changeLanguage,
    handleSpeechToTextChange: ai.handleSpeechToTextChange,
  });

  // Preserve original section order: General items, then AI items, then Account.
  const groups: SettingsGroup[] = React.useMemo(() => {
    const accountGroup = generalGroups.find((g) => g.id === "account");
    const nonAccountGeneral = generalGroups.filter((g) => g.id !== "account");
    return [...nonAccountGeneral, ...aiGroups, ...(accountGroup ? [accountGroup] : [])];
  }, [generalGroups, aiGroups]);

  const status = saveState === "saving" || ai.languageSaving || ai.savingPreference
    ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status"><Loader2 className="h-3 w-3 animate-spin" />Saving…</span>
    : saveState === "saved"
      ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status"><Check className="h-3 w-3" />Saved</span>
      : null;

  return (
    <Page width="content" className="relative">
      <PageHeader
        title="Settings"
        guideId="ai"
        badge={<TourChip tourId="settings-ai" />}
        leading={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileNavOpen((open) => !open)}
            aria-label="Open settings menu"
            aria-expanded={mobileNavOpen}
            className="text-muted-foreground hover:text-foreground md:-ml-1.5 lg:hidden"
          >
            <Menu className="hidden h-4 w-4 md:inline" aria-hidden />
            <PanelLeftOpen className="h-5 w-5 md:hidden" aria-hidden />
          </Button>
        }
        info={
          <>
            <p>General preferences, AI provider keys, and account settings in one place. Every change is saved as you make it.</p>
            <p>AI connections are tried <strong>top to bottom</strong>; if one fails or hits its limit, the next one is used automatically.</p>
          </>
        }
        actions={<div className="min-h-5">{status}</div>}
      />

      <SettingsLayout
        navLabel="Settings sections"
        groups={groups}
        defaultGroupId={defaultGroupId}
        searchPlaceholder="Search settings"
        floatingOpen={mobileNavOpen}
        onFloatingOpenChange={setMobileNavOpen}
      />

      <AiConnectionDialog
        open={ai.dialogOpen}
        onOpenChange={ai.setDialogOpen}
        connection={ai.editingConnection}
        onSaved={ai.handleSaved}
      />
    </Page>
  );
}
