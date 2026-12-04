/**
 * Shared domain types for FidgetBeatz.
 *
 * This module imports nothing; every other layer may depend on it.
 * See docs/profiles-and-presets.md for the meaning of each concept.
 */

/** Catalog sound identifier, e.g. `kick-punchy-01`. */
export type SoundId = string;
/** Pad identifier, stable within a profile. */
export type PadId = string;
/** Preset identifier, e.g. `classic-drums`. */
export type PresetId = string;
/** Profile identifier. */
export type ProfileId = string;

export const SOUND_CATEGORIES = [
  "kick",
  "snare",
  "hihat",
  "percussion",
  "bass",
  "piano",
  "synth",
  "beatbox",
  "vocal",
  "ambient",
  "fx",
] as const;

export type SoundCategory = (typeof SOUND_CATEGORIES)[number];

/**
 * Lightweight musical context for a bundled sound, independent of pad and mixer settings.
 *
 * @remarks
 * Character text and tags describe the procedural recipe rather than claiming measured
 * timbre. Duration comes from the committed PCM file; pitch appears only for established
 * generator notes or chords and does not imply every sound has a fixed fundamental.
 */
export interface SoundMetadata {
  /** A useful description of the sound's attack, texture, envelope or musical role. */
  description: string;
  /** Short descriptive terms suitable for catalog display and text profile export. */
  tags: readonly string[];
  /** Actual file duration in seconds, including its finalized tail. */
  durationSeconds: number;
  /** Established note, chord, note sequence or explicit glide target; absent for unpitched material. */
  pitch?: string;
}

/** One bundled sound and its musical context; descriptive metadata never changes playback. */
export interface Sound extends SoundMetadata {
  id: SoundId;
  name: string;
  category: SoundCategory;
  /** Public URL path, e.g. `/sounds/kick/kick-punchy-01.wav`. */
  file: string;
  /** Per-sound loudness trim, 0–2. Defaults to 1. */
  gain?: number;
  /** `choke`: retriggering stops the previous instance. Defaults to `poly`. */
  playMode?: "poly" | "choke";
}

export const PAD_COLORS = [
  "magenta",
  "orange",
  "yellow",
  "lime",
  "cyan",
  "blue",
  "violet",
  "pink",
] as const;

export type PadColor = (typeof PAD_COLORS)[number];

/** One button on the board. Layout is the array order of pads. */
export interface Pad {
  id: PadId;
  /** `null` means an empty pad. */
  soundId: SoundId | null;
  /** 0–16 characters; shown on the pad. */
  label: string;
  color: PadColor;
  /** Per-pad volume, 0–2. Missing values play at 100%. */
  volume?: number;
  /** Single lowercase letter/digit; null disables the shortcut, missing uses the legacy slot. */
  hotkey?: string | null;
}

/** Responsive column hint for the grid. */
export interface GridColumns {
  base: number;
  md?: number;
  lg?: number;
}

/** An immutable, shipped board definition. */
export interface PresetDefinition {
  id: PresetId;
  name: string;
  description: string;
  columns: GridColumns;
  accent: PadColor;
  /** Order = grid order. Ids are generated when a profile is seeded. */
  pads: Omit<Pad, "id">[];
}

/** A user-owned board persisted in localStorage. */
export interface Profile {
  id: ProfileId;
  name: string;
  basePresetId: PresetId;
  columns: GridColumns;
  pads: Pad[];
  updatedAt: string;
}

/** Browser-local soundboard preferences; Studio keeps its monitoring settings in its own project. */
export interface Settings {
  masterVolume: number;
  focusMode: boolean;
  /** Show the slim LCD level line while in focus mode. */
  focusLevelLine: boolean;
}

/** The single JSON blob stored under `fidgetbeatz:v1`. */
export interface StoredState {
  version: 1;
  activeProfileId: ProfileId;
  profiles: Profile[];
  settings: Settings;
}

export const LIMITS = {
  maxProfiles: 5,
  minPads: 1,
  maxPads: 24,
  profileNameMax: 24,
  padLabelMax: 16,
} as const;
