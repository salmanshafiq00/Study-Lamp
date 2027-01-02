"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { UserInterest } from "@/types";
import { ProgressRing } from "./ProgressRing";

export interface RoadmapRailEntry {
  interest: UserInterest;
  categoryName: string;
  percent: number;
}

interface RoadmapInterestRailProps {
  entries: RoadmapRailEntry[];
  selectedId: string;
  compact: boolean;
  onSelect: (categoryId: string) => void;
}

/** Interest switcher strip (horizontal on mobile, stacked on desktop). */
export function RoadmapInterestRail({
  entries,
  selectedId,
  compact,
  onSelect,
}: RoadmapInterestRailProps) {
  return (
    <div className={compact ? "flex gap-2 overflow-x-auto pb-1" : "space-y-2"}>
      {entries.map((entry) => {
        const active = entry.interest.categoryId === selectedId;
        return (
          <button
            key={entry.interest.categoryId}
            type="button"
            onClick={() => onSelect(entry.interest.categoryId)}
            aria-pressed={active}
            className={`flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition ${
              compact ? "min-w-[9.5rem]" : "w-full"
            } ${active ? "border-primary/60 bg-primary/5" : "border-border bg-card hover:bg-muted/40"}`}
          >
            <ProgressRing percent={entry.percent} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{entry.categoryName}</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="capitalize">{entry.interest.level ?? "no level"}</span>
                <span aria-hidden>Â·</span>
                <span>{entry.percent}%</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Empty state shown when the user has not added any learning interests yet. */
export function RoadmapEmptyInterests({ onAddInterest }: { onAddInterest: () => void }) {
  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold">What do you want to learn?</h2>
          <p className="text-sm text-muted-foreground">
            Add a topic to build a roadmap.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onAddInterest}>Add interest</Button>
          <Button asChild variant="outline">
            <Link href="/settings/interests">Manage interests</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Use the same dialog as{" "}
          <Link href="/settings/interests" className="font-medium text-primary hover:underline">
            {"Settings \u2192 Interests"}
          </Link>{" "}
          to add a topic; its level, subtopics and matched roadmap.sh topic are managed there.
        </p>
      </CardContent>
    </Card>
  );
}
