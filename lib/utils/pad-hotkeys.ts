/** Existing desktop pad order, retained for profiles/projects saved before custom bindings. */
export const DEFAULT_PAD_KEYS: readonly string[] = Object.freeze(
  "1234567890qwertyuiopasdf".split(""),
);

/** Supported single-key bindings, ordered like a keyboard; Space/Enter remain native controls. */
export const PAD_HOTKEY_OPTIONS: readonly string[] = Object.freeze(
  "1234567890qwertyuiopasdfghjklzxcvbnm".split(""),
);

/** A pad's optional keyboard metadata, independent of sound, recording and mixer state. */
export interface HotkeyPad {
  /** Missing means a legacy slot default; null explicitly leaves the pad unassigned. */
  hotkey?: string | null;
}

/** Normalize one letter/digit to lowercase; unsupported metadata becomes unassigned. */
export function normalizeHotkey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  return /^[a-z0-9]$/.test(key) ? key : null;
}

/**
 * Resolve one unique key per pad while preserving the old positional defaults.
 *
 * @remarks
 * Explicit keys reserve their letters first; the first duplicate wins and later duplicates
 * become unassigned. A missing legacy key uses its old slot only when free. Never silently
 * move a legacy pad to an unrelated key, and never fill an explicitly unassigned pad.
 * This only repairs shortcut metadata, leaving identities, sounds and recorded hits intact.
 */
export function resolvePadHotkeys<T extends HotkeyPad>(pads: readonly T[]): (string | null)[] {
  const used = new Set<string>();
  const keys = pads.map((pad) => {
    if (pad.hotkey === undefined) return null;
    const key = normalizeHotkey(pad.hotkey);
    if (!key || used.has(key)) return null;
    used.add(key);
    return key;
  });
  pads.forEach((pad, index) => {
    if (pad.hotkey !== undefined) return;
    const key = DEFAULT_PAD_KEYS[index];
    if (key && !used.has(key)) {
      keys[index] = key;
      used.add(key);
    }
  });
  return keys;
}

/** Materialize bindings before editing/reorder/copy so keys remain attached to pad identities. */
export function withPadHotkeys<T extends HotkeyPad>(
  pads: readonly T[],
): (T & { hotkey: string | null })[] {
  const keys = resolvePadHotkeys(pads);
  return pads.map((pad, index) => ({ ...pad, hotkey: keys[index] ?? null }));
}
