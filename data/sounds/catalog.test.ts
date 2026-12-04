import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRESETS, DEFAULT_PRESET_ID, getPreset } from "@/data/presets";
import { LIMITS, SOUND_CATEGORIES } from "@/types";
import { getSound, SOUNDS } from "./catalog";
import { SOUND_METADATA } from "./descriptions";

const root = join(__dirname, "../..");
const inventory = JSON.parse(readFileSync(join(root, "data/sounds/inventory.json"), "utf8")) as {
  assets: {
    id: string;
    displayName: string;
    category: string;
    file: string;
    license: { name: string };
    commercialUse: boolean;
    redistribution: boolean;
  }[];
};

/** Read committed PCM frame duration rather than the generator's pre-trim envelope length. */
function wavDuration(path: string): number {
  const bytes = readFileSync(path);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
  let sampleRate = 0;
  let blockAlign = 0;
  let dataBytes = 0;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    expect(start + size).toBeLessThanOrEqual(bytes.length);
    if (kind === "fmt ") {
      expect(bytes.readUInt16LE(start)).toBe(1);
      sampleRate = bytes.readUInt32LE(start + 4);
      blockAlign = bytes.readUInt16LE(start + 12);
    }
    if (kind === "data") dataBytes += size;
    offset = start + size + (size % 2);
  }
  expect(sampleRate).toBeGreaterThan(0);
  expect(blockAlign).toBeGreaterThan(0);
  expect(dataBytes % blockAlign).toBe(0);
  return dataBytes / blockAlign / sampleRate;
}

describe("sound character metadata", () => {
  it("covers every bundled sound without orphan descriptions or generic name-only fallbacks", () => {
    expect(Object.keys(SOUND_METADATA).sort()).toEqual(SOUNDS.map((sound) => sound.id).sort());
    expect(new Set(SOUNDS.map((sound) => sound.description)).size).toBe(SOUNDS.length);
    for (const sound of SOUNDS) {
      expect(sound.description.trim().length, sound.id).toBeGreaterThan(30);
      expect(sound.description, sound.id).not.toBe(sound.name);
      expect(sound.tags.length, sound.id).toBeGreaterThanOrEqual(2);
      expect(new Set(sound.tags).size, sound.id).toBe(sound.tags.length);
      for (const tag of sound.tags) expect(tag.trim().length, sound.id).toBeGreaterThan(1);
    }
  });

  it.each(SOUNDS.map((sound) => [sound.id, sound] as const))(
    "%s duration matches the finalized WAV frame count",
    (_, sound) => {
      expect(Number.isFinite(sound.durationSeconds)).toBe(true);
      expect(sound.durationSeconds).toBeGreaterThan(0);
      expect(sound.durationSeconds).toBe(wavDuration(join(root, "public", sound.file)));
    },
  );

  it("keeps noisy drums unpitched and distinguishes established notes, chords and glide targets", () => {
    for (const sound of SOUNDS.filter((sound) =>
      ["kick", "snare", "hihat", "percussion"].includes(sound.category),
    )) {
      expect(sound.pitch, sound.id).toBeUndefined();
    }
    expect(getSound("bass-pluck-c-01")!.pitch).toBe("C3");
    expect(getSound("bass-sub-c-01")!.pitch).toBe("C2");
    expect(getSound("bass-808-c-01")!.pitch).toBe("C2 (glide target)");
    expect(getSound("piano-chord-f-01")!.pitch).toBe("F major (A3, C4, F4)");
    expect(getSound("synth-arp-c-01")!.pitch).toBe("C4 → Eb4 → G4 → C5");
    expect(getSound("fx-glitch-01")!.pitch).toBeUndefined();
  });
});

describe("sound catalog ↔ inventory ↔ files", () => {
  it("has unique ids and valid categories", () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
    for (const sound of SOUNDS) expect(SOUND_CATEGORIES).toContain(sound.category);
  });

  it.each(SOUNDS.map((s) => [s.id, s] as const))(
    "%s has a file and a license record",
    (_, sound) => {
      expect(existsSync(join(root, "public", sound.file))).toBe(true);
      const record = inventory.assets.find((a) => a.id === sound.id);
      expect(record, `inventory record for ${sound.id}`).toBeDefined();
      expect(record!.file).toBe(`public${sound.file}`);
      expect(record!.category).toBe(sound.category);
      expect(record!.displayName).toBe(sound.name);
      expect(record!.commercialUse && record!.redistribution).toBe(true);
      expect(["CC0 1.0", "CC BY 4.0"]).toContain(record!.license.name);
    },
  );

  it("has no inventory records without a catalog entry", () => {
    for (const asset of inventory.assets) expect(getSound(asset.id), asset.id).toBeDefined();
  });

  it("keeps gains within 0–2", () => {
    for (const sound of SOUNDS) expect(sound.gain ?? 1).toBeGreaterThan(0);
    for (const sound of SOUNDS) expect(sound.gain ?? 1).toBeLessThanOrEqual(2);
  });
});

describe("preset integrity", () => {
  it("ships about ten presets with unique ids, including the default", () => {
    expect(PRESETS.length).toBe(10);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    expect(getPreset(DEFAULT_PRESET_ID)).toBeDefined();
  });

  it.each(PRESETS.map((p) => [p.id, p] as const))(
    "%s references real sounds within limits",
    (_, preset) => {
      expect(preset.pads.length).toBeGreaterThanOrEqual(LIMITS.minPads);
      expect(preset.pads.length).toBeLessThanOrEqual(LIMITS.maxPads);
      for (const pad of preset.pads) {
        expect(getSound(pad.soundId), `${preset.id}: ${pad.soundId}`).toBeDefined();
        expect(pad.label.length).toBeGreaterThan(0);
        expect(pad.label.length).toBeLessThanOrEqual(LIMITS.padLabelMax);
      }
    },
  );
});
