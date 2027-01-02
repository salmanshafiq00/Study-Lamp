"use client";

import * as React from "react";
import type { User } from "firebase/auth";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-provider";
import {
  deleteAiConnection,
  listAiConnections,
  reorderAiConnections,
  testAiConnection,
  updateAiConnection,
} from "@/lib/aiConnectionsClient";
import {
  getAiPreferences,
  getAiQuota,
  updateAiPreferences,
  type AiPreferences,
  type AiQuotaSummary,
} from "@/lib/aiPreferencesClient";
import type { AiConnectionSummary } from "@/types";

interface UseAiSettingsArgs {
  user: User | null;
  defaultLanguage: "en" | "bn";
  setDefaultLanguage: (language: "en" | "bn") => void;
}

/** Manages AI connection keys, AI preferences, quota state, and connection mutations. */
export function useAiSettings({
  user,
  defaultLanguage,
  setDefaultLanguage,
}: UseAiSettingsArgs) {
  const confirm = useConfirm();
  const [languageSaving, setLanguageSaving] = React.useState(false);
  const [connections, setConnections] = React.useState<AiConnectionSummary[]>([]);
  const [aiLoading, setAiLoading] = React.useState(true);
  const [testingId, setTestingId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingConnection, setEditingConnection] = React.useState<AiConnectionSummary | null>(null);
  const [aiPreferences, setAiPreferences] = React.useState<AiPreferences>({
    speechToTextEnabled: true,
    generatingLanguage: "en",
  });
  const [aiQuota, setAiQuota] = React.useState<AiQuotaSummary | null>(null);
  const [savingPreference, setSavingPreference] = React.useState(false);

  React.useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      try {
        const idToken = await user.getIdToken();
        const [nextConnections, nextPreferences, nextQuota] = await Promise.all([
          listAiConnections(idToken),
          getAiPreferences(idToken),
          getAiQuota(idToken, user.uid),
        ]);
        if (!active) return;
        setConnections(nextConnections);
        setAiPreferences(nextPreferences);
        setAiQuota(nextQuota);
      } catch (error: unknown) {
        if (active) {
          toast.error(error instanceof Error ? error.message : "Failed to load your AI connections.");
        }
      } finally {
        if (active) setAiLoading(false);
      }
    })();
    return () => { active = false; };
  }, [user]);

  const changeLanguage = React.useCallback(async (language: "en" | "bn") => {
    if (!user || language === defaultLanguage) return;
    const previous = defaultLanguage;
    const previousPrefs = aiPreferences;
    setDefaultLanguage(language);
    setAiPreferences({ ...previousPrefs, generatingLanguage: language });
    setLanguageSaving(true);
    try {
      const saved = await updateAiPreferences(await user.getIdToken(), { generatingLanguage: language });
      setDefaultLanguage(saved.generatingLanguage);
      setAiPreferences(saved);
    } catch (error) {
      setDefaultLanguage(previous);
      setAiPreferences(previousPrefs);
      toast.error(error instanceof Error ? error.message : "Couldn't save the language.");
    } finally {
      setLanguageSaving(false);
    }
  }, [user, defaultLanguage, aiPreferences, setDefaultLanguage]);

  const handleSpeechToTextChange = React.useCallback(async (enabled: boolean) => {
    if (!user) return;
    const previous = aiPreferences;
    setAiPreferences({ ...previous, speechToTextEnabled: enabled });
    setSavingPreference(true);
    try {
      const idToken = await user.getIdToken();
      setAiPreferences(await updateAiPreferences(idToken, { speechToTextEnabled: enabled }));
    } catch (error: unknown) {
      setAiPreferences(previous);
      toast.error(error instanceof Error ? error.message : "Unable to update AI preferences.");
    } finally {
      setSavingPreference(false);
    }
  }, [user, aiPreferences]);

  const openCreate = React.useCallback(() => {
    setEditingConnection(null);
    setDialogOpen(true);
  }, []);

  const openEdit = React.useCallback((connection: AiConnectionSummary) => {
    setEditingConnection(connection);
    setDialogOpen(true);
  }, []);

  const handleSaved = React.useCallback((saved: AiConnectionSummary) => {
    setConnections((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
    });
  }, []);

  const handleToggleActive = React.useCallback(async (connection: AiConnectionSummary) => {
    if (!user) return;
    const nextActive = !connection.isActive;
    setConnections((prev) => prev.map((c) => (c.id === connection.id ? { ...c, isActive: nextActive } : c)));
    try {
      const idToken = await user.getIdToken();
      await updateAiConnection(idToken, connection.id, { isActive: nextActive });
    } catch (error: unknown) {
      setConnections((prev) => prev.map((c) => (c.id === connection.id ? connection : c)));
      toast.error(error instanceof Error ? error.message : "Failed to update connection.");
    }
  }, [user]);

  const handleTest = React.useCallback(async (connection: AiConnectionSummary) => {
    if (!user) return;
    setTestingId(connection.id);
    try {
      const idToken = await user.getIdToken();
      const result = await testAiConnection(idToken, connection.id);
      if (result.success) {
        toast.success(result.message || "Connection verified.");
        setConnections((prev) => prev.map((c) => (c.id === connection.id ? { ...c, status: "active" } : c)));
      } else {
        toast.error(result.message || "This connection isn't working.");
        if (result.message.endsWith("rejected this API key.")) {
          setConnections((prev) => prev.map((c) => (c.id === connection.id ? { ...c, status: "invalid" } : c)));
        }
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to test connection.");
    } finally {
      setTestingId(null);
    }
  }, [user]);

  const handleDelete = React.useCallback(async (connection: AiConnectionSummary) => {
    if (!user) return;
    if (!(await confirm({
      title: "Delete AI connection?",
      description: `Delete "${connection.label}"? This can't be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    }))) return;
    setDeletingId(connection.id);
    try {
      const idToken = await user.getIdToken();
      await deleteAiConnection(idToken, connection.id);
      setConnections((prev) => prev.filter((c) => c.id !== connection.id));
      toast.success("Connection deleted");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to delete connection.");
    } finally {
      setDeletingId(null);
    }
  }, [user, confirm]);

  const handleReorder = React.useCallback(async (newOrder: AiConnectionSummary[]) => {
    if (!user) return;
    const previous = connections;
    setConnections(newOrder);
    try {
      const idToken = await user.getIdToken();
      await reorderAiConnections(idToken, newOrder.map((c) => c.id));
    } catch (error: unknown) {
      setConnections(previous);
      toast.error(error instanceof Error ? error.message : "Failed to save the new order.");
    }
  }, [user, connections]);

  return {
    languageSaving,
    connections,
    aiLoading,
    testingId,
    deletingId,
    dialogOpen,
    setDialogOpen,
    editingConnection,
    aiPreferences,
    aiQuota,
    savingPreference,
    changeLanguage,
    handleSpeechToTextChange,
    openCreate,
    openEdit,
    handleSaved,
    handleToggleActive,
    handleTest,
    handleDelete,
    handleReorder,
  };
}
