"use client";

import * as React from "react";
import { Maximize2, Minimize2, PanelBottom, PanelRight, PanelRightClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StudyDock } from "@/lib/readerLayout";

const DOCKS: Array<{ value: StudyDock; label: string; icon: typeof PanelRight }> = [
  { value: "right", label: "Study panel on the right", icon: PanelRight },
  { value: "bottom", label: "Study panel at the bottom", icon: PanelBottom },
  { value: "hidden", label: "Hide the study panel", icon: PanelRightClose },
];

/** Study-panel position and focus mode, shown inside the page title row. Large screens only. */
export function ReaderToolbar({
  dock, onDockChange, focus, onFocusChange,
}: {
  dock: StudyDock;
  onDockChange: (dock: StudyDock) => void;
  focus: boolean;
  onFocusChange: (focus: boolean) => void;
}) {
  return (
    <div className="hidden items-center gap-1 lg:flex">
      <div className="flex items-center gap-0.5 rounded-md bg-secondary p-0.5" role="group" aria-label="Study panel position">
        {DOCKS.map(({ value, label, icon: Icon }) => (
          <Button key={value} type="button" size="xs" variant="ghost" className={dock === value ? "bg-card shadow-sm hover:bg-card" : ""} title={label} aria-label={label} aria-pressed={dock === value} onClick={() => onDockChange(value)}>
            <Icon />
          </Button>
        ))}
      </div>
      <Button type="button" size="icon" variant={focus ? "secondary" : "ghost"} title={focus ? "Exit focus mode (Esc)" : "Focus mode"} aria-label={focus ? "Exit focus mode" : "Focus mode"} aria-pressed={focus} onClick={() => onFocusChange(!focus)}>
        {focus ? <Minimize2 /> : <Maximize2 />}
      </Button>
    </div>
  );
}
