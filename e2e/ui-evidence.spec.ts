import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { submitTestSignIn } from "./auth-state";
import { openZoomedBrowser, openZoomedGraph, saveZoomedScreenshot } from "./browser-zoom";
import { completeSkills } from "./complete-skills";
import { deleteAdventure, deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import {
  measureCardFit,
  measureLines,
  measurePageAndView,
  measureSkillPositions,
} from "./graph-measure";
import { measureLockedMessage } from "./locked-message";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { makeLongNames } from "./long-names";
import { makeWide } from "./wide-tree";
import { startStarterTree } from "./start-starter-tree";

// Labelled screen states for the UI review, written by `npm run ui:evidence`:
// the Skill Tree graph states, then a first-time Learner's journey. This is an
// ordinary spec, so `npm run test:e2e` runs it too. The measurements are
// recorded in the manifest, never asserted.
const OUT_DIR = path.join(process.cwd(), "ui-evidence");
const JOURNEY = "e2e/ui-evidence.spec.ts";
const LOCKED_SKILL = pythonBasics.outline.skills.find((s) => s.id === "variables-types")!;

/** The states saved as screenshots. The manifest has further entries without one. */
const STATES = [
  "py-fresh-1440-opened",
  "py-progress-1440-opened",
  "py-progress-1440-fs-entered",
  "py-progress-1440-fs-whole-tree",
  "chess-fresh-1440-opened",
  "chess-fresh-1440-fs-entered",
  "chess-fresh-1440-whole-tree",
  "guitar-progress-1440-opened",
  "py-progress-375-opened",
  "chess-fresh-1440-hover",
  "py-progress-z100-opened",
  "py-progress-z125-opened",
] as const;

/** Python Basics with three Verified Skills, opened at real browser zoom. */
const SMALL = { width: 1280, height: 680 };
const ZOOM_STATES = [
  { state: "py-progress-z80-opened", zoom: 0.8, windowSize: { width: 1440, height: 900 } },
  { state: "py-progress-z90-opened", zoom: 0.9, windowSize: { width: 1440, height: 900 } },
  { state: "py-progress-z100-opened", zoom: 1, windowSize: { width: 1440, height: 900 } },
  { state: "py-progress-z110-opened", zoom: 1.1, windowSize: { width: 1440, height: 900 } },
  { state: "py-progress-z125-opened", zoom: 1.25, windowSize: { width: 1440, height: 900 } },
  { state: "py-progress-small-z125-opened", zoom: 1.25, windowSize: SMALL },
];

const DESKTOP = { width: 1440, height: 900 };
const LARGE = { width: 1920, height: 1080 };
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

/** True when the graph fills the window (a fixed overlay, or the browser's full screen). */
function isFullScreen(page: Page) {
  return page.getByTestId("skill-graph").evaluate((el) => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      if (getComputedStyle(e).position === "fixed") return true;
    }
    return document.fullscreenElement !== null;
  });
}

/** What a screenshot of the graph can't show, read from the page as it is now. */
async function measure(page: Page, fullScreenControl: Locator) {
  const fullScreen = await isFullScreen(page);
  const snapshot = await fullScreenControl.ariaSnapshot();
  const fromPage = await page.getByTestId("skill-graph").evaluate((canvas, fullScreen) => {
    /** Ignores sub-pixel rounding at an edge. */
    const SLACK = 0.5;
    const round = (n: number) => Math.round(n * 10) / 10;
    const c = canvas.getBoundingClientRect();
    const nodes = [
      ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
    ].map((el) => {
      const boss = el.getAttribute("data-testid") === "boss-node";
      return {
        id: el.closest(".react-flow__node")!.getAttribute("data-id")!,
        name: boss ? "Boss Quest" : el.querySelector(".skill-node-name")!.textContent!.trim(),
        box: el.getBoundingClientRect(),
      };
    });
    const inside = (r: DOMRect) =>
      r.left >= c.left - SLACK &&
      r.top >= c.top - SLACK &&
      r.right <= c.right + SLACK &&
      r.bottom <= c.bottom + SLACK;
    const intersects = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const visible = nodes.filter((n) => intersects(n.box, c));
    const cut = (isCut: (r: DOMRect) => boolean) =>
      visible.filter((n) => isCut(n.box)).map((n) => n.name);

    const zoom = new DOMMatrix(
      getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
    ).a;
    const nameSizes = [
      ...canvas.querySelectorAll('[data-testid^="skill-node-"] .skill-node-name'),
    ].map((el) => parseFloat(getComputedStyle(el).fontSize));

    const controls = document.querySelector('[role="group"][aria-label="Graph view controls"]');
    // In full screen the legend sits in a block with the Adventure name and progress.
    const legend =
      document.querySelector(".graph-where") ?? document.querySelector('[aria-label="Legend"]');
    const covers = [controls, legend].flatMap((el) => (el ? [el.getBoundingClientRect()] : []));
    const controlRows = [
      ...new Set(
        [...(controls?.querySelectorAll("button, a[href]") ?? [])]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.height > 0)
          .map((r) => Math.round(r.top + r.height / 2)),
      ),
    ].sort((a, b) => a - b);
    const toggle = document.querySelector('[role="group"][aria-label="Skill Tree view"]');

    // Lines: their direction, their widths, and the Skills they run behind.
    const byId = new Map(nodes.map((n) => [n.id, n]));
    let below = 0;
    let rightOf = 0;
    const behind = new Set<string>();
    const strokeWidths = new Set<number>();
    for (const edge of canvas.querySelectorAll(
      '[data-testid^="rf__edge-prereq:"], [data-testid^="rf__edge-boss:"]',
    )) {
      const [kind, fromId, toId] = edge
        .getAttribute("data-testid")!
        .replace("rf__edge-", "")
        .split(":");
      const from = byId.get(fromId)!;
      const to = kind === "boss" ? nodes.find((n) => n.name === "Boss Quest")! : byId.get(toId)!;
      if (kind === "prereq") {
        if (to.box.top >= from.box.bottom - SLACK) below++;
        if (to.box.left >= from.box.right - SLACK) rightOf++;
      }
      const line = edge.querySelector<SVGPathElement>(".react-flow__edge-path")!;
      strokeWidths.add(parseFloat(getComputedStyle(line).strokeWidth));
      const length = line.getTotalLength();
      const matrix = line.getScreenCTM()!;
      // At least 50 points, and no more than about 4 path units apart.
      const steps = Math.max(50, Math.ceil(length / 4));
      for (let i = 0; i <= steps; i++) {
        const p = line.getPointAtLength((length * i) / steps).matrixTransform(matrix);
        for (const n of nodes) {
          if (n === from || n === to) continue;
          const r = n.box;
          if (p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom) {
            behind.add(`${from.name} → ${to.name} passes behind ${n.name}`);
          }
        }
      }
    }

    /** The share of the canvas, in %, from the first to the last visible part of a node. */
    const used = (start: "left" | "top", end: "right" | "bottom", size: number) => {
      if (visible.length === 0) return 0;
      const from = Math.max(c[start], Math.min(...visible.map((n) => n.box[start])));
      const to = Math.min(c[end], Math.max(...visible.map((n) => n.box[end])));
      return round(((to - from) / size) * 100);
    };

    return {
      canvasPx: { width: round(c.width), height: round(c.height) },
      layoutDirection: rightOf > below ? "left-to-right" : "top-to-bottom",
      zoom: Math.round(zoom * 1000) / 1000,
      nameScreenPx: round(Math.min(...nameSizes) * zoom),
      nodes: nodes.length,
      nodesFullyVisible: nodes.filter((n) => inside(n.box)).length,
      nodesCutAtTop: cut((r) => r.top < c.top - SLACK),
      nodesCutAtLeft: cut((r) => r.left < c.left - SLACK),
      nodesCutAtRight: cut((r) => r.right > c.right + SLACK),
      nodesCutAtBottom: cut((r) => r.bottom > c.bottom + SLACK),
      firstRowTopPx: visible.length
        ? round(Math.min(...visible.map((n) => n.box.top)) - c.top)
        : null,
      // Only the part of a node inside the canvas can be under a control.
      nodesUnderControls: visible
        .filter(({ box }) => {
          const left = Math.max(box.left, c.left);
          const top = Math.max(box.top, c.top);
          const shown = new DOMRect(
            left,
            top,
            Math.min(box.right, c.right) - left,
            Math.min(box.bottom, c.bottom) - top,
          );
          return covers.some((r) => intersects(shown, r));
        })
        .map((n) => n.name),
      // Where the page view is scrolled to (full screen doesn't depend on it).
      scrollY: fullScreen ? null : round(window.scrollY),
      canvasTopInWindowPx: fullScreen ? null : round(c.top),
      wholeTreePaddingPx: nodes.every((n) => inside(n.box))
        ? round(
            Math.min(
              ...nodes.flatMap(({ box: r }) => [
                r.left - c.left,
                r.top - c.top,
                c.right - r.right,
                c.bottom - r.bottom,
              ]),
            ),
          )
        : null,
      widthUsedPct: used("left", "right", c.width),
      heightUsedPct: used("top", "bottom", c.height),
      linesBehindUnrelatedSkills: [...behind],
      lineStrokeWidths: [...strokeWidths].sort((a, b) => a - b),
      controlsHeightPx: controls ? round(controls.getBoundingClientRect().height) : null,
      controlRows,
      legendHeightPx: legend ? round(legend.getBoundingClientRect().height) : null,
      headerAboveCanvasPx:
        fullScreen || !toggle ? null : round(c.top - toggle.getBoundingClientRect().bottom),
    };
  }, fullScreen);
  return { ...fromPage, fullScreenControlName: /"(.*)"/.exec(snapshot)?.[1] ?? null };
}

/** The measurements every manifest entry carries, beside `measurements`. */
async function measureGraph(page: Page) {
  return {
    cardFit: await measureCardFit(page),
    pageAndView: await measurePageAndView(page),
    lines: await measureLines(page),
  };
}

test("saves labelled Skill Tree graph states for the UI review", async ({ page }) => {
  // The zoomed states each start their own browser.
  test.setTimeout(420_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  await page.setViewportSize(DESKTOP);

  const graph = page.getByTestId("skill-graph");
  const nodes = graph.locator('[data-testid^="skill-node-"]');
  // Matches "Full screen" and "Exit full screen".
  const fullScreenControl = page.getByRole("button", { name: /full screen/i });
  const captures: object[] = [];

  /** Starts a new Adventure and returns its Skill Tree URL. */
  async function startAdventure(title: string) {
    await page.goto("/");
    return startStarterTree(page, title);
  }

  const adventureId = (url: string) => new URL(url).pathname.split("/").pop()!;

  async function openSkill(treeUrl: string, tree: typeof pythonBasics, skillId: string) {
    await page.goto(treeUrl);
    const { name } = tree.outline.skills.find((s) => s.id === skillId)!;
    await page.getByRole("link", { name, exact: true }).click();
  }

  /** Completes a Skill by passing its Knowledge Quest. */
  async function passQuest(treeUrl: string, tree: typeof pythonBasics, skillId: string) {
    const { quest } = tree.skills[skillId];
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    await openSkill(treeUrl, tree, skillId);
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    for (const q of quest.questions) {
      const correct = q.options.find((o) => o.correct)!;
      await page
        .getByRole("group", { name: q.text, exact: true })
        .getByRole("radio", { name: correct.text, exact: true })
        .check();
    }
    await page.getByRole("button", { name: "Submit Attempt" }).click();
    await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  }

  /** Completes a Skill by marking its Practical Quest as done. */
  async function markAsDone(treeUrl: string, tree: typeof pythonBasics, skillId: string) {
    await openSkill(treeUrl, tree, skillId);
    await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByTestId("completion-record")).toContainText("Self-reported");
  }

  async function openGraph() {
    await settle(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    await expect(graph).toBeVisible();
    await expect(nodes.first()).toBeVisible();
    // Shown once the cards are measured and the first view is applied.
    await expect(graph).not.toHaveClass(/skill-graph-pending/);
  }

  /** Puts the window back at the top of the page. */
  async function scrollPageToTop() {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }

  /** Opens the graph, with the page at its top. */
  async function openGraphAtTop() {
    await openGraph();
    await scrollPageToTop();
    await settle(page, nodes.first());
  }

  /** Clicks "Show whole tree", which scrolls the whole canvas into the window. */
  async function showWholeTreeInPage() {
    await page.getByRole("button", { name: "Show whole tree" }).click();
    await expect
      .poll(async () => {
        const box = (await graph.boundingBox())!;
        return box.y >= -1 && box.y + box.height <= page.viewportSize()!.height + 1;
      })
      .toBe(true);
  }

  /** Clicks "Zoom in" until the zoom stops growing. */
  async function zoomInFully() {
    const zoom = () =>
      graph.evaluate((canvas) => {
        const viewport = canvas.querySelector(".react-flow__viewport")!;
        return new DOMMatrix(getComputedStyle(viewport).transform).a;
      });
    let last = 0;
    // Bounded, so a zoom with no limit can't keep the journey running.
    for (let clicks = 0; clicks < 30 && (await zoom()) > last + 0.001; clicks++) {
      last = await zoom();
      await page.getByRole("button", { name: "Zoom in" }).click();
      await settle(page, nodes.first());
    }
  }

  /** Scrolls the page so the List view/Graph view toggle is at the top of the window. */
  async function scrollToggleToTop() {
    await page
      .getByRole("group", { name: "Skill Tree view" })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
  }

  async function enterFullScreen() {
    await fullScreenControl.click();
    await expect.poll(() => isFullScreen(page)).toBe(true);
  }

  async function leaveFullScreen() {
    await page.keyboard.press("Escape");
    await expect.poll(() => isFullScreen(page)).toBe(false);
  }

  /**
   * Moves the pointer off the cards after a click, so only the hover state shows a
   * highlight.
   */
  async function restPointer(state: string) {
    if (state !== "chess-fresh-1440-hover") await page.mouse.move(1, 1);
  }

  /** A manifest entry for the page as it is now, without a screenshot. */
  async function describeState(state: string, label: string, action: string) {
    await restPointer(state);
    await settle(page, nodes.first());
    const { width, height } = page.viewportSize()!;
    return {
      file: null as string | null,
      state,
      label: `${label}, ${width}×${height}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: await measure(page, fullScreenControl),
      ...(await measureGraph(page)),
    };
  }

  /** A manifest entry with a screenshot, and every Skill's position when asked for. */
  async function capture(
    state: (typeof STATES)[number],
    label: string,
    action: string,
    withPositions = false,
  ) {
    await restPointer(state);
    await settle(page, nodes.first());
    const file = `${state}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    captures.push({
      ...(await describeState(state, label, action)),
      file,
      ...(withPositions && { skillPositions: await measureSkillPositions(page) }),
    });
  }

  // A new Python Basics Adventure, with nothing Completed.
  await startAdventure("Python Basics");
  await openGraphAtTop();
  await capture(
    "py-fresh-1440-opened",
    "Python Basics graph just opened, nothing Completed",
    'Clicked "Graph view" with the page at its top',
  );

  // The Locked Skill message, while the Skill is still Locked: recorded as
  // measurements only, with no screenshot.
  await scrollToggleToTop();
  await settle(page, nodes.first());
  await graph.getByRole("button", { name: new RegExp(`^${LOCKED_SKILL.name},`) }).click();
  const message = page.getByTestId("locked-prerequisites");
  await expect(message).toBeVisible();
  await settle(page, message);
  const locked = await measureLockedMessage(page, LOCKED_SKILL.name);
  const visibility =
    locked.insideWindow && locked.insideCanvas ? "Fully visible" : "Not fully visible";
  const clearance =
    locked.covers.length === 0
      ? "clear of the chosen node, controls and legend"
      : `covers: ${locked.covers.join(", ")}`;
  captures.push({
    file: null,
    state: "py-1440-locked-message",
    label: `Python Basics Locked Skill message in the page, ${DESKTOP.width}×${DESKTOP.height}`,
    viewport: `${DESKTOP.width}x${DESKTOP.height}`,
    journey: JOURNEY,
    action: `With the view toggle at the top of the window, chose the Locked "${LOCKED_SKILL.name}"`,
    measurements: locked,
    result: `${visibility} inside the window and canvas; ${clearance}.`,
    ...(await measureGraph(page)),
  });

  // A second Python Basics Adventure, with its first three Skills Completed.
  const progressUrl = await startAdventure("Python Basics");
  for (const skillId of ["running-python", "variables-types", "strings"]) {
    await passQuest(progressUrl, pythonBasics, skillId);
  }
  await page.goto(progressUrl);
  await openGraphAtTop();
  await capture(
    "py-progress-1440-opened",
    "Python Basics graph just opened, three Skills Completed",
    'Clicked "Graph view" with the page at its top',
  );
  await page.keyboard.press("Tab");
  await graph.getByRole("link", { name: /^Working with Strings,/ }).focus();
  await page.keyboard.press("Tab");
  await expect(graph.getByRole("link", { name: /^Making Decisions,/ })).toBeFocused();
  captures.push(
    await describeState(
      "py-progress-1440-focus",
      'Python Basics with keyboard focus on "Making Decisions"',
      'Focused "Working with Strings", then pressed Tab',
    ),
  );
  // Back to the opened view, with nothing focused.
  await page.reload();
  await openGraphAtTop();
  const scrollYBeforeEntering = await page.evaluate(() => window.scrollY);
  await enterFullScreen();
  await capture(
    "py-progress-1440-fs-entered",
    "Python Basics graph immediately after entering full screen",
    "Clicked the full-screen control",
    true,
  );
  await page.getByRole("button", { name: "Show whole tree" }).click();
  await capture(
    "py-progress-1440-fs-whole-tree",
    "Python Basics whole tree in full screen",
    'Clicked "Show whole tree" in full screen',
  );
  await page.getByRole("button", { name: "Back to next step" }).click();
  const backToNextStep = await describeState(
    "py-progress-1440-fs-back-to-next-step",
    "Python Basics next step in full screen",
    'Clicked "Back to next step" in full screen',
  );
  captures.push({ ...backToNextStep, skillPositions: await measureSkillPositions(page) });
  await leaveFullScreen();
  const afterExit = await describeState(
    "py-progress-1440-after-fs-exit",
    "Python Basics graph in the page immediately after leaving full screen",
    "Pressed Escape to leave full screen",
  );
  captures.push({
    ...afterExit,
    fullScreenExit: {
      scrollYBeforeEntering,
      scrollYAfterLeaving: await page.evaluate(() => window.scrollY),
      controlName: afterExit.measurements.fullScreenControlName,
      controlFocused: await fullScreenControl.evaluate((el) => el === document.activeElement),
    },
  });

  // The same Adventure at real browser zoom.
  for (const { state, zoom, windowSize } of ZOOM_STATES) {
    const zoomed = await openZoomedBrowser(zoom, windowSize, test.info().project.use.baseURL!);
    try {
      const target = zoomed.page;
      const targetGraph = await openZoomedGraph(target, progressUrl);
      await settle(target, targetGraph.locator('[data-testid^="skill-node-"]').first());
      const screenshot = STATES.find((s) => s === state);
      const file = screenshot ? `${screenshot}.png` : null;
      if (file) {
        await saveZoomedScreenshot(target, path.join(OUT_DIR, file));
      }
      const { width, height } = zoomed.cssViewport;
      captures.push({
        file,
        state,
        label: `Python Basics graph just opened at ${zoom * 100}% browser zoom, ${windowSize.width}×${windowSize.height} window`,
        viewport: `${width}x${height}`,
        journey: JOURNEY,
        action: 'Clicked "Graph view" with the page at its top',
        windowSize,
        browserZoom: zoom,
        devicePixelRatio: zoomed.devicePixelRatio,
        cssViewport: zoomed.cssViewport,
        measurements: await measure(
          target,
          target.getByRole("button", { name: /full screen/i }),
        ),
        ...(await measureGraph(target)),
      });
    } finally {
      await zoomed.close();
    }
  }

  await page.setViewportSize(LARGE);
  await page.reload();
  await openGraphAtTop();
  captures.push(
    await describeState(
      "py-progress-1920-opened",
      "Python Basics graph just opened, three Skills Completed",
      'Reloaded and clicked "Graph view" with the page at its top',
    ),
  );

  // A new Chess Basics Adventure.
  await page.setViewportSize(DESKTOP);
  const chessUrl = await startAdventure("Chess Basics");
  await openGraphAtTop();
  await capture(
    "chess-fresh-1440-opened",
    "Chess Basics graph just opened",
    'Clicked "Graph view" with the page at its top',
  );
  await graph.getByRole("button", { name: /^Basic Checkmates,/ }).hover();
  await capture(
    "chess-fresh-1440-hover",
    'Chess Basics with the pointer on "Basic Checkmates"',
    'Hovered "Basic Checkmates" in the opened view',
  );
  const canvasBox = (await graph.boundingBox())!;
  await page.mouse.move(canvasBox.x + 4, Math.min(canvasBox.y + canvasBox.height, 900) - 4);
  await expect(graph.locator(".react-flow__edge.edge-faded")).toHaveCount(0);
  captures.push(
    await describeState(
      "chess-fresh-1440-hover-ended",
      "Chess Basics after the pointer left the card",
      "Moved the pointer to empty canvas",
    ),
  );
  await scrollPageToTop();
  await enterFullScreen();
  await capture(
    "chess-fresh-1440-fs-entered",
    "Chess Basics graph immediately after entering full screen",
    "Clicked the full-screen control",
  );
  await leaveFullScreen();
  await showWholeTreeInPage();
  await capture(
    "chess-fresh-1440-whole-tree",
    "Chess Basics whole tree in the page",
    'Pressed Escape, then clicked "Show whole tree" with the page at its top',
  );
  await page.setViewportSize(LARGE);
  await page.goto(chessUrl);
  await openGraphAtTop();
  captures.push(
    await describeState(
      "chess-fresh-1920-opened",
      "Chess Basics graph just opened",
      'Loaded the page and clicked "Graph view" with the page at its top',
    ),
  );

  // A Guitar Basics Adventure with Verified and Self-reported Completions.
  await page.setViewportSize(DESKTOP);
  const guitarUrl = await startAdventure("Guitar Basics");
  await passQuest(guitarUrl, guitarBasics, "guitar-anatomy-and-posture");
  await markAsDone(guitarUrl, guitarBasics, "standard-tuning");
  await page.goto(guitarUrl);
  await openGraphAtTop();
  await capture(
    "guitar-progress-1440-opened",
    "Guitar Basics graph just opened, with Verified and Self-reported Completions",
    'Clicked "Graph view" with the page at its top',
  );

  // Long Skill and Boss Quest names.
  const longUrl = await startAdventure("Python Basics");
  expect(await makeLongNames(adventureId(longUrl))).toBe(6);
  await page.reload();
  await openGraphAtTop();
  await showWholeTreeInPage();
  captures.push(
    await describeState(
      "long-1440-whole-tree",
      "Long names (Python Basics), whole tree in the page",
      'Clicked "Show whole tree" with the page at its top',
    ),
  );
  await page.reload();
  await openGraphAtTop();
  await enterFullScreen();
  captures.push(
    await describeState(
      "long-1440-fs-entered",
      "Long names (Python Basics) immediately after entering full screen",
      'Reloaded, clicked "Graph view", then the full-screen control',
    ),
  );
  await leaveFullScreen();
  await page.reload();
  await openGraphAtTop();
  await zoomInFully();
  captures.push(
    await describeState(
      "long-1440-zoomed-in",
      "Long names (Python Basics), zoomed in as far as it goes in the page",
      'Reloaded, clicked "Graph view", then "Zoom in" until the zoom stopped growing',
    ),
  );

  // The part-done Python Basics Adventure on a phone.
  await page.setViewportSize(PHONE);
  await page.goto(progressUrl);
  await openGraphAtTop();
  await capture(
    "py-progress-375-opened",
    "Python Basics graph just opened on a phone",
    'Clicked "Graph view" with the page at its top',
  );
  await enterFullScreen();
  captures.push(
    await describeState(
      "py-progress-375-fs-entered",
      "Python Basics graph immediately after entering full screen on a phone",
      "Clicked the full-screen control",
    ),
  );

  // A wide tree: every other Skill needs only the first one.
  await page.setViewportSize(DESKTOP);
  const wideUrl = await startAdventure("Guitar Basics");
  expect(await makeWide(adventureId(wideUrl))).toBe(guitarBasics.outline.skills.length - 1);
  await page.reload();
  await openGraphAtTop();
  await showWholeTreeInPage();
  captures.push(
    await describeState(
      "wide-1440-whole-tree",
      "Wide tree (Guitar Basics with one shared Prerequisite), whole tree in the page",
      'Clicked "Show whole tree" with the page at its top',
    ),
  );

  writeFileSync(
    path.join(OUT_DIR, "manifest.json"),
    `${JSON.stringify({ captures }, null, 2)}\n`,
  );
  expect(readdirSync(OUT_DIR).sort()).toEqual(
    [...STATES.map((state) => `${state}.png`), "manifest.json"].sort(),
  );
});

/** The first-time journey's states, each saved as a screenshot. */
const JOURNEY_STATES = [
  "home-first-visit-1440",
  "home-first-visit-375",
  "home-first-visit-1440-goal-form",
  "term-tip-open-375",
  "dashboard-returning-1440",
  "dashboard-copies-1440",
  "tree-list-in-progress-1440",
  "tree-legend-terms-1440",
  "skill-top-1440",
  "quiz-failed-1440",
  "quiz-passed-1440",
  "practical-top-1440",
  "practical-done-1440",
  "boss-top-1440",
  "boss-knowledge-passed-1440",
  "boss-conquered-1440",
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
    headerLevel: await page.getByTestId("header-level").innerText(),
    headerXp: await page.getByTestId("header-xp").innerText(),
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
  ) {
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
    captures.push({
      file,
      state,
      label: `${label}, ${width}×${height}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: { ...(await measureScreen(page)), ...(await measureMore?.()) },
    });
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
        .getByRole("group", { name: q.text, exact: true })
        .getByRole("radio", { name: option.text, exact: true })
        .check();
    }
  }

  async function submitAttempt(outcome: "Quest passed" | "Quest not passed") {
    await page.getByRole("button", { name: "Submit Attempt" }).click();
    await expect(page.getByRole("heading", { name: outcome })).toBeVisible();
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
    const link = page.getByRole("link", { name, exact: true });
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
    await capture(
      state,
      `Dashboard on a first visit (${device})`,
      "Opened the Dashboard with no Adventures",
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
      // On the phone, the whole page: the Goal form is below the Starter Trees.
      state === "home-first-visit-375",
    );
  }

  // Still on the phone: an explanation in the welcome, just opened.
  const trigger = page
    .getByRole("region", { name: "Welcome" })
    .getByRole("button", { name: "What is Starter Tree?" });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await capture(
    "term-tip-open-375",
    "Explanation of Starter Tree open in the welcome (phone)",
    'Tapped "What is Starter Tree?" in the welcome',
    async () => ({
      triggerBox: await trigger.boundingBox(),
      textBox: await page.locator(".term-tip-panel:popover-open").boundingBox(),
      text: await page.locator(".term-tip-panel:popover-open").innerText(),
    }),
  );

  // The same first visit, scrolled down to the disabled Goal form.
  await page.setViewportSize(DESKTOP);
  await open("/");
  await page.getByRole("button", { name: "Build my Adventure" }).scrollIntoViewIfNeeded();
  await capture(
    "home-first-visit-1440-goal-form",
    "Dashboard on a first visit, the Goal form without AI",
    "Scrolled to the Goal form below the Starter Trees",
  );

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
  const treeNext = await page.locator("#next-step").innerText();
  await open("/");
  const card = page.locator("li.card").filter({ hasText: "Last played" });
  await expect(card.locator(`#next-${adventureId}`)).toHaveText(treeNext);
  const lastPlayed = card.getByTestId("last-played").locator("time");
  await expect(lastPlayed).not.toContainText("UTC");
  await capture(
    "dashboard-returning-1440",
    "Dashboard with a Python Basics Adventure, three Skills Verified",
    "Opened the Dashboard",
    async () => ({
      lastPlayed: await lastPlayed.innerText(),
      cardNext: await card.locator(`#next-${adventureId}`).innerText(),
      skillTreeNext: treeNext,
    }),
  );

  // A second copy of the same Starter Tree: the two are told apart.
  await startStarterTree(page, "Python Basics", () =>
    page.getByRole("button", { name: "Start Python Basics again" }).click(),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Python Basics (2)", exact: true }),
  ).toBeVisible();
  const copyId = new URL(page.url()).pathname.split("/").pop()!;
  await open("/");
  const copies = page.locator("li.card").filter({ hasText: "Last played" });
  await expect(copies).toHaveCount(2);
  await expect(copies.getByText(/^Started \w{3} \d{1,2}, \d{4}$/)).toHaveCount(2);
  await capture(
    "dashboard-copies-1440",
    "Dashboard with two Python Basics Adventures",
    "Started Python Basics again, then opened the Dashboard",
    async () => ({
      names: await copies.locator("a.text-lg").allInnerTexts(),
      started: await copies.getByText(/^Started /).allInnerTexts(),
    }),
  );
  // The later captures expect one Adventure.
  await deleteAdventure(copyId);
  await open(treeUrl);
  await open(treeUrl);
  await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await capture(
    "tree-list-in-progress-1440",
    "Python Basics Skill Tree in List view, three Skills Verified",
    "Opened the Skill Tree page",
  );

  // The legend's explanations, in Graph view.
  await page.getByRole("button", { name: "Graph view" }).click();
  await expect(page.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const verified = page.getByRole("button", { name: "What is Verified?" });
  await verified.click();
  await expect(verified).toHaveAttribute("aria-expanded", "true");
  const cardsUnderText = () =>
    page.evaluate(() => {
      const t = document.querySelector(".term-tip-panel:popover-open")!.getBoundingClientRect();
      return [...document.querySelectorAll(".skill-node-name")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom;
        })
        .map((el) => el.textContent);
    });
  await capture(
    "tree-legend-terms-1440",
    "Python Basics graph, the legend's explanation of Verified open",
    'Clicked "Graph view", then "What is Verified?" in the legend',
    async () => ({ cardNamesUnderText: await cardsUnderText() }),
  );
  expect(await cardsUnderText()).toEqual([]);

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
  await answer(quest.questions, false);
  await submitAttempt("Quest not passed");
  await capture(
    "quiz-failed-1440",
    "Knowledge Quest Attempt not passed",
    "Answered every question wrong and submitted the Attempt",
    resultText(page.getByRole("region", { name: "Quest not passed" })),
  );
  await page.getByRole("button", { name: "Start a new Attempt" }).click();
  await expect(page.getByRole("button", { name: "Submit Attempt" })).toBeVisible();
  await answer(quest.questions, true);
  await submitAttempt("Quest passed");
  const passed = page.getByRole("region", { name: "Quest passed" });
  await expect(passed.getByTestId("newly-available").first()).toBeVisible();
  // The Skill Tree page, in a second tab, so the summary stays on screen.
  const treeTab = await page.context().newPage();
  await treeTab.goto(treeUrl);
  const afterPass = await treeTab.locator("#next-step").innerText();
  await treeTab.close();
  await expect(passed.locator("#feedback-next")).toHaveText(afterPass);
  await capture(
    "quiz-passed-1440",
    "Knowledge Quest passed",
    "Started a new Attempt, answered every question correctly and submitted it",
    async () => ({
      ...(await resultText(passed)()),
      continueHref: await passed
        .getByRole("link", { name: "Continue", exact: true })
        .getAttribute("href"),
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
  await expect(record).toContainText("XP gained");
  await expect(record.getByRole("progressbar", { name: "Level progress" })).toBeVisible();
  await expect(record.getByTestId("newly-available").first()).toBeVisible();
  await expect(record.getByRole("link", { name: "Continue", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Attempt history" })).toHaveCount(0);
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
    "The capstone part remains",
  );
  await expect(page.getByText(/XP gained/)).toHaveCount(0);
  await capture(
    "boss-knowledge-passed-1440",
    "Boss Quest knowledge part passed, capstone part not done",
    "Answered every question correctly and submitted the Attempt",
    resultText(page.getByRole("region", { name: "Quest passed" })),
  );
  await markAsDone("Built a small command-line to-do list.");
  const celebration = page.getByTestId("celebration");
  await expect(celebration).toContainText("Bonus XP gained: 500");
  // This journey starts from no XP, so the bonus reaches a new Level. The summary
  // says so, and no level-up dialog opens over it.
  await expect(celebration).toContainText("Level up! You are Level 5.");
  await expect(page.locator("dialog.level-up")).toBeHidden();
  await expect(celebration).toBeInViewport();
  await capture(
    "boss-conquered-1440",
    "Boss Quest capstone part done, Adventure Conquered",
    'Wrote a reflection, clicked "Mark as done" and confirmed',
    resultText(celebration, page.getByTestId("capstone-record")),
  );

  // The Conquered Adventure's graph.
  const graph = page.getByTestId("skill-graph");
  const nodes = graph.locator('[data-testid^="skill-node-"]');
  for (const [state, viewport, device] of [
    ["tree-conquered-graph-1440", DESKTOP, "desktop"],
    ["tree-conquered-graph-375", PHONE, "phone"],
  ] as const) {
    await page.setViewportSize(viewport);
    await open(treeUrl);
    await page.getByRole("button", { name: "Graph view" }).click();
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
  }

  // The graph states already in the manifest stay; earlier journey entries are replaced.
  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !(JOURNEY_STATES as readonly string[]).includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  expect(readdirSync(OUT_DIR)).toEqual(
    expect.arrayContaining([...JOURNEY_STATES.map((state) => `${state}.png`), "manifest.json"]),
  );
});

/** Signing in, the header's account control, `/account` and account deletion. */
const ACCOUNT_STATES = [
  "sign-in",
  "sign-in-error",
  "header-signed-in",
  "header-account-open",
  "account",
  "account-delete-confirm",
  "account-deleted",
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
  ) {
    const { width, height } = page.viewportSize()!;
    const file = width === PHONE.width ? `${state}-375.png` : `${state}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    captures.push({
      file,
      state,
      label: `${state}, ${width}×${height}`,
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

  /** Where the header's parts are, to show that none wraps onto another. */
  const headerBoxes = async () => ({
    header: await page.locator("header").boundingBox(),
    parts: await page.locator("header .page-width > *").evaluateAll((parts) =>
      parts.map((part) => {
        const { x, y, width, height } = part.getBoundingClientRect();
        return { text: part.textContent, x, y, width, height };
      }),
    ),
  });
  const focused = async () => ({
    focused: await page.evaluate(() => document.activeElement?.textContent ?? ""),
  });

  const google = page.getByRole("button", { name: "Continue with Google" });
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/sign-in");
    await expect(google).toBeVisible();
    await settle(page, page.getByRole("main"));
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      if (await google.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(google).toBeFocused();
    await capture("sign-in", "Opened /sign-in and tabbed to the first button", "Focused", focused);
  }

  await page.setViewportSize(DESKTOP);
  await page.goto("/sign-in?error=callback");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await settle(page, page.getByRole("main"));
  await capture("sign-in-error", "Opened /sign-in?error=callback", "Fixed error message shown");

  await page.goto("/sign-in");
  await submitTestSignIn(page, `evidence-${Date.now().toString(36)}`);
  await startStarterTree(page, "Python Basics");
  const control = page.locator("header").getByRole("button", { name: /^Account menu/ });
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(control).toBeVisible();
    await settle(page, page.getByRole("main"));
    await capture("header-signed-in", "Opened the Dashboard", "Account control shown", headerBoxes);
  }

  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await settle(page, page.getByRole("main"));
  await control.click();
  await capture("header-account-open", "Clicked the account control", "Panel open", headerBoxes);

  const opener = page.getByRole("button", { name: "Delete account", exact: true });
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/account");
    await expect(opener).toBeVisible();
    await settle(page, page.getByRole("main"));
    await capture("account", "Opened /account", "Stored data and Delete account shown");
  }

  await page.setViewportSize(DESKTOP);
  await opener.click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Delete my account" });
  await expect(confirm).toBeDisabled();
  await capture("account-delete-confirm", 'Clicked "Delete account"', "Delete button disabled");

  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await confirm.click();
  await page.waitForURL(/\/\?account=deleted$/);
  await expect(
    page.getByRole("status").filter({ hasText: "have been deleted" }),
  ).toBeVisible();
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
  "landing-full",
  "landing-look-inside",
  "landing-graph-loading",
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
    const file = saved.has(state) ? `${state}-${width}.png` : `${state}.png`;
    saved.add(state);
    const options = { path: path.join(OUT_DIR, file), animations: "disabled" } as const;
    if (element) await element.screenshot(options);
    else await page.screenshot({ ...options, fullPage });
    captures.push({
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
    });
  }

  /** Scrolls each lazy image into view and waits for it, then returns to the top. */
  async function loadImages() {
    for (const image of await page.locator("main img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth), {
          timeout: 30_000,
        })
        .toBeGreaterThan(0);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  const node = page.getByTestId("skill-node-running-python");
  for (const viewport of [DESKTOP, TABLET, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(node).toBeVisible();
    await settle(page, node);
    await capture("landing-hero", "Opened / signed out", "The first screen");
    if (viewport !== TABLET) {
      await loadImages();
      await settle(page, node);
      await capture("landing-full", "Scrolled the whole landing page", "Every section", true);
      await capture(
        "landing-look-inside",
        'Scrolled to "A look inside"',
        "Screenshots with captions",
        false,
        page.getByRole("region", { name: "A look inside" }),
      );
    }
  }

  // Still on the phone. Scripts wait, so the loading placeholder stays on screen.
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\.js(\?|$)/, async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const placeholder = page.getByText("Loading the graph…");
  await expect(placeholder).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await placeholder.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await capture("landing-graph-loading", "Opened / with scripts held", "Loading placeholder");
  release();
  await page.unrouteAll({ behavior: "wait" });

  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/demo");
    await page.getByRole("button", { name: "Graph view" }).click();
    await expect(node).toBeVisible();
    await settle(page, node);
    await page.getByRole("button", { name: "Show whole tree" }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, node);
    await capture("demo-tree-graph", "Graph view, Show whole tree", "Whole tree shown", true);
  }

  await page.goto("/demo");
  await settle(page, page.getByRole("main"));
  await capture("demo-tree-list", "Opened /demo", "List view", true);

  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/demo/skills/running-python");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await settle(page, page.getByRole("main"));
    await capture("demo-skill", "Opened a demo Skill", "Lesson and questions, no submit", true);
  }

  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    await page.goto("/privacy");
    await settle(page, page.getByRole("main"));
    await capture("privacy", "Opened /privacy", "Privacy notice shown", true);
  }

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
