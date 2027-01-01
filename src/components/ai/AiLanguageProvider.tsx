"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useConnectivity } from "@/hooks/useConnectivity";
import { getAiPreferences } from "@/lib/aiPreferencesClient";
import { getConnectivityState } from "@/lib/offline/connectivity";
import type { AiLanguage } from "@/lib/ai/types";
import { toast } from "sonner";

function aiLanguageCacheKey(uid: string): string {
  return `sl.aiLanguage.${uid}`;
}

function subscribeAiLanguageStorage(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readCachedAiLanguage(uid: string): AiLanguage | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(aiLanguageCacheKey(uid));
    return raw === "en" || raw === "bn" ? raw : null;
  } catch {
    return null;
  }
}

function writeCachedAiLanguage(uid: string, language: AiLanguage): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(aiLanguageCacheKey(uid), language);
  } catch {
    // Ignore storage quota / private-mode errors.
  }
}

interface AiLanguageContextValue {
  /** The saved default (Settings -> AI). English until loaded. */
  defaultLanguage: AiLanguage;
  /** True once loading the saved default has finished (successfully or not). */
  ready: boolean;
  /** True when the saved default could not be loaded: `defaultLanguage` is then only a placeholder. */
  loadFailed: boolean;
  /** Updates the in-memory default after Settings -> AI saved it. Does NOT call the server. */
  setDefaultLanguage: (language: AiLanguage) => void;
}

const AiLanguageContext = React.createContext<AiLanguageContextValue>({
  defaultLanguage: "en",
  ready: false,
  loadFailed: false,
  setDefaultLanguage: () => undefined,
});

/**
 * Loads the saved AI language preference ONCE per login and shares it with
 * every page (previously each page fetched /api/ai/preferences itself).
 */
export function AiLanguageProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const uid = user?.uid;
  const cachedLanguage = React.useSyncExternalStore(
    subscribeAiLanguageStorage,
    () => (uid ? readCachedAiLanguage(uid) : null),
    () => null,
  );
  const [remoteState, setRemoteState] = React.useState<{
    uid: string;
    language?: AiLanguage;
    ready: boolean;
    loadFailed: boolean;
  } | null>(null);

  React.useEffect(() => {
    if (!user || !uid) return;
    if (!isOnline || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    let active = true;
    const cached = readCachedAiLanguage(uid);

    void (async () => {
      try {
        const idToken = await user.getIdToken();
        const preferences = await getAiPreferences(idToken);
        if (active) {
          setRemoteState({ uid, language: preferences.generatingLanguage, ready: true, loadFailed: false });
          writeCachedAiLanguage(uid, preferences.generatingLanguage);
        }
      } catch (error) {
        if (active) {
          const isOfflineNow = getConnectivityState() !== "online" || (typeof navigator !== "undefined" && !navigator.onLine);
          const loadFailed = !isOfflineNow && !cached;
          setRemoteState({ uid, ready: true, loadFailed });
          if (loadFailed) {
            toast.error(error instanceof Error ? error.message : "Couldn't load your AI language preference.");
          }
        }
      }
    })();
    return () => { active = false; };
    // Keyed on uid/connectivity so token refreshes do not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, isOnline]);

  const setDefault = React.useCallback((language: AiLanguage) => {
    if (uid) {
      writeCachedAiLanguage(uid, language);
      setRemoteState({ uid, language, ready: true, loadFailed: false });
    }
  }, [uid]);

  const stateForUid = uid && remoteState?.uid === uid ? remoteState : null;
  const defaultLanguage: AiLanguage = uid ? (stateForUid?.language ?? cachedLanguage ?? "en") : "en";
  const ready = uid ? (stateForUid?.ready ?? !isOnline) : false;
  const loadFailed = uid ? (stateForUid?.loadFailed ?? false) : false;

  const value = React.useMemo(() => ({ defaultLanguage, ready, loadFailed, setDefaultLanguage: setDefault }), [defaultLanguage, ready, loadFailed, setDefault]);
  return <AiLanguageContext.Provider value={value}>{children}</AiLanguageContext.Provider>;
}

export function useAiLanguageContext(): AiLanguageContextValue {
  return React.useContext(AiLanguageContext);
}
