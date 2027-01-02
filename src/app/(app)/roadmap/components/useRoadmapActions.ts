"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { User } from "firebase/auth";
import { toast } from "sonner";
import { usePlan } from "@/components/plan/PlanProvider";
import { newGoalId } from "@/lib/firestore/goals";
import { offerCalendarReview, offerTasksReview } from "@/lib/calendarGoalHook";
import { defaultGoalTargetDateForStep } from "@/lib/roadmapGoalUtils";
import {
  MAX_ROADMAP_STEPS,
  newRoadmapStepId,
  stepKey,
  stepMatchesLink,
} from "@/lib/roadmapModel";
import { moveStepToWeek } from "@/lib/roadmapTimeline";
import { errorMessage } from "@/lib/errorMessage";
import type { AiLanguage } from "@/lib/ai/types";
import type {
  Category,
  Goal,
  LearningRoadmap,
  RoadmapLevel,
  RoadmapStep,
  RoadmapStepStatus,
  UserInterest,
} from "@/types";

export interface RemovedStepsReview {
  roadmapId: string;
  categoryId: string;
  level: RoadmapLevel;
  steps: RoadmapStep[];
  linkedGoals: number;
}

interface UseRoadmapActionsArgs {
  user: User | null;
  categories: Category[];
  interests: UserInterest[];
  selectedId: string;
  selectedCategory: Category | null;
  selectedInterest: UserInterest | null;
  selectedLevel: RoadmapLevel;
  activeRoadmap: LearningRoadmap | undefined;
  nextStep: RoadmapStep | null;
  languageReady: boolean;
  languageForRequest: AiLanguage | undefined;
  onboardingOffer: { categoryId: string; level: RoadmapLevel } | null;
}

/** Encapsulates roadmap generation, step/level/focus/goal mutations, and prompt dialog actions. */
export function useRoadmapActions({
  user,
  categories,
  interests,
  selectedId,
  selectedCategory,
  selectedInterest,
  selectedLevel,
  activeRoadmap,
  nextStep,
  languageReady,
  languageForRequest,
  onboardingOffer,
}: UseRoadmapActionsArgs) {
  const router = useRouter();
  const plan = usePlan();

  const [offerDismissed, setOfferDismissed] = React.useState(false);
  const [offerGenerating, setOfferGenerating] = React.useState(false);
  const [pendingStepKey, setPendingStepKey] = React.useState<string | null>(null);
  const [promptOpen, setPromptOpen] = React.useState(false);
  const [promptText, setPromptText] = React.useState<string | null>(null);
  const [promptLoading, setPromptLoading] = React.useState(false);
  const [removedReview, setRemovedReview] = React.useState<RemovedStepsReview | null>(null);

  async function generateOrRegenerate(
    categoryId: string,
    level: RoadmapLevel,
    roadmap: LearningRoadmap | undefined
  ): Promise<boolean> {
    if (!languageReady) return false;
    const category = categories.find((item) => item.id === categoryId);
    const matchedInterest = interests.find((item) => item.categoryId === categoryId);
    const previousSteps = roadmap?.steps ?? [];
    const referenceSlug = matchedInterest?.referenceSlug;
    const action = roadmap
      ? {
          type: "regenerate-roadmap" as const,
          roadmapId: roadmap.id,
          categoryId,
          level,
          categoryName: category?.name || "Learning topic",
          subtopics: matchedInterest?.subtopics ?? [],
          ...(referenceSlug !== undefined ? { referenceSlug } : {}),
          language: languageForRequest,
        }
      : {
          type: "generate-roadmap" as const,
          categoryId,
          level,
          categoryName: category?.name || "Learning topic",
          subtopics: matchedInterest?.subtopics ?? [],
          ...(referenceSlug !== undefined ? { referenceSlug } : {}),
          language: languageForRequest,
        };
    const result = await plan.applyWithResult(action);
    if (!result.ok) return false;
    const generation = result.generations[0];
    if (roadmap && generation && generation.removedSteps.length > 0) {
      const remainingOld = new Set<RoadmapStep>();
      const matchedSteps: RoadmapStep[] = [];
      for (const removed of generation.removedSteps) {
        const oldStep =
          previousSteps.find((step) => removed.id && (step.id === removed.id || stepKey(step) === removed.id)) ??
          previousSteps.find(
            (step) => step.title.trim().toLowerCase() === removed.title.trim().toLowerCase()
          ) ??
          previousSteps.find((step) => step.order === removed.order);
        if (oldStep && !remainingOld.has(oldStep)) {
          remainingOld.add(oldStep);
          matchedSteps.push(oldStep);
        }
      }
      if (matchedSteps.length > 0) {
        const removedMatchesGoal = (goal: Goal) =>
          goal.roadmapId === roadmap.id &&
          goal.roadmapStepId != null &&
          matchedSteps.some((step) => stepMatchesLink(step, goal.roadmapStepId));
        const linkedGoals = plan.data.goals.filter(removedMatchesGoal).length;
        setRemovedReview({
          roadmapId: generation.roadmapId ?? roadmap.id,
          categoryId,
          level,
          steps: matchedSteps,
          linkedGoals,
        });
        toast.info(
          `Removed from plan: ${matchedSteps.length} step${matchedSteps.length === 1 ? "" : "s"}` +
            (linkedGoals > 0 ? ` (goals still linked: ${linkedGoals})` : "")
        );
        return true;
      }
    }
    toast.success(
      roadmap
        ? "Roadmap regenerated."
        : `${level[0].toUpperCase()}${level.slice(1)} roadmap generated.`
    );
    return true;
  }

  async function keepRemovedSteps() {
    if (!removedReview) return;
    const current = plan.data.roadmaps.find((item) => item.id === removedReview.roadmapId);
    if (!current) {
      setRemovedReview(null);
      return;
    }
    const existingIds = new Set(current.steps.map((step) => stepKey(step)));
    const existingTitles = new Set(current.steps.map((step) => step.title.trim().toLowerCase()));
    const phaseIds = new Set((current.phases ?? []).map((phase) => phase.id));
    const toAdd = removedReview.steps
      .filter((step) => !existingIds.has(stepKey(step)) && !existingTitles.has(step.title.trim().toLowerCase()))
      .map((step) => {
        const next: RoadmapStep = { ...step };
        if (next.phaseId && !phaseIds.has(next.phaseId)) delete next.phaseId;
        return next;
      });
    if (toAdd.length === 0) {
      setRemovedReview(null);
      return;
    }
    const ok = await plan.apply({
      type: "update-roadmap-steps",
      roadmapId: current.id,
      steps: [...current.steps, ...toAdd],
    });
    if (ok) {
      setRemovedReview(null);
      toast.success(`Kept ${toAdd.length} removed step${toAdd.length === 1 ? "" : "s"} in your plan.`);
    }
  }

  async function acceptOnboardingOffer() {
    if (!onboardingOffer) return;
    setOfferGenerating(true);
    try {
      const existing = plan.data.roadmaps.find(
        (roadmap) =>
          roadmap.categoryId === onboardingOffer.categoryId &&
          roadmap.level === onboardingOffer.level &&
          !roadmap.archivedAt
      );
      const ok = await generateOrRegenerate(onboardingOffer.categoryId, onboardingOffer.level, existing);
      if (ok) setOfferDismissed(true);
    } finally {
      setOfferGenerating(false);
    }
  }

  async function setActiveLevel(categoryId: string, level: RoadmapLevel) {
    const previous = interests.find((item) => item.categoryId === categoryId)?.level ?? null;
    if (previous === level) return;
    const category = categories.find((item) => item.id === categoryId);
    const ok = await plan.apply({ type: "set-interest-level", categoryId, level });
    if (!ok) return;
    plan.emit({
      type: "interest-level-changed",
      categoryId,
      fromLevel: previous,
      toLevel: level,
      categoryName: category?.name ?? categoryId,
    });
  }

  async function changeStepStatus(roadmap: LearningRoadmap, step: RoadmapStep, status: RoadmapStepStatus) {
    const key = stepKey(step);
    setPendingStepKey(key);
    try {
      const ok = await plan.apply({
        type: "set-step-status",
        roadmapId: roadmap.id,
        stepOrder: step.order,
        status,
      });
      if (ok && status === "done") {
        plan.emit({ type: "step-marked-done", roadmapId: roadmap.id, stepId: key });
      }
    } finally {
      setPendingStepKey((current) => (current === key ? null : current));
    }
  }

  async function saveRoadmapSteps(
    categoryId: string,
    level: RoadmapLevel,
    roadmap: LearningRoadmap | undefined,
    steps: RoadmapStep[],
    announce = true
  ) {
    if (roadmap) {
      const ok = await plan.apply({ type: "update-roadmap-steps", roadmapId: roadmap.id, steps });
      if (ok && announce) toast.success("Roadmap saved.");
      return ok;
    }
    if (steps.length === 0) return false;
    const ok = await plan.apply({
      type: "create-roadmap",
      categoryId,
      level,
      steps,
      source: "imported",
    });
    if (ok && announce) toast.success("Roadmap created.");
    return ok;
  }

  async function reorderSteps(steps: RoadmapStep[]) {
    if (!activeRoadmap || !selectedId) return;
    await saveRoadmapSteps(selectedId, selectedLevel, activeRoadmap, steps, false);
  }

  async function moveStepWeek(step: RoadmapStep, week: number | null): Promise<boolean> {
    if (!activeRoadmap || !selectedId) return false;
    const nextSteps = moveStepToWeek(activeRoadmap.steps, stepKey(step), week);
    if (nextSteps === activeRoadmap.steps) return true;
    const ok = await saveRoadmapSteps(selectedId, selectedLevel, activeRoadmap, nextSteps, false);
    if (ok) {
      toast.success(week === null ? "Step unscheduled." : `Moved to week ${week}.`);
    }
    return ok;
  }

  async function moveGoalDate(goal: Goal, targetDate: string): Promise<boolean> {
    const ok = await plan.apply({
      type: "update-goal",
      goalId: goal.id,
      patch: { targetDate },
    });
    if (ok) plan.emit({ type: "goal-due-date-changed", goalId: goal.id, targetDate });
    return ok;
  }

  async function addTopicToPlan(concept: string): Promise<boolean> {
    if (!activeRoadmap || !selectedId) return false;
    const title = concept.trim().slice(0, 200);
    if (!title) return false;
    if (activeRoadmap.steps.length >= MAX_ROADMAP_STEPS) {
      toast.error(`Plan limit reached (${MAX_ROADMAP_STEPS} steps).`);
      return false;
    }
    if (activeRoadmap.steps.some((step) => step.title.trim().toLowerCase() === title.toLowerCase())) {
      toast.info("That topic is already a step in your plan.");
      return false;
    }
    const phases = activeRoadmap.phases ?? [];
    const currentPhase = phases.find((phase) => phase.id === nextStep?.phaseId) ?? phases[0];
    const step: RoadmapStep = {
      id: newRoadmapStepId(activeRoadmap.steps.map(stepKey)),
      title,
      description: "",
      order: activeRoadmap.steps.length,
      kind: "learn",
      ...(currentPhase ? { phaseId: currentPhase.id } : {}),
      ...(typeof nextStep?.week === "number" && nextStep.week >= 1 ? { week: nextStep.week } : {}),
    };
    return saveRoadmapSteps(selectedId, selectedLevel, activeRoadmap, [...activeRoadmap.steps, step], false);
  }

  async function createGoalFromStep(
    step: RoadmapStep,
    index: number,
    linkedPlaylists: { id: string; title: string }[]
  ) {
    if (!user) return;
    const goalTitle = step.title.trim() || `Step ${index + 1}`;
    const goalId = newGoalId(user.uid);
    const ok = await plan.apply({
      type: "create-goal",
      goalId,
      roadmapId: activeRoadmap?.id ?? null,
      roadmapStepId: activeRoadmap ? stepKey(step) : null,
      withStepLink: Boolean(activeRoadmap),
      input: {
        title: goalTitle,
        notes: step.description?.trim() || `From your roadmap step ${index + 1}.`,
        targetDate: defaultGoalTargetDateForStep(step),
        linkedPlaylists: linkedPlaylists.length > 0 ? linkedPlaylists : undefined,
      },
    });
    if (!ok) return;
    toast.success(`Added "${goalTitle}" to your Goals.`);
    plan.emit({
      type: "goal-created-from-step",
      goalId,
      roadmapId: activeRoadmap?.id ?? "",
      stepId: stepKey(step),
      goalTitle,
    });
    void offerCalendarReview(user, goalId, () => router.push("/goals?calendarReview=1"));
    void offerTasksReview(user, goalId, () => router.push("/goals?tasksReview=1"));
  }

  async function saveFocus(categoryId: string, subtopics: string[]) {
    const before = interests.find((item) => item.categoryId === categoryId)?.subtopics ?? [];
    const ok = await plan.apply({ type: "set-interest-subtopics", categoryId, subtopics });
    if (!ok) return;
    const beforeSet = new Set(before.map((item) => item.trim()).filter(Boolean));
    const afterSet = new Set(subtopics.map((item) => item.trim()).filter(Boolean));
    for (const added of afterSet) {
      if (!beforeSet.has(added)) plan.emit({ type: "subtopic-added", categoryId, subtopic: added });
    }
    for (const removed of beforeSet) {
      if (!afterSet.has(removed)) plan.emit({ type: "subtopic-removed", categoryId, subtopic: removed });
    }
    toast.success("Focus updated.");
  }

  async function openPrompt() {
    if (!user || !selectedId) return;
    setPromptOpen(true);
    if (promptText) return;
    setPromptLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/ai/roadmap/prompt", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryName: selectedCategory?.name ?? selectedId,
          level: selectedLevel,
          subtopics: selectedInterest?.subtopics ?? [],
          language: languageForRequest,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Unable to build the prompt.");
      setPromptText(payload.prompt as string);
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Unable to build the prompt."));
      setPromptOpen(false);
    } finally {
      setPromptLoading(false);
    }
  }

  async function copyPrompt() {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      toast.success("Prompt copied.");
    } catch {
      toast.error("Couldn't copy automatically â€” select and copy the text manually.");
    }
  }

  async function syncPlan() {
    await plan.refresh();
    toast.success("Plan synced.");
  }

  return {
    offerDismissed,
    setOfferDismissed,
    offerGenerating,
    pendingStepKey,
    promptOpen,
    setPromptOpen,
    promptText,
    promptLoading,
    removedReview,
    setRemovedReview,
    generateOrRegenerate,
    keepRemovedSteps,
    acceptOnboardingOffer,
    setActiveLevel,
    changeStepStatus,
    saveRoadmapSteps,
    reorderSteps,
    moveStepWeek,
    moveGoalDate,
    addTopicToPlan,
    createGoalFromStep,
    saveFocus,
    openPrompt,
    copyPrompt,
    syncPlan,
  };
}
