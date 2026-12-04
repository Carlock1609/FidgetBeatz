import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AudioEngine } from "@/lib/audio/audio-engine";
import { useStudio } from "./use-studio";
import { StudioController } from "./controller";
const makeEngine = () => ({
  currentTime: 10,
  isRunning: true,
  unlock: vi.fn(async () => {}),
  preload: vi.fn(async () => {}),
  status: () => "ready",
  setMasterVolume: vi.fn(),
  setGroupVolume: vi.fn(),
  removeGroup: vi.fn(),
  stopAll: vi.fn(),
  play: vi.fn(),
  click: vi.fn(),
});
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());
it("stops scheduling and discards a pending take on backgrounding and unmount", async () => {
  const engine = makeEngine();
  const { result, unmount } = renderHook(() => useStudio(engine as unknown as AudioEngine));
  await act(async () => {
    await result.current.actions.record();
  });
  expect(result.current.transport.status).toBe("count-in");
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current.transport.status).toBe("stopped");
  expect(result.current.error).toContain("interrupted");
  expect(result.current.project.layers[0]!.hits).toHaveLength(0);
  expect(engine.stopAll).toHaveBeenCalled();
  const before = engine.stopAll.mock.calls.length;
  unmount();
  expect(engine.stopAll.mock.calls.length).toBeGreaterThan(before);
  expect(engine.removeGroup).toHaveBeenCalledWith(result.current.project.layers[0]!.id);
});
it("does not restart transport when a sound preparation promise completes after Stop", async () => {
  const engine = makeEngine();
  let resolve!: () => void;
  engine.preload.mockImplementation(
    () =>
      new Promise<void>((r) => {
        resolve = r;
      }),
  );
  const controller = new StudioController(engine as unknown as AudioEngine);
  controller.hydrate(localStorage);
  const pending = controller.record();
  await Promise.resolve();
  controller.stop();
  resolve();
  await pending;
  expect(controller.getSnapshot().transport.status).toBe("stopped");
  expect(engine.play).not.toHaveBeenCalled();
  expect(controller.getSnapshot().project.layers[0]!.hits).toHaveLength(0);
});

it.each(["play", "record"] as const)(
  "cancelling stopped %s preparation keeps transport stopped after the pending audio resolves",
  async (action) => {
    const engine = makeEngine();
    let resolve!: () => void;
    engine.preload.mockImplementation(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    const controller = new StudioController(engine as unknown as AudioEngine);
    controller.hydrate(localStorage);
    const pending = controller[action]();
    await Promise.resolve();
    expect(controller.getSnapshot().preparing).toBe(true);
    controller.cancelTake();
    expect(controller.getSnapshot().preparing).toBe(false);
    expect(controller.getSnapshot().transport.status).toBe("stopped");
    controller.tick();
    expect(engine.play).not.toHaveBeenCalled();
    expect(engine.click).not.toHaveBeenCalled();
    resolve();
    await pending;
    expect(controller.getSnapshot().transport.status).toBe("stopped");
    expect(engine.play).not.toHaveBeenCalled();
    expect(engine.click).not.toHaveBeenCalled();
  },
);
it("cancelling recording preparation during playback preserves the live origin and queued audio", async () => {
  const engine = makeEngine();
  const controller = new StudioController(engine as unknown as AudioEngine);
  controller.hydrate(localStorage);
  await controller.play();
  engine.currentTime = 11.04;
  controller.tick();
  const stopCalls = engine.stopAll.mock.calls.length;
  let resolve!: () => void;
  engine.preload.mockImplementation(
    () =>
      new Promise<void>((r) => {
        resolve = r;
      }),
  );
  const pending = controller.record();
  await Promise.resolve();
  controller.cancelTake();
  expect(controller.getSnapshot().transport.status).toBe("playing");
  expect(engine.stopAll.mock.calls.length).toBe(stopCalls);
  engine.currentTime = 11.54;
  controller.tick();
  expect(controller.getSnapshot().transport.absolutePosition).toBeCloseTo(1.5);
  resolve();
  await pending;
  expect(controller.getSnapshot().transport.status).toBe("playing");
  expect(controller.getSnapshot().transport.takeHits).toHaveLength(0);
});
