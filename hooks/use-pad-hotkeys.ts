"use client";

import { useEffect } from "react";
import { isDialogOpen } from "@/lib/utils/dom";
import { normalizeHotkey, resolvePadHotkeys, type HotkeyPad } from "@/lib/utils/pad-hotkeys";

/**
 * Play a pad synchronously from a single unmodified letter/digit in the active workspace.
 *
 * @remarks
 * The caller provides the same immediate trigger used by touch, including its flash and
 * Studio capture path. No timer or React state update sits before audio. Repeated keydown,
 * composition, modifiers, editing fields and open menus/dialogs stand down. Native Space,
 * Enter, tab navigation and shortcuts consumed by another control retain their own behavior.
 * Cleanup prevents the inactive workspace/layer from retaining a keyboard listener.
 * @param pads - The active profile or selected layer's pads, in visible order.
 * @param onTrigger - Immediate audition/recording callback for a matched pad and its index.
 * @param enabled - False for editing, inactive views or other caller-owned blocked states.
 */
export function usePadHotkeys<T extends HotkeyPad>(
  pads: readonly T[],
  onTrigger: (pad: T, index: number) => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    const keys = resolvePadHotkeys(pads);
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]',
        )
      )
        return;
      if (
        isDialogOpen() ||
        document.querySelector(
          '[role="menu"][data-state="open"], [role="listbox"][data-state="open"]',
        )
      )
        return;
      const key = normalizeHotkey(event.key);
      if (!key) return;
      const index = keys.indexOf(key);
      const pad = pads[index];
      if (!pad) return;
      event.preventDefault();
      onTrigger(pad, index);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pads, onTrigger, enabled]);
}
