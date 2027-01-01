"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { toast } from "sonner";
import { MAX_HIDDEN_SUGGESTIONS } from "@/lib/generalPrefs";
import { buildPlanMutations, applyWithRollback, type ApplyPlanResult } from "@/lib/planActions";
import { cleanupLinkStepRefs } from "@/lib/linkStepRef";
import { selectPlanState, type PlanData, type PlanStateSnapshot } from "@/lib/planState";
import { reducePlan, type PlanAction, type PlanEvent, type Proposal } from "@/lib/planSync";
import { commitPlanMutations, loadPlanData } from "@/lib/firestore/plan";
import { errorMessage } from "@/lib/errorMessage";

const CACHE_TTL_MS = 2 * 60_000;

const EMPTY_PLAN_DATA: PlanData = {
  uid: "",
  interests: [],
  roadmaps: [],
  progressByRoadmap: {},
  goals: [],
};

export interface PlanContextValue {
  data: PlanData;
  state: PlanStateSnapshot;
  loading: boolean;
  ready: boolean;
  error: string | null;
  suggestions: Proposal[];
  /** Executes a proposal / action / action list through one batch (or API call) and refreshes. */
  apply: (input: Proposal | PlanAction | PlanAction[]) => Promise<boolean>;
  /** Same as apply, but returns the AI generation payloads (removed steps, roadmap id). */
  applyWithResult: (input: Proposal | PlanAction | PlanAction[]) => Promise<ApplyPlanResult>;
  /** Force-reloads the plan snapshot from Firestore. */
  refresh: () => Promise<void>;
  /** Reduces a sync event into proposals; auto proposals with writes run immediately. */
  emit: (event: PlanEvent) => Proposal[];
  /** Dismisses a proposal for this session (in memory, not persisted). */
  dismissSuggestion: (proposal: Proposal | string) => void;
  /** Rule 12 "Don't suggest again": persists the id in generalPrefs.hiddenSuggestions (max 20). */
  hideSuggestion: (proposal: Proposal) => Promise<void>;
}

const PlanContext = React.createContext<PlanContextValue | null>(null);

function isProposal(value: Proposal | PlanAction | PlanAction[]): value is Proposal {
  return !Array.isArray(value) && typeof value === "object" && "apply" in value && Array.isArray((value as Proposal).apply);
}

type PlanCacheMap = Map<string, { data: PlanData; fetchedAt: number }>;

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const activeUid = user?.uid;
  const [cache] = React.useState<PlanCacheMap>(() => new Map());

  return (
    <PlanProviderSession key={activeUid ?? "anon"} activeUid={activeUid} user={user} cache={cache}>
      {children}
    </PlanProviderSession>
  );
}

function PlanProviderSession({
  activeUid,
  user,
  cache,
  children,
}: {
  activeUid: string | undefined;
  user: ReturnType<typeof useAuth>["user"];
  cache: PlanCacheMap;
  children: React.ReactNode;
}) {
  const { prefs, setPrefs } = useGeneralPrefs();
  const initialCached = activeUid ? cache.get(activeUid) : undefined;
  const [data, setData] = React.useState<PlanData>(() => {
    if (!activeUid) return EMPTY_PLAN_DATA;
    return initialCached ? initialCached.data : { ...EMPTY_PLAN_DATA, uid: activeUid };
  });
  const [loading, setLoading] = React.useState(() => Boolean(activeUid && !initialCached));
  const [loadedUid, setLoadedUid] = React.useState<string | null>(() => (activeUid && initialCached ? activeUid : null));
  const [error, setError] = React.useState<string | null>(null);
  const [suggestions, setSuggestions] = React.useState<Proposal[]>([]);

  const dataRef = React.useRef<PlanData>(data);
  const activeUidRef = React.useRef<string | undefined>(activeUid);
  const prefsRef = React.useRef(prefs);

  React.useEffect(() => {
    prefsRef.current = prefs;
    activeUidRef.current = activeUid;
  }, [prefs, activeUid]);

  const inFlightRef = React.useRef(new Map<string, Promise<PlanData>>());
  const dismissedRef = React.useRef(new Set<string>());
  const applyRef = React.useRef<PlanContextValue["apply"] | null>(null);

  const effectiveData = React.useMemo<PlanData>(
    () => ({ ...data, hiddenSuggestions: prefs.hiddenSuggestions }),
    [data, prefs.hiddenSuggestions]
  );

  const updateData = React.useCallback((next: PlanData) => {
    dataRef.current = next;
    setData(next);
  }, []);

  // Latest snapshot including optimistic writes made in the same tick, so
  // emit() after apply() reduces against the post-write plan.
  const latestData = React.useCallback(
    (): PlanData => ({ ...dataRef.current, hiddenSuggestions: prefsRef.current.hiddenSuggestions }),
    []
  );

  const fetchPlanData = React.useCallback(async (uid: string): Promise<PlanData> => {
    const inFlight = inFlightRef.current.get(uid);
    if (inFlight) return inFlight;

    const request = (async () => {
      try {
        const next = await loadPlanData(uid);
        cache.set(uid, { data: next, fetchedAt: Date.now() });
        return next;
      } finally {
        inFlightRef.current.delete(uid);
      }
    })();
    inFlightRef.current.set(uid, request);
    return request;
  }, [cache]);

  const load = React.useCallback(async (uid: string, force = false): Promise<void> => {
    const cached = cache.get(uid);
    if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      if (activeUidRef.current === uid) {
        updateData(cached.data);
        setLoadedUid(uid);
        setLoading(false);
      }
      return;
    }

    if (activeUidRef.current === uid) {
      if (cached) updateData(cached.data);
      setLoading(!cached);
    }

    try {
      const next = await fetchPlanData(uid);
      if (activeUidRef.current === uid) {
        updateData(next);
        setLoadedUid(uid);
        setError(null);
      }
    } catch (loadError) {
      if (activeUidRef.current === uid) {
        const fallback = cache.get(uid);
        if (fallback) updateData(fallback.data);
        setError(errorMessage(loadError, "Failed to load your plan."));
      }
    } finally {
      if (activeUidRef.current === uid) setLoading(false);
    }
  }, [cache, fetchPlanData, updateData]);

  React.useEffect(() => {
    if (!activeUid) return;
    const cached = cache.get(activeUid);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return;
    let active = true;
    void (async () => {
      try {
        const next = await fetchPlanData(activeUid);
        if (!active || activeUidRef.current !== activeUid) return;
        updateData(next);
        setLoadedUid(activeUid);
        setError(null);
      } catch (loadError) {
        if (!active || activeUidRef.current !== activeUid) return;
        const fallback = cache.get(activeUid);
        if (fallback) updateData(fallback.data);
        setError(errorMessage(loadError, "Failed to load your plan."));
      } finally {
        if (active && activeUidRef.current === activeUid) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [activeUid, cache, fetchPlanData, updateData]);

  React.useEffect(() => {
    if (!activeUid) return;
    const revalidateIfStale = () => {
      const cached = cache.get(activeUid);
      if (!cached || Date.now() - cached.fetchedAt >= CACHE_TTL_MS) {
        void load(activeUid, false);
      }
    };
    window.addEventListener("focus", revalidateIfStale);
    return () => window.removeEventListener("focus", revalidateIfStale);
  }, [activeUid, cache, load]);

  const refresh = React.useCallback(async () => {
    if (!activeUidRef.current) return;
    await load(activeUidRef.current, true);
  }, [load]);

  const removeSuggestionById = React.useCallback((id: string) => {
    setSuggestions((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const applyWithResult = React.useCallback<PlanContextValue["applyWithResult"]>(async (input) => {
    const currentUser = user;
    const currentData = latestData();
    if (!currentUser || !currentData.uid) return { ok: false, generations: [] };

    const proposal = isProposal(input) ? input : null;
    let actions: PlanAction[];
    if (Array.isArray(input)) actions = input;
    else if (isProposal(input)) actions = input.apply;
    else actions = [input];

    if (actions.length === 0) {
      if (proposal) removeSuggestionById(proposal.id);
      return { ok: true, generations: [] };
    }

    const now = new Date();
    const plan = buildPlanMutations(currentUser.uid, currentData, actions, now);
    const previous = currentData;
    try {
      let generations: ApplyPlanResult["generations"] = [];
      await applyWithRollback(previous, plan.nextData, updateData, async () => {
        const idToken = await currentUser.getIdToken();
        generations = await commitPlanMutations(idToken, plan);
      });
      if (proposal) {
        dismissedRef.current.add(proposal.id);
        removeSuggestionById(proposal.id);
      }
      // Refresh after every own write so every page reads the same server state.
      await load(currentUser.uid, true);

      // BK7: after AI generation/regeneration the server may have removed
      // steps; refresh first, then clear dangling link step ids in one small
      // batch. Links are never deleted.
      if (generations.length > 0) {
        const refreshed = dataRef.current;
        const cleanup = cleanupLinkStepRefs(refreshed.links ?? [], refreshed.roadmaps);
        if (cleanup.updates.length > 0) {
          const cleanupPlan = buildPlanMutations(currentUser.uid, refreshed, [{ type: "cleanup-link-steps" }], new Date());
          if (cleanupPlan.ops.length > 0) {
            const token = await currentUser.getIdToken();
            await commitPlanMutations(token, cleanupPlan);
            await load(currentUser.uid, true);
          }
        }
      }
      return { ok: true, generations };
    } catch (applyError) {
      toast.error(errorMessage(applyError, "Unable to save that change."));
      return { ok: false, generations: [] };
    }
  }, [latestData, load, removeSuggestionById, updateData, user]);

  const apply = React.useCallback<PlanContextValue["apply"]>(async (input) => {
    const result = await applyWithResult(input);
    return result.ok;
  }, [applyWithResult]);

  React.useEffect(() => {
    applyRef.current = apply;
  }, [apply]);

  const dismissSuggestion = React.useCallback((proposal: Proposal | string) => {
    const id = typeof proposal === "string" ? proposal : proposal.id;
    dismissedRef.current.add(id);
    removeSuggestionById(id);
  }, [removeSuggestionById]);

  const hideSuggestion = React.useCallback(async (proposal: Proposal) => {
    if (proposal.rule !== 12) return;
    const current = prefsRef.current.hiddenSuggestions ?? [];
    if (current.includes(proposal.id)) {
      dismissSuggestion(proposal);
      return;
    }
    const next = [...current, proposal.id].slice(-MAX_HIDDEN_SUGGESTIONS);
    dismissSuggestion(proposal);
    updateData({ ...dataRef.current, hiddenSuggestions: next });
    await setPrefs({ hiddenSuggestions: next });
  }, [dismissSuggestion, setPrefs, updateData]);

  const emit = React.useCallback((event: PlanEvent): Proposal[] => {
    if (!activeUidRef.current) return [];
    const proposals = reducePlan(latestData(), event);
    const visible = proposals.filter((item) => !dismissedRef.current.has(item.id));

    const manual = visible.filter((item) => !item.auto && item.apply.length > 0);
    if (manual.length > 0) {
      setSuggestions((prev) => {
        const known = new Set(prev.map((item) => item.id));
        return [...prev, ...manual.filter((item) => !known.has(item.id))];
      });
    }

    const automatic = visible.filter((item) => item.auto && item.apply.length > 0);
    if (automatic.length > 0) {
      void (async () => {
        for (const item of automatic) {
          if (dismissedRef.current.has(item.id)) continue;
          await applyRef.current?.(item);
        }
      })();
    }
    return visible;
  }, [latestData]);

  const state = React.useMemo(() => selectPlanState(effectiveData), [effectiveData]);

  const value = React.useMemo<PlanContextValue>(() => ({
    data: effectiveData,
    state,
    loading,
    ready: Boolean(activeUid && loadedUid === activeUid),
    error,
    suggestions,
    apply,
    applyWithResult,
    refresh,
    emit,
    dismissSuggestion,
    hideSuggestion,
  }), [activeUid, loadedUid, effectiveData, state, loading, error, suggestions, apply, applyWithResult, refresh, emit, dismissSuggestion, hideSuggestion]);

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const context = React.useContext(PlanContext);
  if (!context) throw new Error("usePlan must be used within PlanProvider.");
  return context;
}

export type { Proposal };
