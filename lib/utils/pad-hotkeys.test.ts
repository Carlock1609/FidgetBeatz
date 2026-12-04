import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAD_KEYS,
  PAD_HOTKEY_OPTIONS,
  normalizeHotkey,
  resolvePadHotkeys,
  withPadHotkeys,
} from "./pad-hotkeys";

describe("pad hotkeys", () => {
  it("retains all 24 legacy slot keys and offers every letter/digit once", () => {
    expect(resolvePadHotkeys(Array.from({ length: 24 }, () => ({ hotkey: undefined })))).toEqual(
      DEFAULT_PAD_KEYS,
    );
    expect(new Set(PAD_HOTKEY_OPTIONS).size).toBe(36);
    expect(PAD_HOTKEY_OPTIONS.every((key) => /^[a-z0-9]$/.test(key))).toBe(true);
  });
  it("normalizes letters but rejects commands, punctuation and malformed metadata", () => {
    expect(normalizeHotkey(" Z ")).toBe("z");
    for (const invalid of ["Enter", " ", ";", "Ctrl+Q", 1, {}, null, undefined])
      expect(normalizeHotkey(invalid)).toBeNull();
  });
  it("reserves explicit keys, clears later duplicates and preserves explicit unassignment", () => {
    expect(
      resolvePadHotkeys([
        { hotkey: "2" },
        { hotkey: undefined },
        { hotkey: "2" },
        { hotkey: null },
        { hotkey: "Z" },
      ]),
    ).toEqual(["2", null, null, null, "z"]);
  });
  it("materializes defaults before reorder/removal without changing pad identity or sound", () => {
    const pads = withPadHotkeys([
      { id: "a", soundId: "kick", hotkey: undefined },
      { id: "b", soundId: "snare", hotkey: undefined },
    ]);
    expect(resolvePadHotkeys([pads[1]!, pads[0]!])).toEqual(["2", "1"]);
    expect(resolvePadHotkeys([pads[1]!])).toEqual(["2"]);
    expect(pads[0]).toEqual({ id: "a", soundId: "kick", hotkey: "1" });
  });
});
