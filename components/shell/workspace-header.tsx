"use client";

import { SlidersHorizontal } from "lucide-react";
import type { KeyboardEvent } from "react";
import "./workspace.css";

/** Equal workspace destinations for preparing/auditioning pads and recording layered beats. */
export type WorkspaceName = "soundboard" | "studio";

/**
 * Shared identity and workflow navigation for the soundboard and recording Studio.
 *
 * @remarks
 * The parent owns the active workspace and implements navigation. Switching here never arms
 * recording, changes a profile or clears a draft. `onProject` optionally exposes the Studio's
 * project sheet; `navigationDisabled` lets the parent protect an active take or preparation.
 * Equal-size tabs present peer destinations; exactly one selected tab identifies the current view.
 * Arrow keys and Home/End move focus; Enter/Space activate a tab. Manual activation lets users
 * explore the choices without interrupting playback or triggering an unfinished-take dialog.
 * Both parents use `workspace-shell` for identical
 * safe-area spacing; this header contains its margins so parent flex layouts cannot shift it.
 */
export function WorkspaceHeader({
  active,
  onNavigate,
  onProject,
  navigationDisabled = false,
}: {
  active: WorkspaceName;
  onNavigate: (workspace: WorkspaceName) => void;
  onProject?: () => void;
  navigationDisabled?: boolean;
}) {
  function moveTabFocus(event: KeyboardEvent<HTMLDivElement>) {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]"));
    const index = tabs.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || navigationDisabled) return;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? 1
          : event.key === "ArrowRight" || event.key === "ArrowLeft"
            ? 1 - index
            : null;
    if (next === null) return;
    event.preventDefault();
    tabs[next]?.focus();
  }

  return (
    <div className="workspace-header">
      <div className="workspace-identity">
        <h1 className="workspace-wordmark">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="2" y="2" width="8" height="8" rx="2" fill="currentColor" />
            <rect x="14" y="2" width="8" height="8" rx="2" fill="currentColor" opacity=".65" />
            <rect x="2" y="14" width="8" height="8" rx="2" fill="currentColor" opacity=".65" />
            <rect x="14" y="14" width="8" height="8" rx="2" fill="none" stroke="currentColor" />
          </svg>
          FidgetBeatz
        </h1>
        {onProject && (
          <button
            type="button"
            className="workspace-project"
            aria-label="FIDGETBEATZ STUDIO project menu"
            onClick={onProject}
          >
            <SlidersHorizontal aria-hidden /> Project
          </button>
        )}
      </div>
      <nav aria-label="Workspaces">
        <div
          className="workspace-navigation"
          role="tablist"
          aria-label="Workspace"
          onKeyDown={moveTabFocus}
        >
          <button
            type="button"
            role="tab"
            id="workspace-tab-soundboard"
            aria-controls="workspace-panel-soundboard"
            aria-selected={active === "soundboard"}
            tabIndex={active === "soundboard" ? 0 : -1}
            disabled={navigationDisabled}
            onClick={() => active !== "soundboard" && onNavigate("soundboard")}
            data-soundboard-entry
          >
            Soundboard
          </button>
          <button
            type="button"
            role="tab"
            id="workspace-tab-studio"
            aria-controls="workspace-panel-studio"
            aria-selected={active === "studio"}
            tabIndex={active === "studio" ? 0 : -1}
            disabled={navigationDisabled}
            onClick={() => active !== "studio" && onNavigate("studio")}
            data-studio-entry
          >
            Studio
          </button>
        </div>
      </nav>
    </div>
  );
}
