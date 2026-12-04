"use client";

import { ArrowRight, SlidersHorizontal } from "lucide-react";
import "./workspace.css";

/** The two complementary workspaces: prepare and audition pads, then record a layered beat. */
export type WorkspaceName = "soundboard" | "studio";

/**
 * Shared identity and workflow navigation for the soundboard and recording Studio.
 *
 * @remarks
 * The parent owns the active workspace and implements navigation. Switching here never arms
 * recording, changes a profile or clears a draft. `onProject` optionally exposes the Studio's
 * project sheet; `navigationDisabled` lets the parent protect an active take or preparation.
 * Step descriptions sit outside the buttons so visible and accessible button names both
 * remain exactly Soundboard and Studio. Both parents use `workspace-shell` for identical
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
      <nav className="workspace-navigation" aria-label="Workspaces">
        <div className="workspace-nav-step">
          <button
            type="button"
            aria-pressed={active === "soundboard"}
            disabled={navigationDisabled}
            onClick={() => active !== "soundboard" && onNavigate("soundboard")}
            data-soundboard-entry
          >
            Soundboard
          </button>
          <span className="workspace-step-detail">01 · Set up &amp; play</span>
        </div>
        <ArrowRight className="workspace-flow-arrow" aria-hidden />
        <div className="workspace-nav-step">
          <button
            type="button"
            aria-pressed={active === "studio"}
            disabled={navigationDisabled}
            onClick={() => active !== "studio" && onNavigate("studio")}
            data-studio-entry
          >
            Studio
          </button>
          <span className="workspace-step-detail">02 · Record &amp; layer</span>
        </div>
      </nav>
    </div>
  );
}
