import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { StoredState } from "@/types";

const STUDIO_KEY = "fidgetbeatz:studio:v1";
const SOUNDBOARD_KEY = "fidgetbeatz:v1";

type SavedProject = {
  version: number;
  bpm: number;
  settings: { masterVolume: number; padVolume: number };
  layers: Array<{
    id: string;
    name: string;
    offset: number;
    patternLength: number;
    volume: number;
    muted: boolean;
    columns?: { base: number; md?: number; lg?: number };
    pads: Array<{
      id: string;
      soundId: string | null;
      label: string;
      color: string;
      volume: number;
      hotkey?: string | null;
    }>;
    hits: Array<{ id: string; soundId: string; time: number; volume: number }>;
  }>;
};

/** Read the committed editable draft without relying on transient React presentation state. */
async function savedProject(page: Page): Promise<SavedProject> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), STUDIO_KEY);
}

/** Construct valid independent patterns, including coincident hits with different identities. */
function seededProject(layerCount = 1, fullPads = false) {
  return {
    version: 1,
    id: "qa-project",
    name: "QA loops",
    bpm: 120,
    settings: {
      countInBars: 0,
      metronome: false,
      metronomeVolume: 0.5,
      masterVolume: 0.8,
      padVolume: 0.8,
    },
    layers: Array.from({ length: layerCount }, (_, i) => ({
      id: `layer-${i}`,
      name: `QA layer ${i + 1}`,
      presetId: "classic-drums",
      offset: i % 2 ? 2 : 0,
      patternLength: i % 2 ? 6 : 2,
      volume: 1,
      muted: false,
      pads: (fullPads
        ? [
            ["kick-punchy-01", "Kick", "orange"],
            ["snare-crisp-01", "Snare", "yellow"],
            ["hihat-closed-01", "Hat", "cyan"],
            ["kick-deep-01", "Deep Kick", "orange"],
            ["snare-rim-01", "Rim", "yellow"],
            ["hihat-open-01", "Open Hat", "cyan"],
            ["perc-tom-high-01", "Tom Hi", "violet"],
            ["perc-tom-mid-01", "Tom Mid", "violet"],
            ["perc-tom-low-01", "Tom Lo", "violet"],
            ["hihat-pedal-01", "Pedal", "cyan"],
            ["hihat-crash-01", "Crash", "yellow"],
            ["hihat-ride-01", "Ride", "yellow"],
          ]
        : [["kick-punchy-01", "Kick", "orange"]]
      ).map(([soundId, label, color], index) => ({
        id: index === 0 ? `pad-${i}` : `pad-${i}-${index}`,
        soundId,
        label,
        color,
        volume: 0.8,
      })),
      hits: [
        {
          id: `hit-${i}-a`,
          soundId: "kick-punchy-01",
          padId: `pad-${i}`,
          label: "Kick",
          color: "orange",
          time: 0.1,
          volume: 0.8,
        },
        {
          id: `hit-${i}-b`,
          soundId: "kick-punchy-01",
          padId: `pad-${i}`,
          label: "Kick",
          color: "orange",
          time: 0.1,
          volume: 0.6,
        },
      ],
    })),
  };
}

/** Install an isolated draft once so reload and navigation tests exercise real recovery. */
async function seedProject(page: Page, layerCount = 1, fullPads = false) {
  await page.addInitScript(
    ({ key, project }) => {
      if (!sessionStorage.getItem("qa-studio-seeded")) {
        localStorage.setItem(key, JSON.stringify(project));
        sessionStorage.setItem("qa-studio-seeded", "1");
      }
    },
    { key: STUDIO_KEY, project: seededProject(layerCount, fullPads) },
  );
}

/** Read the saved soundboard configuration independently from the Studio draft. */
async function savedSoundboard(page: Page): Promise<StoredState | null> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SOUNDBOARD_KEY);
}

/** Seed a full profile, optionally with a missing sound, for explicit snapshot and recovery checks. */
async function seedCustomSoundboard(page: Page, missingSound = false) {
  const board: StoredState = {
    version: 1,
    activeProfileId: "qa-custom-board",
    profiles: [
      {
        id: "qa-custom-board",
        name: "QA custom board",
        basePresetId: "classic-drums",
        columns: { base: 3, md: 4 },
        updatedAt: "2026-12-03T00:00:00.000Z",
        pads: Array.from({ length: 24 }, (_, index) => ({
          id: `board-pad-${index}`,
          soundId:
            missingSound && index === 0
              ? "missing-profile-sound"
              : index === 23
                ? null
                : index % 2
                  ? "snare-crisp-01"
                  : "kick-punchy-01",
          label: `Custom ${index + 1}`,
          color: index % 2 ? "violet" : "cyan",
          volume: index === 0 ? 2 : 0.7,
        })),
      },
    ],
    settings: { masterVolume: 0.9, focusMode: false, focusLevelLine: false },
  };
  await page.addInitScript(
    ({ key, board }) => {
      if (!sessionStorage.getItem("qa-board-seeded")) {
        localStorage.setItem(key, JSON.stringify(board));
        sessionStorage.setItem("qa-board-seeded", "1");
      }
    },
    { key: SOUNDBOARD_KEY, board },
  );
  return board;
}

/** Check the actual primary hit areas, including disabled Play on an empty draft. */
async function expectPrimaryTransport(page: Page, recordName: "Record" | "Add hits") {
  for (const button of [
    page.getByRole("button", { name: /^(Play|Stop)$/ }),
    page.getByRole("button", { name: recordName, exact: true }),
  ]) {
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    const bounds = await button.boundingBox();
    expect(bounds!.width).toBeGreaterThanOrEqual(52);
    expect(bounds!.height).toBeGreaterThanOrEqual(52);
  }
}

/** Navigate through the shared workspace controls and assert the active recording surface. */
async function openStudio(page: Page) {
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Workspaces", exact: true });
  await expect(navigation.getByRole("tab", { name: "Soundboard", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await navigation.getByRole("tab", { name: "Studio", exact: true }).click();
  await expect(navigation.getByRole("tab", { name: "Studio", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("studio")).toBeVisible();
  await expect(page.getByTestId("studio-pad").first()).toBeVisible();
}

/** Change count-in through its accessible settings control without changing capture state. */
async function timing(page: Page, countIn: string) {
  await page.getByRole("button", { name: /Timing settings$/ }).click();
  await page.getByLabel("Count-in", { exact: true }).selectOption(countIn);
  await page.keyboard.press("Escape");
}

/** Record a real trigger, then await the next-bar commit rather than sleeping for a guessed duration. */
async function recordOneHit(page: Page) {
  await timing(page, "0");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page.getByTestId("studio-pad").first().dispatchEvent("pointerdown", {
    pointerType: "touch",
    button: 0,
  });
  await page.getByRole("button", { name: "Finish loop", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/finishing/i);
  await expect(page.getByRole("button", { name: "Add hits", exact: true })).toBeVisible({
    timeout: 8000,
  });
}

test("Soundboard and Studio use equal gaps between their related rows", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 393, height: 700 },
    { width: 777, height: 854 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByTestId("pad").first()).toBeVisible();
    const boardGaps = await page.evaluate(() => {
      const bounds = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect();
      const setup = bounds(".soundboard-setup-row");
      const display = bounds(".soundboard-meter");
      const divider = bounds(".soundboard-presets");
      const chip = bounds(".soundboard-preset");
      const pad = bounds('[data-testid="pad"]');
      return [
        display.top - setup.bottom,
        divider.top - display.bottom,
        chip.top - divider.top - 1,
        pad.top - chip.bottom,
      ];
    });
    await page.getByRole("tab", { name: "Studio", exact: true }).click();
    await expect(page.getByTestId("studio-pad").first()).toBeVisible();
    const studioGaps = await page.evaluate(() => {
      const selectors = [
        ".studio-view-switch",
        ".studio-selected",
        ".studio-pattern",
        ".studio-preset-row",
        ".studio-pads",
      ];
      const rows = selectors.map((selector) =>
        document.querySelector(selector)!.getBoundingClientRect(),
      );
      return rows.slice(1).map((row, index) => row.top - rows[index]!.bottom);
    });
    // Compare rendered distances across both surfaces, rather than merely checking CSS tokens.
    for (const gap of [...boardGaps, ...studioGaps]) expect(gap).toBeCloseTo(boardGaps[0]!, 1);
    await page.getByRole("tab", { name: "Soundboard", exact: true }).click();
  }
});

test("auditioning a choke sound leaves Studio playback voices running", async ({ page }) => {
  const project = seededProject();
  project.layers[0]!.patternLength = 4;
  project.layers[0]!.pads[0]!.soundId = "bass-sub-c-01";
  project.layers[0]!.hits = Array.from({ length: 40 }, (_, index) => ({
    ...project.layers[0]!.hits[0]!,
    id: `bass-${index}`,
    soundId: "bass-sub-c-01",
    time: index / 10,
    volume: 0.2,
  }));
  await page.addInitScript(
    ({ key, project }) => {
      localStorage.setItem(key, JSON.stringify(project));
      const counts = { starts: 0, stops: 0 };
      Object.defineProperty(window, "qaAuditionCounts", { value: counts });
      const start = AudioBufferSourceNode.prototype.start;
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context instanceof AudioContext) counts.starts++;
        start.apply(this, args);
      };
      AudioBufferSourceNode.prototype.stop = function (...args) {
        if (this.context instanceof AudioContext) counts.stops++;
        stop.apply(this, args);
      };
    },
    { key: STUDIO_KEY, project },
  );
  await openStudio(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await page.getByTestId("hit-row").first().click();
  const counts = () =>
    page.evaluate(() => ({
      ...(window as unknown as { qaAuditionCounts: { starts: number; stops: number } })
        .qaAuditionCounts,
    }));
  await expect.poll(async () => (await counts()).starts).toBeGreaterThan(0);
  const before = await counts();
  await page.getByRole("button", { name: "Audition hit", exact: true }).click();
  await expect.poll(async () => (await counts()).starts).toBeGreaterThan(before.starts);
  expect((await counts()).stops).toBe(before.stops);
});

test("idle audition and view changes preserve the empty project", async ({ page }) => {
  await openStudio(page);
  await page.getByTestId("studio-pad").first().click();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await expect(page.getByTestId("layer-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Pads", exact: true }).click();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Soundboard", exact: true }).click();
  await expect(page.getByTestId("pad")).toHaveCount(12);
});

test("count-in can be canceled without recording audition hits", async ({ page }) => {
  await openStudio(page);
  await timing(page, "2");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/count|start/i);
  await page.getByTestId("studio-pad").first().dispatchEvent("pointerdown", {
    pointerType: "touch",
    button: 0,
  });
  await page.getByRole("button", { name: "Cancel take", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
});

test("record, finish, recover locally and export a real WAV while listening is muted", async ({
  page,
}) => {
  await openStudio(page);
  await recordOneHit(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(1);
  await page.reload();
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Timing settings$/ }).click();
  await page
    .getByRole("spinbutton", { name: "Exact master listening volume percentage" })
    .fill("0");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /STUDIO project menu$/ }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: /download wav/i }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toMatch(/\.wav$/);
  const file = await download.path();
  expect(file).not.toBeNull();
  const bytes = await readFile(file!);
  expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
  expect(bytes.subarray(8, 12).toString()).toBe("WAVE");
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.subarray(44).some((sample) => sample !== 0)).toBe(true);
});

test("Undo last take recovers the layer before a recording", async ({ page }) => {
  await openStudio(page);
  const transport = page.getByRole("region", { name: "Studio transport", exact: true });
  const undo = transport.getByRole("button", { name: "Undo last take", exact: true });
  await expect(undo).toBeDisabled();
  await recordOneHit(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(undo).toBeEnabled();
  for (const viewport of [
    { width: 320, height: 700 },
    { width: 393, height: 844 },
    { width: 700, height: 854 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(undo).toBeInViewport({ ratio: 1 });
    const bounds = await undo.boundingBox();
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole("button", { name: "Recording focus", exact: true }).click();
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "Exit recording focus", exact: true }).click();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
});

test("metronome is grouped with tempo and listening volume adjusts directly", async ({ page }) => {
  await openStudio(page);
  const timingControls = page.getByRole("group", { name: "Tempo and metronome", exact: true });
  const metronome = timingControls.getByRole("button", { name: /^Metronome (On|Off)$/ });
  await expect(timingControls.getByRole("button", { name: /Timing settings$/ })).toBeVisible();
  const original = await metronome.getAttribute("aria-pressed");
  await metronome.click();
  await expect(metronome).toHaveAttribute("aria-pressed", original === "true" ? "false" : "true");
  const volume = page.getByRole("slider", { name: "Listening volume", exact: true });
  await volume.press("Home");
  await expect(volume).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(async () => (await savedProject(page))?.settings.masterVolume).toBe(0);
  await volume.press("End");
  await expect(volume).toHaveAttribute("aria-valuenow", "100");
  // The precise settings control and the always-visible slider share one monitoring value.
  await timingControls.getByRole("button", { name: /Timing settings$/ }).click();
  const percentage = page.getByRole("spinbutton", {
    name: "Exact master listening volume percentage",
    exact: true,
  });
  await percentage.fill("65");
  await percentage.press("Tab");
  await page.keyboard.press("Escape");
  await expect(volume).toHaveAttribute("aria-valuenow", "65");
  await volume.press("ArrowRight");
  await expect(volume).toHaveAttribute("aria-valuenow", "66");
  await expect.poll(async () => (await savedProject(page))?.settings.masterVolume).toBe(0.66);
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(metronome).toBeInViewport({ ratio: 1 });
    await expect(volume).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test("workspace tabs keep exactly one selection and support keyboard activation", async ({
  page,
}) => {
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "Workspace", exact: true });
  const soundboard = tabs.getByRole("tab", { name: "Soundboard", exact: true });
  const studio = tabs.getByRole("tab", { name: "Studio", exact: true });
  await expect(tabs.getByRole("tab")).toHaveCount(2);
  await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
  await soundboard.focus();
  await soundboard.press("ArrowRight");
  await expect(studio).toBeFocused();
  await expect(soundboard).toHaveAttribute("aria-selected", "true");
  await studio.press("Enter");
  await expect(studio).toHaveAttribute("aria-selected", "true");
  await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
  await expect(page.getByRole("tabpanel", { name: "Studio", exact: true })).toBeAttached();
  await expect(studio).toBeFocused();
  await studio.press("Home");
  await expect(soundboard).toBeFocused();
  await soundboard.press("End");
  await expect(studio).toBeFocused();
  await studio.press("ArrowLeft");
  await soundboard.press("Space");
  await expect(soundboard).toHaveAttribute("aria-selected", "true");
  await expect(soundboard).toBeFocused();
  await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
  await expect(page.getByRole("tabpanel", { name: "Soundboard", exact: true })).toBeAttached();
});

test("both tab strips meet flush and Studio views support keyboard switching", async ({ page }) => {
  await openStudio(page);
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    for (const name of ["Workspace", "Studio view"]) {
      const tabs = page.getByRole("tablist", { name, exact: true });
      await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
      const seam = await tabs.getByRole("tab").evaluateAll((elements) => {
        const [left, right] = elements;
        return {
          gap: right!.getBoundingClientRect().left - left!.getBoundingClientRect().right,
          leftRadius: getComputedStyle(left!).borderTopRightRadius,
          rightRadius: getComputedStyle(right!).borderTopLeftRadius,
        };
      });
      expect(seam).toEqual({ gap: 0, leftRadius: "0px", rightRadius: "0px" });
    }
  }
  const tabs = page.getByRole("tablist", { name: "Studio view", exact: true });
  const pads = tabs.getByRole("tab", { name: "Pads", exact: true });
  const layers = tabs.getByRole("tab", { name: "Layers", exact: true });
  await pads.focus();
  await pads.press("ArrowRight");
  await expect(layers).toBeFocused();
  await expect(pads).toHaveAttribute("aria-selected", "true");
  await layers.press("Enter");
  await expect(layers).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Layers", exact: true })).toBeAttached();
  await layers.press("Home");
  await pads.press("Space");
  await expect(pads).toHaveAttribute("aria-selected", "true");
  await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
  await expect(page.getByRole("tabpanel", { name: "Pads", exact: true })).toBeAttached();
});

test("workspace header stays anchored when switching Soundboard and Studio", async ({ page }) => {
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 393, height: 700 },
    { width: 852, height: 393 },
    { width: 777, height: 854 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    const header = page.locator(".workspace-header");
    const navigation = page.getByRole("navigation", { name: "Workspaces", exact: true });
    // Compare actual geometry in both directions, including the wordmark and button row.
    const bounds = async () =>
      Promise.all([
        header.boundingBox(),
        header.locator(".workspace-wordmark").boundingBox(),
        navigation.boundingBox(),
      ]);
    const soundboard = await bounds();
    await navigation.getByRole("tab", { name: "Studio", exact: true }).click();
    await expect(page.getByTestId("studio")).toBeVisible();
    await expect.poll(bounds).toEqual(soundboard);
    await navigation.getByRole("tab", { name: "Soundboard", exact: true }).click();
    await expect(page.getByRole("main", { name: "Soundboard", exact: true })).toBeVisible();
    await expect.poll(bounds).toEqual(soundboard);
  }
});

test("Studio controls remain reachable in portrait and landscape", async ({ page }) => {
  await openStudio(page);
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expectPrimaryTransport(page, "Record");
    await page.getByTestId("studio-pad").last().scrollIntoViewIfNeeded();
    const bounds = await page.getByTestId("studio-pad").last().boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(64);
    expect(bounds?.height).toBeGreaterThanOrEqual(64);
    // Recording must stay operable while playing the lower rows, not require leaving the pads.
    await expect(page.getByRole("button", { name: /^(Play|Stop)$/ })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Record", exact: true })).toBeInViewport({
      ratio: 1,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await recordOneHit(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expectPrimaryTransport(page, "Add hits");
  }
});

test("Studio and settings pass accessibility checks", async ({ page }) => {
  await seedProject(page, 1, true);
  await openStudio(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const audit = async () => {
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
    );
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
    ).toEqual([]);
  };
  await audit();
  await page.getByRole("button", { name: /Timing settings$/ }).click();
  await audit();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await audit();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await page.getByText("Timing correction", { exact: true }).click();
  await audit();
});

test("30 layers scroll without hiding transport or collapsing pad targets", async ({ page }) => {
  await seedProject(page, 30);
  await openStudio(page);
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await expect(page.getByTestId("layer-row")).toHaveCount(30);
  await page.getByTestId("layer-row").last().scrollIntoViewIfNeeded();
  await expect(page.getByTestId("layer-row").last()).toBeInViewport();
  await expect(page.getByRole("tab", { name: "Pads", exact: true })).toHaveCount(1);
  await expect(page.getByRole("tab", { name: "Pads", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await savedProject(page)).layers).toHaveLength(30);
});

test("a damaged local Studio draft is reported and preserved", async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, "{damaged Studio draft");
  }, STUDIO_KEY);
  await openStudio(page);
  await expect(
    page.getByText(/local draft.*unavailable|draft.*damaged|recovery.*unavailable/i),
  ).toBeVisible();
  await page.getByTestId("studio-pad").first().click();
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  expect(await page.evaluate((key) => localStorage.getItem(key), STUDIO_KEY)).toBe(
    "{damaged Studio draft",
  );
});

test("storage failure is visible while the Studio remains usable", async ({ page }) => {
  await page.addInitScript((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new DOMException("Quota full", "QuotaExceededError");
      original.call(this, name, value);
    };
  }, STUDIO_KEY);
  await openStudio(page);
  await timing(page, "0");
  await expect(page.getByText(/local storage is full or unavailable/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeEnabled();
});

test("non-dividing patterns keep independent phase across the displayed song boundary", async ({
  page,
}) => {
  const project = seededProject(2);
  project.bpm = 240;
  project.layers[0]!.patternLength = 3;
  project.layers[1]!.patternLength = 8;
  project.layers[1]!.offset = 1;
  await page.addInitScript(
    ({ key, project }) => localStorage.setItem(key, JSON.stringify(project)),
    { key: STUDIO_KEY, project },
  );
  await page.addInitScript(() => {
    const audioStarts: number[] = [];
    Object.defineProperty(window, "qaStudioStarts", { value: audioStarts });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.context instanceof AudioContext) audioStarts.push(when);
      if (duration === undefined) original.call(this, when, offset);
      else original.call(this, when, offset, duration);
    };
  });
  await openStudio(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const starts = () =>
    page.evaluate(() => (window as unknown as { qaStudioStarts: number[] }).qaStudioStarts);
  await expect
    .poll(async () => (await starts()).length, { timeout: 12000 })
    .toBeGreaterThanOrEqual(12);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const scheduled = await starts();
  const first = Math.min(...scheduled);
  const groups = scheduled.reduce<Record<string, number>>((result, time) => {
    const relative = Math.round((time - first) * 1000) / 1000;
    result[String(relative)] = (result[String(relative)] ?? 0) + 1;
    return result;
  }, {});
  // At 240 BPM, a 3-bar pattern repeats at 0,3,6,9; the offset 8-bar pattern is at 1,9.
  // The 8-second song display wrap must not restart the 3-bar pattern at 8.
  expect(groups["0"]).toBe(2);
  expect(groups["1"]).toBe(2);
  expect(groups["3"]).toBe(2);
  expect(groups["6"]).toBe(2);
  expect(groups["9"]).toBe(4);
  expect(groups["8"]).toBeUndefined();
});

test("overlapping hits retain identity; volume editing, deletion and Undo affect one hit", async ({
  page,
}) => {
  await seedProject(page);
  await openStudio(page);
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(2);
  await page.getByTestId("hit-row").first().click();
  await page.getByRole("spinbutton", { name: "Exact individual hit volume percentage" }).fill("35");
  await expect.poll(async () => (await savedProject(page)).layers[0]!.hits[0]!.volume).toBe(0.35);
  expect((await savedProject(page)).layers[0]!.hits[1]!.volume).toBe(0.6);
  await page.getByRole("button", { name: "Delete hit", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(1);
  expect((await savedProject(page)).layers[0]!.hits[0]!.id).toBe("hit-0-b");
  await page.getByRole("button", { name: /^Undo / }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(2);
  expect((await savedProject(page)).layers[0]!.hits.map((hit) => hit.id)).toEqual([
    "hit-0-a",
    "hit-0-b",
  ]);
  await page.getByTestId("hit-row").first().click();
  await page.getByText("Timing correction", { exact: true }).click();
  await page.getByRole("spinbutton", { name: "Hit time in seconds", exact: true }).fill("1.234");
  await page.getByRole("spinbutton", { name: "Hit time in seconds", exact: true }).press("Tab");
  await expect.poll(async () => (await savedProject(page)).layers[0]!.hits[0]!.time).toBe(1.234);
  expect((await savedProject(page)).layers[0]!.hits[1]!.time).toBe(0.1);
  await page.getByRole("button", { name: "Undo Edit hit", exact: true }).click();
  expect((await savedProject(page)).layers[0]!.hits[0]!.time).toBe(0.1);
});

test("a later take starts at the next bar with its own offset and preserves recorded sounds", async ({
  page,
}) => {
  const draft = seededProject();
  draft.layers[0]!.patternLength = 16;
  await page.addInitScript(
    ({ key, project }) => localStorage.setItem(key, JSON.stringify(project)),
    { key: STUDIO_KEY, project: draft },
  );
  await openStudio(page);
  const original = (await savedProject(page)).layers[0]!;
  original.pads[0]!.hotkey = "1";
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "+ Layer", exact: true }).click();
  await page.getByRole("combobox", { name: "Layer source", exact: true }).selectOption("presets");
  await page.getByLabel("Soundboard preset", { exact: true }).selectOption("bass");
  await page.getByRole("button", { name: "Create layer", exact: true }).click();
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/next bar/i);
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i, { timeout: 5000 });
  await page
    .getByTestId("studio-pad")
    .first()
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await page.getByRole("button", { name: "Finish loop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add hits", exact: true })).toBeVisible({
    timeout: 5000,
  });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await savedProject(page)).layers[1]!.hits.length).toBe(1);
  const project = await savedProject(page);
  expect(project.layers[0]!).toEqual(original);
  expect(project.layers[1]!.offset).toBeGreaterThanOrEqual(0);
  expect(project.layers[1]!.offset).toBeLessThan(project.layers[1]!.patternLength);
  expect(project.layers[1]!.offset % 2).toBeCloseTo(0, 6);
  expect(project.layers[1]!.hits[0]!.soundId).toMatch(/^bass/);
});

test("pad default volume affects future hits while recorded hit volumes stay unchanged", async ({
  page,
}) => {
  await seedProject(page);
  await openStudio(page);
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Pad settings", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Exact kick default volume percentage" }).fill("30");
  await page.keyboard.press("Escape");
  expect((await savedProject(page)).layers[0]!.hits.map((hit) => hit.volume)).toEqual([0.8, 0.6]);
  await page.getByRole("button", { name: "Add hits", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page
    .getByTestId("studio-pad")
    .first()
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await page.getByRole("button", { name: "Finish loop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add hits", exact: true })).toBeVisible({
    timeout: 5000,
  });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await savedProject(page)).layers[0]!.hits.length).toBe(3);
  expect((await savedProject(page)).layers[0]!.hits.map((hit) => hit.volume)).toEqual([
    0.8, 0.6, 0.3,
  ]);
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Exact layer volume percentage" }).fill("40");
  await page.getByRole("checkbox", { name: "Mute layer", exact: true }).check();
  const mixed = (await savedProject(page)).layers[0]!;
  expect(mixed.volume).toBe(0.4);
  expect(mixed.muted).toBe(true);
  expect(mixed.hits.map((hit) => hit.volume)).toEqual([0.8, 0.6, 0.3]);
});

test("replacement and clearing are explicit and recoverable", async ({ page }) => {
  await seedProject(page);
  await openStudio(page);
  const original = (await savedProject(page)).layers[0]!;
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Replace take", exact: true }).click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText("Replace this take?");
  await confirmation.getByRole("button", { name: "Keep", exact: true }).click();
  expect((await savedProject(page)).layers[0]).toEqual(original);
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Replace take", exact: true }).click();
  await confirmation.getByRole("button", { name: "Replace take", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page.getByRole("button", { name: "Cancel take", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  expect((await savedProject(page)).layers[0]).toEqual(original);
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Clear layer", exact: true }).click();
  await confirmation.getByRole("button", { name: "Clear layer", exact: true }).click();
  await expect.poll(async () => (await savedProject(page)).layers[0]!.hits.length).toBe(0);
  await page.getByRole("button", { name: /STUDIO project menu$/ }).click();
  await page.getByRole("button", { name: "Undo Clear layer", exact: true }).click();
  original.pads[0]!.hotkey = "1";
  expect((await savedProject(page)).layers[0]).toEqual(original);
});

test("clearing the longest layer shrinks the song while preserving the layer and its settings", async ({
  page,
}) => {
  await seedProject(page, 2);
  await openStudio(page);
  await expect(page.locator(".studio-clock")).toContainText("Song 6.0s");
  await page.getByLabel("Selected layer", { exact: true }).selectOption("layer-1");
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Clear layer", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Clear layer", exact: true })
    .click();
  await expect(page.locator(".studio-clock")).toContainText("Song 2.0s");
  const project = await savedProject(page);
  expect(project.layers).toHaveLength(2);
  expect(project.layers[1]!.patternLength).toBe(6);
  expect(project.layers[1]!.name).toBe("QA layer 2");
  expect(project.layers[1]!.hits).toEqual([]);
  await page.getByRole("button", { name: /STUDIO project menu$/ }).click();
  await page.getByRole("button", { name: "Undo Clear layer", exact: true }).click();
  await expect(page.locator(".studio-clock")).toContainText("Song 6.0s");
});

test("page interruption discards only the unfinished take", async ({ page }) => {
  await seedProject(page);
  await openStudio(page);
  const original = (await savedProject(page)).layers;
  await page.getByRole("button", { name: "Add hits", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page
    .getByTestId("studio-pad")
    .first()
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByText(/recording interrupted/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  expect((await savedProject(page)).layers).toEqual(original);
});

test("WAV rendering failure is visible and the editable draft survives", async ({ page }) => {
  await seedProject(page);
  await page.route("**/sounds/**", (route) => route.abort());
  await openStudio(page);
  const original = (await savedProject(page)).layers;
  await page.getByRole("button", { name: /STUDIO project menu$/ }).click();
  await page.getByRole("button", { name: "Download WAV", exact: true }).click();
  await expect(page.getByText(/WAV export failed/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download WAV", exact: true })).toBeEnabled();
  expect((await savedProject(page)).layers).toEqual(original);
});

test("capture Soundboard and Studio views at portrait, landscape and desktop sizes", async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium" || browserName !== "chromium",
    "one screenshot set per final build",
  );
  await seedProject(page, 2, true);
  await openStudio(page);
  // An intentionally hidden form label also detects a missing Tailwind utility pipeline.
  expect(
    (await page.locator('label[for="studio-layer-select"]').boundingBox())!.width,
  ).toBeLessThanOrEqual(1);
  for (const [name, viewport] of [
    ["portrait", { width: 393, height: 844 }],
    ["landscape", { width: 852, height: 393 }],
    ["desktop", { width: 1440, height: 1000 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.getByTestId("studio-pad").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/fidgetbeatz-studio-${name}-pads.png`, fullPage: true });
    await page.getByRole("tab", { name: "Layers", exact: true }).click();
    await page.getByTestId("layer-row").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/fidgetbeatz-studio-${name}-layers.png`, fullPage: true });
    await page.getByRole("tab", { name: "Pads", exact: true }).click();
  }
  await page.getByRole("tab", { name: "Soundboard", exact: true }).click();
  await expect(page.getByTestId("pad")).toHaveCount(12);
  for (const [name, viewport] of [
    ["portrait", { width: 393, height: 844 }],
    ["landscape", { width: 852, height: 393 }],
    ["desktop", { width: 1440, height: 1000 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.getByTestId("pad").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/fidgetbeatz-soundboard-${name}.png`, fullPage: true });
  }
});

test("changing a layer's pad preset and pad color preserves recorded sound snapshots", async ({
  page,
}) => {
  await seedProject(page);
  await openStudio(page);
  const originalHits = (await savedProject(page)).layers[0]!.hits;
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  const name = page.getByRole("textbox", { name: "Layer name", exact: true });
  await name.fill("New");
  await name.press("End");
  await name.pressSequentially(" Bass");
  await expect(name).toHaveValue("New Bass");
  await name.press("Tab");
  await expect.poll(async () => (await savedProject(page)).layers[0]!.name).toBe("New Bass");
  await page.getByRole("combobox", { name: "Pad preset", exact: true }).selectOption("bass");
  expect((await savedProject(page)).layers[0]!.hits).toEqual(originalHits);
  expect((await savedProject(page)).layers[0]!.pads[0]!.soundId).toMatch(/^bass/);
  await page.getByRole("button", { name: "Pad settings", exact: true }).click();
  await page
    .getByRole("combobox", { name: /pad color$/ })
    .first()
    .selectOption("cyan");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("studio-pad").first()).toHaveAttribute("data-color", "cyan");
  expect((await savedProject(page)).layers[0]!.hits).toEqual(originalHits);
});

test("workspace navigation preserves saved profiles and auditions never record Studio events", async ({
  page,
}) => {
  await seedProject(page);
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByTestId("pad")).toHaveCount(12);
  await expect(page.getByRole("button", { name: /^(Record|Add hits|Finish loop)$/ })).toHaveCount(
    0,
  );
  const original = await savedProject(page);
  const navigation = page.getByRole("navigation", { name: "Workspaces", exact: true });
  await expect(navigation.getByRole("tab", { name: "Soundboard", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("button", { name: /^Profile:/ }).click();
  await page.getByRole("menuitemradio", { name: "My Synthwave", exact: true }).click();
  await page.getByRole("button", { name: "Edit pads", exact: true }).click();
  await page.getByRole("button", { name: "Add pad", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("pad")).toHaveCount(17);
  // Board persistence is debounced; wait for the saved edit, not merely the updated grid.
  await expect
    .poll(async () => {
      const board = await savedSoundboard(page);
      return board?.profiles.find((profile) => profile.id === board.activeProfileId)?.pads.length;
    })
    .toBe(17);
  const board = (await savedSoundboard(page))!;
  const profile = board.profiles.find((p) => p.id === board.activeProfileId)!;
  await page
    .getByTestId("pad")
    .first()
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await expect(page.getByTestId("sound-display")).toHaveAttribute(
    "data-last-sound",
    profile.pads[0]!.soundId!,
  );
  expect(await savedProject(page)).toEqual(original);
  await navigation.getByRole("tab", { name: "Studio", exact: true }).click();
  await expect(navigation.getByRole("tab", { name: "Studio", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("studio-pad")).toHaveCount(1);
  expect(await savedProject(page)).toEqual(original);
  await navigation.getByRole("tab", { name: "Soundboard", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Profile: My Synthwave", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("pad")).toHaveCount(17);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Profile: My Synthwave", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("pad")).toHaveCount(17);
  expect(await savedProject(page)).toEqual(original);
});

test("Layers exposes exactly one Pads return control while view changes preserve the project", async ({
  page,
}) => {
  await seedProject(page, 2, true);
  await openStudio(page);
  const original = await savedProject(page);
  for (const viewport of [
    { width: 393, height: 844 },
    { width: 852, height: 393 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    const view = page.getByRole("navigation", { name: "Studio view", exact: true });
    await expect(view.getByRole("tab", { name: "Pads", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await view.getByRole("tab", { name: "Layers", exact: true }).click();
    await expect(view.getByRole("tab", { name: "Layers", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const back = page.getByRole("tab", { name: "Pads", exact: true });
    await expect(back).toHaveCount(1);
    await expect(page.getByRole("button", { name: /Return to pads/i })).toHaveCount(0);
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeInViewport();
    await back.click();
    await expect(view.getByRole("tab", { name: "Pads", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await savedProject(page)).toEqual(original);
  }
});

test("a saved 24-pad soundboard imports explicitly with gain snapshots independent of later edits", async ({
  page,
}, testInfo) => {
  await seedProject(page);
  const board = await seedCustomSoundboard(page);
  await openStudio(page);
  expect((await savedProject(page)).layers).toHaveLength(1);
  await page.getByRole("button", { name: "+ Layer", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Layer source", exact: true })).toHaveValue(
    "profiles",
  );
  expect((await savedProject(page)).layers).toHaveLength(1);
  await page
    .getByRole("combobox", { name: "Layer source", exact: true })
    .selectOption({ label: "Saved soundboards" });
  await page
    .getByRole("combobox", { name: "Saved soundboard", exact: true })
    .selectOption(board.activeProfileId);
  await page.getByRole("button", { name: "Create layer", exact: true }).click();
  await expect(page.getByTestId("studio-pad")).toHaveCount(24);
  // Capture actual scroll ownership at the release pad limit for the independent layout review.
  await page.getByTestId("studio-pad").last().scrollIntoViewIfNeeded();
  const geometry = {
    viewport: page.viewportSize(),
    play: await page.getByRole("button", { name: "Play", exact: true }).boundingBox(),
    record: await page.getByRole("button", { name: "Record", exact: true }).boundingBox(),
    scrolling: await page.getByTestId("studio").evaluate((root) =>
      [root, ...root.querySelectorAll("*")]
        .filter((element) => element.scrollTop > 0)
        .map((element) => ({
          className: element.className,
          scrollTop: element.scrollTop,
          clientHeight: element.clientHeight,
          scrollHeight: element.scrollHeight,
        })),
    ),
  };
  await testInfo.attach("24-pad-transport-geometry", {
    body: JSON.stringify(geometry, null, 2),
    contentType: "application/json",
  });
  await page.screenshot({
    path: `/tmp/fidgetbeatz-studio-${testInfo.project.name}-24pads-scroll.png`,
    fullPage: true,
  });
  console.log("24-PAD TRANSPORT", JSON.stringify({ project: testInfo.project.name, ...geometry }));
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeInViewport({
    ratio: 1,
  });
  const copiedPads = (await savedProject(page)).layers[1]!.pads;
  const configuration = (pad: {
    soundId: string | null;
    label: string;
    color: string;
    volume?: number;
  }) => ({ soundId: pad.soundId, label: pad.label, color: pad.color, volume: pad.volume });
  expect(copiedPads.map(configuration)).toEqual(board.profiles[0]!.pads.map(configuration));
  expect((await savedProject(page)).layers[1]!.columns).toEqual(board.profiles[0]!.columns);
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Pad settings", exact: true }).click();
  const padGain = page.getByRole("spinbutton", {
    name: "Exact custom 1 default volume percentage",
    exact: true,
  });
  await expect(padGain).toHaveValue("200");
  await expect(padGain).toHaveAttribute("max", "200");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page
    .getByTestId("studio-pad")
    .first()
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await page.getByTestId("studio-pad").nth(22).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("button", { name: "Finish loop", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await page
    .getByTestId("studio-pad")
    .nth(22)
    .dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  await page.getByRole("button", { name: "Finish loop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add hits", exact: true })).toBeVisible({
    timeout: 5000,
  });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const imported = (await savedProject(page)).layers[1]!;
  expect(imported.hits[0]!.volume).toBe(2);
  expect(imported.hits[0]!.soundId).toBe("kick-punchy-01");
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  const hitGain = page.getByRole("spinbutton", {
    name: "Exact individual hit volume percentage",
    exact: true,
  });
  await expect(hitGain).toHaveValue("200");
  await expect(hitGain).toHaveAttribute("max", "200");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Soundboard", exact: true }).click();
  await expect(page.getByTestId("pad")).toHaveCount(24);
  await page.getByRole("button", { name: "Edit pads", exact: true }).click();
  await page.getByTestId("edit-pad").first().click();
  const gain = page.getByRole("slider", { name: "Pad volume", exact: true });
  await gain.focus();
  await gain.press("Home");
  await gain.press("ArrowRight");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => {
      const edited = await savedSoundboard(page);
      return edited?.profiles.find((profile) => profile.id === board.activeProfileId)?.pads[0]
        ?.volume;
    })
    .toBe(0.01);
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  expect((await savedProject(page)).layers[1]).toEqual(imported);
});

test("unavailable sounds reject a saved-board import without damaging Studio recovery", async ({
  page,
}) => {
  await seedProject(page);
  const board = await seedCustomSoundboard(page, true);
  await openStudio(page);
  const original = await savedProject(page);
  await page.getByRole("button", { name: "+ Layer", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Saved soundboard", exact: true })
    .selectOption(board.activeProfileId);
  await page.getByRole("button", { name: "Create layer", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "This soundboard has unavailable sounds" }),
  ).toBeVisible();
  expect(await savedProject(page)).toEqual(original);
  await page.reload();
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await expect(page.getByTestId("studio")).toBeVisible();
  expect(await savedProject(page)).toEqual(original);
  await expect(
    page.getByRole("alert").filter({ hasText: /damaged|unsupported|recovery is unavailable/i }),
  ).toHaveCount(0);
});

/** Observe real live sample starts and Studio hit flashes while leaving application state untouched. */
async function installStudioKeyboardProbe(page: Page) {
  await page.addInitScript(() => {
    const probe = { starts: 0, flashes: [] as Array<{ index: number; shortcut: string | null }> };
    Object.defineProperty(window, "qaStudioKeyboard", { value: probe });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.context instanceof AudioContext) probe.starts++;
      if (duration === undefined) original.call(this, when, offset);
      else original.call(this, when, offset, duration);
    };
    new MutationObserver((records) => {
      for (const record of records) {
        const pad = record.target as HTMLElement;
        if (pad.getAttribute("data-testid") !== "studio-pad" || !pad.hasAttribute("data-hit"))
          continue;
        probe.flashes.push({
          index: [...document.querySelectorAll('[data-testid="studio-pad"]')].indexOf(pad),
          shortcut: pad.getAttribute("aria-keyshortcuts"),
        });
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-hit"] });
  });
}

/** Read audio and feedback evidence after keyboard dispatch has completed. */
async function studioKeyboardProbe(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          qaStudioKeyboard: {
            starts: number;
            flashes: Array<{ index: number; shortcut: string | null }>;
          };
        }
      ).qaStudioKeyboard,
  );
}

/** Match a Studio pad's visible badge to its accessible and functional key binding. */
async function expectStudioPadKey(page: Page, index: number, key: string | null) {
  const pad = page.getByTestId("studio-pad").nth(index);
  const badge = pad.locator("..").locator("kbd");
  if (key === null) {
    await expect(pad).not.toHaveAttribute("aria-keyshortcuts", /.+/);
    await expect(badge).toHaveCount(0);
  } else {
    await expect(pad).toHaveAttribute("aria-keyshortcuts", key);
    await expect(badge).toHaveText(key.toUpperCase());
    await expect(badge).toBeVisible();
  }
}

test("Studio imports keyboard snapshots and routes shortcuts only to the selected Pads layer", async ({
  page,
}) => {
  await installStudioKeyboardProbe(page);
  await seedCustomSoundboard(page);
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Edit pads", exact: true }).click();
  for (const [index, key] of [
    [0, "z"],
    [1, ""],
  ] as const) {
    await page.getByTestId("edit-pad").nth(index).click();
    await page.getByRole("combobox", { name: "Keyboard shortcut", exact: true }).selectOption(key);
    await page.getByRole("button", { name: "Done", exact: true }).click();
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await savedSoundboard(page))?.profiles[0]?.pads[0]?.hotkey)
    .toBe("z");
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await expectStudioPadKey(page, 0, "1");
  await page.keyboard.press("z");
  expect((await studioKeyboardProbe(page)).starts).toBe(0);
  await page.getByRole("button", { name: "+ Layer", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Saved soundboard", exact: true })
    .selectOption("qa-custom-board");
  await page.getByRole("button", { name: "Create layer", exact: true }).click();
  await expectStudioPadKey(page, 0, "z");
  await expectStudioPadKey(page, 1, null);
  const project = await savedProject(page);
  const originalLayerId = project.layers[0]!.id;
  const importedLayerId = project.layers[1]!.id;
  expect(project.layers[1]!.pads[0]!.hotkey).toBe("z");
  expect(project.layers[1]!.pads[1]!.hotkey).toBeNull();
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("z");
  await expect.poll(async () => (await studioKeyboardProbe(page)).starts).toBe(1);
  expect((await studioKeyboardProbe(page)).flashes.at(-1)).toEqual({ index: 0, shortcut: "z" });
  await page.keyboard.press("2");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  const selection = page.getByRole("combobox", { name: "Selected layer", exact: true });
  await selection.focus();
  await page.keyboard.press("z");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await selection.selectOption(originalLayerId);
  await expectStudioPadKey(page, 0, "1");
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("z");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await page.keyboard.press("1");
  expect((await studioKeyboardProbe(page)).starts).toBe(2);
  await selection.selectOption(importedLayerId);
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("z");
  expect((await studioKeyboardProbe(page)).starts).toBe(3);
  expect((await savedProject(page)).layers.every((layer) => layer.hits.length === 0)).toBe(true);
  await page.getByRole("tab", { name: "Soundboard", exact: true }).click();
  await page.getByRole("button", { name: "Edit pads", exact: true }).click();
  await page.getByTestId("edit-pad").first().click();
  await page.getByRole("combobox", { name: "Keyboard shortcut", exact: true }).selectOption("x");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await savedSoundboard(page))?.profiles[0]?.pads[0]?.hotkey)
    .toBe("x");
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Selected layer", exact: true })
    .selectOption(importedLayerId);
  await expectStudioPadKey(page, 0, "z");
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("x");
  expect((await studioKeyboardProbe(page)).starts).toBe(3);
  await page.keyboard.press("z");
  expect((await studioKeyboardProbe(page)).starts).toBe(4);
  expect((await savedProject(page)).layers[1]!.pads[0]!.hotkey).toBe("z");
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Pad settings", exact: true }).click();
  const shortcut = page.getByRole("combobox", { name: "Custom 1 keyboard shortcut", exact: true });
  await expect(shortcut.locator('option[value="3"]')).toHaveJSProperty("disabled", true);
  await shortcut.selectOption("");
  await page.keyboard.press("Escape");
  await expectStudioPadKey(page, 0, null);
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("button", { name: "Pad settings", exact: true }).click();
  await shortcut.selectOption("v");
  await page.keyboard.press("Escape");
  await expectStudioPadKey(page, 0, "v");
  await page.reload();
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Selected layer", exact: true })
    .selectOption(importedLayerId);
  await expectStudioPadKey(page, 0, "v");
  expect((await savedProject(page)).layers[1]!.pads[0]!.hotkey).toBe("v");
  expect((await savedSoundboard(page))?.profiles[0]?.pads[0]?.hotkey).toBe("x");
});

test("Studio keyboard recording captures one hit per gesture and suppresses inactive input contexts", async ({
  page,
}) => {
  await installStudioKeyboardProbe(page);
  const project = seededProject(1, true);
  project.layers[0]!.hits = [];
  await page.addInitScript(
    ({ key, project }) => localStorage.setItem(key, JSON.stringify(project)),
    { key: STUDIO_KEY, project },
  );
  await openStudio(page);
  await expectStudioPadKey(page, 0, "1");
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("1");
  await expect.poll(async () => (await studioKeyboardProbe(page)).starts).toBe(1);
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.keyboard.press("1");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await page.getByRole("tab", { name: "Pads", exact: true }).click();
  await page.getByRole("button", { name: /^Layer menu/ }).click();
  await page.getByRole("textbox", { name: "Layer name", exact: true }).fill("123 keyboard");
  await page.keyboard.press("1");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Timing settings$/ }).click();
  await page.keyboard.press("1");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Selected layer", exact: true }).focus();
  await page.keyboard.press("1");
  expect((await studioKeyboardProbe(page)).starts).toBe(1);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByTestId("studio-status")).toContainText(/recording/i);
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.down("1");
  await page.keyboard.down("1");
  await page.keyboard.up("1");
  await page.getByRole("tab", { name: "Layers", exact: true }).click();
  await page.keyboard.press("1");
  await page.getByRole("tab", { name: "Pads", exact: true }).click();
  for (const flag of ["ctrlKey", "altKey", "metaKey", "shiftKey", "isComposing"]) {
    await page.locator("body").dispatchEvent("keydown", { key: "1", [flag]: true });
  }
  expect((await studioKeyboardProbe(page)).starts).toBe(2);
  await page.getByTestId("studio-pad").first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  expect((await studioKeyboardProbe(page)).starts).toBe(4);
  expect((await studioKeyboardProbe(page)).flashes.slice(-3)).toEqual([
    { index: 0, shortcut: "1" },
    { index: 0, shortcut: "1" },
    { index: 0, shortcut: "1" },
  ]);
  await page.getByRole("button", { name: "Finish loop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add hits", exact: true })).toBeVisible({
    timeout: 5000,
  });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const hits = (await savedProject(page)).layers[0]!.hits;
  expect(hits).toHaveLength(3);
  expect(new Set(hits.map((hit) => hit.id)).size).toBe(3);
  expect(hits.every((hit) => hit.soundId === "kick-punchy-01")).toBe(true);
});
