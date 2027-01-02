"use client";

import { Page, PageHeader } from "@/components/layout/PageHeader";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PencilLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/AuthProvider";
import { AiLanguagePicker } from "@/components/ai/AiLanguagePicker";
import { useAiLanguage } from "@/hooks/useAiLanguage";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TourChip } from "@/components/tour/TourChip";
import { usePlan } from "@/components/plan/PlanProvider";
import { PlanSuggestions } from "@/components/plan/PlanSuggestions";
import { PlanHealthBadge } from "@/components/plan/PlanHealth";
import { listCategories } from "@/lib/firestore/categoriesTags";
import { parseOnboardingRoadmapOffer, reconcileRoadmapProgress } from "@/lib/roadmapGoalUtils";
import {
  estimateFinish,
  hoursLeft,
  phaseProgress,
  resolveStepStatus,
  stepKey,
  stepMatchesLink,
} from "@/lib/roadmapModel";
import type { Category, RoadmapLevel } from "@/types";
import { OnboardingOfferCard } from "./components/OnboardingOfferCard";
import { AddInterestDialog } from "@/components/interests/AddInterestDialog";
import { RoadmapEditor } from "./components/RoadmapEditor";
import { RoadmapPathView } from "./components/RoadmapPathView";
import { RoadmapMapView } from "./components/RoadmapMapView";
import { RoadmapTimelineView } from "./components/RoadmapTimelineView";
import { RoadmapReferenceView } from "./components/RoadmapReferenceView";
import { StepDrawer } from "./components/StepDrawer";
import { PromptBuilderPanel } from "./components/PromptBuilderPanel";
import { RoadmapEmptyInterests, RoadmapInterestRail } from "./components/RoadmapInterestRail";
import { RoadmapOverviewHeader } from "./components/RoadmapOverviewHeader";
import { useRoadmapActions } from "./components/useRoadmapActions";
import { OfflineGuard } from "@/components/pwa/OfflineGuard";
import { OfflineCopyBadge } from "@/components/pwa/OfflineCopyBadge";
import { useConnectivity } from "@/hooks/useConnectivity";
import { errorMessage } from "@/lib/errorMessage";

type RoadmapViewMode = "path" | "map" | "timeline" | "reference";

const VIEWS: { id: RoadmapViewMode; label: string }[] = [
  { id: "path", label: "Path" },
  { id: "map", label: "Map" },
  { id: "timeline", label: "Timeline" },
  { id: "reference", label: "Reference" },
];

export default function RoadmapPage() {
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const { language, languageForRequest, setLanguage, languageReady } = useAiLanguage();
  const searchParams = useSearchParams();
  const plan = usePlan();

  const [categories, setCategories] = React.useState<Category[]>([]);
  const [categoriesUid, setCategoriesUid] = React.useState<string | null>(null);
  const [today] = React.useState(() => new Date());

  React.useEffect(() => {
    if (!user) return;
    let cancelled = false;
    listCategories(user.uid)
      .then((next) => {
        if (!cancelled) setCategories(next);
      })
      .catch((error: unknown) => toast.error(errorMessage(error, "Failed to load your roadmap data.")))
      .finally(() => {
        if (!cancelled) setCategoriesUid(user.uid);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const categoriesLoading = !!user && categoriesUid !== user.uid;
  const interests = plan.data.interests;
  const loading = categoriesLoading || plan.loading || !plan.ready;

  const onboardingOffer = React.useMemo(
    () => parseOnboardingRoadmapOffer(searchParams.get("generate")),
    [searchParams]
  );

  const categoryParam = searchParams.get("category");
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>("");
  const selectedId = React.useMemo(() => {
    if (selectedCategoryId && interests.some((interest) => interest.categoryId === selectedCategoryId)) {
      return selectedCategoryId;
    }
    if (categoryParam && interests.some((interest) => interest.categoryId === categoryParam)) {
      return categoryParam;
    }
    if (onboardingOffer && interests.some((interest) => interest.categoryId === onboardingOffer.categoryId)) {
      return onboardingOffer.categoryId;
    }
    return interests[0]?.categoryId ?? "";
  }, [selectedCategoryId, interests, categoryParam, onboardingOffer]);

  const selectedInterest = interests.find((interest) => interest.categoryId === selectedId) ?? null;
  const selectedCategory = categories.find((category) => category.id === selectedId) ?? null;
  const selectedName = selectedCategory?.name ?? (selectedId || "Your roadmap");
  const selectedLevel: RoadmapLevel = selectedInterest?.level ?? "basic";

  const activeRoadmaps = React.useMemo(
    () =>
      plan.data.roadmaps.filter(
        (roadmap) => roadmap.categoryId === selectedId && !roadmap.archivedAt
      ),
    [plan.data.roadmaps, selectedId]
  );
  const activeRoadmap = React.useMemo(() => {
    if (activeRoadmaps.length === 0) return undefined;
    if (selectedInterest?.level) {
      const match = activeRoadmaps.find((roadmap) => roadmap.level === selectedInterest.level);
      if (match) return match;
    }
    return activeRoadmaps[0];
  }, [activeRoadmaps, selectedInterest]);
  const activeProgress = activeRoadmap ? plan.data.progressByRoadmap[activeRoadmap.id] ?? null : null;
  const effectiveProgress = React.useMemo(
    () => (activeRoadmap ? reconcileRoadmapProgress(activeRoadmap, activeProgress) : null),
    [activeRoadmap, activeProgress]
  );

  const roadmapGoals = React.useMemo(
    () => (activeRoadmap ? plan.data.goals.filter((goal) => goal.roadmapId === activeRoadmap.id) : []),
    [plan.data.goals, activeRoadmap]
  );

  const summary = React.useMemo(
    () => phaseProgress(activeRoadmap?.steps ?? [], effectiveProgress),
    [activeRoadmap, effectiveProgress]
  );
  const [weeklyHours, setWeeklyHours] = React.useState(5);
  const hours = React.useMemo(
    () => hoursLeft(activeRoadmap?.steps ?? [], weeklyHours, effectiveProgress),
    [activeRoadmap, weeklyHours, effectiveProgress]
  );
  const finish = React.useMemo(
    () => estimateFinish(activeRoadmap?.steps ?? [], weeklyHours, today, effectiveProgress),
    [activeRoadmap, weeklyHours, today, effectiveProgress]
  );

  const railEntries = React.useMemo(
    () =>
      interests.map((interest) => {
        const category = categories.find((item) => item.id === interest.categoryId);
        const roadmaps = plan.data.roadmaps.filter(
          (roadmap) => roadmap.categoryId === interest.categoryId && !roadmap.archivedAt
        );
        const roadmap =
          (interest.level ? roadmaps.find((item) => item.level === interest.level) : undefined) ??
          roadmaps[0] ??
          null;
        const stored = roadmap ? plan.data.progressByRoadmap[roadmap.id] ?? null : null;
        const reconciled = roadmap ? reconcileRoadmapProgress(roadmap, stored) : null;
        const progress = phaseProgress(roadmap?.steps ?? [], reconciled);
        return {
          interest,
          categoryName: category?.name ?? interest.categoryId,
          percent: progress.percent,
        };
      }),
    [interests, categories, plan.data.roadmaps, plan.data.progressByRoadmap]
  );

  const nextStepIndex = React.useMemo(() => {
    if (!activeRoadmap || activeRoadmap.steps.length === 0) return -1;
    const index = effectiveProgress?.currentStepIndex ?? 0;
    return Math.max(0, Math.min(index, activeRoadmap.steps.length - 1));
  }, [activeRoadmap, effectiveProgress]);
  const nextStep = nextStepIndex >= 0 ? activeRoadmap?.steps[nextStepIndex] ?? null : null;

  const [view, setView] = React.useState<RoadmapViewMode>("path");
  const [editing, setEditing] = React.useState(false);
  const [openStepKey, setOpenStepKey] = React.useState<string | null>(null);
  const [addInterestOpen, setAddInterestOpen] = React.useState(false);

  // Deep link from a saved link's step chip: /roadmap?step=<stepKey> opens that step's drawer and selects its interest.
  const stepParam = searchParams.get("step");
  const [handledStepParam, setHandledStepParam] = React.useState<string | null>(null);
  const roadmaps = plan.data.roadmaps;
  const deepLinkedStep = (() => {
    if (!stepParam) return null;
    for (const roadmap of roadmaps) {
      if (roadmap.archivedAt) continue;
      const step = roadmap.steps.find((item) => stepKey(item) === stepParam);
      if (step) return { roadmap, step };
    }
    return null;
  })();
  if (!stepParam && handledStepParam !== null) {
    setHandledStepParam(null);
  } else if (stepParam && deepLinkedStep && handledStepParam !== stepParam) {
    setHandledStepParam(stepParam);
    setSelectedCategoryId((current) => current || deepLinkedStep.roadmap.categoryId);
    setOpenStepKey(stepParam);
  }

  const drawerRoadmap = React.useMemo(() => {
    if (activeRoadmap?.steps.some((step) => stepKey(step) === openStepKey)) return activeRoadmap;
    if (!openStepKey) return activeRoadmap;
    if (deepLinkedStep && deepLinkedStep.roadmap.steps.some((step) => stepKey(step) === openStepKey)) return deepLinkedStep.roadmap;
    return activeRoadmap;
  }, [activeRoadmap, openStepKey, deepLinkedStep]);
  const drawerStep =
    drawerRoadmap?.steps.find((step) => stepKey(step) === openStepKey) ?? null;
  const drawerStepIndex = drawerStep
    ? drawerRoadmap?.steps.findIndex((step) => stepKey(step) === openStepKey) ?? null
    : null;
  const drawerGroup = React.useMemo(() => {
    if (!drawerRoadmap || !drawerStep) return undefined;
    const phases = drawerRoadmap.phases ?? [];
    if (phases.length === 0) return "Plan";
    return phases.find((phase) => phase.id === drawerStep.phaseId)?.title ?? "Plan";
  }, [drawerRoadmap, drawerStep]);

  const actions = useRoadmapActions({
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
  });

  const selectedEntry = railEntries.find((entry) => entry.interest.categoryId === selectedId);
  const selectInterest = (categoryId: string) => {
    setSelectedCategoryId(categoryId);
    setOpenStepKey(null);
    setEditing(false);
  };

  return (
    <>
      <Page width="full" className="pb-10" data-tour="r-header">
        <PageHeader
          title="Roadmap"
          info={<p>One plan per interest and level. Track real statuses across every view.</p>}
          badge={<><OfflineCopyBadge fromCache={!loading && !isOnline} /><TourChip tourId="roadmap" /></>}
        />

        <div className="flex flex-wrap items-center justify-end gap-2">
          <PlanHealthBadge />
          <AiLanguagePicker label="Language for AI actions on this page" value={language} onChange={setLanguage} disabled={!languageReady || actions.offerGenerating} />
        </div>

        <PlanSuggestions />

        {!loading && onboardingOffer && !actions.offerDismissed && (
          <OnboardingOfferCard
            offer={onboardingOffer}
            generating={actions.offerGenerating}
            onAccept={() => void actions.acceptOnboardingOffer()}
            onDismiss={() => actions.setOfferDismissed(true)}
          />
        )}

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading roadmap dataâ€¦</p>
        ) : interests.length === 0 ? (
          <RoadmapEmptyInterests onAddInterest={() => setAddInterestOpen(true)} />
        ) : (
          <>
            <div className="lg:hidden">
              <RoadmapInterestRail entries={railEntries} selectedId={selectedId} compact onSelect={selectInterest} />
            </div>

            <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
              <aside className="hidden lg:block">
                <div className="sticky top-[calc(var(--app-header-offset)+1rem)] space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">My interests</h2>
                    <Link href="/settings/interests" className="text-xs font-medium text-primary hover:underline">
                      Edit
                    </Link>
                  </div>
                  <RoadmapInterestRail entries={railEntries} selectedId={selectedId} compact={false} onSelect={selectInterest} />
                  <Button size="sm" variant="outline" className="w-full" onClick={() => setAddInterestOpen(true)}>
                    Add interest
                  </Button>
                </div>
              </aside>

              <main className="min-w-0 space-y-4">
                <RoadmapOverviewHeader
                  selectedId={selectedId}
                  selectedName={selectedName}
                  selectedLevel={selectedLevel}
                  selectedInterest={selectedInterest}
                  activeRoadmap={activeRoadmap}
                  activeRoadmaps={activeRoadmaps}
                  nextStep={nextStep}
                  summary={summary}
                  hoursLeft={hours.hours}
                  weeklyHours={weeklyHours}
                  onWeeklyHoursChange={setWeeklyHours}
                  finishLabel={finish}
                  linkedGoalCount={roadmapGoals.length}
                  languageReady={languageReady}
                  languageForRequest={languageForRequest}
                  isOnline={isOnline}
                  editing={editing}
                  removedReview={actions.removedReview}
                  onOpenNextStep={() => nextStep && setOpenStepKey(stepKey(nextStep))}
                  onGenerateOrRegenerate={() => {
                    void actions.generateOrRegenerate(selectedId, selectedLevel, activeRoadmap);
                  }}
                  onSyncPlan={() => void actions.syncPlan()}
                  onOpenPrompt={() => void actions.openPrompt()}
                  onToggleEditing={() => setEditing((value) => !value)}
                  onSelectLevel={(level) => void actions.setActiveLevel(selectedId, level)}
                  onSaveFocus={(subtopics) => void actions.saveFocus(selectedId, subtopics)}
                  onKeepRemovedSteps={() => void actions.keepRemovedSteps()}
                  onDropRemovedSteps={() => actions.setRemovedReview(null)}
                />

                {editing ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold">Customize steps</h3>
                      <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                        Done
                      </Button>
                    </div>
                    <RoadmapEditor
                      category={
                        selectedCategory ?? {
                          id: selectedId,
                          name: selectedName,
                          createdBy: user?.uid ?? "",
                        }
                      }
                      level={selectedLevel}
                      roadmap={activeRoadmap}
                      onSaveSteps={(steps) => void actions.saveRoadmapSteps(selectedId, selectedLevel, activeRoadmap, steps)}
                      onCreateGoal={async (step, index, playlists) => {
                        await actions.createGoalFromStep(step, index, playlists);
                      }}
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex h-(--control-h) items-center gap-0.5 rounded-md border border-border bg-card p-0.5" role="group" aria-label="Roadmap view">
                        {VIEWS.map((item) => (
                          <Button
                            key={item.id}
                            size="sm"
                            variant={view === item.id ? "secondary" : "ghost"}
                            className="h-full px-2.5 text-xs"
                            aria-pressed={view === item.id}
                            onClick={() => setView(item.id)}
                          >
                            {item.label}
                          </Button>
                        ))}
                      </div>
                      {activeRoadmap?.steps.length ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-xs"
                          onClick={() => setEditing(true)}
                        >
                          <PencilLine className="mr-1 h-3.5 w-3.5" /> Edit steps
                        </Button>
                      ) : null}
                    </div>

                    {!activeRoadmap || activeRoadmap.steps.length === 0 ? (
                      <Card>
                        <CardContent className="space-y-3 p-6">
                          <div className="space-y-1">
                            <h3 className="font-display text-lg font-semibold">
                              No {selectedLevel} roadmap yet for {selectedName}
                            </h3>
                            <p className="text-sm text-muted-foreground">
                              Generate one grounded in roadmap.sh, or write your own steps.
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <OfflineGuard reason="Generating roadmaps needs an internet connection">
                              <Button
                                disabled={!languageReady}
                                onClick={() => void actions.generateOrRegenerate(selectedId, selectedLevel, activeRoadmap)}
                              >
                                <Sparkles className="mr-1 h-4 w-4" /> Generate roadmap
                              </Button>
                            </OfflineGuard>
                            <Button variant="outline" onClick={() => setEditing(true)}>
                              <PencilLine className="mr-1 h-4 w-4" /> Write my own
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ) : view === "path" ? (
                      <RoadmapPathView
                        key={activeRoadmap.id}
                        roadmap={activeRoadmap}
                        progress={activeProgress}
                        goals={roadmapGoals}
                        pendingKey={actions.pendingStepKey}
                        today={today}
                        onSetStatus={(step, status) => actions.changeStepStatus(activeRoadmap, step, status)}
                        onOpenStep={(step) => setOpenStepKey(stepKey(step))}
                        onReorderSteps={actions.reorderSteps}
                      />
                    ) : view === "map" ? (
                      <RoadmapMapView
                        key={activeRoadmap.id}
                        roadmap={activeRoadmap}
                        progress={activeProgress}
                        pendingKey={actions.pendingStepKey}
                        onSetStatus={(step, status) => actions.changeStepStatus(activeRoadmap, step, status)}
                        onOpenStep={(step) => setOpenStepKey(stepKey(step))}
                        onShowOutline={() => setView("path")}
                      />
                    ) : view === "timeline" ? (
                      <RoadmapTimelineView
                        key={activeRoadmap.id}
                        roadmap={activeRoadmap}
                        progress={activeProgress}
                        goals={roadmapGoals}
                        today={today}
                        pendingKey={actions.pendingStepKey}
                        onSetStatus={(step, status) => actions.changeStepStatus(activeRoadmap, step, status)}
                        onOpenStep={(step) => setOpenStepKey(stepKey(step))}
                        onMoveStepToWeek={actions.moveStepWeek}
                        onMoveGoalDate={actions.moveGoalDate}
                      />
                    ) : (
                      <RoadmapReferenceView
                        categoryName={selectedCategory?.name ?? selectedName}
                        subtopics={selectedInterest?.subtopics ?? []}
                        roadmap={activeRoadmap}
                        progress={activeProgress}
                        onAddTopic={actions.addTopicToPlan}
                      />
                    )}
                  </>
                )}
              </main>
            </div>
          </>
        )}

        {selectedEntry ? (
          <span className="sr-only">
            Selected interest {selectedEntry.categoryName}, {selectedEntry.percent}% complete.
          </span>
        ) : null}
      </Page>

      <StepDrawer
        open={!!drawerStep}
        onOpenChange={(open) => {
          if (!open) setOpenStepKey(null);
        }}
        roadmap={drawerRoadmap}
        step={drawerStep}
        stepIndex={drawerStepIndex}
        phaseTitle={drawerGroup}
        status={drawerStep ? resolveStepStatus(drawerStep, effectiveProgress) : "todo"}
        linkedGoals={
          drawerStep && drawerRoadmap
            ? plan.data.goals.filter((goal) => goal.roadmapId === drawerRoadmap.id && stepMatchesLink(drawerStep, goal.roadmapStepId))
            : []
        }
        linkedStepGoalCount={
          drawerStep && drawerRoadmap
            ? plan.data.goals.filter((goal) => goal.roadmapId === drawerRoadmap.id && stepMatchesLink(drawerStep, goal.roadmapStepId)).length
            : 0
        }
        completedStepCount={summary.done}
        totalStepCount={summary.total}
        busy={!!drawerStep && actions.pendingStepKey === stepKey(drawerStep)}
        onSetStatus={async (status) => {
          if (!drawerStep || !drawerRoadmap) return;
          await actions.changeStepStatus(drawerRoadmap, drawerStep, status);
        }}
        onCreateGoal={async (linkedPlaylists) => {
          if (!drawerStep || drawerStepIndex === null) return;
          await actions.createGoalFromStep(drawerStep, drawerStepIndex, linkedPlaylists);
        }}
        categoryName={selectedName}
      />

      <Dialog open={actions.promptOpen} onOpenChange={actions.setPromptOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Prompt for {selectedName}</DialogTitle>
          </DialogHeader>
          <PromptBuilderPanel
            promptText={actions.promptText}
            loading={actions.promptLoading}
            onCopy={() => void actions.copyPrompt()}
            onClose={() => actions.setPromptOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <AddInterestDialog
        open={addInterestOpen}
        onOpenChange={setAddInterestOpen}
        categories={categories}
        onCreated={(categoryId) => {
          selectInterest(categoryId);
        }}
      />
    </>
  );
}
