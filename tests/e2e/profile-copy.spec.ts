import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { StoredState } from "@/types";

const BOARD_KEY = "fidgetbeatz:v1";

/** Saved customization deliberately includes empty and unavailable catalog entries. */
const customizedBoard: StoredState = {
  version: 1,
  activeProfileId: "qa-copy-custom",
  profiles: [
    {
      id: "qa-copy-custom",
      name: "QA custom copy",
      basePresetId: "classic-drums",
      columns: { base: 2, md: 4, lg: 6 },
      updatedAt: "2026-12-03T00:00:00.000Z",
      pads: [
        {
          id: "qa-kick",
          soundId: "kick-punchy-01",
          label: "My kick",
          color: "cyan",
          volume: 2,
          hotkey: "z",
        },
        {
          id: "qa-empty",
          soundId: null,
          label: "Empty slot",
          color: "pink",
          volume: 0.7,
          hotkey: null,
        },
        {
          id: "qa-missing",
          soundId: "qa-unavailable-sound",
          label: "Lost sound",
          color: "violet",
          volume: 0.4,
          hotkey: "x",
        },
      ],
    },
    {
      id: "qa-copy-other",
      name: "QA other copy",
      basePresetId: "bass",
      columns: { base: 1 },
      updatedAt: "2026-12-03T00:00:00.000Z",
      pads: [
        {
          id: "qa-snare",
          soundId: "snare-crisp-01",
          label: "Other snare",
          color: "orange",
          volume: 0.6,
          hotkey: "v",
        },
      ],
    },
  ],
  settings: { masterVolume: 0.9, focusMode: false, focusLevelLine: false },
};

/** Stub only the feature's clipboard destination and count actual live audio sources. */
async function openCopyFixture(page: Page, mode: "success" | "blocked" | "unavailable") {
  await page.addInitScript(
    ({ board, key, mode }) => {
      if (!sessionStorage.getItem("qa-copy-seeded")) {
        localStorage.setItem(key, JSON.stringify(board));
        localStorage.setItem(
          "fidgetbeatz:studio:v1",
          JSON.stringify({
            version: 1,
            id: "qa-copy-project",
            name: "Untouched recording",
            bpm: 120,
            settings: {
              countInBars: 0,
              metronome: false,
              metronomeVolume: 0.5,
              masterVolume: 0.8,
              padVolume: 0.8,
            },
            layers: [
              {
                id: "qa-copy-layer",
                name: "Untouched layer",
                presetId: "classic-drums",
                offset: 0,
                patternLength: 2,
                volume: 0.7,
                muted: false,
                pads: [
                  {
                    id: "recorded-pad",
                    soundId: "kick-punchy-01",
                    label: "Kick",
                    color: "orange",
                    volume: 0.8,
                    hotkey: "1",
                  },
                ],
                hits: [
                  {
                    id: "recorded-hit",
                    soundId: "kick-punchy-01",
                    padId: "recorded-pad",
                    label: "Kick",
                    color: "orange",
                    time: 0.25,
                    volume: 0.6,
                  },
                ],
              },
            ],
          }),
        );
        sessionStorage.setItem("qa-copy-seeded", "1");
      }
      const probe = { writes: [] as string[], blocked: mode === "blocked", starts: 0 };
      Object.assign(window, { qaCopyProbe: probe });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value:
          mode === "unavailable"
            ? undefined
            : {
                writeText: async (value: string) => {
                  if (probe.blocked) throw new DOMException("Clipboard blocked", "NotAllowedError");
                  probe.writes.push(value);
                },
              },
      });
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
        if (this.context instanceof AudioContext) probe.starts++;
        return start.apply(this, args);
      };
    },
    { board: customizedBoard, key: BOARD_KEY, mode },
  );
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Profile: QA custom copy", exact: true }),
  ).toBeVisible();
}

/** Read isolated clipboard writes without touching the operating-system clipboard. */
async function copyProbe(page: Page) {
  return page.evaluate(
    () =>
      (
        window as typeof window & {
          qaCopyProbe: { writes: string[]; blocked: boolean; starts: number };
        }
      ).qaCopyProbe,
  );
}

/** Extract the public versioned data independently from the surrounding AI instructions. */
function artifactData(text: string) {
  const match = text.match(/```json\n([\s\S]*?)\n```\s*$/);
  expect(match, "copy artifact ends with a complete JSON data block").not.toBeNull();
  return JSON.parse(match![1]!) as {
    schema: string;
    version: number;
    source: string;
    applicationUrl: string;
    profile: {
      id: string;
      name: string;
      basePresetId: string;
      columns: Record<string, number>;
      pads: Array<{
        id: string;
        position: number;
        label: string;
        color: string;
        hotkey: string | null;
        volume: number;
        volumePercent: number;
        soundId: string | null;
        soundStatus: string;
        sound: null | {
          id: string;
          name: string;
          description: string;
          tags: string[];
          durationSeconds: number;
          audioUrl: string;
          pitch: string | null;
        };
      }>;
    };
    listening: { scope: string; volume: number; volumePercent: number };
  };
}

/** Choose the saved-profile copy action through its real dropdown entry. */
async function chooseCopy(page: Page) {
  await page.getByRole("button", { name: /^Profile:/ }).click();
  await page.getByRole("menuitem", { name: "Copy profile for AI", exact: true }).click();
}

/**
 * Compare every stored value without mistaking hydration JSON property order for a content edit.
 * Profiles, settings, Studio hits and unrelated recovery entries must retain their full values.
 */
async function localSnapshot(page: Page) {
  return page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .sort()
        .map((key) => {
          const raw = localStorage.getItem(key)!;
          try {
            return [key, JSON.parse(raw) as unknown];
          } catch {
            return [key, raw];
          }
        }),
    ),
  );
}

test("copying a saved profile preserves customization, explicit missing slots and the active profile after reload", async ({
  page,
}) => {
  await openCopyFixture(page, "success");
  const kickPad = page.getByTestId("pad").first();
  await expect(kickPad).toHaveAccessibleName("My kick");
  await expect(kickPad).toHaveAttribute("aria-keyshortcuts", "z");
  await expect(kickPad).toHaveAccessibleDescription(/Punchy sine-sweep kick/);
  const before = await localSnapshot(page);
  await chooseCopy(page);
  await expect(page.getByRole("status")).toContainText("Copied saved profile for AI.");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect.poll(async () => (await copyProbe(page)).writes.length).toBe(1);
  const data = artifactData((await copyProbe(page)).writes[0]!);
  expect(data).toMatchObject({
    schema: "fidgetbeatz.profile-for-ai",
    version: 1,
    source: "saved-profile",
    listening: { scope: "soundboard", volume: 0.9, volumePercent: 90 },
  });
  expect(data.applicationUrl).toMatch(/^https?:\/\//);
  expect(data.profile).toMatchObject({
    id: "qa-copy-custom",
    name: "QA custom copy",
    basePresetId: "classic-drums",
    columns: { base: 2, md: 4, lg: 6 },
  });
  expect(data.profile.pads).toHaveLength(3);
  expect(data.profile.pads[0]).toMatchObject({
    id: "qa-kick",
    position: 1,
    label: "My kick",
    color: "cyan",
    hotkey: "z",
    volume: 2,
    volumePercent: 200,
    soundId: "kick-punchy-01",
    soundStatus: "known",
  });
  expect(data.profile.pads[0]!.sound).toMatchObject({ id: "kick-punchy-01" });
  const sound = data.profile.pads[0]!.sound!;
  expect(sound.description.length).toBeGreaterThan(20);
  expect(sound.tags.length).toBeGreaterThan(0);
  expect(sound.durationSeconds).toBeGreaterThan(0);
  expect(sound.audioUrl).toMatch(/^https?:\/\/.*\.wav$/);
  expect(data.profile.pads[1]).toMatchObject({
    position: 2,
    label: "Empty slot",
    color: "pink",
    hotkey: null,
    volume: 0.7,
    soundId: null,
    soundStatus: "empty",
    sound: null,
  });
  expect(data.profile.pads[2]).toMatchObject({
    position: 3,
    label: "Lost sound",
    hotkey: "x",
    soundId: "qa-unavailable-sound",
    soundStatus: "unavailable",
    sound: null,
  });
  expect(await localSnapshot(page)).toEqual(before);
  expect((await copyProbe(page)).starts).toBe(0);
  await page.getByRole("button", { name: /^Profile:/ }).click();
  await page.getByRole("menuitemradio", { name: "QA other copy", exact: true }).click();
  await expect
    .poll(async () => ((await localSnapshot(page))[BOARD_KEY] as StoredState).activeProfileId)
    .toBe("qa-copy-other");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Profile: QA other copy", exact: true }),
  ).toBeVisible();
  await chooseCopy(page);
  await expect.poll(async () => (await copyProbe(page)).writes.length).toBe(1);
  const other = artifactData((await copyProbe(page)).writes[0]!);
  expect(other.profile.name).toBe("QA other copy");
  expect(other.profile.pads).toHaveLength(1);
  expect(other.profile.pads[0]).toMatchObject({
    label: "Other snare",
    hotkey: "v",
    color: "orange",
    volume: 0.6,
  });
  await page.setViewportSize({ width: 393, height: 659 });
  await page.getByRole("button", { name: "Edit pads", exact: true }).click();
  await page.getByTestId("edit-pad").first().click();
  const editor = page.getByRole("dialog", { name: "Edit pad", exact: true });
  await expect(
    editor.getByText("Crisp synthetic snare combining a tonal body with band-limited noise.", {
      exact: true,
    }),
  ).toBeVisible();
  await editor.getByRole("button", { name: /^Crisp Snare/ }).click();
  await expect(
    editor
      .getByRole("list", { name: "Snare sounds", exact: true })
      .getByRole("button", { name: "Crisp Snare", exact: true }),
  ).toHaveAccessibleDescription(/Crisp synthetic snare/);
  await page.screenshot({
    animations: "disabled",
    scale: "css",
    path: `/tmp/fidgetbeatz-copy-sound-picker-${test.info().project.name}.png`,
  });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect((await copyProbe(page)).starts).toBe(0);
});

for (const mode of ["blocked", "unavailable"] as const) {
  test(`${mode} clipboard offers selectable read-only copy text with guards, accessible phone fit and focus recovery`, async ({
    page,
  }, testInfo) => {
    await openCopyFixture(page, mode);
    await page.setViewportSize({ width: 393, height: 659 });
    const before = await localSnapshot(page);
    await page.getByRole("button", { name: /^Profile:/ }).click();
    await page.screenshot({
      animations: "disabled",
      scale: "css",
      path: `/tmp/fidgetbeatz-copy-${mode}-${testInfo.project.name}-menu.png`,
    });
    await page.keyboard.press("z");
    expect((await copyProbe(page)).starts).toBe(0);
    await page.getByRole("menuitem", { name: "Copy profile for AI", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Copy profile for AI", exact: true });
    await expect(dialog).toBeVisible();
    const text = dialog.getByRole("textbox", { name: "Profile for AI", exact: true });
    await expect(text).toHaveJSProperty("readOnly", true);
    await expect(text).toBeFocused();
    await page.screenshot({
      animations: "disabled",
      scale: "css",
      path: `/tmp/fidgetbeatz-copy-${mode}-${testInfo.project.name}-dialog.png`,
    });
    const value = await text.inputValue();
    expect(artifactData(value).profile.name).toBe("QA custom copy");
    expect(
      await text.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd]),
    ).toEqual([0, value.length]);
    await page.keyboard.press("z");
    await expect(text).toHaveValue(value);
    expect((await copyProbe(page)).starts).toBe(0);
    expect(await localSnapshot(page)).toEqual(before);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(394);
    await dialog.getByRole("button", { name: "Copy text", exact: true }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: "Copy text", exact: true })).toBeInViewport();
    if (mode === "blocked") {
      await page.evaluate(() => {
        (window as typeof window & { qaCopyProbe: { blocked: boolean } }).qaCopyProbe.blocked =
          false;
      });
      await dialog.getByRole("button", { name: "Copy text", exact: true }).click();
      await expect.poll(async () => (await copyProbe(page)).writes.length).toBe(1);
      expect((await copyProbe(page)).writes[0]).toBe(value);
    } else {
      await dialog.getByRole("button", { name: "Copy text", exact: true }).click();
      await expect(dialog).toBeVisible();
      await expect(text).toHaveValue(value);
    }
    if (await dialog.isVisible())
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Profile:/ })).toBeFocused();
    expect(await localSnapshot(page)).toEqual(before);
    expect((await copyProbe(page)).starts).toBe(0);
  });
}
