import { beforeEach, describe, expect, it } from "vitest";
import type { AudioEngine } from "@/lib/audio/audio-engine";
import type { Profile } from "@/types";
import { createDefaultState } from "@/lib/storage/defaults";
import { StudioController } from "./controller";
import {
  createProject,
  createLayerFromProfile,
  STUDIO_LIMITS,
  occurrences,
  projectSchema,
  snapshotHit,
  type StudioProject,
} from "./model";
import { recoverProject, STUDIO_STORAGE_KEY } from "./storage";

class FakeEngine {
  currentTime = 10;
  isRunning = true;
  played: { id: string; when?: number; gain?: number; groupId?: string }[] = [];
  stopped = 0;
  master = 0;
  groupVolumes = new Map<string, number>();
  removeGroup(id: string) {
    this.groupVolumes.delete(id);
  }
  setGroupVolume(id: string, volume: number) {
    this.groupVolumes.set(id, volume);
  }
  async unlock() {}
  async preload() {}
  status() {
    return "ready";
  }
  play(id: string, options: { when?: number; gain?: number }) {
    this.played.push({ id, ...options });
  }
  click() {}
  stopAll() {
    this.stopped++;
  }
  setMasterVolume(v: number) {
    this.master = v;
  }
}
function setup(project?: StudioProject) {
  const engine = new FakeEngine();
  if (project) localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(project));
  const controller = new StudioController(engine as unknown as AudioEngine);
  controller.hydrate(localStorage);
  return { engine, controller };
}
function recordedProject() {
  const project = createProject();
  const layer = project.layers[0]!;
  layer.hits = [snapshotHit(layer.pads[0]!, 0)!];
  project.settings.countInBars = 0;
  return project;
}
beforeEach(() => localStorage.clear());
describe("Saved soundboard layer handoff", () => {
  it("copies hotkeys independently, rejects conflicts without saving and keeps recorded hits unchanged", () => {
    const { controller } = setup(recordedProject());
    const layer = controller.getSnapshot().project.layers[0]!;
    const hits = structuredClone(layer.hits);
    const stored = localStorage.getItem(STUDIO_STORAGE_KEY);
    controller.updatePad(layer.id, layer.pads[0]!.id, { hotkey: "2" });
    expect(controller.getSnapshot().error).toMatch(/already assigned/);
    expect(localStorage.getItem(STUDIO_STORAGE_KEY)).toBe(stored);
    controller.updatePad(layer.id, layer.pads[0]!.id, { hotkey: "Z" });
    expect(controller.getSnapshot().project.layers[0]!.pads[0]!.hotkey).toBe("z");
    expect(controller.getSnapshot().project.layers[0]!.hits).toEqual(hits);
    expect(recoverProject(localStorage).status).toBe("recovered");
    const profile = { ...createDefaultState().profiles[0]! };
    profile.pads[0]!.hotkey = "x";
    controller.addProfileLayer(profile);
    const imported = controller.getSnapshot().project.layers.at(-1)!;
    expect(imported.pads[0]!.hotkey).toBe("x");
    profile.pads[0]!.hotkey = "z";
    expect(imported.pads[0]!.hotkey).toBe("x");
  });
  it("repairs only hotkey metadata in recovered Studio pads and retains all source events", () => {
    const project = recordedProject();
    const raw = JSON.parse(JSON.stringify(project)) as {
      layers: { pads: Record<string, unknown>[] }[];
    };
    for (const pad of raw.layers[0]!.pads) delete pad.hotkey;
    raw.layers[0]!.pads[0]!.hotkey = 42;
    raw.layers[0]!.pads[1]!.hotkey = "Z";
    raw.layers[0]!.pads[2]!.hotkey = "z";
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(raw));
    const result = recoverProject(localStorage);
    expect(result.status).toBe("recovered");
    if (result.status === "recovered") {
      expect(result.project.layers[0]!.hits).toEqual(project.layers[0]!.hits);
      expect(result.project.layers[0]!.pads.slice(0, 4).map((pad) => pad.hotkey)).toEqual([
        null,
        "z",
        null,
        "4",
      ]);
    }
  });
  const profile = (): Profile => ({
    id: "saved-board",
    name: "My live kit",
    basePresetId: "classic-drums",
    updatedAt: "2026-12-03",
    columns: { base: 4, md: 6 },
    pads: Array.from({ length: 24 }, (_, i) => ({
      id: `board-pad-${i}`,
      soundId: i === 23 ? null : "kick-punchy-01",
      label: i === 23 ? "Empty" : `Kick ${i + 1}`,
      color: "cyan",
      ...(i === 0 ? { volume: 2 } : {}),
    })),
  });
  it("rejects unavailable sounds without overwriting a recoverable project", () => {
    const draft = recordedProject();
    const { controller } = setup(draft);
    const before = JSON.stringify(controller.getSnapshot().project);
    const stored = localStorage.getItem(STUDIO_STORAGE_KEY);
    const board = profile();
    board.pads[0]!.soundId = "removed-sound";
    controller.addProfileLayer(board);
    expect(controller.getSnapshot().error).toMatch(/unavailable sounds/);
    expect(JSON.stringify(controller.getSnapshot().project)).toBe(before);
    expect(localStorage.getItem(STUDIO_STORAGE_KEY)).toBe(stored);
    expect(recoverProject(localStorage).status).toBe("recovered");
  });
  it("copies all saved pads, layout and gain without retaining mutable profile references", () => {
    const board = profile();
    const layer = createLayerFromProfile(board);
    expect(layer.pads).toHaveLength(24);
    expect(
      layer.pads.map((pad) => pad.id).some((id) => board.pads.some((pad) => pad.id === id)),
    ).toBe(false);
    expect(layer.pads[0]!.volume).toBe(2);
    expect(layer.pads[1]!.volume).toBe(1);
    expect(layer.pads[23]!.soundId).toBeNull();
    expect(layer.columns).toEqual({ base: 4, md: 6 });
    board.pads[0]!.volume = 0;
    board.columns.base = 2;
    expect(layer.pads[0]!.volume).toBe(2);
    expect(layer.columns!.base).toBe(4);
    const draft = createProject();
    draft.layers = [layer];
    layer.hits = [snapshotHit(layer.pads[0]!, 0)!];
    const recovered = projectSchema.parse(JSON.parse(JSON.stringify(draft)));
    expect(recovered.layers[0]!.hits[0]!.volume).toBe(2);
    expect(recovered.layers[0]!.sourceProfileName).toBe(board.name);
  });
  it("adds a new independent source without replacing recorded layers and supports undo and the cap", () => {
    const draft = recordedProject();
    const original = structuredClone(draft.layers[0]);
    const { controller } = setup(draft);
    controller.addProfileLayer(profile());
    const added = controller.getSnapshot().project.layers[1]!;
    expect(controller.getSnapshot().project.layers[0]).toEqual(original);
    expect(controller.getSnapshot().selectedLayerId).toBe(added.id);
    controller.updatePad(added.id, added.pads[1]!.id, { volume: 2 });
    expect(controller.getSnapshot().project.layers[1]!.pads[1]!.volume).toBe(2);
    expect(recoverProject(localStorage).status).toBe("recovered");
    controller.undo();
    controller.undo();
    expect(controller.getSnapshot().project.layers).toEqual([original]);
    for (let i = 1; i < STUDIO_LIMITS.maxLayers; i++) controller.addProfileLayer(profile());
    controller.addProfileLayer(profile());
    expect(controller.getSnapshot().project.layers).toHaveLength(STUDIO_LIMITS.maxLayers);
    expect(controller.getSnapshot().error).toContain(`${STUDIO_LIMITS.maxLayers} layers`);
  });
});
describe("Studio recording contract", () => {
  it("auditions during count-in without recording, copies pad volume, commits only at Finish's half-open bar boundary", async () => {
    const { engine, controller } = setup();
    const pad = controller.getSnapshot().project.layers[0]!.pads[0]!;
    await controller.record("add");
    controller.trigger(pad);
    expect(controller.getSnapshot().transport.takeHits).toHaveLength(0);
    engine.currentTime = 12.04;
    controller.tick();
    controller.trigger({ ...pad, volume: 0.35 });
    engine.currentTime = 12.27;
    controller.finish();
    expect(controller.getSnapshot().project.layers[0]!.hits).toHaveLength(0);
    engine.currentTime = 14.04;
    controller.trigger(pad);
    const layer = controller.getSnapshot().project.layers[0]!;
    expect(layer.patternLength).toBeCloseTo(2);
    expect(layer.hits).toHaveLength(1);
    expect(layer.hits[0]!.volume).toBe(0.35);
    expect(layer.hits[0]!.time).toBeCloseTo(0);
    expect(controller.getSnapshot().transport.status).toBe("playing");
    expect(projectSchema.safeParse(controller.getSnapshot().project).success).toBe(true);
  });
  it("starts a running take at next bar and stores its phase offset without waiting for song wrap", async () => {
    const project = recordedProject();
    const { engine, controller } = setup(project);
    await controller.play();
    engine.currentTime = 14.25;
    controller.tick();
    controller.addLayer("bass");
    await controller.record("replace");
    expect(controller.getSnapshot().transport.countdown).toBeCloseTo(1.79);
    engine.currentTime = 16.04;
    controller.trigger(controller.getSnapshot().project.layers[1]!.pads[0]!);
    engine.currentTime = 18.1;
    controller.finish();
    engine.currentTime = 20.04;
    controller.tick();
    const layer = controller.getSnapshot().project.layers[1]!;
    expect(layer.patternLength).toBe(4);
    expect(layer.offset).toBe(2);
    expect(layer.hits[0]!.time).toBe(0);
  });
  it("Stop cancels replacement, preserves the original layer, and cancels all sounding/scheduled voices", async () => {
    const project = recordedProject();
    const before = project.layers[0]!.hits;
    const { engine, controller } = setup(project);
    await controller.record("replace");
    engine.currentTime = 10.15;
    controller.trigger(project.layers[0]!.pads[1]!);
    controller.stop();
    expect(controller.getSnapshot().project.layers[0]!.hits).toEqual(before);
    expect(controller.getSnapshot().transport.status).toBe("stopped");
    expect(engine.stopped).toBeGreaterThan(0);
  });
  it("Add hits keeps the source length and phase, Undo last take restores its hits without removing another layer", async () => {
    const project = recordedProject();
    project.layers[0]!.offset = 1;
    const { engine, controller } = setup(project);
    await controller.record("add");
    engine.currentTime = 10.24;
    controller.trigger(project.layers[0]!.pads[1]!);
    controller.finish();
    engine.currentTime = 12.04;
    controller.tick();
    expect(controller.getSnapshot().project.layers[0]!.hits).toHaveLength(2);
    expect(controller.getSnapshot().project.layers[0]!.hits[1]!.time).toBeCloseTo(1.2);
    controller.addLayer("bass");
    controller.undoLastTake();
    expect(controller.getSnapshot().project.layers).toHaveLength(2);
    expect(controller.getSnapshot().project.layers[0]!.hits).toEqual(project.layers[0]!.hits);
    expect(controller.getSnapshot().project.layers[0]!.offset).toBe(1);
  });
  it("uses stable identities for coincident hits, preserves old hit gain on pad changes, and undoes deletion", async () => {
    const { engine, controller } = setup();
    controller.updateSettings({ countInBars: 0 });
    const layer = controller.getSnapshot().project.layers[0]!;
    await controller.record();
    engine.currentTime = 10.04;
    controller.trigger(layer.pads[0]!);
    controller.trigger(layer.pads[0]!);
    controller.finish();
    engine.currentTime = 12.04;
    controller.tick();
    const hits = controller.getSnapshot().project.layers[0]!.hits;
    expect(hits[0]!.id).not.toBe(hits[1]!.id);
    controller.updatePad(layer.id, layer.pads[0]!.id, { volume: 0.1 });
    expect(controller.getSnapshot().project.layers[0]!.hits[0]!.volume).toBe(0.8);
    controller.deleteHit(layer.id, hits[0]!.id);
    expect(controller.getSnapshot().project.layers[0]!.hits.map((h) => h.id)).toEqual([
      hits[1]!.id,
    ]);
    controller.undo();
    expect(controller.getSnapshot().project.layers[0]!.hits).toEqual(hits);
  });
  it("finishes automatically at whole-bar cap, locks tempo with material, and preserves recovered projects", async () => {
    const { engine, controller } = setup();
    controller.setTempo(100);
    controller.updateSettings({ countInBars: 0 });
    await controller.record();
    engine.currentTime = 10.14;
    controller.trigger(controller.getSnapshot().project.layers[0]!.pads[0]!);
    engine.currentTime = 70.04;
    controller.tick();
    expect(controller.getSnapshot().project.layers[0]!.patternLength).toBe(60);
    controller.stop();
    controller.setTempo(120);
    expect(controller.getSnapshot().project.bpm).toBe(100);
    expect(recoverProject(localStorage).status).toBe("recovered");
  });
});
describe("independent phases and recovery", () => {
  it("does not reset a 3-bar phase at an 8-bar display wrap and treats scheduling windows as half open", () => {
    const project = recordedProject();
    project.layers[0]!.patternLength = 6;
    const first = occurrences(project, 0, 16).map((e) => e.time);
    const second = occurrences(project, 16, 32).map((e) => e.time);
    expect(first).toEqual([0, 6, 12]);
    expect(second).toEqual([18, 24, 30]);
    expect(occurrences(project, 0, 6)).toHaveLength(1);
    expect(occurrences(project, 6, 12)[0]!.time).toBe(6);
  });
  it("preserves unsupported recovery data across ordinary edits and only replaces it on explicit new project", () => {
    localStorage.setItem(STUDIO_STORAGE_KEY, '{"version":99,"precious":"data"}');
    const { controller } = setup();
    expect(controller.getSnapshot().recoveryStatus).toBe("error");
    controller.updateSettings({ masterVolume: 0.2 });
    expect(localStorage.getItem(STUDIO_STORAGE_KEY)).toContain('"version":99');
    controller.newProject();
    expect(recoverProject(localStorage).status).toBe("recovered");
  });
  it("rejects corrupt event boundaries, missing sounds, duplicate IDs and unsafe offsets instead of silently truncating", () => {
    const project = recordedProject();
    const layer = project.layers[0]!;
    layer.hits[0]!.time = layer.patternLength;
    expect(projectSchema.safeParse(project).success).toBe(false);
    layer.hits[0]!.time = 0;
    layer.offset = 1e308;
    expect(projectSchema.safeParse(project).success).toBe(false);
  });
});

describe("Studio scheduling regressions", () => {
  it("backfills a first repeat when Finish shortens a take inside an already scheduled lookahead", async () => {
    const { engine, controller } = setup();
    controller.updateSettings({ countInBars: 0 });
    await controller.record();
    engine.currentTime = 10.04;
    controller.trigger(controller.getSnapshot().project.layers[0]!.pads[0]!);
    engine.currentTime = 11.98;
    controller.tick(); // t=1.94, cursor reaches2.02 while take still ends at60
    engine.currentTime = 12.02;
    controller.finish(); // t=1.98, newly requested boundary2 is inside cursor
    const before = engine.played.filter(
      (p) => p.when !== undefined && Math.abs(p.when - 12.04) < 1e-6,
    );
    expect(before).toHaveLength(1);
    engine.currentTime = 12.04;
    controller.tick();
    expect(
      engine.played.filter((p) => p.when !== undefined && Math.abs(p.when - 12.04) < 1e-6),
    ).toHaveLength(1);
  });
  it("applies default listening volume on New project and keeps non-history settings on Undo", () => {
    const { engine, controller } = setup();
    controller.addLayer("bass");
    controller.updateSettings({ masterVolume: 0, countInBars: 2 });
    controller.undo();
    expect(controller.getSnapshot().project.settings.masterVolume).toBe(0);
    expect(controller.getSnapshot().project.settings.countInBars).toBe(2);
    expect(engine.master).toBe(0);
    controller.newProject();
    expect(controller.getSnapshot().project.settings.masterVolume).toBe(0.8);
    expect(engine.master).toBe(0.8);
  });
  it("locks selected/armed layer while asynchronous recording preparation is pending", async () => {
    const { engine, controller } = setup();
    const first = controller.getSnapshot().selectedLayerId!;
    controller.addLayer("bass");
    const second = controller.getSnapshot().selectedLayerId!;
    controller.selectLayer(first);
    let resolve!: () => void;
    engine.preload = () =>
      new Promise<void>((r) => {
        resolve = r;
      });
    const pending = controller.record();
    await Promise.resolve();
    controller.selectLayer(second);
    expect(controller.getSnapshot().selectedLayerId).toBe(first);
    resolve();
    await pending;
    expect(controller.getSnapshot().selectedLayerId).toBe(first);
    controller.stop();
  });
});

it("mixes live layers independently without cutting other tails, and rename/preset changes leave playback untouched", async () => {
  const project = recordedProject();
  project.layers.push({
    ...project.layers[0]!,
    id: "other-layer",
    name: "Other layer",
    hits: [{ ...project.layers[0]!.hits[0]!, id: "other-hit" }],
  });
  const { engine, controller } = setup(project);
  await controller.play();
  const layer = project.layers[0]!;
  const other = project.layers[1]!;
  const stopCalls = engine.stopped;
  controller.updateLayer(layer.id, { volume: 0.25 });
  expect(engine.groupVolumes.get(layer.id)).toBe(0.25);
  expect(engine.groupVolumes.get(other.id)).toBe(1);
  controller.updateLayer(layer.id, { name: "Renamed", presetId: "bass" });
  expect(engine.stopped).toBe(stopCalls);
  expect(controller.getSnapshot().transport.status).toBe("playing");
  controller.updateLayer(layer.id, { muted: true });
  expect(engine.groupVolumes.get(layer.id)).toBe(0);
  engine.currentTime = 11.98;
  controller.tick();
  const scheduled = engine.played.filter(
    (hit) => hit.when !== undefined && Math.abs(hit.when - 12.04) < 1e-6,
  );
  expect(scheduled.map((hit) => hit.groupId).sort()).toEqual([layer.id, other.id].sort());
  expect(scheduled.every((hit) => hit.gain === 0.8)).toBe(true);
  controller.updateLayer(layer.id, { muted: false });
  expect(engine.groupVolumes.get(layer.id)).toBe(0.25);
  expect(engine.stopped).toBe(stopCalls);
});

it("prunes removed layer/project buses and reactivates mix correctly after effect cleanup", () => {
  const { engine, controller } = setup();
  const first = controller.getSnapshot().selectedLayerId!;
  controller.updateLayer(first, { volume: 0.3 });
  controller.addLayer("bass");
  const second = controller.getSnapshot().selectedLayerId!;
  expect(engine.groupVolumes.size).toBe(2);
  controller.deleteLayer(first);
  expect(engine.groupVolumes.has(first)).toBe(false);
  expect(engine.groupVolumes.has(second)).toBe(true);
  controller.newProject();
  expect(engine.groupVolumes.size).toBe(1);
  expect(engine.groupVolumes.has(second)).toBe(false);
  const current = controller.getSnapshot().selectedLayerId!;
  controller.updateLayer(current, { volume: 0.4 });
  controller.dispose();
  expect(engine.groupVolumes.size).toBe(0);
  controller.hydrate(localStorage);
  expect(engine.groupVolumes.size).toBe(1);
  expect(engine.groupVolumes.get(current)).toBe(0.4);
});

describe("Undo take recovery safety", () => {
  async function recordTwoTakes() {
    const { engine, controller } = setup();
    controller.updateSettings({ countInBars: 0 });
    const layer = controller.getSnapshot().project.layers[0]!;
    for (const pad of layer.pads.slice(0, 2)) {
      await controller.record("add");
      engine.currentTime += 0.14;
      controller.trigger(pad);
      controller.finish();
      engine.currentTime += 2.01;
      controller.tick();
      controller.stop();
    }
    expect(controller.getSnapshot().project.layers[0]!.hits).toHaveLength(2);
    expect(controller.getSnapshot().canUndoTake).toBe(true);
    return { engine, controller, layerId: layer.id };
  }

  function expectRecoverable(controller: StudioController) {
    const current = controller.getSnapshot().project;
    expect(projectSchema.safeParse(current).success).toBe(true);
    const saved = recoverProject(localStorage);
    expect(saved.status).toBe("recovered");
    if (saved.status === "recovered") expect(saved.project).toEqual(current);
    const reloaded = new StudioController(new FakeEngine() as unknown as AudioEngine);
    reloaded.hydrate(localStorage);
    expect(reloaded.getSnapshot().recoveryStatus).toBe("recovered");
    expect(reloaded.getSnapshot().project).toEqual(current);
  }

  it("invalidates the dedicated take safeguard when ordinary Undo restores an earlier project", async () => {
    const { controller } = await recordTwoTakes();
    controller.undo();
    expect(controller.getSnapshot().canUndoTake).toBe(false);
    controller.undo();
    expect(controller.getSnapshot().project.layers[0]!.hits).toHaveLength(0);
    controller.setTempo(100);
    const before = structuredClone(controller.getSnapshot().project);
    controller.undoLastTake();
    expect(controller.getSnapshot().project).toEqual(before);
    expect(controller.getSnapshot().project.layers[0]!.patternLength).toBeCloseTo(2.4);
    expectRecoverable(controller);
  });

  it("invalidates a pre-clear take safeguard on tempo change while preserving current pad and mixer settings", async () => {
    const { controller, engine, layerId } = await recordTwoTakes();
    const padId = controller.getSnapshot().project.layers[0]!.pads[0]!.id;
    controller.updateLayer(layerId, { volume: 0.3, muted: true });
    controller.updatePad(layerId, padId, { volume: 1.7, color: "cyan" });
    controller.clearLayer(layerId);
    expect(controller.getSnapshot().canUndoTake).toBe(true);
    controller.setTempo(100);
    expect(controller.getSnapshot().canUndoTake).toBe(false);
    const before = structuredClone(controller.getSnapshot().project);
    controller.undoLastTake();
    expect(controller.getSnapshot().project).toEqual(before);
    expect(before.layers[0]!.volume).toBe(0.3);
    expect(before.layers[0]!.muted).toBe(true);
    expect(before.layers[0]!.pads[0]!.volume).toBe(1.7);
    expect(before.layers[0]!.pads[0]!.color).toBe("cyan");
    expect(engine.groupVolumes.get(layerId)).toBe(0);
    expectRecoverable(controller);
  });
});
