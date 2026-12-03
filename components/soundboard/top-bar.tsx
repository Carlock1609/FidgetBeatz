"use client";

import { Check, Maximize2, Pencil, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WorkspaceHeader } from "@/components/shell/workspace-header";
import { useBoardDispatch, useBoardState } from "@/features/soundboard/board-provider";
import { selectHasUnsavedChanges } from "@/features/soundboard/board-reducer";

/** A neutral four-pad mark for places that need the app identity without workspace navigation. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect x="2" y="2" width="13" height="13" rx="4" fill="currentColor" />
      <rect x="17" y="2" width="13" height="13" rx="4" fill="currentColor" opacity="0.85" />
      <rect x="2" y="17" width="13" height="13" rx="4" fill="currentColor" opacity="0.85" />
      <rect
        x="17"
        y="17"
        width="13"
        height="13"
        rx="4"
        fill="none"
        stroke="var(--border)"
        strokeWidth="2"
      />
    </svg>
  );
}

/**
 * Presents the soundboard's play-mode navigation and explicit editing entry point.
 *
 * @remarks
 * The shared header makes setup and recording complementary steps. `onFocus` enters the
 * existing pad-only soundboard mode. Optional `onStudio` switches workspaces;
 * it does not select a profile or arm recording. Editing waits for profile hydration so the user
 * cannot replace recovered data with the provisional board shown during initial rendering.
 */
export function TopBar({ onFocus, onStudio }: { onFocus: () => void; onStudio?: () => void }) {
  const dispatch = useBoardDispatch();
  const { hydrated } = useBoardState();
  return (
    <div>
      <WorkspaceHeader
        active="soundboard"
        onNavigate={(workspace) => workspace === "studio" && onStudio?.()}
      />
      <div className="soundboard-tools">
        <div>
          <strong>Set up your sounds</strong>
          <small>Save a profile, then record it in Studio.</small>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={onFocus}
            aria-label="Focus mode"
            title="Focus mode"
            data-focus-toggle
          >
            <Maximize2 />
          </Button>
          <Button
            variant="outline"
            onClick={() => dispatch({ type: "enterEdit" })}
            disabled={!hydrated}
            aria-label="Edit pads"
            data-edit-toggle
          >
            <Pencil /> Edit
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Edit-mode top bar: clearly marked, with Cancel (confirm if dirty) and Save. */
export function EditBar() {
  const dispatch = useBoardDispatch();
  const state = useBoardState();
  const dirty = selectHasUnsavedChanges(state);
  const [confirming, setConfirming] = useState(false);

  const cancel = () => (dirty ? setConfirming(true) : dispatch({ type: "cancelEdit" }));

  return (
    <div className="flex min-h-[62px] items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="shrink-0 rounded-full border border-dashed border-border px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] whitespace-nowrap text-text uppercase">
          Edit mode
        </span>
        <span className="hidden truncate text-xs text-muted sm:inline">
          {dirty ? "Unsaved changes" : "Tap a pad to edit · drag to move"}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="ghost" onClick={cancel}>
          <X />
          Cancel
        </Button>
        <Button variant="accent" onClick={() => dispatch({ type: "saveEdit" })}>
          <Check />
          Save
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Discard your changes?"
        description="Your pad edits haven't been saved."
        confirmLabel="Discard"
        destructive
        onConfirm={() => dispatch({ type: "cancelEdit" })}
        returnFocus={() => document.querySelector<HTMLElement>("[data-edit-toggle]")}
      />
    </div>
  );
}
