import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { submitTestSignIn } from "./auth-state";
import { openZoomedBrowser, openZoomedGraph, saveZoomedScreenshot } from "./browser-zoom";
import { completeBossQuest, completeSkills } from "./complete-skills";
import { deleteAdventure, deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { inspectorAction, listRow, openSkill as openSkillFromList, showList } from "./open-skill";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { makeLarge } from "./large-tree";
import { start, startPython } from "./map-setup";
import { openMap, problemsFitted, settledMap, type MapView } from "./map-measure";
import { startStarterTree } from "./start-starter-tree";
import { setTheme } from "./themes";

// Labelled screen states for the UI review, written by `npm run ui:evidence`:
// the Skill Tree map states, then a first-time Learner's journey. This is an
// ordinary spec, so `npm run test:e2e` runs it too. The measurements are
// recorded in the manifest, never asserted.
const OUT_DIR = path.join(process.cwd(), "ui-evidence");
const JOURNEY = "e2e/ui-evidence.spec.ts";
/** The states the Skill Tree map journey saves; its manifest entries are replaced each run. */
const MAP_STATE = /^((py|chess|guitar|large|long|map)-|demo-\d+-opened)/;

/**
 * The captures run in the dark theme, so they pair with the earlier "before" captures.
 * These states get a twin in the light theme, named `<state>-light`.
 */
const LIGHT_TWINS = new Set([
  "py-progress-1440-opened",
  "dashboard-returning-1440",
  "tree-list-in-progress-1440",
  "skill-top-1440",
  "skill-lesson-code-1440",
  "skill-top-375",
  "quiz-failed-1440",
  "quiz-passed-1440",
  "practical-top-1440",
  "practical-done-1440",
  "boss-top-1440",
  "landing-hero",
]);

/** Saves the page now in the light theme (system preference), then returns to dark. */
async function saveLightTwin(
  page: Page,
  state: string,
  entry: Record<string, unknown>,
  captures: object[],
  fullPage = false,
) {
  if (!LIGHT_TWINS.has(state)) return;
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForTimeout(300);
  const file = `${state}-light.png`;
  await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled", fullPage });
  captures.push({
    ...entry,
    file,
    state: `${state}-light`,
    label: `${String(entry.label)} (light theme)`,
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(100);
}

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 800 };

/** Waits until the page has loaded its scripts and has stopped changing size. */
async function settle(page: Page, stable?: Locator) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  if (stable) {
    let last = "";
    await expect
      .poll(async () => {
        const box = JSON.stringify(await stable.boundingBox());
        const same = box === last;
        last = box;
        return same;
      })
      .toBe(true);
  }
}

/** The Skill Tree map's states (ticket 04), each saved as `<state>.png`. */
test("saves the Skill Tree map states for the UI review", async ({ page }) => {
  test.setTimeout(420_000);
  mkdirSync(OUT_DIR, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.setViewportSize(DESKTOP);

  /** The map's measurements per state, written beside the manifest. */
  const records: Record<string, object> = {};
  /** One manifest entry per capture of this journey. */
  const captures: object[] = [];

  /** What the screenshot shows: every node cut by a canvas edge, and under a control. */
  function recordOf(view: MapView, lit: string[] = []) {
    const { outside, underControls } = problemsFitted(view);
    const under = view.nodes.filter((n) => n.highlighted).map((n) => n.name);
    return {
      zoom: view.zoom,
      nodesCutByCanvasEdge: outside,
      nodesUnderControls: underControls,
      highlighted: [...new Set([...under, ...lit])],
    };
  }

  /** The names of the Skills joined to the lit Skill by a highlighted line. */
  function litNeighbours() {
    return page.evaluate(() => {
      const ids = new Set<string>();
      for (const line of document.querySelectorAll(".edge-highlight")) {
        const edge = line.closest('[data-testid^="rf__edge-"]');
        if (!edge) continue;
        const [, ...ends] = edge.getAttribute("data-testid")!.replace("rf__edge-", "").split(":");
        for (const id of ends) ids.add(id);
      }
      return [...document.querySelectorAll(".react-flow__node")]
        .filter((n) => ids.has(n.getAttribute("data-id") ?? ""))
        .map((n) => n.querySelector(".skill-node-name")?.textContent?.trim() ?? "")
        .filter((name) => name !== "");
    });
  }

  /**
   * Saves the map as it is now in one colour scheme, then returns to dark, with its
   * manifest entry. `label` says what the screenshot shows; the size and theme follow it.
   */
  async function shot(
    state: string,
    label: string,
    action: string,
    scheme: "dark" | "light" = "dark",
    lit: string[] = [],
  ) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    const view = await settledMap(page);
    const { width, height } = page.viewportSize()!;
    await page.screenshot({ path: path.join(OUT_DIR, `${state}.png`), animations: "disabled" });
    const measurements = recordOf(view, lit);
    // Every captured state: no visible part of a node lies under the toolbar or a cover.
    expect(measurements.nodesUnderControls, `under controls, ${state}`).toEqual([]);
    records[state] = measurements;
    captures.push({
      file: `${state}.png`,
      state,
      label: `${label}, ${width}×${height}${scheme === "light" ? " (light theme)" : ""}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements,
    });
    await page.emulateMedia({ colorScheme: "dark" });
  }

  const python = await startPython(page);
  await openMap(page, python.url);
  await shot(
    "py-progress-1440-opened",
    "Python Basics map just opened, three Skills Completed",
    "Opened the Python Basics map",
  );
  await shot(
    "py-progress-1440-opened-light",
    "Python Basics map just opened, three Skills Completed",
    "Opened the Python Basics map",
    "light",
  );

  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await shot(
    "map-shortcuts-open-1440",
    "Python Basics map with the keyboard shortcuts dialog open",
    'Pressed "?" on the Python Basics map',
  );

  const chess = await start(page, "Chess Basics");
  await openMap(page, chess.url);
  await shot(
    "chess-fresh-1440-opened",
    "Chess Basics map just opened, nothing Completed",
    "Opened the Chess Basics map",
  );
  // Hover only after the camera has settled, so the pointer lands on the named node.
  await settledMap(page);
  const pieces = page
    .locator('[data-testid^="skill-node-"]')
    .filter({ has: page.locator(".skill-node-name", { hasText: /^How the Pieces Move$/ }) });
  await pieces.hover();
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
  await shot(
    "chess-fresh-1440-hover",
    'Chess Basics with the pointer on "How the Pieces Move", its connected Skills highlighted',
    'Hovered "How the Pieces Move" after the map settled',
    "dark",
    await litNeighbours(),
  );

  const guitar = await start(page, "Guitar Basics");
  await completeSkills(guitar.id, [
    [0, "verified"],
    [1, "self_reported"],
  ]);
  await openMap(page, guitar.url);
  await shot(
    "guitar-progress-1440-opened",
    "Guitar Basics map just opened, one Verified and one Self-reported Completion",
    "Opened the Guitar Basics map",
  );

  const large = await start(page, "Python Basics");
  await makeLarge(large.id);
  await openMap(page, large.url);
  await shot(
    "large-15-1440-opened",
    "Python Basics map with 15 Skills just opened, nothing Completed",
    "Opened the Python Basics map, grown to 15 Skills",
  );
  await page.keyboard.press("n");
  await shot(
    "large-15-1440-after-next",
    "Python Basics map with 15 Skills after pressing N, nothing Completed",
    'Pressed "N" on the map',
    "light",
  );
  await page.setViewportSize({ width: 1024, height: 768 });
  await openMap(page, large.url);
  await shot(
    "large-15-1024-opened",
    "Python Basics map with 15 Skills just opened, nothing Completed",
    "Resized the window, then opened the Python Basics map",
  );
  await page.setViewportSize(DESKTOP);

  const zoomed = await openZoomedBrowser(1.25, DESKTOP, test.info().project.use.baseURL!);
  try {
    await openZoomedGraph(zoomed.page, python.url);
    const zoomedView = await settledMap(zoomed.page);
    await saveZoomedScreenshot(zoomed.page, path.join(OUT_DIR, "py-progress-z125-opened.png"));
    const measurements = recordOf(zoomedView);
    records["py-progress-z125-opened"] = measurements;
    captures.push({
      file: "py-progress-z125-opened.png",
      state: "py-progress-z125-opened",
      label: "Python Basics map just opened at 125% browser zoom, three Skills Completed, 1440×900 window",
      viewport: `${zoomed.cssViewport.width}x${zoomed.cssViewport.height}`,
      journey: JOURNEY,
      action: "Opened the Python Basics map at 125% browser zoom",
      windowSize: DESKTOP,
      browserZoom: 1.25,
      measurements,
    });
  } finally {
    await zoomed.close();
  }

  // The signed-out demo: the whole map and its toolbar inside the window.
  const anonymous = await page.context().browser()!.newContext({
    baseURL: test.info().project.use.baseURL!,
    storageState: { cookies: [], origins: [] },
  });
  try {
    for (const [state, size, scheme] of [
      ["demo-1440-opened", DESKTOP, "dark"],
      ["demo-1024-opened-light", { width: 1024, height: 768 }, "light"],
    ] as const) {
      const demo = await anonymous.newPage();
      await demo.setViewportSize(size);
      await demo.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
      await demo.goto("/demo");
      await settle(demo);
      await expect(demo.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/);
      await demo.mouse.move(1, 1);
      const view = await settledMap(demo);
      await demo.screenshot({ path: path.join(OUT_DIR, `${state}.png`), animations: "disabled" });
      const measurements = {
        ...recordOf(view),
        canvasBottom: view.canvas.bottom,
        toolbarBottom: view.toolbar.bottom,
        windowHeight: view.window.height,
      };
      records[state] = measurements;
      captures.push({
        file: `${state}.png`,
        state,
        label: `Signed-out demo map just opened, ${size.width}×${size.height}${scheme === "light" ? " (light theme)" : ""}`,
        viewport: `${size.width}x${size.height}`,
        journey: JOURNEY,
        action: "Opened /demo signed out",
        measurements,
      });
      await demo.close();
    }
  } finally {
    await anonymous.close();
  }

  writeFileSync(path.join(OUT_DIR, "map-records.json"), JSON.stringify(records, null, 2));
  // The map's entries are replaced by this run's: earlier map entries (the retired
  // journey's included) are dropped. The other journeys' entries are kept.
  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((c) => !MAP_STATE.test(c.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
});

/** The inspector, selection and phone states (ticket 05); their manifest entries are replaced. */
const SELECTION_STATES = [
  "py-progress-1440-selected-next",
  "py-progress-1440-selected-next-light",
  "py-1440-locked-message",
  "guitar-progress-1440-selected-completed",
  "boss-selected-1440",
  "large-15-1440-selected-deep",
  "py-progress-375-opened",
  "py-progress-375-sheet",
  "py-progress-375-map",
  "py-progress-320-map",
  "tree-list-in-progress-1440",
  "tree-list-in-progress-1440-light",
] as const;

test("saves the inspector, selection and phone states for the UI review", async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync(OUT_DIR, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.setViewportSize(DESKTOP);
  const captures: object[] = [];

  async function capture(
    state: (typeof SELECTION_STATES)[number],
    label: string,
    action: string,
    scheme: "dark" | "light" = "dark",
  ) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    await page.mouse.move(1, 1);
    const file = `${state}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    const { width, height } = page.viewportSize()!;
    const inspector = page.getByTestId("inspector");
    captures.push({
      file,
      state,
      label: `${label}, ${width}×${height}${scheme === "light" ? " (light theme)" : ""}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: {
        ...(await measureScreen(page)),
        inspectorBox: (await inspector.count()) ? await inspector.boundingBox() : null,
      },
    });
    await page.emulateMedia({ colorScheme: "dark" });
  }

  const python = await startPython(page);
  await openMap(page, python.url);
  await page.locator(".skill-node-recommended").getByRole("button").click();
  await expect(page.getByTestId("inspector").getByRole("link", { name: "Start Lesson" })).toBeVisible();
  await settledMap(page);
  await capture(
    "py-progress-1440-selected-next",
    "Python Basics map, the Recommended next Skill selected",
    "Clicked the Recommended next Skill",
  );
  await capture(
    "py-progress-1440-selected-next-light",
    "Python Basics map, the Recommended next Skill selected",
    "Clicked the Recommended next Skill",
    "light",
  );

  await page
    .locator('[data-testid^="skill-node-"]', { hasText: "Locked" })
    .first()
    .getByRole("button")
    .click();
  await expect(page.getByTestId("inspector").getByRole("region", { name: "Needs" })).toBeVisible();
  await settledMap(page);
  await capture(
    "py-1440-locked-message",
    "Python Basics map, a Locked Skill selected: its Needs and no action",
    "Clicked a Locked Skill",
    "light",
  );

  // The List at 1440: Up next first, then Locked and Completed, with counts.
  await page.keyboard.press("Escape");
  await showList(page);
  await capture(
    "tree-list-in-progress-1440",
    "Python Basics Skill Tree in List view, three Skills Completed",
    "Switched the Skill Tree to the List",
  );
  await capture(
    "tree-list-in-progress-1440-light",
    "Python Basics Skill Tree in List view, three Skills Completed",
    "Switched the Skill Tree to the List",
    "light",
  );

  const guitar = await start(page, "Guitar Basics");
  await completeSkills(guitar.id, [
    [0, "verified"],
    [1, "self_reported"],
  ]);
  await openMap(page, guitar.url);
  await page.locator(".skill-node-completed").last().getByRole("button").click();
  await expect(page.getByTestId("inspector").getByText("Self-reported")).toBeVisible();
  await settledMap(page);
  await capture(
    "guitar-progress-1440-selected-completed",
    "Guitar Basics map, a self-reported Completed Skill selected",
    "Clicked the self-reported Skill",
  );

  const finished = await start(page, "Python Basics");
  await completeSkills(
    finished.id,
    pythonBasics.outline.skills.map((_, position): [number, "verified"] => [position, "verified"]),
  );
  await openMap(page, finished.url);
  await page.getByTestId("boss-node").getByRole("button").click();
  await expect(
    page.getByTestId("inspector").getByRole("link", { name: "Play the Boss Quest" }),
  ).toBeVisible();
  await settledMap(page);
  await capture(
    "boss-selected-1440",
    "Python Basics map with every Skill Completed, the Boss Quest selected",
    "Clicked the Boss Quest",
    "light",
  );

  const large = await start(page, "Python Basics");
  await makeLarge(large.id);
  await openMap(page, large.url);
  const deep = page.locator('[data-testid^="skill-node-"]').last();
  await deep.getByRole("button").click();
  await expect(page.getByTestId("inspector")).toBeVisible();
  await settledMap(page);
  await capture(
    "large-15-1440-selected-deep",
    "Python Basics map with 15 Skills, a deep Skill selected with its chain in view",
    "Clicked the deepest Skill",
  );

  // On a phone the Skill Tree opens on the List; a row opens the sheet; the Map is a tap away.
  await page.setViewportSize(PHONE);
  await page.goto(python.url);
  await expect(page.locator(".tree-list")).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture(
    "py-progress-375-opened",
    "Python Basics on a phone, opened on the List",
    "Opened the Python Basics Skill Tree",
    "light",
  );
  await page.locator(".list-row").first().click();
  const sheet = page.getByTestId("inspector");
  await expect(sheet).toHaveAttribute("data-variant", "sheet");
  await expect(sheet.locator("a.inspector-action")).toBeInViewport({ ratio: 1 });
  await capture(
    "py-progress-375-sheet",
    "Python Basics on a phone, a List row chosen: the bottom sheet",
    "Chose the first row",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/);
  await settledMap(page);
  await capture(
    "py-progress-375-map",
    "Python Basics on a phone, switched to the Map",
    "Tapped Map",
    "light",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await settledMap(page);
  await capture(
    "py-progress-320-map",
    "Python Basics on a 320 px phone, the Map",
    "Tapped Map, then the window was 320 × 640",
  );

  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !(SELECTION_STATES as readonly string[]).includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
});

/** The first-time journey's states, each saved as a screenshot. */
const JOURNEY_STATES = [
  "home-first-visit-1440",
  "home-first-visit-375",
  "dashboard-returning-1440",
  "dashboard-returning-1440-light",
  "dashboard-row-menu-open-1440",
  "theme-switch-light-chosen-1440",
  "dashboard-copies-1440",
  "tree-list-verified-1440",
  "tree-legend-terms-1440",
  "skill-top-1440",
  "skill-top-1440-light",
  "quiz-failed-1440",
  "quiz-passed-1440",
  "practical-top-1440",
  "practical-done-1440",
  "skill-lesson-code-1440",
  "skill-top-375",
  "quiz-375-answers",
  "boss-top-1440",
  "boss-top-1440-light",
  "boss-knowledge-passed-1440",
  "boss-conquered-1440",
  "boss-conquered-375",
  "tree-conquered-graph-1440",
  "tree-conquered-graph-375",
] as const;

/** What a screenshot of any screen can't show, read from the page as it is now. */
async function measureScreen(page: Page) {
  return {
    horizontalOverflowPx: await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
    visibleH1s: await page.locator("h1").filter({ visible: true }).allInnerTexts(),
    // The sidebar's Level block; on a phone it is in the closed Menu overlay.
    headerLevel: (await page.getByTestId("header-level").textContent())?.trim(),
    headerXp: (await page.getByTestId("header-xp").textContent())?.trim(),
  };
}

/** The graph's zoom, whether the named Skill and the Boss Quest fit, and what the controls cover. */
function measureConqueredGraph(page: Page, firstSkillName: string) {
  return page.getByTestId("skill-graph").evaluate((canvas, firstSkillName) => {
    /** Ignores sub-pixel rounding at an edge. */
    const SLACK = 0.5;
    const c = canvas.getBoundingClientRect();
    const cards = [
      ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
    ].map((el) => ({
      name:
        el.getAttribute("data-testid") === "boss-node"
          ? "Boss Quest"
          : el.querySelector(".skill-node-name")!.textContent!.trim(),
      box: el.getBoundingClientRect(),
    }));
    const fullyInside = (name: string) => {
      const r = cards.find((card) => card.name === name)?.box;
      return (
        r !== undefined &&
        r.left >= c.left - SLACK &&
        r.top >= c.top - SLACK &&
        r.right <= c.right + SLACK &&
        r.bottom <= c.bottom + SLACK
      );
    };
    const controls = document
      .querySelector('[role="group"][aria-label="Graph view controls"]')
      ?.getBoundingClientRect();
    const zoom = new DOMMatrix(
      getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
    ).a;
    return {
      zoom: Math.round(zoom * 1000) / 1000,
      firstSkillFullyInCanvas: fullyInside(firstSkillName),
      bossQuestFullyInCanvas: fullyInside("Boss Quest"),
      // Only the part of a card inside the canvas can be under the controls.
      cardsUnderControls: cards
        .filter(
          ({ box }) =>
            controls !== undefined &&
            Math.max(box.left, c.left, controls.left) <
              Math.min(box.right, c.right, controls.right) &&
            Math.max(box.top, c.top, controls.top) <
              Math.min(box.bottom, c.bottom, controls.bottom),
        )
        .map((card) => card.name),
    };
  }, firstSkillName);
}

// Declared after the graph test: it adds to that test's folder and manifest. It
// removes the Adventures in the browser tests' database.
test("saves a first-time Learner's journey states for the UI review", async ({ page }) => {
  // A long journey by design.
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  mkdirSync(OUT_DIR, { recursive: true });
  const captures: object[] = [];

  /** Loads a page and waits until it can be used. */
  async function open(url: string) {
    await page.goto(url);
    await settle(page, page.getByRole("main"));
  }

  /** Saves the browser window as it is now, with its manifest entry. */
  async function capture(
    state: (typeof JOURNEY_STATES)[number],
    label: string,
    action: string,
    measureMore?: () => Promise<object>,
    /** The whole page, not only the window. */
    fullPage = false,
    /** The theme this one capture is saved in (it returns to dark after). */
    scheme: "dark" | "light" = "dark",
  ) {
    if (scheme === "light") {
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForTimeout(300);
    }
    // Off the content, so nothing shows a hover state.
    await page.mouse.move(1, 1);
    await settle(page, page.getByRole("main"));
    const file = `${state}.png`;
    await page.screenshot({
      path: path.join(OUT_DIR, file),
      animations: "disabled",
      fullPage,
    });
    const { width, height } = page.viewportSize()!;
    const entry = {
      file,
      state,
      label: `${label}, ${width}×${height}${scheme === "light" ? " (light theme)" : ""}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: { ...(await measureScreen(page)), ...(await measureMore?.()) },
    };
    captures.push(entry);
    if (scheme === "light") {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForTimeout(100);
    }
    await saveLightTwin(page, state, entry, captures, fullPage);
  }

  /** Records the text of the result area an action produced. */
  const resultText =
    (...areas: Locator[]) =>
    async () => ({
      resultText: (await Promise.all(areas.map((area) => area.innerText()))).join("\n"),
    });

  /** Answers every question, all correctly or all wrongly. */
  async function answer(questions: typeof pythonBasics.bossQuest.questions, correctly: boolean) {
    for (const q of questions) {
      const option = q.options.find((o) => Boolean(o.correct) === correctly)!;
      await page
        .getByRole("group", { name: plainText(q.text), exact: true })
        .getByRole("radio", { name: plainText(option.text), exact: true })
        .check();
    }
  }

  async function submitAttempt(outcome: "Quest passed" | "Quest not passed") {
    await page.getByRole("button", { name: "Submit answers" }).click();
    await expect(page.getByRole("heading", { name: outcome })).toBeVisible();
  }

  /**
   * Waits for the page to finish its post-submit refresh: the result's actions are
   * enabled and, for a Knowledge Quest, the Attempt history lists the new Attempt.
   */
  async function settleResult(result: Locator, history = true) {
    await expect(result.getByRole("button").and(page.locator(":disabled"))).toHaveCount(0);
    if (history) {
      await expect(page.getByText("No Attempts yet.")).toHaveCount(0);
      await expect(page.getByTestId("attempt-history").getByRole("listitem").first()).toBeVisible();
    }
  }

  async function markAsDone(reflection: string) {
    await page.getByLabel("Reflection (optional)").fill(reflection);
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  }

  const skillName = (skillId: string) =>
    pythonBasics.outline.skills.find((s) => s.id === skillId)!.name;

  /** Opens a Skill's page, at its top, by the address its Skill Tree links to. */
  async function openSkill(treeUrl: string, skillId: string) {
    const name = skillName(skillId);
    await open(treeUrl);
    await showList(page);
    // The List's row selects the Skill; the inspector's action is the link to its page.
    await listRow(page, name, { exact: true }).click();
    const link = inspectorAction(page);
    await open((await link.getAttribute("href"))!);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  // A first visit: no Adventures, so no XP.
  await deleteAdventures();
  for (const [state, viewport, device] of [
    ["home-first-visit-1440", DESKTOP, "desktop"],
    ["home-first-visit-375", PHONE, "phone"],
  ] as const) {
    await page.setViewportSize(viewport);
    await open("/");
    await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start Python Basics" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Welcome" }).getByRole("listitem")).toHaveCount(3);
    await capture(
      state,
      `Home on a first visit (${device})`,
      "Opened Home with no Adventures",
      async () => ({
        // Below the viewport's height, the button is visible without scrolling.
        firstStartButtonBottomPx: await page
          .getByRole("button", { name: "Start Python Basics" })
          .evaluate((el) => Math.round(el.getBoundingClientRect().bottom)),
        windowHeightPx: viewport.height,
        starterTreesBox: await page.getByRole("region", { name: "Starter Trees" }).boundingBox(),
        goalFormBox: await page
          .getByRole("region", { name: "Build an Adventure from a Goal" })
          .boundingBox(),
      }),
      // The whole page: the Goal form and the Starter Trees are below the steps.
      true,
      // The desktop capture is light; the phone one is dark.
      state === "home-first-visit-1440" ? "light" : "dark",
    );
  }
  // The Goal form's own states (validation error, generating) are in
  // e2e/ai/ui-evidence-goal.spec.ts: they need the AI server.

  // A Python Basics Adventure with its first three Skills Verified.
  await page.setViewportSize(DESKTOP);
  await open("/");
  const treeUrl = await startStarterTree(page, "Python Basics");
  const adventureId = new URL(treeUrl).pathname.split("/").pop()!;
  await completeSkills(adventureId, [
    [0, "verified"],
    [1, "verified"],
    [2, "verified"],
  ]);
  await open(treeUrl);
  const treeNext = `Recommended next: ${(await page.locator(".skill-node-recommended .skill-node-name").innerText()).trim()}`;
  await open("/");
  const homeRows = page.getByRole("region", { name: "Your Adventures" }).locator("li");
  await expect(page.locator("#continue-next")).toHaveText(treeNext);
  // One primary button: the Continue panel's. "Build my Adventure" is secondary beside it.
  await expect(page.locator("main .btn-primary:not([disabled])")).toHaveCount(1);
  const lastPlayed = homeRows.getByTestId("last-played").locator("time");
  await expect(lastPlayed).not.toContainText("UTC");
  await capture(
    "dashboard-returning-1440",
    "Home with a Python Basics Adventure, three Skills Verified",
    "Opened Home",
    async () => ({
      lastPlayed: await lastPlayed.innerText(),
      continueNext: await page.locator("#continue-next").innerText(),
      skillTreeNext: treeNext,
    }),
    true,
  );

  // A row's menu, just opened.
  await homeRows.first().getByRole("button", { name: /^More actions for / }).click();
  await expect(page.getByRole("button", { name: /^Rename / })).toBeVisible();
  await capture(
    "dashboard-row-menu-open-1440",
    "Home right after opening a row's More actions menu",
    'Clicked "More actions" on the Adventure row',
    async () => ({
      menuBox: await page.locator(".row-menu-panel:not([hidden])").boundingBox(),
    }),
  );
  await page.keyboard.press("Escape");

  // Light chosen with the Theme control while the system prefers dark.
  const themeControl = page.getByRole("radiogroup", { name: "Theme" });
  await themeControl.getByRole("radio", { name: "Light" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(themeControl.getByRole("radio", { name: "Light" })).toBeChecked();
  await capture(
    "theme-switch-light-chosen-1440",
    "Dashboard right after choosing Light, with the system preferring dark",
    'Chose "Light" in the Theme control',
    async () => ({
      dataTheme: await page.locator("html").getAttribute("data-theme"),
      systemPrefersDark: await page.evaluate(
        () => matchMedia("(prefers-color-scheme: dark)").matches,
      ),
      lightSelected: await themeControl.getByRole("radio", { name: "Light" }).isChecked(),
    }),
  );
  await themeControl.getByRole("radio", { name: "System" }).check();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);

  // A second copy of the same Starter Tree: the two are told apart.
  await startStarterTree(page, "Python Basics", () =>
    page.getByRole("button", { name: "Start again Python Basics" }).click(),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Python Basics (2)", exact: true }),
  ).toBeVisible();
  const copyId = new URL(page.url()).pathname.split("/").pop()!;
  await open("/");
  const copies = page.getByRole("region", { name: "Your Adventures" }).locator("li");
  await expect(copies).toHaveCount(2);
  await capture(
    "dashboard-copies-1440",
    "Home with two Python Basics Adventures",
    "Started Python Basics again, then opened Home",
    async () => ({
      names: await copies.locator("a.adv-row-name").allInnerTexts(),
      starterTreeActions: await page
        .getByRole("region", { name: "Starter Trees" })
        .locator("li", { hasText: "Python Basics" })
        .first()
        .locator("a.btn, button.btn")
        .allInnerTexts(),
    }),
    true,
    "light",
  );
  // The later captures expect one Adventure.
  await deleteAdventure(copyId);
  await open(treeUrl);
  await open(treeUrl);
  // The page opens on the Map; the List is one switch away.
  await showList(page);
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await capture(
    "tree-list-verified-1440",
    "Python Basics Skill Tree in List view, three Skills Verified",
    "Opened the Skill Tree page",
  );

  // The end of the List: the Boss Quest is last, with no chip strip or summary after it.
  // (The old cardsUnderText check is gone with the chips: the List has no map nodes, and the
  // term panel's place is checked in e2e/terms-and-times.spec.ts. See ticket 16's test log.)
  await page.locator(".tree-list").evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(page.getByRole("list", { name: "Explanations" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Adventure summary" })).toHaveCount(0);
  await capture(
    "tree-legend-terms-1440",
    "Python Basics List, scrolled to its end after the Boss Quest",
    "Scrolled the List to the end",
    async () => ({
      explanationsLists: await page.getByRole("list", { name: "Explanations" }).count(),
      summaryRegions: await page.getByRole("region", { name: "Adventure summary" }).count(),
    }),
  );

  // Loops also needs Lists and Tuples, so passing the next Skill unlocks it.
  await completeSkills(adventureId, [[4, "verified"]]);

  // The next Available Skill: a failed Attempt, then a passed one.
  const { quest } = pythonBasics.skills["conditionals"];
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  await openSkill(treeUrl, "conditionals");
  await capture(
    "skill-top-1440",
    `${skillName("conditionals")} just opened`,
    "Opened the Skill's page",
  );
  // A Lesson section with a code block (a Completed Skill's Lesson reads the same).
  await openSkill(treeUrl, "running-python");
  const codeBlock = page.getByTestId("lesson-body").locator("pre").first();
  await codeBlock.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await capture(
    "skill-lesson-code-1440",
    "A Lesson section with a code block",
    "Opened a Skill and scrolled its first code block into view",
    async () => ({
      codeFontFamily: await codeBlock.evaluate((el) => getComputedStyle(el).fontFamily),
      codeOverflowX: await codeBlock.evaluate((el) => getComputedStyle(el).overflowX),
    }),
  );
  // The same Quest on a phone: one column, the top bar on one line, tall answer options.
  await page.setViewportSize(PHONE);
  await openSkill(treeUrl, "conditionals");
  await capture(
    "skill-top-375",
    `${skillName("conditionals")} on a phone`,
    "Opened the Skill's page at 375",
    async () => ({
      topBarHeightPx: await page.getByTestId("skill-bar").evaluate((el) => el.clientHeight),
      topBarScrollWidthExtra: await page
        .getByTestId("skill-bar")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    }),
  );
  const firstQuestion = page.locator("li.question-card").first();
  await firstQuestion.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await capture(
    "quiz-375-answers",
    "The questions on a phone",
    "Scrolled the first question to the top",
    async () => ({
      optionHeightsPx: await page
        .locator("label.option")
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height))),
    }),
  );
  await page.setViewportSize(DESKTOP);
  await openSkill(treeUrl, "conditionals");
  await answer(quest.questions, false);
  await submitAttempt("Quest not passed");
  await settleResult(page.getByRole("region", { name: "Quest not passed" }));
  await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
  await capture(
    "quiz-failed-1440",
    "Knowledge Quest Attempt not passed",
    "Answered every question wrong and submitted the Attempt",
    resultText(page.getByRole("region", { name: "Quest not passed" })),
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Submit answers" })).toBeVisible();
  await answer(quest.questions, true);
  await submitAttempt("Quest passed");
  const passed = page.getByRole("region", { name: "Quest passed" });
  await expect(passed.getByTestId("newly-available").first()).toBeVisible();
  await settleResult(passed);
  // The Skill Tree page, in a second tab, so the summary stays on screen.
  const treeTab = await page.context().newPage();
  await treeTab.goto(treeUrl);
  const afterPass = `Recommended next: ${(await treeTab.locator(".skill-node-recommended .skill-node-name").innerText()).trim()}`;
  await treeTab.close();
  // The next Skill is named in the list and on the button, with no extra line.
  await expect(passed).not.toContainText("Recommended next");
  await capture(
    "quiz-passed-1440",
    "Knowledge Quest passed",
    "Started a new Attempt, answered every question correctly and submitted it",
    async () => ({
      ...(await resultText(passed)()),
      continueHref: await passed.getByRole("link", { name: /^Continue/ }).getAttribute("href"),
      skillTreeNext: afterPass,
    }),
  );

  await openSkill(treeUrl, "loops");
  const steps = page.getByTestId("quest-task");
  await steps.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(steps.locator("ol > li")).toHaveCount(6);
  await capture(
    "practical-top-1440",
    "Practical Quest (Loops) task as numbered steps",
    "Opened the Skill and scrolled the task into view",
    resultText(steps),
  );
  await markAsDone("Wrote a loop that totals a list of prices.");
  const record = page.getByTestId("completion-record");
  await expect(record.getByRole("heading", { name: "Quest completed" })).toBeVisible();
  await expect(record).toContainText("Self-reported");
  await expect(record.getByTestId("result-facts")).toContainText(/^\+\d+\sXP · \d+ of \d+ Skills/);
  await expect(record.getByTestId("newly-available").first()).toBeVisible();
  await expect(record.getByRole("link", { name: /^Continue/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Attempt history" })).toHaveCount(0);
  await settleResult(record, false);
  await capture(
    "practical-done-1440",
    "Practical Quest (Loops) done",
    'Wrote a reflection, clicked "Mark as done" and confirmed',
    resultText(record),
  );

  // The rest of the Boss Quest's Prerequisite Skills.
  await completeSkills(adventureId, [
    [6, "verified"],
    [7, "verified"],
    [8, "verified"],
    [9, "self_reported"],
  ]);
  await open(`${treeUrl}/boss`);
  await expect(page.getByTestId("boss-parts")).toBeVisible();
  await capture(
    "boss-top-1440",
    "Python Boss Quest at its top, neither part done",
    "Opened the Boss Quest",
  );
  await answer(pythonBasics.bossQuest.questions, true);
  await submitAttempt("Quest passed");
  await expect(page.getByRole("region", { name: "Quest passed" })).toContainText(
    "The Practical part remains",
  );
  await expect(page.getByTestId("result-facts")).toHaveCount(0);
  await capture(
    "boss-knowledge-passed-1440",
    "Boss Quest Knowledge part passed, Practical part not done",
    "Answered every question correctly and submitted the Attempt",
    async () => ({
      ...(await resultText(page.getByRole("region", { name: "Quest passed" }))()),
      steps: await page.locator(".boss-step").allInnerTexts(),
    }),
    false,
    "light",
  );
  await markAsDone("Built a small command-line to-do list.");
  const celebration = page.getByTestId("celebration");
  await expect(page.getByTestId("celebration-xp")).toHaveText("+500 XP");
  await expect(celebration.getByTestId("tree-miniature")).toBeVisible();
  // This journey starts from no XP, so the bonus reaches a new Level. The summary
  // says so, and no level-up dialog opens over it.
  await expect(celebration).toContainText("Level up! You are Level 5.");
  await expect(page.locator("dialog.level-up")).toBeHidden();
  await expect(celebration).toBeInViewport();
  await capture(
    "boss-conquered-1440",
    "Boss Quest Practical part done, Adventure Conquered",
    'Wrote a reflection, clicked "Mark as done" and confirmed',
    resultText(celebration, page.getByTestId("capstone-record")),
  );
  // The same moment on a phone, in the light theme.
  await page.setViewportSize(PHONE);
  await celebration.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(celebration).toBeInViewport();
  await capture(
    "boss-conquered-375",
    "Boss Quest Adventure Conquered on a phone",
    "Resized the window to 375 after the Practical part was done",
    resultText(celebration),
    false,
    "light",
  );
  await page.setViewportSize(DESKTOP);

  // The Conquered Adventure's graph (desktop, dark) and its List (phone, light).
  const graph = page.getByTestId("skill-graph");
  const nodes = graph.locator('[data-testid^="skill-node-"]');
  for (const [state, viewport, device] of [
    ["tree-conquered-graph-1440", DESKTOP, "desktop"],
    ["tree-conquered-graph-375", PHONE, "phone"],
  ] as const) {
    await page.setViewportSize(viewport);
    await open(treeUrl);
    if (device === "desktop") {
      await page.getByRole("button", { name: "Map", exact: true }).click();
      await expect(nodes.first()).toBeVisible();
      // Shown once the cards are measured and the first view is applied.
      await expect(graph).not.toHaveClass(/skill-graph-pending/);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await settle(page, nodes.first());
      await capture(
        state,
        `Conquered Python Basics graph just opened (${device})`,
        'Clicked "Graph view" with the page at its top',
        () => measureConqueredGraph(page, skillName("running-python")),
      );
    } else {
      // A phone opens on the List, which says Conquered in place of Up next.
      await showList(page);
      const summary = page.getByTestId("list-conquered");
      await expect(summary).toBeVisible();
      await expect(page.getByRole("heading", { name: "Up next" })).toHaveCount(0);
      // The phone bar has no Boss line; the List's Conquered section says it.
      await expect(page.locator(".tree-bar-boss")).toBeHidden();
      await expect(summary).toContainText("Conquered");
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await capture(
        state,
        `Conquered Python Basics List just opened (${device})`,
        "Opened the Skill Tree on a phone",
        resultText(summary),
        false,
        "light",
      );
    }
  }

  // The graph states already in the manifest stay; earlier journey entries are replaced.
  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  // States this journey no longer captures leave the manifest and the folder.
  const retired = ["term-tip-open-375"];
  const kept = earlier.filter(
    (e) => !(JOURNEY_STATES as readonly string[]).includes(e.state) && !retired.includes(e.state),
  );
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  for (const state of retired) rmSync(path.join(OUT_DIR, `${state}.png`), { force: true });
  expect(readdirSync(OUT_DIR)).toEqual(
    expect.arrayContaining([...JOURNEY_STATES.map((state) => `${state}.png`), "manifest.json"]),
  );
});

/** The Completion and Level-up moments (ticket 07). */
const MOMENT_STATES = ["completion-next-1440", "level-up-1440"] as const;

test.describe("moments", () => {
  // The Level-up dialog is captured open, so the fixture must not close it.
  test.use({ dismissLevelUp: false });

  // Declared after the journey: it adds to the folder and manifest. It removes the
  // Adventures in the browser tests' database.
  test("saves the Completion and Level-up moments for the UI review", async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await page.setViewportSize(DESKTOP);
    mkdirSync(OUT_DIR, { recursive: true });
    const captures: object[] = [];

    async function capture(
      state: (typeof MOMENT_STATES)[number],
      label: string,
      action: string,
      scheme: "dark" | "light",
      measureMore: () => Promise<object>,
    ) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(300);
      await page.mouse.move(1, 1);
      await settle(page, page.getByRole("main"));
      const file = `${state}.png`;
      await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
      const { width, height } = page.viewportSize()!;
      captures.push({
        file,
        state,
        label: `${label}, ${width}×${height}${scheme === "light" ? " (light theme)" : ""}`,
        viewport: `${width}x${height}`,
        journey: JOURNEY,
        action,
        measurements: { ...(await measureScreen(page)), ...(await measureMore()) },
      });
      await page.emulateMedia({ colorScheme: "dark" });
    }

    // Level up: from no XP, one Verified Skill, then a Practical Quest that reaches Level 2.
    await deleteAdventures();
    await page.goto("/");
    const gitUrl = await startStarterTree(page, "Sample: Git Basics");
    await completeSkills(new URL(gitUrl).pathname.split("/").pop()!, [[0, "verified"]]);
    await page.reload();
    await openSkillFromList(page, "Staging and Committing", { exact: true });
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    const dialog = page.locator("dialog.level-up[open]");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Level 2!" })).toBeVisible();
    await capture(
      "level-up-1440",
      "Level-up dialog, final ring state (reduced motion)",
      "Completed a Practical Quest that reached Level 2",
      "light",
      async () => ({
        dialogText: await dialog.innerText(),
        focused: await page.evaluate(() => document.activeElement?.textContent ?? ""),
      }),
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // Completion: a Knowledge Quest pass that unlocks two Skills.
    await deleteAdventures();
    await page.goto("/");
    const pyUrl = await startStarterTree(page, "Python Basics");
    await completeSkills(
      new URL(pyUrl).pathname.split("/").pop()!,
      [0, 1, 2, 3].map((position) => [position, "verified"]),
    );
    await page.reload();
    const lists = pythonBasics.outline.skills.find((s) => s.id === "lists-and-tuples")!;
    const { quest } = pythonBasics.skills["lists-and-tuples"];
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    await openSkillFromList(page, lists.name, { exact: true });
    for (const q of quest.questions) {
      const correct = q.options.find((o) => o.correct)!;
      await page
        .getByRole("group", { name: plainText(q.text), exact: true })
        .getByRole("radio", { name: plainText(correct.text), exact: true })
        .check();
    }
    await page.getByRole("button", { name: "Submit answers" }).click();
    const passed = page.getByRole("region", { name: "Quest passed" });
    await expect(passed).toBeVisible();
    if ((await page.locator("dialog.level-up[open]").count()) > 0) {
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog.level-up")).toHaveCount(0);
    }
    await expect(passed.getByTestId("newly-available")).toHaveCount(2);
    await expect(passed.getByRole("button").and(page.locator(":disabled"))).toHaveCount(0);
    await capture(
      "completion-next-1440",
      "Knowledge Quest passed, two Skills unlocked",
      "Passed Lists and Tuples, which unlocks Loops and Dictionaries and Sets",
      "dark",
      async () => ({
        resultText: await passed.innerText(),
        primaryAction: await passed.locator(".summary-actions .btn-primary").innerText(),
      }),
    );
    await deleteAdventures();

    const manifest = path.join(OUT_DIR, "manifest.json");
    const earlier: { state: string }[] = existsSync(manifest)
      ? JSON.parse(readFileSync(manifest, "utf8")).captures
      : [];
    const kept = earlier.filter((e) => !(MOMENT_STATES as readonly string[]).includes(e.state));
    writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  });
});

/** Signing in, `/account` and account deletion. */
const ACCOUNT_STATES = [
  "sign-in",
  "sign-in-dark-375",
  "sign-in-error",
  "account",
  "account-delete-confirm",
  "account-deleted",
  "not-found-1440",
  "not-found-375-signed-out",
  "skill-tree-loading-1440",
] as const;

// Declared last: it adds to the folder and manifest too. It signs in as a test
// user of its own and deletes that account.
test("saves the sign-in and account states for the UI review", async ({ page }) => {
  test.setTimeout(120_000);
  await page.context().clearCookies();
  await page.emulateMedia({ reducedMotion: "reduce" });
  mkdirSync(OUT_DIR, { recursive: true });
  const captures: object[] = [];

  async function capture(
    state: (typeof ACCOUNT_STATES)[number],
    action: string,
    result: string,
    measureMore?: () => Promise<object>,
    theme: "light" | "dark" = "light",
  ) {
    const { width, height } = page.viewportSize()!;
    const file = /-(375|1440)/.test(state) || width !== PHONE.width ? `${state}.png` : `${state}-375.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    // axe: no violation of any impact, in both themes. setTheme waits until the switch has
    // settled: `.btn` fades its background for 120 ms while its text colour changes at once,
    // so a check started mid-fade measures a mix of the two themes (seen on Linux CI).
    for (const scheme of ["light", "dark"] as const) {
      await setTheme(page, scheme);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((v) => `${state} ${scheme} ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(" | ")}`),
      ).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    captures.push({
      file,
      state,
      label: `${state}, ${width}×${height}, ${theme}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      // Not `measureScreen`: the signed-out states have no Level or XP.
      measurements: {
        horizontalOverflowPx: await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
        visibleH1s: await page.locator("h1").filter({ visible: true }).allInnerTexts(),
        ...(await measureMore?.()),
      },
      result,
    });
  }

  const focused = async () => ({
    focused: await page.evaluate(() => document.activeElement?.textContent ?? ""),
  });

  const google = page.getByRole("button", { name: "Continue with Google" });
  for (const [viewport, theme, state] of [
    [DESKTOP, "light", "sign-in"],
    [PHONE, "dark", "sign-in-dark-375"],
  ] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize(viewport);
    await page.goto("/sign-in");
    await expect(google).toBeVisible();
    await settle(page, page.getByRole("main"));
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      if (await google.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(google).toBeFocused();
    await capture(state, "Opened /sign-in and tabbed to the first button", "Focused", focused, theme);
  }

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize(DESKTOP);
  await page.goto("/sign-in?error=callback");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("sign-in-error", "Opened /sign-in?error=callback", "Fixed error message shown", undefined, "dark");

  // Signed out, on the phone: the not-found page offers the demo.
  await page.setViewportSize(PHONE);
  await page.goto("/no-such-page");
  await expect(page.getByRole("main").getByRole("link", { name: "Explore the demo" })).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("not-found-375-signed-out", "Opened an unknown URL signed out", "Explore the demo offered", undefined, "dark");

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize(DESKTOP);
  await page.goto("/sign-in");
  await submitTestSignIn(page, `evidence-${Date.now().toString(36)}`);
  const treeUrl = await startStarterTree(page, "Python Basics");
  // The sidebar states (`header-signed-in`, `header-account-open`) are in the app-shell test below.

  await page.goto("/no-such-page");
  await expect(page.getByRole("main").getByRole("link", { name: "Go to Home" })).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("not-found-1440", "Opened an unknown URL signed in", "Go to Home offered");

  // The Skill Tree's loading skeleton: the response is held until the capture is taken.
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  const treePath = new URL(treeUrl).pathname;
  await settle(page, page.getByRole("main"));
  // Hold the page at its loading state: no scripts run and the streamed content is never
  // swapped in, so the Suspense fallback (the skeleton) stays on screen.
  await page.route("**/_next/**/*.js", (route) => route.abort());
  await page.route(`**${treePath}`, async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const body = (await response.text()).replace(/<script>\$R[A-Z]?\("[^<]*\)<\/script>/g, "");
    const headers = { ...response.headers() };
    delete headers["content-length"];
    return route.fulfill({ response, body, headers });
  });
  await page.goto(treeUrl);
  const skeleton = page.locator('.tree-workspace[aria-busy="true"]');
  await expect(skeleton).toBeVisible();
  await capture(
    "skill-tree-loading-1440",
    "Opened the Skill Tree with its content held back",
    "Loading skeleton",
    async () => ({ skeletonShown: await skeleton.isVisible() }),
    "dark",
  );
  await page.unroute(`**${treePath}`);
  await page.unroute("**/_next/**/*.js");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });

  const opener = page.getByRole("button", { name: "Delete account", exact: true });
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/account");
    await expect(opener).toBeVisible();
    await settle(page, page.getByRole("main"));
    await capture("account", "Opened /account", "Appearance, Your data and Delete account shown");
  }

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize(DESKTOP);
  await opener.click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Delete my account" });
  await expect(confirm).toBeDisabled();
  await capture("account-delete-confirm", 'Clicked "Delete account"', "Delete button disabled", focused, "dark");

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await confirm.click();
  await page.waitForURL(/\/\?account=deleted$/);
  await expect(
    page.getByRole("status").filter({ hasText: "have been deleted" }),
  ).toBeVisible();
  // The landing's live tree: its map is visible and its loading text is gone.
  await expect(page.getByText("Loading the map")).toHaveCount(0);
  await expect(page.locator(".react-flow").first()).toBeVisible();
  await capture("account-deleted", "Confirmed the deletion", "Signed out, confirmation shown");

  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !(ACCOUNT_STATES as readonly string[]).includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  expect(readdirSync(OUT_DIR)).toEqual(
    expect.arrayContaining([...ACCOUNT_STATES.map((state) => `${state}.png`), "manifest.json"]),
  );
});

/** The public pages (signed out) and the unchanged signed-in Dashboard. */
const PUBLIC_STATES = [
  "landing-hero",
  "landing-hero-light",
  "landing-full",
  "landing-read-768",
  "landing-tree-selected-1440",
  "landing-graph-loading",
  "landing-phone-375",
  "landing-phone-375-full",
  "demo-tree-graph",
  "demo-tree-list",
  "demo-skill",
  "privacy",
  "dashboard-signed-in",
] as const;

test("saves the public page states for the UI review", async ({ page }) => {
  test.setTimeout(180_000);
  await page.context().clearCookies();
  await page.emulateMedia({ reducedMotion: "reduce" });
  mkdirSync(OUT_DIR, { recursive: true });
  const captures: object[] = [];
  const saved = new Set<string>();
  const TABLET = { width: 768, height: 1024 };

  async function capture(
    state: (typeof PUBLIC_STATES)[number],
    action: string,
    result: string,
    fullPage = false,
    /** Only this element, not the window. */
    element?: Locator,
  ) {
    const { width, height } = page.viewportSize()!;
    const first = !saved.has(state);
    const file = first ? `${state}.png` : `${state}-${width}.png`;
    saved.add(state);
    const options = { path: path.join(OUT_DIR, file), animations: "disabled" } as const;
    if (element) await element.screenshot(options);
    else await page.screenshot({ ...options, fullPage });
    const entry = {
      file,
      state,
      label: `${state}, ${width}×${height}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: await page.evaluate(() => ({
        horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
        formControlsInMain: document.querySelectorAll("main form, main input, main textarea")
          .length,
      })),
      result,
    };
    captures.push(entry);
    // The light twin of the desktop first screen.
    if (first && !element && !fullPage) await saveLightTwin(page, state, entry, captures);
  }

  const node = page.getByTestId("skill-node-running-python");
  for (const viewport of [DESKTOP, TABLET, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    // The map on wider screens, the List on a phone.
    const first = viewport === PHONE ? page.getByTestId("list-row-running-python") : node;
    await expect(first).toBeVisible();
    await settle(page, first);
    if (viewport === PHONE) {
      await page.emulateMedia({ colorScheme: "dark" });
      await capture("landing-phone-375", "Opened / on a phone", "Headline and both actions");
      await page.emulateMedia({ colorScheme: "light" });
      await settle(page, first);
      await capture("landing-phone-375-full", "The whole page on a phone", "The List", true);
      continue;
    }
    await capture("landing-hero", "Opened / signed out", "The first screen");
    if (viewport === TABLET) {
      await page.emulateMedia({ colorScheme: "light" });
      const read = page.getByRole("main").locator(".landing-read");
      await read.scrollIntoViewIfNeeded();
      await expect(page.getByTestId("reading-skill-node")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await capture("landing-read-768", "Scrolled to Reading a Skill", "Labels beside their parts");
      await page.emulateMedia({ colorScheme: "dark" });
    }
    if (viewport === DESKTOP) {
      await page.emulateMedia({ colorScheme: "light" });
      await settle(page, first);
      await capture("landing-full", "The whole landing page", "Every section", true);
      await page.emulateMedia({ colorScheme: "dark" });
      await settle(page, first);
      await node.getByRole("button").click();
      await expect(
        page.getByTestId("inspector").getByRole("link", { name: "Read the Lesson" }),
      ).toBeVisible();
      await settle(page, first);
      await capture("landing-tree-selected-1440", "Selected a Skill in the live tree", "Inspector");
    }
  }

  // Scripts wait, so the loading placeholder stays on screen (1440, light).
  await page.setViewportSize(DESKTOP);
  await page.emulateMedia({ colorScheme: "light" });
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\.js(\?|$)/, async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const placeholder = page.getByText("Loading the map…");
  await expect(placeholder).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await capture("landing-graph-loading", "Opened / with scripts held", "Loading placeholder");
  release();
  await page.unrouteAll({ behavior: "wait" });
  await page.emulateMedia({ colorScheme: "dark" });

  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/demo");
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(node).toBeVisible();
    await settle(page, node);
    await page.getByRole("group", { name: "Map controls" }).getByRole("button", { name: "Fit" }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, node);
    // A Skill selected: the inspector reads "Read the Lesson" and nothing writes.
    await node.getByRole("button").click();
    await expect(
      page.getByTestId("inspector").getByRole("link", { name: "Read the Lesson" }),
    ).toBeVisible();
    await settle(page, node);
    await capture(
      "demo-tree-graph",
      "Map view, a Skill selected",
      "Whole tree shown, Skill selected",
      true,
    );
  }

  // The demo's List on a phone, in the light theme.
  await page.setViewportSize(PHONE);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/demo");
  await expect(page.locator(".tree-list")).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("demo-tree-list", "Opened /demo on a phone", "List view", true);
  await page.emulateMedia({ colorScheme: "dark" });

  // The demo's Skill page is captured in the light theme.
  await page.emulateMedia({ colorScheme: "light" });
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/demo/skills/running-python");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await settle(page, page.getByRole("main"));
    await capture("demo-skill", "Opened a demo Skill", "Lesson and questions, no submit", true);
  }
  await page.emulateMedia({ colorScheme: "dark" });

  // The notice is captured dark on the desktop and light on the phone.
  for (const [viewport, scheme] of [
    [DESKTOP, "dark"],
    [PHONE, "light"],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(viewport);
    await page.goto("/privacy");
    await settle(page, page.getByRole("main"));
    await capture("privacy", "Opened /privacy", "Reading column and contents list", true);
  }
  await page.emulateMedia({ colorScheme: "dark" });

  await page.setViewportSize(DESKTOP);
  await page.goto("/sign-in");
  await submitTestSignIn(page, `public-${Date.now().toString(36)}`);
  await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("dashboard-signed-in", "Signed in as a new test user", "The Dashboard");

  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !(PUBLIC_STATES as readonly string[]).includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  expect(readdirSync(OUT_DIR)).toEqual(
    expect.arrayContaining([...PUBLIC_STATES.map((state) => `${state}.png`), "manifest.json"]),
  );
});

/** The app shell: the sidebar open, as a rail and on a phone, and the public header. */
const SHELL_STATES = [
  "header-signed-in",
  "header-signed-in-light",
  "header-account-open",
  "sidebar-rail-1440",
  "sidebar-rail-1024",
  "shell-phone-375",
  "dashboard-returning-375",
  "shell-phone-375-menu-open",
  "public-header-1440",
  "public-header-375",
] as const;

// Declared last: it adds to the folder and manifest too. It signs in as a test user
// of its own, with three Adventures.
test("saves the app shell states for the UI review", async ({ page }) => {
  test.setTimeout(180_000);
  await page.context().clearCookies();
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  mkdirSync(OUT_DIR, { recursive: true });
  const captures: object[] = [];
  const sidebarKey = "skillforge-sidebar";

  async function capture(state: (typeof SHELL_STATES)[number], action: string, result: string) {
    const { width, height } = page.viewportSize()!;
    const file = `${state}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    captures.push({
      file,
      state,
      label: `${state}, ${width}×${height}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: await page.evaluate(() => {
        const aside = document.querySelector("#shell-sidebar")?.getBoundingClientRect();
        return {
          horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
          sidebarWidthPx: aside?.width,
          visibleH1s: [...document.querySelectorAll("h1")]
            .filter((h) => h.getClientRects().length > 0)
            .map((h) => h.textContent),
        };
      }),
      result,
    });
  }

  // Signed out: the public header and footer.
  await page.setViewportSize(DESKTOP);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/privacy");
  await settle(page, page.getByRole("main"));
  await capture("public-header-1440", "Opened /privacy signed out", "Public header and footer");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await expect(page.locator("header").getByRole("link", { name: "Sign in" })).toBeVisible();
  await settle(page, page.locator("header"));
  await capture("public-header-375", "Opened / signed out at 375", "Header fits on one row");

  // Signed in, with three Adventures.
  await page.setViewportSize(DESKTOP);
  await page.goto("/sign-in");
  await submitTestSignIn(page, `shell-${Date.now().toString(36)}`);
  await expect(page.locator("#shell-sidebar")).toBeVisible();
  for (const title of ["Python Basics", "Sample: Git Basics", "Chess Basics"]) {
    await page.goto("/");
    await startStarterTree(page, title);
  }
  await page.evaluate((key) => localStorage.removeItem(key), sidebarKey);
  await page.goto("/");
  await expect(page.locator("#shell-sidebar").getByRole("list", { name: "Adventures" })).toBeVisible();
  await settle(page, page.getByRole("main"));
  // The Continue panel holds the Chess miniature (the last Adventure started).
  await expect(page.getByTestId("continue-panel").getByTestId("tree-miniature")).toBeVisible();
  await capture(
    "header-signed-in",
    "Opened the Dashboard at 1440",
    "Sidebar open, Level block, Chess miniature in the Continue panel",
  );
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForTimeout(300);
  await capture("header-signed-in-light", "The same, light theme", "Sidebar open, Level block");
  await page.emulateMedia({ colorScheme: "dark" });

  const control = page.locator("#shell-sidebar").getByRole("button", { name: /^Account menu/ });
  await control.click();
  await expect(page.locator("#shell-sidebar").getByRole("button", { name: "Sign out" })).toBeVisible();
  await capture("header-account-open", "Clicked the account control", "Panel open");
  await page.keyboard.press("Escape");

  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await page.waitForTimeout(300);
  await capture("sidebar-rail-1440", "Clicked Collapse sidebar", "A 52 px rail");
  await page.emulateMedia({ colorScheme: "dark" });

  await page.evaluate((key) => localStorage.removeItem(key), sidebarKey);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await settle(page, page.getByRole("main"));
  await capture("sidebar-rail-1024", "Opened the Dashboard at 1024", "Starts as a rail");

  await page.setViewportSize(PHONE);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await settle(page, page.getByRole("main"));
  await capture("shell-phone-375", "Opened the Dashboard at 375", "Top bar with Menu and Level ring");
  // The same page is Home for a returning Learner: the Continue panel comes first.
  await expect(page.getByTestId("continue-panel")).toBeVisible();
  await capture(
    "dashboard-returning-375",
    "Opened Home at 375 with three Adventures, light theme",
    "Continue panel first, then the Adventures",
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await capture("shell-phone-375-menu-open", "Clicked Menu", "Overlay open over a backdrop");

  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !(SHELL_STATES as readonly string[]).includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  expect(readdirSync(OUT_DIR)).toEqual(
    expect.arrayContaining([...SHELL_STATES.map((state) => `${state}.png`), "manifest.json"]),
  );
});

// Declared last: it adds to the folder and manifest too. It removes the Adventures in the
// browser tests' database, then Conquers one Adventure straight in the database.
test("saves Home with every Adventure Conquered for the UI review", async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(OUT_DIR, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.setViewportSize(DESKTOP);
  await deleteAdventures();
  await page.goto("/");
  const treeUrl = await startStarterTree(page, "Python Basics");
  const adventureId = new URL(treeUrl).pathname.split("/").pop()!;
  await completeSkills(
    adventureId,
    pythonBasics.outline.skills.map((_, position) => [position, "verified"]),
  );
  await completeBossQuest(adventureId);
  await page.goto("/");
  await settle(page, page.getByRole("main"));
  await expect(page.getByTestId("continue-panel")).toContainText("Every Adventure is Conquered");
  await page.mouse.move(1, 1);
  const file = "dashboard-all-conquered-1440.png";
  await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled", fullPage: true });
  const entry = {
    file,
    state: "dashboard-all-conquered-1440",
    label: "Home with every Adventure Conquered, 1440×900",
    viewport: "1440x900",
    journey: JOURNEY,
    action: "Conquered the only Adventure, then opened Home",
    measurements: await measureScreen(page),
  };
  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => e.state !== entry.state);
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, entry] }, null, 2)}\n`);
  await deleteAdventures();
});
