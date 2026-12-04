import { z } from "zod";
import { DEFAULT_PRESET_ID, getPreset } from "@/data/presets";
import { getSound } from "@/data/sounds/catalog";
import { createId } from "@/lib/utils/ids";
import { ColumnsSchema, HotkeySchema } from "@/lib/storage/schema";
import { withPadHotkeys } from "@/lib/utils/pad-hotkeys";
import { PAD_COLORS, type Pad, type Profile, type GridColumns } from "@/types";

/**
 * Shared release limits and scheduler settings.
 *
 * @remarks
 * Layer count, stored hit count, pattern duration and audio voice capacity are separate
 * constraints. Recovery and recording use these values rather than truncating projects.
 */
export const STUDIO_LIMITS = {
  maxLayers: 30,
  maxSeconds: 60,
  maxHits: 20000,
  minBpm: 40,
  maxBpm: 240,
  beatsPerBar: 4,
  historySize: 40,
  scheduleAhead: 0.08,
  scheduleIntervalMs: 20,
} as const;
/**
 * A layer-owned pad whose required gain controls future auditions and recorded hits.
 *
 * @remarks
 * Pad and hit gains use the soundboard's zero-to-two range so saved profiles copy faithfully.
 */
export interface StudioPad extends Pad {
  /** Future-hit linear gain from zero to two; recorded hits retain their own snapshots. */
  volume: number;
}
/**
 * One immutable-sound trigger in a source pattern, identified independently of its timestamp.
 *
 * @remarks
 * Editing this event changes every repetition; coincident hits retain distinct identities.
 */
export interface StudioHit {
  /** Stable event identity, including when sound and time coincide with another hit. */
  id: string;
  /** Catalog sound captured at trigger time; independent of later preset changes. */
  soundId: string;
  /** Identity of the triggering pad at recording time. */
  padId: string;
  label: string;
  color: Pad["color"];
  /** Start time in source-pattern seconds, including zero and excluding pattern length. */
  time: number;
  /** Per-hit linear gain from zero to two, excluding catalog and layer gain. */
  volume: number;
}
/**
 * An independently repeating source pattern and its pad and mixer settings.
 *
 * @remarks
 * The transport phase is the positive remainder of absolute time minus offset divided
 * by pattern length. Wrapping the song ruler never resets this phase.
 */
export interface StudioLayer {
  /** Saved profile layout copied once; absent for older drafts and preset-only layers. */
  columns?: GridColumns;
  /** Display-only provenance; never a live link back to mutable soundboard data. */
  sourceProfileName?: string;
  id: string;
  name: string;
  presetId: string;
  /** Global phase offset in seconds, normalized into the source pattern duration. */
  offset: number;
  /** Positive duration in seconds; recorded patterns contain whole bars within the cap. */
  patternLength: number;
  /** Linear layer-bus gain from zero to one, independent of individual hit gain. */
  volume: number;
  muted: boolean;
  /** Editable future-pad configuration; modifying it does not rewrite recorded hits. */
  pads: StudioPad[];
  /** Source events; repeated timeline copies refer to these same identities. */
  hits: StudioHit[];
}
/**
 * Project monitoring and future-pad defaults; these settings do not enter undo history.
 */
export interface StudioSettings {
  /** Whole bars of lead-in; running capture then aligns to the next bar boundary. */
  countInBars: 0 | 1 | 2;
  /** Enable clicks after the count-in; enabled count-ins click regardless of this flag. */
  metronome: boolean;
  /** Click gain from zero to one; excluded from export. */
  metronomeVolume: number;
  /** Listening gain from zero to one; excluded from export. */
  masterVolume: number;
  /** Default gain for pads created by adding or changing a preset. */
  padVolume: number;
}
/**
 * The versioned editable local draft, separate from soundboard profiles and finished WAV audio.
 */
export interface StudioProject {
  /** Recovery schema version; unsupported versions must not overwrite the stored draft. */
  version: 1;
  id: string;
  name: string;
  /** Shared tempo in beats per minute; locked while material exists or transport runs. */
  bpm: number;
  layers: StudioLayer[];
  settings: StudioSettings;
}
/**
 * Convert tempo to the duration of one quarter-note beat in seconds.
 * @param bpm - A supported positive project tempo in beats per minute.
 */
export const beatSeconds = (bpm: number) => 60 / bpm;
/**
 * Return the duration in seconds of one bar in the fixed four-beat meter.
 * @param bpm - The project tempo in beats per minute.
 */
export const barSeconds = (bpm: number) => beatSeconds(bpm) * STUDIO_LIMITS.beatsPerBar;
/**
 * Return the largest whole-bar recording length that fits the configured duration cap.
 * @param bpm - The project tempo in beats per minute.
 */
export const maxBars = (bpm: number) =>
  Math.floor((STUDIO_LIMITS.maxSeconds + 1e-8) / barSeconds(bpm));
/**
 * Return the whole-bar recording cap in seconds for a project tempo.
 * @param bpm - The project tempo in beats per minute.
 */
export const maxPatternSeconds = (bpm: number) => maxBars(bpm) * barSeconds(bpm);
/**
 * Return a nonnegative phase even when the supplied time precedes the pattern offset.
 * @param time - A time or time difference in seconds.
 * @param length - A strictly positive pattern duration in seconds.
 */
export const modulo = (time: number, length: number) => ((time % length) + length) % length;
/**
 * Return the display and export window in seconds, using the longest nonempty pattern.
 *
 * @remarks
 * An empty project still displays one bar. This window is not a shared phase-reset boundary.
 * @param project - The project whose committed material determines the window.
 */
export const songLength = (project: StudioProject) =>
  Math.max(
    barSeconds(project.bpm),
    ...project.layers.filter((l) => l.hits.length).map((l) => l.patternLength),
  );
/**
 * Return the strictly next global bar boundary in transport seconds.
 *
 * @remarks
 * A request exactly on a downbeat waits another bar; the small tolerance stabilizes
 * floating-point division at boundaries.
 * @param time - Absolute transport time in seconds.
 * @param bpm - The project tempo in beats per minute.
 */
export const nextBar = (time: number, bpm: number) =>
  (Math.floor((time + 1e-8) / barSeconds(bpm)) + 1) * barSeconds(bpm);
/**
 * Map absolute transport time into a layer source pattern without resetting other phases.
 * @param layer - The source pattern and its normalized offset.
 * @param absolute - Monotonic transport time in seconds.
 */
export const layerPosition = (layer: StudioLayer, absolute: number) =>
  modulo(absolute - layer.offset, layer.patternLength);

/**
 * Copy a shipped preset into a new independently editable layer.
 *
 * @remarks
 * Unknown presets fall back to the default. The two-second empty placeholder is
 * replaced with tempo-aware bar length when the controller adds or records a layer.
 * @param presetId - The shipped preset to copy.
 * @param name - An optional layer name, otherwise the preset name.
 * @param padVolume - The zero-to-two gain assigned to each future pad hit.
 */
export function createLayer(
  presetId = DEFAULT_PRESET_ID,
  name?: string,
  padVolume = 0.8,
): StudioLayer {
  const preset = getPreset(presetId) ?? getPreset(DEFAULT_PRESET_ID)!;
  return {
    id: createId(),
    name: name ?? preset.name,
    presetId: preset.id,
    offset: 0,
    patternLength: 2,
    volume: 1,
    muted: false,
    pads: withPadHotkeys(preset.pads.map((p) => ({ ...p, id: createId(), volume: padVolume }))),
    hits: [],
  };
}
/**
 * Copies a saved soundboard into an independent empty recording layer.
 *
 * @remarks
 * Copy all pads, including empty slots, in their saved order and layout. Fresh pad identities
 * and value snapshots prevent later profile edits/deletion from changing this layer. Missing
 * soundboard gain means 100 percent, matching audition; gain up to 200 percent is preserved.
 * @param profile - A validated saved profile, never an unsaved editor draft.
 * @returns A new layer without recorded hits; the controller supplies its bar duration.
 */
export function createLayerFromProfile(profile: Profile): StudioLayer {
  return {
    ...createLayer(profile.basePresetId, profile.name),
    columns: { ...profile.columns },
    sourceProfileName: profile.name,
    pads: withPadHotkeys(profile.pads).map((pad) => ({
      ...pad,
      id: createId(),
      volume: pad.volume ?? 1,
    })),
  };
}
/**
 * Create an unsaved empty project with one drum layer and the default monitoring settings.
 */
export function createProject(): StudioProject {
  return {
    version: 1,
    id: createId(),
    name: "Untitled beat",
    bpm: 120,
    layers: [createLayer()],
    settings: {
      countInBars: 1,
      metronome: true,
      metronomeVolume: 0.5,
      masterVolume: 0.8,
      padVolume: 0.8,
    },
  };
}
/**
 * Capture a pad sound, identity metadata and current gain as a uniquely identified event.
 *
 * @remarks
 * Later preset or pad-default edits do not rewrite this snapshot. Empty pads return null.
 * @param pad - The layer-owned pad triggered by the player.
 * @param time - Event time in seconds relative to the source pattern.
 */
export function snapshotHit(pad: StudioPad, time: number): StudioHit | null {
  return pad.soundId
    ? {
        id: createId(),
        soundId: pad.soundId,
        padId: pad.id,
        label: pad.label || getSound(pad.soundId)?.name || "Hit",
        color: pad.color,
        time,
        volume: pad.volume,
      }
    : null;
}
/**
 * A source hit scheduled at one absolute transport time, retaining its layer mixer context.
 */
export interface Occurrence {
  layer: StudioLayer;
  hit: StudioHit;
  /** Absolute occurrence time in transport seconds, rather than source-pattern seconds. */
  time: number;
}
/**
 * Expand audible source patterns into ordered trigger occurrences in a half-open interval.
 *
 * @remarks
 * The start is included and the end excluded, preventing duplicate boundary hits.
 * Negative repetition indices establish phase at time zero for offset patterns;
 * negative-time triggers themselves are omitted. No sound tails are synthesized here.
 * @param project - The source patterns and mixer states to expand.
 * @param start - Inclusive absolute transport time in seconds.
 * @param end - Exclusive absolute transport time in seconds.
 * @param excludedLayerId - An optional layer suppressed during replacement recording.
 */
export function occurrences(
  project: StudioProject,
  start: number,
  end: number,
  excludedLayerId?: string,
): Occurrence[] {
  const result: Occurrence[] = [];
  for (const layer of project.layers) {
    if (layer.muted || layer.id === excludedLayerId || layer.patternLength <= 0) continue;
    for (const hit of layer.hits) {
      const base = layer.offset + hit.time;
      const first = Math.ceil((start - base - 1e-9) / layer.patternLength);
      for (let repeat = first; ; repeat++) {
        const time = base + repeat * layer.patternLength;
        if (time >= end - 1e-9) break;
        if (time >= start - 1e-9 && time >= 0) result.push({ layer, hit, time });
      }
    }
  }
  return result.sort((a, b) => a.time - b.time);
}
const volume = z.number().finite().min(0).max(1);
const hitGain = z.number().finite().min(0).max(2);
const id = z.string().min(1).max(128);
const padSchema = z.object({
  id,
  soundId: z.string().nullable(),
  label: z.string().max(100),
  color: z.enum(PAD_COLORS),
  volume: hitGain,
  hotkey: HotkeySchema,
});
const hitSchema = z.object({
  id,
  soundId: z.string(),
  padId: id,
  label: z.string().max(100),
  color: z.enum(PAD_COLORS),
  time: z.number().finite().min(0),
  volume: hitGain,
});
/**
 * Validate recoverable drafts without silently truncating unsupported data.
 *
 * @remarks
 * Checks include version, configured limits, known sounds, unique identities, normalized
 * offsets and event times in `[0, patternLength)` for each whole-bar recorded pattern.
 */
export const projectSchema = z
  .object({
    version: z.literal(1),
    id,
    name: z.string().max(100),
    bpm: z.number().finite().min(STUDIO_LIMITS.minBpm).max(STUDIO_LIMITS.maxBpm),
    settings: z.object({
      countInBars: z.union([z.literal(0), z.literal(1), z.literal(2)]),
      metronome: z.boolean(),
      metronomeVolume: volume,
      masterVolume: volume,
      padVolume: hitGain,
    }),
    layers: z
      .array(
        z.object({
          id,
          name: z.string().min(1).max(100),
          presetId: z.string(),
          columns: ColumnsSchema.optional(),
          sourceProfileName: z.string().min(1).max(100).optional(),
          offset: z.number().finite().min(0),
          patternLength: z.number().finite().positive(),
          volume,
          muted: z.boolean(),
          pads: z
            .array(padSchema)
            .min(1)
            .max(64)
            .transform((pads) => withPadHotkeys(pads)),
          hits: z.array(hitSchema),
        }),
      )
      .max(STUDIO_LIMITS.maxLayers),
  })
  .superRefine((p, ctx) => {
    const layerIds = new Set<string>();
    const hitIds = new Set<string>();
    let count = 0;
    for (const l of p.layers) {
      const bars = l.patternLength / barSeconds(p.bpm);
      if (
        layerIds.has(l.id) ||
        l.offset >= l.patternLength ||
        l.patternLength > maxPatternSeconds(p.bpm) + 1e-6 ||
        (l.hits.length > 0 && Math.abs(bars - Math.round(bars)) > 1e-6)
      )
        ctx.addIssue({ code: "custom", message: "Unsupported layer length or duplicate layer ID" });
      layerIds.add(l.id);
      if (new Set(l.pads.map((pad) => pad.id)).size !== l.pads.length)
        ctx.addIssue({ code: "custom", message: "Duplicate pad ID" });
      for (const pad of l.pads)
        if (pad.soundId && !getSound(pad.soundId))
          ctx.addIssue({ code: "custom", message: "Missing pad sound" });
      for (const hit of l.hits) {
        count++;
        if (hitIds.has(hit.id) || !getSound(hit.soundId) || hit.time >= l.patternLength)
          ctx.addIssue({ code: "custom", message: "Unsupported or invalid hit" });
        hitIds.add(hit.id);
      }
    }
    if (count > STUDIO_LIMITS.maxHits)
      ctx.addIssue({ code: "custom", message: "Project exceeds supported hit limit" });
  });
