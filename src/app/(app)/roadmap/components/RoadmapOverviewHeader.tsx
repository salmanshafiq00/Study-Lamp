"use client";

import Link from "next/link";
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  MoreHorizontal,
  PencilLine,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { PlanHealthBadge } from "@/components/plan/PlanHealth";
import { OfflineGuard } from "@/components/pwa/OfflineGuard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { developerRoadmapUrl } from "@/lib/roadmapReference";
import type { AiLanguage } from "@/lib/ai/types";
import type { LearningRoadmap, RoadmapLevel, RoadmapStep, UserInterest } from "@/types";
import { FocusEditor } from "./FocusEditor";
import type { RemovedStepsReview } from "./useRoadmapActions";

const LEVELS: RoadmapLevel[] = ["basic", "intermediate", "advanced"];

interface RoadmapOverviewHeaderProps {
  selectedId: string;
  selectedName: string;
  selectedLevel: RoadmapLevel;
  selectedInterest: UserInterest | null;
  activeRoadmap: LearningRoadmap | undefined;
  activeRoadmaps: LearningRoadmap[];
  nextStep: RoadmapStep | null;
  summary: { done: number; total: number; percent: number };
  hoursLeft: number;
  weeklyHours: number;
  onWeeklyHoursChange: (hours: number) => void;
  finishLabel: string | null;
  linkedGoalCount: number;
  languageReady: boolean;
  languageForRequest: AiLanguage | undefined;
  isOnline: boolean;
  editing: boolean;
  removedReview: RemovedStepsReview | null;
  onOpenNextStep: () => void;
  onGenerateOrRegenerate: () => void;
  onSyncPlan: () => void;
  onOpenPrompt: () => void;
  onToggleEditing: () => void;
  onSelectLevel: (level: RoadmapLevel) => void;
  onSaveFocus: (subtopics: string[]) => void;
  onKeepRemovedSteps: () => void;
  onDropRemovedSteps: () => void;
}

/** Selected interest header, action menu, level selector, 6-card metrics bar, and removed-steps review banner. */
export function RoadmapOverviewHeader({
  selectedName,
  selectedLevel,
  selectedInterest,
  activeRoadmap,
  activeRoadmaps,
  nextStep,
  summary,
  hoursLeft,
  weeklyHours,
  onWeeklyHoursChange,
  finishLabel,
  linkedGoalCount,
  languageReady,
  languageForRequest,
  isOnline,
  editing,
  removedReview,
  onOpenNextStep,
  onGenerateOrRegenerate,
  onSyncPlan,
  onOpenPrompt,
  onToggleEditing,
  onSelectLevel,
  onSaveFocus,
  onKeepRemovedSteps,
  onDropRemovedSteps,
}: RoadmapOverviewHeaderProps) {
  const levelHasRoadmap = (level: RoadmapLevel) =>
    activeRoadmaps.some((roadmap) => roadmap.level === level && roadmap.steps.length > 0);
  const referenceSlug = activeRoadmap?.referenceSlug;
  const referenceTitle = activeRoadmap?.referenceTitle ?? (referenceSlug ? referenceSlug : null);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-semibold">{selectedName}</h2>
            <Badge variant="accent" className="capitalize">
              {selectedLevel}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {referenceSlug ? (
              <>
                Matched with roadmap.sh:{" "}
                <a
                  href={developerRoadmapUrl(referenceSlug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {referenceTitle} <ExternalLink className="inline h-3 w-3" />
                </a>
              </>
            ) : (
              "No roadmap.sh reference matched"
            )}{" "}
            <Link href="/settings/interests" className="font-medium text-primary hover:underline">
              [Change]
            </Link>
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {selectedInterest?.subtopics?.length ? (
              <span>Focus: {selectedInterest.subtopics.join(", ")}</span>
            ) : null}
            {selectedInterest ? (
              <FocusEditor
                categoryName={selectedName}
                currentSubtopics={selectedInterest.subtopics ?? []}
                language={languageForRequest}
                onSave={onSaveFocus}
              />
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={!nextStep}
            onClick={onOpenNextStep}
          >
            <PlayCircle className="mr-1 h-3.5 w-3.5" /> Next up
          </Button>
          <OfflineGuard reason="Generating roadmaps needs an internet connection">
            <Button
              size="sm"
              variant="outline"
              disabled={!languageReady}
              onClick={onGenerateOrRegenerate}
            >
              <Sparkles className="mr-1 h-3.5 w-3.5" />
              {activeRoadmap?.steps.length ? "Regenerate" : "Generate"}
            </Button>
          </OfflineGuard>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" aria-label="More roadmap actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!isOnline} onSelect={onSyncPlan}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" /> Sync
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!isOnline} onSelect={onOpenPrompt}>
                <Copy className="mr-2 h-3.5 w-3.5" /> Copy prompt
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onToggleEditing}>
                <PencilLine className="mr-2 h-3.5 w-3.5" />
                {editing ? "Done editing" : "Edit steps"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2">
        <span className="text-xs font-medium text-muted-foreground">Level</span>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Roadmap level">
          {LEVELS.map((level) => (
            <Button
              key={level}
              size="sm"
              variant={selectedLevel === level ? "default" : "outline"}
              className="px-2.5 text-xs capitalize"
              onClick={() => onSelectLevel(level)}
              title={
                levelHasRoadmap(level)
                  ? `${level} already has a roadmap`
                  : `No roadmap yet for ${level}`
              }
            >
              {selectedLevel === level && <Check className="mr-1 h-3 w-3" />}
              {level}
              {levelHasRoadmap(level) && (
                <span
                  className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current opacity-70"
                  aria-label="Roadmap exists"
                />
              )}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Progress</p>
          <p className="mt-0.5 text-sm font-semibold">
            {summary.done} / {summary.total} done
          </p>
          <Progress value={summary.percent} className="mt-1.5 h-1.5" />
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Hours left</p>
          <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" /> {hoursLeft}h
          </p>
        </div>
        <label className="rounded-lg border border-border bg-card px-3 py-2">
          <span className="block text-xs uppercase tracking-wide text-muted-foreground">Weekly hours</span>
          <input
            type="number"
            min={1}
            max={60}
            step={1}
            value={weeklyHours}
            onChange={(event) => {
              const next = Number(event.target.value);
              onWeeklyHoursChange(Number.isFinite(next) && next > 0 ? Math.min(60, next) : 1);
            }}
            aria-label="Study hours per week"
            className="mt-0.5 w-full bg-transparent text-sm font-semibold outline-none"
          />
        </label>
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Est. finish</p>
          <p className="mt-0.5 text-sm font-semibold">{finishLabel ?? (summary.total > 0 && summary.done >= summary.total ? "Done" : "Set pace")}</p>
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Goals linked</p>
          <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold">
            <Target className="h-3.5 w-3.5 text-muted-foreground" /> {linkedGoalCount}
          </p>
        </div>
        <div className="flex items-center justify-center rounded-lg border border-border bg-card px-3 py-2">
          <PlanHealthBadge />
        </div>
      </div>

      {removedReview && (
        <Card className="border-accent/50 bg-accent/5">
          <CardContent className="flex flex-wrap items-start justify-between gap-3 p-3">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                Removed from plan: {removedReview.steps.length} step
                {removedReview.steps.length === 1 ? "" : "s"}
                {removedReview.linkedGoals > 0
                  ? ` (goals still linked: ${removedReview.linkedGoals})`
                  : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {removedReview.steps.map((step) => step.title).join(", ")}
              </p>
              <p className="text-xs text-muted-foreground">
                Keep puts them back at the end of your plan with their saved progress; Drop
                accepts the new plan. Goals and links keep working either way.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="outline" onClick={onKeepRemovedSteps}>
                Keep steps
              </Button>
              <Button size="sm" variant="ghost" onClick={onDropRemovedSteps}>
                Drop
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
