import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const STUDIO_KEY = "fidgetbeatz:studio:v1";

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
    pads: Array<{ id: string; soundId: string; label: string; color: string; volume: number }>;
    hits: Array<{ id: string; soundId: string; time: number; volume: number }>;
  }>;
};

async function savedProject(page: Page): Promise<SavedProject> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), STUDIO_KEY);
}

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

async function openStudio(page: Page) {
  await page.route(/^(?!http:\/\/localhost:4173).*/, (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await expect(page.getByTestId("studio")).toBeVisible();
  await expect(page.getByTestId("studio-pad").first()).toBeVisible();
}

async function timing(page: Page, countIn: string) {
  await page.getByRole("button", { name: /Timing settings$/ }).click();
  await page.getByLabel("Count-in", { exact: true }).selectOption(countIn);
  await page.keyboard.press("Escape");
}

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

test("idle audition and view changes preserve the empty project", async ({ page }) => {
  await openStudio(page);
  await page.getByTestId("studio-pad").first().click();
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await expect(page.getByTestId("layer-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Return to pads" }).first().click();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Soundboard", exact: true }).click();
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
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
});

test("record, finish, recover locally and export a real WAV while listening is muted", async ({
  page,
}) => {
  await openStudio(page);
  await recordOneHit(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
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
  await recordOneHit(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: "Undo last take", exact: true }).click();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await expect(page.getByTestId("hit-row")).toHaveCount(0);
});

test("Studio controls remain reachable in portrait and landscape", async ({ page }) => {
  await openStudio(page);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("button", { name: "Record", exact: true })).toBeInViewport();
    await page.getByTestId("studio-pad").last().scrollIntoViewIfNeeded();
    const bounds = await page.getByTestId("studio-pad").last().boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(64);
    expect(bounds?.height).toBeGreaterThanOrEqual(64);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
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
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await audit();
  await page.getByRole("button", { name: "Edit hits", exact: true }).click();
  await page.getByText("Timing correction", { exact: true }).click();
  await audit();
});

test("30 layers scroll without hiding transport or collapsing pad targets", async ({ page }) => {
  await seedProject(page, 30);
  await openStudio(page);
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
  await expect(page.getByTestId("layer-row")).toHaveCount(30);
  await page.getByTestId("layer-row").last().scrollIntoViewIfNeeded();
  await expect(page.getByTestId("layer-row").last()).toBeInViewport();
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
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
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
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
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
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "+ Layer", exact: true }).click();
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
  await page.getByRole("button", { name: "Default pad volume", exact: true }).click();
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
  await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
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
  const original = (await savedProject(page)).layers[0];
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

test("capture Studio Pads and Layers at portrait, landscape and desktop sizes", async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium" || browserName !== "chromium",
    "one screenshot set per final build",
  );
  await seedProject(page, 2, true);
  await openStudio(page);
  expect(
    (await page.getByRole("heading", { name: "FidgetBeatz Studio", exact: true }).boundingBox())!
      .width,
  ).toBeLessThanOrEqual(1);
  for (const [name, viewport] of [
    ["portrait", { width: 390, height: 844 }],
    ["landscape", { width: 844, height: 390 }],
    ["desktop", { width: 1440, height: 1000 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.getByTestId("studio-pad").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/fidgetbeatz-studio-${name}-pads.png`, fullPage: true });
    await page.getByRole("button", { name: /Expand layer timeline$/ }).click();
    await page.getByTestId("layer-row").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/fidgetbeatz-studio-${name}-layers.png`, fullPage: true });
    await page.getByRole("button", { name: "Return to pads" }).first().click();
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
  await page.getByRole("button", { name: "Default pad volume", exact: true }).click();
  await page
    .getByRole("combobox", { name: /pad color$/ })
    .first()
    .selectOption("cyan");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("studio-pad").first()).toHaveAttribute("data-color", "cyan");
  expect((await savedProject(page)).layers[0]!.hits).toEqual(originalHits);
});
