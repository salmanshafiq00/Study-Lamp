"use client";

import * as React from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/AuthProvider";
import { useConnectivity } from "@/hooks/useConnectivity";
import { DEFAULT_GENERAL_PREFS, sanitizeGeneralPrefs, sanitizePartialPrefs, type GeneralPrefs } from "@/lib/generalPrefs";
import {
  getGeneralPrefsRemote, updateGeneralPrefsRemote, writeCachedGeneralPrefs,
} from "@/lib/generalPrefsClient";

export type PrefSaveState = "idle" | "saving" | "saved" | "error";

interface GeneralPrefsContextValue {
  prefs: GeneralPrefs;
  /** True once the server copy has loaded (or failed to). Until then `prefs` is the cache or the defaults. */
  ready: boolean;
  saveState: PrefSaveState;
  /** Optimistic update; rolls back and toasts on failure. No request when the value did not change. */
  setPref: <K extends keyof GeneralPrefs>(key: K, value: GeneralPrefs[K]) => Promise<void>;
  /** Optimistic batch update (one preferences write); rolls back and toasts on failure. */
  setPrefs: (partial: Partial<GeneralPrefs>) => Promise<void>;
}

const GeneralPrefsContext = React.createContext<GeneralPrefsContextValue>({
  prefs: DEFAULT_GENERAL_PREFS,
  ready: false,
  saveState: "idle",
  setPref: async () => undefined,
  setPrefs: async () => undefined,
});

function subscribeGeneralPrefsStorage(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readCachedGeneralPrefsRaw(uid: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`sl.generalPrefs.${uid}`);
  } catch {
    return null;
  }
}

/** Loads users/{uid}.generalPrefs once per login (like AiLanguageProvider) and shares it with every page. */
export function GeneralPrefsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const uid = user?.uid;
  const rawCached = React.useSyncExternalStore(
    subscribeGeneralPrefsStorage,
    () => (uid ? readCachedGeneralPrefsRaw(uid) : null),
    () => null,
  );
  const cachedPrefs = React.useMemo<GeneralPrefs | null>(() => {
    if (!rawCached) return null;
    try {
      return sanitizeGeneralPrefs(JSON.parse(rawCached));
    } catch {
      return null;
    }
  }, [rawCached]);

  const [stateByUid, setStateByUid] = React.useState<{
    uid: string;
    prefs?: GeneralPrefs;
    ready: boolean;
    saveState: PrefSaveState;
  } | null>(null);

  const currentForUid = uid && stateByUid?.uid === uid ? stateByUid : null;
  const prefs = uid ? (currentForUid?.prefs ?? cachedPrefs ?? DEFAULT_GENERAL_PREFS) : DEFAULT_GENERAL_PREFS;
  const ready = uid ? (currentForUid?.ready ?? !isOnline) : false;
  const saveState: PrefSaveState = uid ? (currentForUid?.saveState ?? "idle") : "idle";

  const prefsRef = React.useRef(prefs);
  const userRef = React.useRef(user);
  React.useEffect(() => {
    prefsRef.current = prefs;
    userRef.current = user;
  }, [prefs, user]);

  React.useEffect(() => {
    if (!user || !uid) return;
    if (!isOnline || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    let active = true;
    void (async () => {
      try {
        const remote = await getGeneralPrefsRemote(await user.getIdToken());
        if (!active) return;
        writeCachedGeneralPrefs(uid, remote);
        setStateByUid({ uid, prefs: remote, ready: true, saveState: "idle" });
      } catch {
        // The cached or default values keep working; saving will retry the server.
        if (active) {
          setStateByUid((prev) => (prev?.uid === uid ? { ...prev, ready: true } : { uid, ready: true, saveState: "idle" }));
        }
      }
    })();
    return () => { active = false; };
    // Keyed on uid/connectivity so token refreshes do not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, isOnline]);

  const setPrefs = React.useCallback(async (partial: Partial<GeneralPrefs>) => {
    const currentUser = userRef.current;
    const previous = prefsRef.current;
    const clean = sanitizePartialPrefs(partial);
    const changedKeys = (Object.keys(clean) as Array<keyof GeneralPrefs>).filter(
      (key) => previous[key] !== clean[key]
    );
    if (!currentUser || changedKeys.length === 0) return;

    const changedPartial: Partial<GeneralPrefs> = {};
    for (const key of changedKeys) {
      (changedPartial as Record<string, unknown>)[key] = clean[key];
    }
    const optimistic = { ...previous, ...changedPartial };
    writeCachedGeneralPrefs(currentUser.uid, optimistic);
    setStateByUid({ uid: currentUser.uid, prefs: optimistic, ready: true, saveState: "saving" });
    try {
      const saved = await updateGeneralPrefsRemote(
        await currentUser.getIdToken(),
        changedPartial,
        currentUser.uid,
      );
      writeCachedGeneralPrefs(currentUser.uid, saved);
      setStateByUid({ uid: currentUser.uid, prefs: saved, ready: true, saveState: "saved" });
    } catch (error) {
      writeCachedGeneralPrefs(currentUser.uid, previous);
      setStateByUid({ uid: currentUser.uid, prefs: previous, ready: true, saveState: "error" });
      toast.error(error instanceof Error ? error.message : "Couldn't save this setting.");
    }
  }, []);

  const setPref = React.useCallback(
    async <K extends keyof GeneralPrefs>(key: K, value: GeneralPrefs[K]) => {
      await setPrefs({ [key]: value } as Partial<GeneralPrefs>);
    },
    [setPrefs]
  );

  const value = React.useMemo(
    () => ({ prefs, ready, saveState, setPref, setPrefs }),
    [prefs, ready, saveState, setPref, setPrefs]
  );
  return <GeneralPrefsContext.Provider value={value}>{children}</GeneralPrefsContext.Provider>;
}

export function useGeneralPrefs(): GeneralPrefsContextValue {
  return React.useContext(GeneralPrefsContext);
}
