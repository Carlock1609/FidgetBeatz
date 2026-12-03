import { z } from "zod";
import { DEFAULT_PRESET_ID, getPreset } from "@/data/presets";
import { getSound } from "@/data/sounds/catalog";
import { createId } from "@/lib/utils/ids";
import { PAD_COLORS, type Pad } from "@/types";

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
export interface StudioPad extends Pad {
  volume: number;
}
export interface StudioHit {
  id: string;
  soundId: string;
  padId: string;
  label: string;
  color: Pad["color"];
  time: number;
  volume: number;
}
export interface StudioLayer {
  id: string;
  name: string;
  presetId: string;
  offset: number;
  patternLength: number;
  volume: number;
  muted: boolean;
  pads: StudioPad[];
  hits: StudioHit[];
}
export interface StudioSettings {
  countInBars: 0 | 1 | 2;
  metronome: boolean;
  metronomeVolume: number;
  masterVolume: number;
  padVolume: number;
}
export interface StudioProject {
  version: 1;
  id: string;
  name: string;
  bpm: number;
  layers: StudioLayer[];
  settings: StudioSettings;
}
export const beatSeconds = (bpm: number) => 60 / bpm;
export const barSeconds = (bpm: number) => beatSeconds(bpm) * STUDIO_LIMITS.beatsPerBar;
export const maxBars = (bpm: number) =>
  Math.floor((STUDIO_LIMITS.maxSeconds + 1e-8) / barSeconds(bpm));
export const maxPatternSeconds = (bpm: number) => maxBars(bpm) * barSeconds(bpm);
export const modulo = (time: number, length: number) => ((time % length) + length) % length;
export const songLength = (project: StudioProject) =>
  Math.max(
    barSeconds(project.bpm),
    ...project.layers.filter((l) => l.hits.length).map((l) => l.patternLength),
  );
/** Strictly next boundary: tapping exactly on a downbeat waits one bar. */
export const nextBar = (time: number, bpm: number) =>
  (Math.floor((time + 1e-8) / barSeconds(bpm)) + 1) * barSeconds(bpm);
export const layerPosition = (layer: StudioLayer, absolute: number) =>
  modulo(absolute - layer.offset, layer.patternLength);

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
    pads: preset.pads.map((p) => ({ ...p, id: createId(), volume: padVolume })),
    hits: [],
  };
}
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
export interface Occurrence {
  layer: StudioLayer;
  hit: StudioHit;
  time: number;
}
/** Half-open intervals prevent duplicate boundary hits; negative repetitions establish phase at t=0. */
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
const id = z.string().min(1).max(128);
const padSchema = z.object({
  id,
  soundId: z.string().nullable(),
  label: z.string().max(100),
  color: z.enum(PAD_COLORS),
  volume,
});
const hitSchema = z.object({
  id,
  soundId: z.string(),
  padId: id,
  label: z.string().max(100),
  color: z.enum(PAD_COLORS),
  time: z.number().finite().min(0),
  volume,
});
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
      padVolume: volume,
    }),
    layers: z
      .array(
        z.object({
          id,
          name: z.string().min(1).max(100),
          presetId: z.string(),
          offset: z.number().finite().min(0),
          patternLength: z.number().finite().positive(),
          volume,
          muted: z.boolean(),
          pads: z.array(padSchema).min(1).max(64),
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
