import type { AudioEngine } from "@/lib/audio/audio-engine";
import { getSound } from "@/data/sounds/catalog";
import type { Profile } from "@/types";
import { renderStudioWav } from "@/lib/audio/studio-export";
import { normalizeHotkey, withPadHotkeys } from "@/lib/utils/pad-hotkeys";
import {
  STUDIO_LIMITS,
  barSeconds,
  beatSeconds,
  createLayer,
  createLayerFromProfile,
  createProject,
  layerPosition,
  maxPatternSeconds,
  modulo,
  nextBar,
  occurrences,
  snapshotHit,
  songLength,
  type StudioHit,
  type StudioLayer,
  type StudioPad,
  type StudioProject,
  type StudioSettings,
} from "./model";
import { persistProject, recoverProject } from "./storage";

/**
 * The presentation states of the shared transport and its optional pending take.
 */
export type TransportStatus = "stopped" | "playing" | "count-in" | "recording" | "finishing";
/**
 * A presentation snapshot derived from the audio clock; it is not an audio scheduling clock.
 */
export interface StudioTransport {
  status: TransportStatus;
  /** Seconds within the displayed song window; wrapping does not reset layer phases. */
  position: number;
  /** Monotonic seconds from the transport origin during continuous playback. */
  absolutePosition: number;
  /** Seconds since the armed capture start, or zero before capture and outside a take. */
  recordElapsed: number;
  /** Seconds remaining until capture begins, never negative. */
  countdown: number;
  /** Uncommitted source events; excluded from persisted drafts until completion. */
  takeHits: StudioHit[];
}
/**
 * Committed project state plus transient UI, recovery, undo and export status.
 *
 * @remarks
 * Pending capture remains in transport.takeHits until completion. Session history and
 * transient status are never serialized as an editable project.
 */
export interface StudioSnapshot {
  project: StudioProject;
  selectedLayerId: string | null;
  transport: StudioTransport;
  /** Whether initial local recovery has been attempted, including failure. */
  hydrated: boolean;
  /** Whether async audio readiness is pending; Stop or Cancel invalidates that work. */
  preparing: boolean;
  recoveryStatus: "empty" | "recovered" | "error";
  storageError: string | null;
  error: string | null;
  /** Latest bounded session-history action, or null when ordinary Undo is unavailable. */
  undoLabel: string | null;
  /** Whether the latest completed take still has its dedicated session-only safeguard. */
  canUndoTake: boolean;
  exportStatus: {
    state: "idle" | "rendering" | "success" | "error";
    /** Coarse export completion fraction from zero to one, not elapsed render time. */
    progress: number;
    error?: string;
  };
}
interface Take {
  layerId: string;
  mode: "add" | "replace";
  start: number;
  end: number;
  finishRequested: boolean;
  hits: StudioHit[];
  before: StudioLayer;
}
interface History {
  project: StudioProject;
  label: string;
}
const emptyTransport = (): StudioTransport => ({
  status: "stopped",
  position: 0,
  absolutePosition: 0,
  recordElapsed: 0,
  countdown: 0,
  takeHits: [],
});
const clampVolume = (n: number, maximum = 1) =>
  Number.isFinite(n) ? Math.max(0, Math.min(maximum, n)) : 0;

/**
 * Coordinate editable drafts, independent layer phases and audio-clock recording.
 *
 * @remarks
 * AudioContext time drives capture and scheduling; subscriber updates only present it.
 * Committed edits autosave while pending takes and undo history remain session-local.
 * The controller must be disposed when its workspace leaves the screen.
 */
export class StudioController {
  private state: StudioSnapshot;
  private listeners = new Set<() => void>();
  /**
   * AudioContext time corresponding to transport zero; never reset at song-ruler wraps.
   */
  private origin = 0;
  /**
   * Exclusive end, in transport seconds, of the interval already sent to Web Audio.
   */
  private cursor = 0;
  private take: Take | null = null;
  private history: History[] = [];
  /**
   * Layer-specific pre-take snapshot; does not imply persistent or unlimited take history.
   */
  private lastTake: { layerId: string; before: StudioLayer } | null = null;
  private storage: Storage | null = null;
  /**
   * Blocks ordinary autosave from replacing invalid or unsupported stored evidence.
   */
  private preserveRecovery = false;
  /**
   * Invalidates late async preparation after Stop, Cancel, reset or disposal.
   */
  private generation = 0;
  private preparing = false;
  private groupIds = new Set<string>();
  /**
   * Construct an idle controller without reading storage or starting audio.
   * @param engine - The shared lazy audio engine used for scheduling and monitoring.
   */
  constructor(private engine: AudioEngine) {
    const project = createProject();
    this.state = {
      project,
      selectedLayerId: project.layers[0]!.id,
      transport: emptyTransport(),
      hydrated: false,
      preparing: false,
      recoveryStatus: "empty",
      storageError: null,
      error: null,
      undoLabel: null,
      canUndoTake: false,
      exportStatus: { state: "idle", progress: 0 },
    };
  }
  /**
   * Return the current stable snapshot for external-store subscriptions.
   */
  getSnapshot = () => this.state;
  /**
   * Subscribe to snapshot replacement; callbacks do not drive musical timing.
   * @param listener - The notification callback.
   * @returns A function that removes this subscription.
   */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(patch: Partial<StudioSnapshot>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  /**
   * Recover a valid draft once and synchronize monitoring gain and layer buses.
   *
   * @remarks
   * Invalid drafts are preserved until an explicit new-project action. Calling again
   * after effect cleanup reactivates buses without rereading or replacing the project.
   * @param storage - Optional browser-compatible storage, primarily for deterministic tests.
   */
  hydrate(storage?: Storage) {
    if (this.state.hydrated) {
      this.engine.setMasterVolume(this.state.project.settings.masterVolume);
      this.syncLayerMix(this.state.project);
      return;
    }
    try {
      this.storage = storage ?? window.localStorage;
    } catch {
      this.publish({
        hydrated: true,
        recoveryStatus: "error",
        storageError:
          "Local storage is unavailable. Changes cannot be recovered after closing this page.",
      });
      this.preserveRecovery = true;
      this.engine.setMasterVolume(this.state.project.settings.masterVolume);
      this.syncLayerMix(this.state.project);
      return;
    }
    const result = recoverProject(this.storage);
    this.preserveRecovery = result.status === "error";
    if (result.status === "recovered")
      this.publish({
        project: result.project,
        selectedLayerId: result.project.layers[0]?.id ?? null,
        hydrated: true,
        recoveryStatus: result.status,
      });
    else
      this.publish({
        hydrated: true,
        recoveryStatus: result.status,
        storageError: result.status === "error" ? result.message : null,
      });
    this.engine.setMasterVolume(this.state.project.settings.masterVolume);
    this.syncLayerMix(this.state.project);
  }
  private syncLayerMix(project: StudioProject) {
    const nextIds = new Set(project.layers.map((layer) => layer.id));
    for (const id of this.groupIds) if (!nextIds.has(id)) this.engine.removeGroup(id);
    for (const layer of project.layers)
      this.engine.setGroupVolume(layer.id, layer.muted ? 0 : layer.volume);
    this.groupIds = nextIds;
  }
  /**
   * Stop pending work and release all layer buses owned by this workspace.
   *
   * @remarks
   * Idempotent cleanup is safe during React effect replay; hydrate reactivates the mix.
   */
  dispose = () => {
    this.stop();
    for (const id of this.groupIds) this.engine.removeGroup(id);
    this.groupIds.clear();
  };
  private save() {
    if (this.storage && !this.preserveRecovery)
      this.publish({ storageError: persistProject(this.storage, this.state.project) });
  }
  private commit(project: StudioProject, label: string, remember = true) {
    if (remember) {
      this.history.push({ project: this.state.project, label });
      if (this.history.length > STUDIO_LIMITS.historySize) this.history.shift();
    }
    this.syncLayerMix(project);
    this.publish({ project, undoLabel: this.history.at(-1)?.label ?? null, error: null });
    this.save();
  }
  private editable() {
    if (this.take || this.preparing) {
      this.publish({ error: "Finish or cancel this take before editing." });
      return false;
    }
    return true;
  }
  private replaceLayer(layer: StudioLayer, label: string) {
    this.commit(
      {
        ...this.state.project,
        layers: this.state.project.layers.map((l) => (l.id === layer.id ? layer : l)),
      },
      label,
    );
  }
  private selected() {
    return this.state.project.layers.find((l) => l.id === this.state.selectedLayerId);
  }
  private absolute() {
    return Math.max(0, this.engine.currentTime - this.origin);
  }
  private async prepare(ids: string[]) {
    const generation = ++this.generation;
    this.preparing = true;
    this.publish({ preparing: true, error: null });
    try {
      await this.engine.unlock();
      if (!this.engine.isRunning)
        throw new Error("Audio is unavailable. Enable sound in this browser, then try again.");
      await this.engine.preload(ids, true);
      if (ids.some((id) => this.engine.status(id) !== "ready"))
        throw new Error("Some sounds could not load. Check your connection and try again.");
      return generation === this.generation;
    } catch (error) {
      if (generation === this.generation)
        this.publish({
          error: error instanceof Error ? error.message : "Could not prepare audio.",
        });
      return false;
    } finally {
      if (generation === this.generation) {
        this.preparing = false;
        this.publish({ preparing: false });
      }
    }
  }
  private soundIds() {
    return this.state.project.layers.flatMap((l) => [
      ...l.hits.map((h) => h.soundId),
      ...l.pads.flatMap((p) => (p.soundId ? [p.soundId] : [])),
    ]);
  }
  private resetPlayback() {
    this.engine.stopAll();
    this.cursor = this.absolute();
  }
  /**
   * Select an existing layer without changing events, timing or recording state.
   * @param id - Existing layer identity; selection is blocked during preparation or capture.
   */
  selectLayer = (id: string) => {
    if (this.take || this.preparing) return;
    if (this.state.project.layers.some((l) => l.id === id)) this.publish({ selectedLayerId: id });
  };
  /**
   * Append a preset snapshot within the configured layer cap and select it.
   * @param presetId - The shipped preset to copy.
   * @param name - An optional explicit name for the new layer.
   */
  addLayer = (presetId: string, name?: string) => {
    if (!this.editable()) return;
    if (this.state.project.layers.length >= STUDIO_LIMITS.maxLayers) {
      this.publish({ error: `This project supports up to ${STUDIO_LIMITS.maxLayers} layers.` });
      return;
    }
    const layer = createLayer(presetId, name, this.state.project.settings.padVolume);
    layer.patternLength = barSeconds(this.state.project.bpm);
    this.commit(
      { ...this.state.project, layers: [...this.state.project.layers, layer] },
      "Add layer",
    );
    this.publish({ selectedLayerId: layer.id });
  };
  /**
   * Explicitly adds a saved soundboard snapshot as a new layer, preserving every existing take.
   * @param profile - A validated saved profile copied independently of future soundboard edits.
   */
  addProfileLayer = (profile: Profile) => {
    if (!this.editable()) return;
    // Soundboards can display obsolete/missing sounds; Studio recovery requires known sounds.
    // Reject before committing so an unavailable source can never poison an existing draft.
    if (profile.pads.some((pad) => pad.soundId && !getSound(pad.soundId))) {
      this.publish({
        error:
          "This soundboard has unavailable sounds. Fix them in Soundboard before adding it to Studio.",
      });
      return;
    }
    if (this.state.project.layers.length >= STUDIO_LIMITS.maxLayers) {
      this.publish({ error: `This project supports up to ${STUDIO_LIMITS.maxLayers} layers.` });
      return;
    }
    const layer = createLayerFromProfile(profile);
    layer.patternLength = barSeconds(this.state.project.bpm);
    this.commit(
      { ...this.state.project, layers: [...this.state.project.layers, layer] },
      "Add soundboard layer",
    );
    this.publish({ selectedLayerId: layer.id });
  };
  /**
   * Update future pads or the selected layer mixer without interrupting other audio.
   *
   * @remarks
   * Volume and mute update only the layer gain bus, including queued and sounding voices.
   * Preset changes replace future pads while recorded sound snapshots remain intact.
   * @param id - Existing layer identity.
   * @param patch - Supported name, preset or mixer changes.
   */
  updateLayer = (
    id: string,
    patch: Partial<Pick<StudioLayer, "name" | "volume" | "muted" | "presetId">>,
  ) => {
    if (!this.editable()) return;
    const layer = this.state.project.layers.find((l) => l.id === id);
    if (!layer) return;
    const updated = {
      ...layer,
      ...patch,
      name: (patch.name?.trim() || layer.name).slice(0, 100),
      volume: clampVolume(patch.volume ?? layer.volume),
    };
    if (patch.presetId && patch.presetId !== layer.presetId) {
      updated.pads = createLayer(
        patch.presetId,
        undefined,
        this.state.project.settings.padVolume,
      ).pads;
      updated.columns = undefined;
      updated.sourceProfileName = undefined;
    }
    this.replaceLayer(updated, "Change layer");
  };
  /**
   * Change a future pad default without altering previously recorded events.
   * @param layerId - Layer containing the pad.
   * @param padId - Stable pad identity.
   * @param patch - Gain, color or a unique single-key binding. Gain is clamped to zero through two.
   */
  updatePad = (
    layerId: string,
    padId: string,
    patch: Partial<Pick<StudioPad, "volume" | "color" | "hotkey">>,
  ) => {
    if (!this.editable()) return;
    const layer = this.state.project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const pads = withPadHotkeys(layer.pads);
    if (!pads.some((pad) => pad.id === padId)) return;
    if (Object.prototype.hasOwnProperty.call(patch, "hotkey")) {
      const key = normalizeHotkey(patch.hotkey);
      if (patch.hotkey !== null && key === null) return;
      if (key && pads.some((pad) => pad.id !== padId && pad.hotkey === key)) {
        this.publish({
          error: "That keyboard shortcut is already assigned to another pad in this layer.",
        });
        return;
      }
      patch = { ...patch, hotkey: key };
    }
    this.replaceLayer(
      {
        ...layer,
        pads: pads.map((p) =>
          p.id === padId ? { ...p, ...patch, volume: clampVolume(patch.volume ?? p.volume, 2) } : p,
        ),
      },
      "Change pad default",
    );
  };
  /**
   * Remove a layer and make the project edit recoverable through session Undo.
   *
   * @remarks
   * The caller supplies destructive-action confirmation. Pending takes block deletion.
   * @param id - Existing layer identity.
   */
  deleteLayer = (id: string) => {
    if (!this.editable()) return;
    this.resetPlayback();
    const layers = this.state.project.layers.filter((l) => l.id !== id);
    this.commit({ ...this.state.project, layers }, "Delete layer");
    if (this.state.selectedLayerId === id) this.publish({ selectedLayerId: layers[0]?.id ?? null });
  };
  /**
   * Remove source hits while preserving the layer name, pads, length, offset and mixer.
   *
   * @remarks
   * The caller supplies confirmation; session Undo can restore the cleared events.
   * @param id - Existing layer identity.
   */
  clearLayer = (id: string) => {
    if (!this.editable()) return;
    const layer = this.state.project.layers.find((l) => l.id === id);
    if (!layer) return;
    this.resetPlayback();
    this.replaceLayer({ ...layer, hits: [] }, "Clear layer");
  };
  /**
   * Explicitly replace the local draft and clear both session undo histories.
   *
   * @remarks
   * The caller must confirm this destructive action, including replacement of an
   * unsupported recovery draft. Pending audio work is invalidated before reset.
   */
  newProject = () => {
    this.stop();
    const project = createProject();
    this.history = [];
    this.lastTake = null;
    this.preserveRecovery = false;
    this.engine.setMasterVolume(project.settings.masterVolume);
    this.syncLayerMix(project);
    this.publish({
      project,
      selectedLayerId: project.layers[0]!.id,
      recoveryStatus: "empty",
      canUndoTake: false,
      undoLabel: null,
      error: null,
    });
    this.save();
  };
  /**
   * Replace an unsupported or unwanted local draft through the new-project reset path.
   *
   * @remarks
   * The caller must obtain explicit confirmation before invoking this action.
   */
  discardRecovery = () => this.newProject();
  /**
   * Apply and persist monitoring or future-pad defaults without adding an undo entry.
   * @param patch - Project settings; pad defaults allow zero to two, monitoring gains zero to one.
   */
  updateSettings = (patch: Partial<StudioSettings>) => {
    const settings = { ...this.state.project.settings, ...patch };
    settings.masterVolume = clampVolume(settings.masterVolume);
    settings.padVolume = clampVolume(settings.padVolume, 2);
    settings.metronomeVolume = clampVolume(settings.metronomeVolume);
    this.engine.setMasterVolume(settings.masterVolume);
    this.commit({ ...this.state.project, settings }, "Change settings", false);
  };
  /**
   * Change shared tempo only while stopped and without recorded material.
   *
   * @remarks
   * An actual tempo change invalidates the dedicated take safeguard: its stored pattern
   * duration and hit timing belong to the previous tempo and must not re-enter recovery.
   * @param bpm - A supported tempo in beats per minute; invalid values are ignored.
   */
  setTempo = (bpm: number) => {
    if (!this.editable()) return;
    if (
      this.state.transport.status !== "stopped" ||
      this.state.project.layers.some((l) => l.hits.length)
    ) {
      this.publish({
        error: "Tempo is locked after recording. Start a new project to choose another tempo.",
      });
      return;
    }
    if (!Number.isFinite(bpm) || bpm < STUDIO_LIMITS.minBpm || bpm > STUDIO_LIMITS.maxBpm) return;
    if (bpm !== this.state.project.bpm) {
      this.lastTake = null;
      this.publish({ canUndoTake: false });
    }
    this.commit(
      {
        ...this.state.project,
        bpm,
        layers: this.state.project.layers.map((l) => ({
          ...l,
          patternLength: barSeconds(bpm),
          offset: 0,
        })),
      },
      "Change tempo",
    );
  };
  /**
   * Prepare all sounds and begin playback from global phase zero.
   *
   * @remarks
   * An async generation token prevents late audio preparation from restarting a
   * cancelled or replaced operation. Audio failures are exposed in the snapshot.
   */
  play = async () => {
    if (this.state.transport.status !== "stopped" || this.preparing) return;
    if (!(await this.prepare(this.soundIds()))) return;
    this.origin = this.engine.currentTime + 0.04;
    this.cursor = 0;
    this.publish({ transport: { ...emptyTransport(), status: "playing" }, error: null });
    this.tick();
  };
  /**
   * Prepare an explicitly armed take while leaving committed events untouched.
   *
   * @remarks
   * Stopped capture waits exactly the configured count-in; running capture then starts
   * on the next global bar. Add maps hits into an existing pattern phase and length;
   * Replace captures a new whole-bar pattern with its actual start offset.
   * @param mode - Add preserves source events; Replace swaps them only after completion.
   */
  record = async (mode: "add" | "replace" = "add") => {
    if (this.take || this.preparing) return;
    const layer = this.selected();
    if (!layer) {
      this.publish({ error: "Add a layer before recording." });
      return;
    }
    const wasStopped = this.state.transport.status === "stopped";
    if (!(await this.prepare(this.soundIds()))) return;
    if (wasStopped) {
      this.origin = this.engine.currentTime + 0.04;
      this.cursor = 0;
    }
    const now = wasStopped ? 0 : this.absolute();
    const count = this.state.project.settings.countInBars * barSeconds(this.state.project.bpm);
    const start = wasStopped ? count : nextBar(now + count, this.state.project.bpm);
    const maxLength =
      mode === "add" && layer.hits.length
        ? layer.patternLength
        : maxPatternSeconds(this.state.project.bpm);
    this.take = {
      layerId: layer.id,
      mode,
      start,
      end: start + maxLength,
      finishRequested: false,
      hits: [],
      before: layer,
    };
    this.publish({
      preparing: false,
      transport: {
        ...emptyTransport(),
        status: start > now ? "count-in" : "recording",
        absolutePosition: now,
        position: modulo(now, songLength(this.state.project)),
        countdown: Math.max(0, start - now),
      },
      error: null,
    });
    this.tick();
  };
  /**
   * Request completion at the next bar and continue playback after committing the take.
   *
   * @remarks
   * Capture excludes the ending boundary. Newly shortened endings backfill the existing
   * lookahead interval so the first repeated downbeat is neither skipped nor duplicated.
   */
  finish = () => {
    if (!this.take || this.take.finishRequested) return;
    const now = this.absolute();
    if (now >= this.take.end) {
      this.completeTake();
      return;
    }
    if (now < this.take.start) return;
    this.take.end = Math.min(this.take.end, nextBar(now, this.state.project.bpm));
    this.take.finishRequested = true;
    // A previous lookahead may already extend beyond this newly requested boundary.
    // Backfill only the new take's repetitions; old Add hits were scheduled already.
    if (this.cursor > this.take.end)
      this.scheduleFinishedPattern(this.take, this.take.end, this.cursor);
    this.publish({ transport: { ...this.state.transport, status: "finishing" } });
  };
  /**
   * Discard pending capture while preserving the previous committed layer.
   *
   * @remarks
   * Preparation-only cancellation preserves the prior stopped or playing transport.
   * Cancelling an armed take resumes normal playback with the original layer intact.
   */
  cancelTake = () => {
    if (!this.take && !this.preparing) return;
    const preparationOnly = this.preparing && !this.take;
    this.generation++;
    this.preparing = false;
    if (preparationOnly) {
      // Preparation has not changed the transport origin or suppressed any layer.
      // Preserve stopped/playing state and already queued playback exactly as it is.
      this.publish({
        preparing: false,
        error: "Audio preparation cancelled. The previous layer is unchanged.",
      });
      return;
    }
    this.take = null;
    this.resetPlayback();
    this.publish({
      preparing: false,
      transport: {
        ...this.state.transport,
        status: "playing",
        recordElapsed: 0,
        countdown: 0,
        takeHits: [],
      },
      error: "Take cancelled. The previous layer is unchanged.",
    });
  };
  /**
   * Immediately stop sounding and queued audio and discard any pending take.
   *
   * @remarks
   * Invalidates async preparation and resets the visible transport to zero; committed
   * project material and session history remain available.
   */
  stop = () => {
    this.generation++;
    this.preparing = false;
    this.take = null;
    this.engine.stopAll();
    this.cursor = 0;
    this.publish({ transport: emptyTransport(), preparing: false });
  };
  /**
   * Stop on navigation or backgrounding and report discarded unfinished capture.
   */
  interrupt = () => {
    const recording = !!this.take;
    this.stop();
    if (recording)
      this.publish({
        error:
          "Recording interrupted. The unfinished take was discarded; your previous layers are preserved.",
      });
  };
  /**
   * Audition a pad and capture a hit only inside the explicit armed recording interval.
   *
   * @remarks
   * Audition during count-in creates no events. A due ending boundary is processed before
   * this tap, so a tap exactly at the boundary cannot enter the completed pattern.
   * @param pad - The current armed layer pad, including its future-hit gain snapshot.
   */
  trigger = (pad: StudioPad) => {
    if (!pad.soundId) return;
    const now = this.absolute();
    // Advance a due boundary before deciding whether this tap belongs to a take.
    if (this.take && now >= this.take.end) this.completeTake();
    const layer = this.selected();
    if (layer) this.engine.setGroupVolume(layer.id, layer.muted ? 0 : layer.volume);
    this.engine.play(pad.soundId, { gain: pad.volume, groupId: layer?.id, polyphonic: true });
    const take = this.take;
    if (!take || now < take.start || now >= take.end) return;
    const total =
      this.state.project.layers.reduce((n, l) => n + l.hits.length, 0) + take.hits.length;
    if (total >= STUDIO_LIMITS.maxHits) {
      this.publish({
        error: "This project has reached its supported hit limit. Finish this take.",
      });
      return;
    }
    const time =
      take.mode === "add" && take.before.hits.length
        ? layerPosition(take.before, now)
        : now - take.start;
    const hit = snapshotHit(pad, time);
    if (hit) take.hits.push(hit);
    this.publish({ transport: { ...this.state.transport, takeHits: [...take.hits] } });
  };
  private finishedLayer(take: Take): StudioLayer {
    if (take.mode === "add" && take.before.hits.length)
      return { ...take.before, hits: [...take.before.hits, ...take.hits] };
    const length = Math.min(
      maxPatternSeconds(this.state.project.bpm),
      Math.max(barSeconds(this.state.project.bpm), take.end - take.start),
    );
    return {
      ...take.before,
      offset: modulo(take.start, length),
      patternLength: length,
      hits: take.hits.filter((h) => h.time < length),
    };
  }
  private scheduleFinishedPattern(take: Take, start: number, end: number) {
    const project = {
      ...this.state.project,
      layers: [{ ...this.finishedLayer(take), muted: false }],
    };
    for (const event of occurrences(project, start, end)) {
      if (take.mode === "add" && take.before.hits.some((h) => h.id === event.hit.id)) continue;
      this.engine.play(event.hit.soundId, {
        when: this.origin + event.time,
        gain: event.hit.volume,
        groupId: event.layer.id,
        polyphonic: true,
      });
    }
  }
  private completeTake() {
    const take = this.take;
    if (!take) return;
    this.lastTake = { layerId: take.layerId, before: take.before };
    this.take = null;
    this.replaceLayer(
      this.finishedLayer(take),
      take.mode === "replace" ? "Replace take" : "Record take",
    );
    this.publish({
      canUndoTake: true,
      transport: {
        ...this.state.transport,
        status: "playing",
        recordElapsed: 0,
        countdown: 0,
        takeHits: [],
      },
    });
  }
  /**
   * Advance recording state and schedule a short future interval on the audio clock.
   *
   * @remarks
   * The UI timer invokes this method but does not determine event timestamps. Starved
   * timers skip missed triggers rather than bursting late hits; pattern phases remain
   * monotonic when the display window wraps.
   */
  tick = () => {
    if (this.state.transport.status === "stopped") return;
    const now = this.absolute();
    if (this.take && now >= this.take.end) this.completeTake();
    const take = this.take;
    const status: TransportStatus = take
      ? now < take.start
        ? "count-in"
        : take.finishRequested
          ? "finishing"
          : "recording"
      : "playing";
    const horizon = Math.max(
      0,
      this.engine.currentTime - this.origin + STUDIO_LIMITS.scheduleAhead,
    );
    // On timer starvation, skip missed audio instead of bursting delayed hits.
    const from = Math.max(this.cursor, now - 0.01);
    if (horizon > from) {
      // Muted voices still route through their zero-gain layer bus, so unmuting also
      // affects already queued starts without resetting the global scheduling cursor.
      const project = {
        ...this.state.project,
        layers: this.state.project.layers.map((layer) => ({ ...layer, muted: false })),
      };
      const exclude =
        take && take.mode === "replace" && now >= take.start ? take.layerId : undefined;
      for (const event of occurrences(project, from, horizon, exclude)) {
        if (
          take &&
          take.mode === "replace" &&
          event.layer.id === take.layerId &&
          event.time >= take.start
        )
          continue;
        this.engine.play(event.hit.soundId, {
          when: this.origin + event.time,
          gain: event.hit.volume,
          groupId: event.layer.id,
          polyphonic: true,
        });
      }
      // Prepare the new pattern's first repetition on the audio clock before its commit boundary.
      if (take && horizon > take.end) {
        this.scheduleFinishedPattern(take, Math.max(from, take.end), horizon);
      }
      const beat = beatSeconds(this.state.project.bpm);
      const first = Math.ceil((from - 1e-9) / beat);
      for (let n = first; n * beat < horizon - 1e-9; n++) {
        const time = n * beat;
        const inCount = take && time < take.start;
        if (time >= 0 && (inCount || this.state.project.settings.metronome))
          this.engine.click(
            this.origin + time,
            n % STUDIO_LIMITS.beatsPerBar === 0,
            this.state.project.settings.metronomeVolume,
          );
      }
      this.cursor = horizon;
    }
    this.publish({
      transport: {
        status,
        position: modulo(now, songLength(this.state.project)),
        absolutePosition: now,
        recordElapsed: take ? Math.max(0, now - take.start) : 0,
        countdown: take ? Math.max(0, take.start - now) : 0,
        takeHits: take ? [...take.hits] : [],
      },
    });
  };
  /**
   * Correct one source hit by stable identity and record a session undo entry.
   *
   * @remarks
   * Stops playback before editing. Timing is rounded to milliseconds and clamped inside
   * the source pattern; no other layer or coincident event is changed.
   * @param layerId - Layer owning the source hit.
   * @param hitId - Stable event identity, independent of sound and time.
   * @param patch - Supported time in seconds or zero-to-two hit gain changes.
   */
  updateHit = (
    layerId: string,
    hitId: string,
    patch: Partial<Pick<StudioHit, "time" | "volume">>,
  ) => {
    if (!this.editable()) return;
    const layer = this.state.project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    this.stop();
    this.replaceLayer(
      {
        ...layer,
        hits: layer.hits.map((hit) =>
          hit.id === hitId
            ? {
                ...hit,
                time:
                  patch.time === undefined || !Number.isFinite(patch.time)
                    ? hit.time
                    : Math.max(
                        0,
                        Math.min(layer.patternLength - 0.001, Math.round(patch.time * 1000) / 1000),
                      ),
                volume: patch.volume === undefined ? hit.volume : clampVolume(patch.volume, 2),
              }
            : hit,
        ),
      },
      "Edit hit",
    );
  };
  /**
   * Delete one source event by identity, preserving coincident events and undo recovery.
   * @param layerId - Layer owning the source hit.
   * @param hitId - Stable event identity to remove.
   */
  deleteHit = (layerId: string, hitId: string) => {
    if (!this.editable()) return;
    const layer = this.state.project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    this.stop();
    this.replaceLayer({ ...layer, hits: layer.hits.filter((h) => h.id !== hitId) }, "Delete hit");
  };
  /**
   * Restore the previous project-edit snapshot while retaining current monitoring settings.
   *
   * @remarks
   * Stops transport and uses bounded session-only history; it never implies cross-session undo.
   * Restoring an earlier project invalidates the separate take snapshot, which may refer
   * to material removed by history traversal. A new completed take creates a new safeguard.
   */
  undo = () => {
    if (!this.editable()) return;
    const entry = this.history.pop();
    if (!entry) return;
    this.stop();
    this.lastTake = null;
    this.syncLayerMix(entry.project);
    this.publish({
      canUndoTake: false,
      project: { ...entry.project, settings: this.state.project.settings },
      undoLabel: this.history.at(-1)?.label ?? null,
      selectedLayerId: entry.project.layers.some((l) => l.id === this.state.selectedLayerId)
        ? this.state.selectedLayerId
        : (entry.project.layers[0]?.id ?? null),
    });
    this.save();
  };
  /**
   * Restore the latest completed take layer events, length and offset once.
   *
   * @remarks
   * Other layers and current mixer or pad settings survive. Ordinary Undo or an actual
   * tempo change invalidates this session-only safeguard to prevent restoring stale material.
   */
  undoLastTake = () => {
    if (!this.editable() || !this.lastTake) return;
    const last = this.lastTake;
    this.stop();
    const layer = this.state.project.layers.find((l) => l.id === last.layerId);
    if (!layer) {
      this.publish({
        error: "This layer no longer exists. Use Undo to restore its project state.",
      });
      return;
    }
    this.replaceLayer(
      {
        ...layer,
        hits: last.before.hits,
        patternLength: last.before.patternLength,
        offset: last.before.offset,
      },
      "Undo last take",
    );
    this.lastTake = null;
    this.publish({ canUndoTake: false });
  };
  /**
   * Render committed material and publish export progress without changing listening settings.
   *
   * @remarks
   * Pending capture or preparation blocks rendering. The returned audio represents one
   * song display window plus natural tails, not an editable project or guaranteed seamless loop.
   * @returns A WAV Blob for the caller to download.
   * @throws An error when audio is missing, rendering is unavailable or a take is pending.
   */
  exportWav = async () => {
    if (this.take || this.preparing)
      throw new Error("Finish or cancel this take before downloading.");
    this.publish({ exportStatus: { state: "rendering", progress: 0 } });
    try {
      const blob = await renderStudioWav(this.state.project, this.engine, (progress) =>
        this.publish({ exportStatus: { state: "rendering", progress } }),
      );
      this.publish({ exportStatus: { state: "success", progress: 1 } });
      return blob;
    } catch (error) {
      const message = error instanceof Error ? error.message : "WAV rendering failed. Try again.";
      this.publish({ exportStatus: { state: "error", progress: 0, error: message } });
      throw error;
    }
  };
}
