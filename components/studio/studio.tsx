"use client";

import {
  ArrowUpRight,
  ChevronDown,
  Download,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Square,
  Undo2,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { flashPad } from "@/components/soundboard/pad";
import { WorkspaceHeader } from "@/components/shell/workspace-header";
import { moveTabFocus } from "@/components/shell/tab-navigation";
import { useBoardState } from "@/features/soundboard/board-provider";
import { PRESETS } from "@/data/presets";
import { getSound } from "@/data/sounds/catalog";
import { useAudioEngine } from "@/hooks/use-audio-engine";
import { usePadHotkeys } from "@/hooks/use-pad-hotkeys";
import { PAD_HOTKEY_OPTIONS, resolvePadHotkeys } from "@/lib/utils/pad-hotkeys";
import { useStudio } from "@/features/studio/use-studio";
import { PAD_COLORS } from "@/types";
import {
  STUDIO_LIMITS,
  songLength,
  type StudioLayer,
  type StudioPad,
} from "@/features/studio/model";
import "./studio.css";

/** Formats presentation time only; scheduling retains full AudioContext precision. */
const seconds = (n: number) => `${Math.max(0, n).toFixed(1)}s`;
/** Maps the continuously advancing transport into a layer's offset-relative source pattern. */
const phase = (time: number, offset: number, length: number) =>
  (((time - offset) % length) + length) % length;

/**
 * Presents a normalized gain as both a touch-friendly slider and an exact percentage.
 *
 * @remarks
 * `value` and `onChange` use a linear audio gain; percentages are a UI conversion. `maximum`
 * defaults to one for monitoring/layer levels and is two for profile-compatible pad/hit gain.
 * The parent owns persistence and undo. A unique label ID keeps a background inspector and
 * an open sheet from competing for the same label association. Both inputs honor `disabled`.
 */
function Volume({
  label,
  value,
  onChange,
  disabled = false,
  maximum = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  maximum?: number;
}) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className="studio-volume">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-label={label}
        type="range"
        min="0"
        max={maximum * 100}
        step="1"
        value={percent}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
      <div className="studio-exact">
        <input
          aria-label={`Exact ${label.toLowerCase()} percentage`}
          type="number"
          min="0"
          max={maximum * 100}
          step="1"
          value={percent}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value !== "")
              onChange(Math.min(maximum * 100, Math.max(0, Number(e.target.value))) / 100);
          }}
        />
        <span>%</span>
      </div>
    </div>
  );
}

/**
 * Draws real hit triggers and source-pattern boundaries without inventing audio waveforms.
 *
 * @remarks
 * `position`, `duration`, layer offsets and pattern lengths are seconds. Compact mode shows
 * one source pattern; expanded mode shows the current song window of the continuous transport.
 * Repetitions are presentation copies of the same hit IDs, never independently editable clips.
 * `onSelect` focuses the source layer or opens Layers; it never arms recording or edits a hit.
 */
function Pattern({
  layer,
  duration,
  position,
  expanded = false,
  onSelect,
}: {
  layer: StudioLayer;
  duration: number;
  position: number;
  expanded?: boolean;
  onSelect?: () => void;
}) {
  const length = Math.max(layer.patternLength, 0.001);
  const windowStart = expanded ? Math.floor(position / duration) * duration : 0;
  const markers: { key: string; left: number; color: string; repeat: boolean }[] = [];
  const boundaries: number[] = [];
  if (expanded) {
    // A repetition may start before this visible window but still contain hits inside it.
    // Include that preceding source cycle rather than losing offset/cross-boundary material.
    const first = Math.floor((windowStart - layer.offset) / length);
    for (let repeat = first; repeat <= first + Math.ceil(duration / length) + 1; repeat++) {
      const start = layer.offset + repeat * length - windowStart;
      if (start >= 0 && start < duration) boundaries.push((start / duration) * 100);
      for (const hit of layer.hits) {
        const time = start + hit.time;
        if (time >= 0 && time < duration)
          markers.push({
            key: `${repeat}-${hit.id}`,
            left: (time / duration) * 100,
            color: hit.color,
            repeat: repeat !== 0,
          });
      }
    }
  } else
    for (const hit of layer.hits)
      markers.push({
        key: hit.id,
        left: (hit.time / length) * 100,
        color: hit.color,
        repeat: false,
      });
  const progress = expanded
    ? phase(position, 0, duration) / duration
    : phase(position, layer.offset, length) / length;
  return (
    <button
      type="button"
      className={`studio-pattern ${expanded ? "is-expanded" : ""}`}
      data-testid="pattern-strip"
      aria-label={
        expanded
          ? `source / repeat · Focus original ${layer.name} pattern; all repeats linked`
          : `${layer.name} pattern overview`
      }
      onClick={onSelect}
    >
      {boundaries.map((left, i) => (
        <span key={`boundary-${i}`} className="studio-boundary" style={{ left: `${left}%` }}>
          <span>{i === 0 ? "source / repeat" : "↻"}</span>
        </span>
      ))}
      {markers.map((hit) => (
        <span
          key={hit.key}
          className={`studio-hit ${hit.repeat ? "is-repeat" : ""}`}
          data-color={hit.color}
          style={{ left: `${hit.left}%` }}
        />
      ))}
      <span className="studio-playhead" style={{ left: `${progress * 100}%` }} />
    </button>
  );
}

/**
 * Renders the editable Studio workspace, transport, pads, layer timeline and focused sheets.
 *
 * @remarks
 * The parent supplies `onExit` and the shared audio-engine and saved-profile providers.
 * `useStudio` owns the recoverable project, scheduling and undo; this component owns navigation,
 * focus, sheet state and destructive-action confirmation. Switching views preserves transport.
 * Pending take markers are display-only until the take completes. Hit edits require stopped
 * playback, while explicit recording actions own capture. Leaving an unfinished take requires
 * confirmation, then stops transport before calling `onExit`; hook cleanup releases Studio buses.
 * Saved soundboards are copied only through the explicit Add layer source picker, never on entry.
 * Resolved shortcut labels describe the current layer snapshot; keyboard playback is disabled in
 * Layers and all sheets, while pointer and keyboard capture share the same explicit take rules.
 * Catalog sound descriptions are accessible through unique per-pad references without changing
 * the visible sound names or adding text to the performance face.
 */
export function Studio({ onExit }: { onExit: () => void }) {
  const padDescriptionId = useId();
  const board = useBoardState();
  const engine = useAudioEngine();
  const studio = useStudio(engine);
  const { project, selectedLayer: layer, transport, actions } = studio;
  const [view, setView] = useState<"pads" | "layers">("pads");
  const [sheet, setSheet] = useState<
    "timing" | "layer" | "hits" | "pads" | "add" | "project" | null
  >(null);
  const [focus, setFocus] = useState(false);
  const [takeMode, setTakeMode] = useState<"add" | "replace">("add");
  const [newPreset, setNewPreset] = useState(PRESETS[0]!.id);
  const [layerSource, setLayerSource] = useState<"profiles" | "presets">("profiles");
  const [sourceProfileId, setSourceProfileId] = useState(board.activeProfileId);
  const sourceProfile =
    board.profiles.find((profile) => profile.id === sourceProfileId) ?? board.profiles[0];
  const [hitId, setHitId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    label: string;
    run: () => void;
  } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const padButtons = useRef(new Map<string, HTMLButtonElement>());
  const busy =
    studio.preparing || ["count-in", "recording", "finishing"].includes(transport.status);
  const recording = transport.status === "recording" || transport.status === "finishing";
  const bar = (60 * STUDIO_LIMITS.beatsPerBar) / project.bpm;
  const duration = songLength(project);
  const totalHits = project.layers.reduce((total, l) => total + l.hits.length, 0);
  const chosenHit = layer?.hits.find((hit) => hit.id === hitId);
  const padSounds = layer?.pads.map((pad) => pad.soundId ?? "").join("|") ?? "";
  const hotkeys = resolvePadHotkeys(layer?.pads ?? []);
  // Keyboard and pointer gestures enter the same explicit capture path. Sheets and Layers
  // never audition a hidden pad, and the ref-driven flash does not wait for a React render.
  const triggerHotkey = useCallback(
    (pad: StudioPad) => {
      if (!pad.soundId) return;
      actions.trigger(pad);
      flashPad(padButtons.current.get(pad.id) ?? null);
    },
    [actions],
  );
  usePadHotkeys(
    layer?.pads ?? [],
    triggerHotkey,
    studio.hydrated && view === "pads" && !sheet && !confirmation && !studio.preparing,
  );
  const canMutate = !busy && transport.status === "stopped";
  const bars = (length: number) => Math.max(1, Math.round(length / bar));
  const extending = takeMode === "replace" || !layer?.hits.length;
  // Preview pending hits without modifying the recoverable committed layer. New/replacement
  // takes grow by whole bars; Add hits keeps the existing pattern's phase and duration.
  const previewLayer =
    layer && recording
      ? {
          ...layer,
          hits: [...(takeMode === "add" ? layer.hits : []), ...transport.takeHits],
          patternLength: extending
            ? Math.max(bar, Math.ceil((transport.recordElapsed + 0.001) / bar) * bar)
            : layer.patternLength,
          offset: extending ? transport.absolutePosition - transport.recordElapsed : layer.offset,
        }
      : layer;

  /** Keeps the local preview mode aligned with the controller's explicitly requested take mode. */
  function record(mode: "add" | "replace") {
    setTakeMode(mode);
    void actions.record(mode);
  }

  useEffect(() => {
    // Move keyboard focus into this workspace after its launching soundboard control unmounts.
    root.current?.querySelector<HTMLButtonElement>("[data-studio-entry]")?.focus();
  }, []);
  useEffect(() => {
    // Decode ahead of the first pad gesture; this effect never unlocks or starts audible audio.
    if (studio.hydrated) void engine.preload(padSounds.split("|").filter(Boolean));
  }, [engine, padSounds, studio.hydrated]);

  /** Downloads the controller's finished WAV and exposes recoverable failures in the UI. */
  async function download() {
    setDownloadError(null);
    try {
      const blob = await actions.exportWav();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "FidgetBeatz-Studio.wav";
      anchor.click();
      // Keep the object URL alive long enough for browsers to consume the synthetic download.
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "WAV download failed. Try again.");
    }
  }

  /** Closes the current sheet before presenting a separate destructive-action confirmation. */
  function confirm(title: string, description: string, label: string, run: () => void) {
    setSheet(null);
    setConfirmation({ title, description, label, run });
  }

  /** Safeguards unfinished capture before returning to the shared soundboard setup workspace. */
  function leaveStudio() {
    if (busy)
      confirm(
        "Leave Studio?",
        "The unfinished take will be discarded. Your completed layers stay in this browser.",
        "Leave Studio",
        () => {
          actions.stop();
          onExit();
        },
      );
    else {
      actions.stop();
      onExit();
    }
  }

  const layerControls = layer && (
    <div className="studio-inspector">
      <div className="studio-section-heading">
        <strong>{layer.name}</strong>
        <span>Original pattern · repeats linked</span>
      </div>
      <Volume
        label="Layer volume"
        value={layer.volume}
        disabled={busy}
        onChange={(volume) => actions.updateLayer(layer.id, { volume })}
      />
      <div className="studio-actions">
        <label className="studio-check">
          <input
            type="checkbox"
            aria-label="Mute layer"
            checked={layer.muted}
            disabled={busy}
            onChange={(e) => actions.updateLayer(layer.id, { muted: e.target.checked })}
          />
          Mute
        </label>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setHitId(layer.hits[0]?.id ?? null);
            setSheet("hits");
          }}
        >
          Edit hits <ArrowUpRight />
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setSheet("layer")}>
          Layer menu
        </Button>
      </div>
    </div>
  );

  return (
    <div
      ref={root}
      className={`studio ${focus ? "studio-focus" : "workspace-shell"}`}
      data-app-root
      data-testid="studio"
    >
      {view === "pads" && <h1 className="sr-only">FidgetBeatz Studio</h1>}
      <div className="studio-workspace">
        {!focus && (
          <WorkspaceHeader
            active="studio"
            onNavigate={(workspace) => {
              if (workspace === "soundboard") leaveStudio();
            }}
            onProject={() => setSheet("project")}
          />
        )}

        <section className="studio-transport" aria-label="Studio transport">
          <div className="studio-transport-buttons">
            <Button
              className="studio-play"
              aria-label={transport.status === "stopped" && !studio.preparing ? "Play" : "Stop"}
              aria-pressed={transport.status !== "stopped" || studio.preparing}
              disabled={
                !studio.hydrated ||
                (!totalHits && transport.status === "stopped" && !studio.preparing)
              }
              onClick={() =>
                transport.status === "stopped" && !studio.preparing
                  ? void actions.play()
                  : actions.stop()
              }
            >
              {transport.status === "stopped" && !studio.preparing ? (
                <Play fill="currentColor" />
              ) : (
                <Square fill="currentColor" />
              )}
              <span>{transport.status === "stopped" && !studio.preparing ? "Play" : "Stop"}</span>
            </Button>
            {recording ? (
              <Button
                className="studio-record is-recording"
                aria-pressed="true"
                disabled={transport.status === "finishing"}
                onClick={actions.finish}
              >
                {transport.status === "finishing" ? "Finishing…" : "Finish loop"}
              </Button>
            ) : transport.status === "count-in" || studio.preparing ? (
              <Button className="studio-record" onClick={actions.cancelTake}>
                Cancel take
              </Button>
            ) : (
              <Button
                className="studio-record"
                aria-pressed="false"
                disabled={!studio.hydrated || !layer}
                onClick={() => record("add")}
              >
                <span aria-hidden className="studio-record-dot" />
                {layer?.hits.length ? "Add hits" : "Record"}
              </Button>
            )}
            {/* Take undo stays beside capture controls and preserves other layers and mixer settings. */}
            <Button
              variant="outline"
              className="studio-undo-take"
              disabled={!studio.canUndoTake || busy}
              onClick={actions.undoLastTake}
              aria-describedby="studio-take-undo-help"
              title={
                studio.canUndoTake
                  ? "Restore this layer to before the latest completed take"
                  : "No completed take to undo in this session"
              }
            >
              <Undo2 aria-hidden /> Undo last take
            </Button>
            <span id="studio-take-undo-help" className="sr-only">
              {studio.canUndoTake
                ? "Restores the latest take's layer hits, loop length and start offset. Other layers, pad settings and mixer levels stay unchanged."
                : "Available after completing a recording take in this session."}
            </span>
          </div>
          <div
            className="studio-clock"
            aria-label={`Song ${seconds(duration)}, ${bars(duration)} bars`}
          >
            <strong>{seconds(transport.position)}</strong>
            <span>Song {seconds(duration)}</span>
          </div>
          {/* Keep beat timing together; listening gain remains a separate monitoring control. */}
          <div className="studio-timing-controls" role="group" aria-label="Tempo and metronome">
            <button
              type="button"
              className="studio-tempo"
              aria-label={`${project.bpm} BPM · Timing settings`}
              disabled={busy}
              onClick={() => setSheet("timing")}
            >
              <strong>{project.bpm}</strong>{" "}
              <span>
                BPM <ChevronDown aria-hidden className="inline size-2.5" />
              </span>
            </button>
            <button
              type="button"
              className="studio-metronome"
              aria-pressed={project.settings.metronome}
              disabled={busy}
              onClick={() => actions.updateSettings({ metronome: !project.settings.metronome })}
            >
              <Timer aria-hidden />
              <span>
                Metronome <strong>{project.settings.metronome ? "On" : "Off"}</strong>
              </span>
            </button>
          </div>
          <div className="studio-status" data-testid="studio-status" role="status">
            {studio.preparing
              ? "Loading sounds…"
              : transport.status === "count-in"
                ? `Starts at next bar · count-in ${Math.max(1, Math.ceil(transport.countdown))}s`
                : transport.status === "finishing"
                  ? "Finishing at end of bar…"
                  : transport.status === "recording"
                    ? `Recording · ${seconds(transport.recordElapsed)}`
                    : transport.status === "playing"
                      ? "Playing · independently repeating patterns"
                      : "4/4 · ready to play"}
          </div>
          {recording && (
            <button type="button" className="studio-cancel" onClick={actions.cancelTake}>
              Cancel take
            </button>
          )}
        </section>

        {(studio.error || studio.storageError || downloadError) && (
          <div className="studio-messages">
            <div className="studio-notice" role="alert">
              {studio.error || studio.storageError || downloadError}
            </div>
          </div>
        )}

        <main
          className={`studio-main ${view === "layers" ? "studio-main-layers" : ""}`}
          aria-label="Studio workspace"
        >
          <div
            className="workspace-panel"
            role={!focus ? "tabpanel" : undefined}
            id="workspace-panel-studio"
            aria-labelledby={!focus ? "workspace-tab-studio" : undefined}
          >
            {/* One persistent view switch replaces duplicate return links in the timeline/footer. */}
            <nav className="studio-view-switch" aria-label="Studio view">
              <div
                className="connected-tabs studio-view-tabs"
                role="tablist"
                aria-label="Studio view"
                onKeyDown={moveTabFocus}
              >
                <button
                  type="button"
                  role="tab"
                  id="studio-view-tab-pads"
                  aria-controls="studio-view-panel-pads"
                  aria-selected={view === "pads"}
                  tabIndex={view === "pads" ? 0 : -1}
                  onClick={() => setView("pads")}
                >
                  Pads
                </button>
                <button
                  type="button"
                  role="tab"
                  id="studio-view-tab-layers"
                  aria-controls="studio-view-panel-layers"
                  aria-selected={view === "layers"}
                  tabIndex={view === "layers" ? 0 : -1}
                  onClick={() => setView("layers")}
                >
                  Layers
                </button>
              </div>
            </nav>
            {view === "pads" ? (
              <div
                className="workspace-panel"
                role="tabpanel"
                id="studio-view-panel-pads"
                aria-labelledby="studio-view-tab-pads"
              >
                <div className="studio-selected">
                  <label className="sr-only" htmlFor="studio-layer-select">
                    Selected layer
                  </label>
                  <select
                    id="studio-layer-select"
                    value={layer?.id ?? ""}
                    disabled={busy}
                    onChange={(e) => actions.selectLayer(e.target.value)}
                  >
                    {project.layers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ·{" "}
                        {l.hits.length
                          ? `repeats every ${bars(l.patternLength)} ${bars(l.patternLength) === 1 ? "bar" : "bars"}`
                          : "ready to record"}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setSheet("add")}
                    aria-label="+ Layer"
                  >
                    <Plus /> Layer
                  </Button>
                </div>
                {layer && (
                  <Pattern
                    layer={previewLayer ?? layer}
                    duration={duration}
                    position={transport.absolutePosition}
                    onSelect={() => setView("layers")}
                  />
                )}
                <div className="studio-preset-row">
                  <span className="studio-preset">
                    {layer?.sourceProfileName
                      ? `From ${layer.sourceProfileName}`
                      : (PRESETS.find((p) => p.id === layer?.presetId)?.name ?? "Select a layer")}
                  </span>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    disabled={!layer || busy}
                    onClick={() => setSheet("layer")}
                  >
                    <span>Layer menu</span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                </div>
                {layer ? (
                  <div
                    className="studio-pads"
                    aria-label="Studio pads"
                    style={
                      {
                        "--studio-columns": layer.columns?.base ?? 3,
                        "--studio-columns-wide": layer.columns?.lg ?? layer.columns?.md ?? 4,
                      } as CSSProperties
                    }
                  >
                    {layer.pads.map((pad, index) => (
                      <div key={pad.id} className="studio-pad-cell">
                        <button
                          ref={(element) => {
                            if (element) padButtons.current.set(pad.id, element);
                            else padButtons.current.delete(pad.id);
                          }}
                          type="button"
                          aria-keyshortcuts={hotkeys[index] ?? undefined}
                          data-testid="studio-pad"
                          data-pad-id={pad.id}
                          data-sound-id={pad.soundId ?? undefined}
                          data-color={pad.color}
                          className={`pad studio-pad${pad.soundId ? "" : "pad-empty"}`}
                          aria-label={`Play ${getSound(pad.soundId ?? "")?.category ?? "sound"} ${pad.label}`}
                          aria-describedby={`${padDescriptionId}-${index}`}
                          disabled={!pad.soundId}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            actions.trigger(pad);
                            flashPad(e.currentTarget);
                          }}
                          onClick={(e) => {
                            if (e.detail === 0) {
                              actions.trigger(pad);
                              flashPad(e.currentTarget);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.repeat && (e.key === " " || e.key === "Enter"))
                              e.preventDefault();
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                          style={{ "--pad-index": index } as CSSProperties}
                        >
                          <span className="studio-pad-category" aria-hidden="true">
                            {getSound(pad.soundId ?? "")?.category ?? "sound"}
                            <span className="pad-led" />
                          </span>{" "}
                          <span className="studio-pad-label">{pad.label || "Empty"}</span>
                        </button>
                        {hotkeys[index] && (
                          <kbd className="studio-pad-hotkey" data-color={pad.color} aria-hidden>
                            {hotkeys[index]!.toUpperCase()}
                          </kbd>
                        )}
                        <span id={`${padDescriptionId}-${index}`} className="sr-only">
                          {getSound(pad.soundId)?.description ??
                            (pad.soundId ? "Sound unavailable." : "No sound assigned.")}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="studio-empty">
                    <Layers />
                    <h1>Your next idea starts here.</h1>
                    <p>Add a layer, play the pads, and make it loop.</p>
                    <Button onClick={() => setSheet("add")}>Add first layer</Button>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="workspace-panel"
                role="tabpanel"
                id="studio-view-panel-layers"
                aria-labelledby="studio-view-tab-layers"
              >
                <div className="studio-layers-heading">
                  <div>
                    <span className="studio-eyebrow">Every pattern, together</span>
                    <h1>
                      Your layers{" "}
                      <small>
                        {project.layers.length}/{STUDIO_LIMITS.maxLayers}
                      </small>
                    </h1>
                  </div>
                </div>
                <div className="studio-timeline-description">
                  <span>
                    Song length <strong>{bars(duration)} bars</strong>
                  </span>
                  <span>
                    {seconds(duration)} / {STUDIO_LIMITS.maxSeconds}s max
                  </span>
                </div>
                <p className="studio-help">
                  Each pattern repeats from its start offset. The ruler is one song window; patterns
                  keep their phase across its boundary.
                </p>
                <div className="studio-layer-scroll">
                  <div className="studio-ruler" aria-hidden>
                    <span>BAR</span>
                    <div>
                      {Array.from({ length: bars(duration) }, (_, i) => i)
                        .filter((i) => i % Math.ceil(bars(duration) / 8) === 0)
                        .map((i) => (
                          <span key={i} style={{ left: `${(i / bars(duration)) * 100}%` }}>
                            {i + 1}
                          </span>
                        ))}
                    </div>
                  </div>
                  {project.layers.map((l) => (
                    <section
                      key={l.id}
                      className={`studio-layer-row ${l.id === layer?.id ? "is-selected" : ""} ${l.muted ? "is-muted" : ""}`}
                      data-testid="layer-row"
                      aria-label={`${l.name} layer`}
                    >
                      <div className="studio-layer-info">
                        <button
                          type="button"
                          aria-pressed={l.id === layer?.id}
                          onClick={() => {
                            if (!busy) actions.selectLayer(l.id);
                          }}
                          disabled={busy}
                        >
                          <strong>{l.name}</strong>
                          <span>
                            {bars(l.patternLength)} bars · {l.hits.length}{" "}
                            {l.hits.length === 1 ? "hit" : "hits"}
                          </span>
                          <span>
                            Start: {seconds(l.offset)}
                            {l.muted ? " · muted" : ""}
                          </span>
                        </button>
                        <label className="studio-check">
                          <input
                            aria-label={`Mute ${l.name}`}
                            type="checkbox"
                            checked={l.muted}
                            disabled={busy}
                            onChange={(e) => actions.updateLayer(l.id, { muted: e.target.checked })}
                          />
                          Mute
                        </label>
                      </div>
                      <Pattern
                        layer={l}
                        duration={duration}
                        position={transport.absolutePosition}
                        expanded
                        onSelect={() => {
                          if (!busy) actions.selectLayer(l.id);
                        }}
                      />
                    </section>
                  ))}
                  <Button
                    variant="outline"
                    className="studio-add-row"
                    disabled={busy}
                    onClick={() => setSheet("add")}
                  >
                    <Plus /> Add a layer
                  </Button>
                </div>
                {layerControls}
              </div>
            )}
          </div>
        </main>

        <footer className="studio-footer">
          <Button
            variant="ghost"
            size="icon"
            aria-label={focus ? "Exit recording focus" : "Recording focus"}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <Minimize2 /> : <Maximize2 />}
          </Button>
          {/* Monitoring gain is immediate and independent of the recorded layer/hit gains. */}
          <div className="studio-listening-volume" role="group" aria-label="Listening volume">
            <div className="studio-listening-slider">
              {project.settings.masterVolume === 0 ? (
                <VolumeX aria-hidden />
              ) : (
                <Volume2 aria-hidden />
              )}
              <Slider
                className="w-24 sm:w-32"
                aria-label="Listening volume"
                min={0}
                max={100}
                step={1}
                value={[Math.round(project.settings.masterVolume * 100)]}
                onValueChange={([value]) =>
                  actions.updateSettings({ masterVolume: (value ?? 0) / 100 })
                }
              />
            </div>
          </div>
        </footer>
      </div>

      <Dialog
        open={sheet !== null}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <DialogContent
          className="studio-sheet"
          title={
            sheet === "timing"
              ? "Timing & listening"
              : sheet === "add"
                ? "Add a layer"
                : sheet === "hits"
                  ? "Edit hits"
                  : sheet === "pads"
                    ? "Pad settings"
                    : sheet === "project"
                      ? "Studio project"
                      : "Layer settings"
          }
          description={
            sheet === "hits"
              ? "Edit the original pattern. Every repetition follows. Stop playback to change hits."
              : undefined
          }
        >
          {sheet === "timing" && (
            <div className="studio-form">
              <label className="studio-field">
                Tempo{" "}
                <div>
                  <input
                    aria-label="Tempo"
                    type="number"
                    min={STUDIO_LIMITS.minBpm}
                    max={STUDIO_LIMITS.maxBpm}
                    key={project.bpm}
                    defaultValue={project.bpm}
                    disabled={busy || totalHits > 0}
                    onBlur={(e) => {
                      const value = Number(e.target.value);
                      const bpm =
                        e.target.value && Number.isFinite(value)
                          ? Math.min(STUDIO_LIMITS.maxBpm, Math.max(STUDIO_LIMITS.minBpm, value))
                          : project.bpm;
                      e.target.value = String(bpm);
                      actions.setTempo(bpm);
                    }}
                  />
                  <span>BPM · 4/4</span>
                </div>
              </label>
              {totalHits > 0 && (
                <p className="studio-help">
                  Tempo is locked once hits are recorded. Start a new project to use another tempo.
                </p>
              )}
              <label className="studio-field">
                Count-in{" "}
                <select
                  aria-label="Count-in"
                  value={project.settings.countInBars}
                  disabled={busy}
                  onChange={(e) =>
                    actions.updateSettings({ countInBars: Number(e.target.value) as 0 | 1 | 2 })
                  }
                >
                  <option value="0">Off</option>
                  <option value="1">1 bar</option>
                  <option value="2">2 bars</option>
                </select>
              </label>
              <p className="studio-help">
                Recording begins on the next bar after the count-in. Pads audition while waiting;
                those hits are never captured. Up to {Math.floor(STUDIO_LIMITS.maxSeconds / bar)}{" "}
                whole bars at this tempo.
              </p>
              <label className="studio-check">
                <input
                  type="checkbox"
                  checked={project.settings.metronome}
                  disabled={busy}
                  onChange={(e) => actions.updateSettings({ metronome: e.target.checked })}
                />
                Metronome during playback and recording
              </label>
              <Volume
                label="Metronome volume"
                value={project.settings.metronomeVolume}
                onChange={(metronomeVolume) => actions.updateSettings({ metronomeVolume })}
              />
              <Volume
                label="Master listening volume"
                value={project.settings.masterVolume}
                onChange={(masterVolume) => actions.updateSettings({ masterVolume })}
              />
              <p className="studio-help">
                Master changes what you hear. WAV exports use layer and hit volumes; the click and
                listening volume are excluded.
              </p>
            </div>
          )}
          {sheet === "add" && (
            <div className="studio-form">
              <label className="studio-field">
                Layer source
                <select
                  aria-label="Layer source"
                  value={layerSource}
                  onChange={(e) => setLayerSource(e.target.value as "profiles" | "presets")}
                >
                  <option value="profiles">Saved soundboards</option>
                  <option value="presets">Sound presets</option>
                </select>
              </label>
              {layerSource === "profiles" ? (
                <label className="studio-field">
                  Saved soundboard
                  <select
                    aria-label="Saved soundboard"
                    value={sourceProfile?.id ?? ""}
                    onChange={(e) => setSourceProfileId(e.target.value)}
                  >
                    {board.profiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="studio-field">
                  Soundboard preset
                  <select
                    aria-label="Soundboard preset"
                    value={newPreset}
                    onChange={(e) => setNewPreset(e.target.value)}
                  >
                    {PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="studio-help">
                {layerSource === "profiles"
                  ? "Copies your saved pad sounds, colors, layout and volumes into a new layer. Later soundboard edits leave this copy and existing takes unchanged."
                  : "A new layer has its own pads and repeating pattern. Existing sounds stay unchanged."}
              </p>
              <Button
                disabled={busy || project.layers.length >= STUDIO_LIMITS.maxLayers}
                onClick={() => {
                  if (layerSource === "profiles" && sourceProfile)
                    actions.addProfileLayer(sourceProfile);
                  else actions.addLayer(newPreset);
                  setView("pads");
                  setSheet(null);
                }}
              >
                Create layer
              </Button>
              {project.layers.length >= STUDIO_LIMITS.maxLayers && (
                <p role="status">
                  This project has reached its {STUDIO_LIMITS.maxLayers}-layer limit.
                </p>
              )}
            </div>
          )}
          {sheet === "layer" && layer && (
            <div className="studio-form">
              <label className="studio-field">
                Layer name
                <input
                  aria-label="Layer name"
                  key={`${layer.id}-${layer.name}`}
                  defaultValue={layer.name}
                  maxLength={40}
                  disabled={busy}
                  onBlur={(e) => actions.updateLayer(layer.id, { name: e.target.value })}
                />
              </label>
              <label className="studio-field">
                Pad preset
                <select
                  aria-label="Pad preset"
                  value={layer.presetId}
                  disabled={busy}
                  onChange={(e) => actions.updateLayer(layer.id, { presetId: e.target.value })}
                >
                  {PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="studio-help">
                Preset changes affect the pads for your next hits. Recorded sounds stay unchanged.
              </p>
              {layerControls}
              <Button variant="outline" disabled={busy} onClick={() => setSheet("pads")}>
                Pad settings
              </Button>
              <Button
                variant="outline"
                disabled={!canMutate}
                onClick={() => {
                  setSheet(null);
                  record("add");
                }}
              >
                Add hits
              </Button>
              <Button
                variant="outline"
                disabled={!canMutate}
                onClick={() =>
                  confirm(
                    "Replace this take?",
                    "The existing pattern is kept until you finish the new take. Undo last take restores it after recording.",
                    "Replace take",
                    () => record("replace"),
                  )
                }
              >
                Replace take
              </Button>
              <Button
                variant="ghost"
                disabled={!canMutate || !layer.hits.length}
                onClick={() =>
                  confirm(
                    "Clear this layer?",
                    "Remove its hits and keep its name, pads, volume and pattern length. Undo restores the hits in this session.",
                    "Clear layer",
                    () => actions.clearLayer(layer.id),
                  )
                }
              >
                Clear layer
              </Button>
              <Button
                variant="danger"
                disabled={!canMutate}
                onClick={() =>
                  confirm(
                    "Delete this layer?",
                    "Remove this layer and its pattern. Undo restores it in this session.",
                    "Delete layer",
                    () => actions.deleteLayer(layer.id),
                  )
                }
              >
                Delete layer
              </Button>
            </div>
          )}
          {sheet === "pads" && layer && (
            <div className="studio-form">
              <p className="studio-help">
                Set each pad’s keyboard shortcut, future-hit volume and color. Previously recorded
                hits keep their sounds, timing, volumes and colors.
              </p>
              {layer.pads.map((pad, index) => (
                <div key={pad.id}>
                  <Volume
                    label={`${pad.label} default volume`}
                    maximum={2}
                    value={pad.volume}
                    disabled={busy}
                    onChange={(volume) => actions.updatePad(layer.id, pad.id, { volume })}
                  />
                  <label className="studio-field">
                    {pad.label} keyboard shortcut
                    <select
                      aria-label={`${pad.label} keyboard shortcut`}
                      value={hotkeys[index] ?? ""}
                      disabled={busy}
                      onChange={(e) =>
                        actions.updatePad(layer.id, pad.id, { hotkey: e.target.value || null })
                      }
                    >
                      <option value="">No shortcut</option>
                      {PAD_HOTKEY_OPTIONS.map((key) => (
                        <option
                          key={key}
                          value={key}
                          disabled={hotkeys.some(
                            (assigned, padIndex) => padIndex !== index && assigned === key,
                          )}
                        >
                          {key.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="studio-field">
                    {pad.label} pad color
                    <select
                      aria-label={`${pad.label} pad color`}
                      value={pad.color}
                      disabled={busy}
                      onChange={(e) =>
                        actions.updatePad(layer.id, pad.id, {
                          color: e.target.value as typeof pad.color,
                        })
                      }
                    >
                      {PAD_COLORS.map((color) => (
                        <option key={color} value={color}>
                          {color}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
            </div>
          )}
          {sheet === "hits" && layer && (
            <div className="studio-form">
              <Volume
                label="Layer volume"
                value={layer.volume}
                disabled={busy}
                onChange={(volume) => actions.updateLayer(layer.id, { volume })}
              />
              {!canMutate && (
                <p className="studio-help">
                  Stop playback before editing. Audition and selection are always safe.
                </p>
              )}
              <div className="studio-hit-list" aria-label="Recorded hits">
                {layer.hits.map((hit, index) => (
                  <button
                    key={hit.id}
                    type="button"
                    data-testid="hit-row"
                    aria-pressed={chosenHit?.id === hit.id}
                    onClick={() => setHitId(hit.id)}
                  >
                    <span data-color={hit.color} className="studio-hit-dot" />
                    <strong>{hit.label}</strong>
                    <span>
                      #{index + 1} · {hit.time.toFixed(3)}s · {Math.round(hit.volume * 100)}%
                    </span>
                  </button>
                ))}
              </div>
              {!layer.hits.length && (
                <p className="studio-help">No hits yet. Return to pads and record a take.</p>
              )}
              {chosenHit && (
                <div className="studio-form studio-hit-inspector">
                  <strong>{chosenHit.label} · selected hit</strong>
                  <Volume
                    label="Individual hit volume"
                    maximum={2}
                    value={chosenHit.volume}
                    disabled={!canMutate}
                    onChange={(volume) => actions.updateHit(layer.id, chosenHit.id, { volume })}
                  />
                  <Button
                    variant="outline"
                    onClick={() => {
                      void engine.unlock();
                      // Audition bypasses catalog choke rules so matching voices in other layers
                      // keep playing. This preview intentionally uses the hit/layer level even muted.
                      engine.play(chosenHit.soundId, {
                        gain: chosenHit.volume * layer.volume,
                        polyphonic: true,
                      });
                    }}
                  >
                    Audition hit
                  </Button>
                  <Button
                    variant="danger"
                    disabled={!canMutate}
                    onClick={() => {
                      actions.deleteHit(layer.id, chosenHit.id);
                      setHitId(null);
                    }}
                  >
                    Delete hit
                  </Button>
                  <details>
                    <summary>Timing correction</summary>
                    <p className="studio-help">
                      Only this hit moves. Timing stays unsnapped; valid range is 0 to{" "}
                      {(layer.patternLength - 0.001).toFixed(3)} seconds.
                    </p>
                    <label className="studio-field">
                      Hit time in seconds
                      <input
                        key={`${chosenHit.id}-${chosenHit.time}`}
                        aria-label="Hit time in seconds"
                        type="number"
                        min="0"
                        max={layer.patternLength - 0.001}
                        step="0.001"
                        defaultValue={chosenHit.time.toFixed(3)}
                        disabled={!canMutate}
                        onBlur={(e) => {
                          const time = Number(e.target.value);
                          if (e.target.value !== "" && Number.isFinite(time))
                            actions.updateHit(layer.id, chosenHit.id, {
                              time: Math.max(0, Math.min(layer.patternLength - 0.001, time)),
                            });
                        }}
                      />
                    </label>
                    <div className="studio-actions">
                      <Button
                        disabled={!canMutate || chosenHit.time <= 0}
                        onClick={() =>
                          actions.updateHit(layer.id, chosenHit.id, {
                            time: Math.max(0, chosenHit.time - 0.01),
                          })
                        }
                      >
                        Earlier 10 ms
                      </Button>
                      <Button
                        disabled={!canMutate || chosenHit.time >= layer.patternLength - 0.001}
                        onClick={() =>
                          actions.updateHit(layer.id, chosenHit.id, {
                            time: Math.min(layer.patternLength - 0.001, chosenHit.time + 0.01),
                          })
                        }
                      >
                        Later 10 ms
                      </Button>
                    </div>
                  </details>
                </div>
              )}
              <Button
                variant="outline"
                disabled={!studio.undoLabel || !canMutate}
                onClick={actions.undo}
              >
                <Undo2 /> Undo {studio.undoLabel ?? "edit"}
              </Button>
            </div>
          )}
          {sheet === "project" && (
            <div className="studio-form">
              <p className="studio-help">
                Your editable project is recovered automatically from this browser. No account or
                cloud storage. Undo history lasts for this session.
              </p>
              <Button variant="outline" disabled={!studio.undoLabel || busy} onClick={actions.undo}>
                <Undo2 /> Undo {studio.undoLabel ?? "edit"}
              </Button>
              <Button
                variant="outline"
                disabled={!studio.canUndoTake || busy}
                onClick={actions.undoLastTake}
              >
                Undo last take
              </Button>
              <Button
                disabled={busy || !totalHits || studio.exportStatus.state === "rendering"}
                onClick={() => void download()}
              >
                <Download />
                {studio.exportStatus.state === "rendering" ? "Rendering WAV…" : "Download WAV"}
              </Button>
              <p className="studio-help">
                One song window plus natural sound tails. Different pattern lengths and offsets may
                make the WAV unsuitable for seamless looping. Export excludes the metronome.
              </p>
              <p role="status">
                {studio.exportStatus.state === "success"
                  ? "WAV ready · download started"
                  : studio.exportStatus.state === "error"
                    ? `WAV export failed. ${studio.exportStatus.error ?? "Try again."}`
                    : ""}
              </p>
              {studio.exportStatus.state === "rendering" && (
                <progress
                  aria-label="WAV export progress"
                  value={studio.exportStatus.progress}
                  max={1}
                  className="w-full"
                />
              )}
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  confirm(
                    "Start a new project?",
                    "This replaces the local Studio draft and clears its undo history. Download your WAV first if you want to keep the mix.",
                    "New project",
                    actions.newProject,
                  )
                }
              >
                New project
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
        title={confirmation?.title ?? "Confirm"}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.label ?? "Confirm"}
        destructive
        onConfirm={() => confirmation?.run()}
      />
    </div>
  );
}
