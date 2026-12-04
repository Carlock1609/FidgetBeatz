"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AudioEngine } from "@/lib/audio/audio-engine";
import { StudioController } from "./controller";
import { STUDIO_LIMITS } from "./model";

/**
 * Bind one Studio controller to React subscriptions and workspace lifecycle.
 *
 * @remarks
 * Recovery runs on mount. A presentation timer services the audio-clock scheduler;
 * visibility changes interrupt pending takes. Cleanup removes listeners and releases
 * owned buses, including during React effect replay. Keep the engine stable for this
 * hook instance.
 * @param engine - The workspace shared lazy audio engine.
 * @returns The current snapshot, selected source layer and stable controller actions.
 */
export function useStudio(engine: AudioEngine) {
  const [controller] = useState(() => new StudioController(engine));
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  useEffect(() => {
    controller.hydrate();
    const timer = window.setInterval(controller.tick, STUDIO_LIMITS.scheduleIntervalMs);
    const onHidden = () => {
      if (document.hidden) controller.interrupt();
    };
    const onPageHide = () => controller.interrupt();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
      controller.dispose();
    };
  }, [controller]);
  return {
    ...state,
    selectedLayer: state.project.layers.find((l) => l.id === state.selectedLayerId) ?? null,
    actions: controller,
  };
}
