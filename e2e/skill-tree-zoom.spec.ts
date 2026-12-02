import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { openZoomedBrowser, openZoomedGraph, saveZoomedScreenshot } from "./browser-zoom";
import { completeSkills } from "./complete-skills";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";

// The opening Graph view at real browser zoom (see `browser-zoom.ts`).

const WINDOWS = [
  { width: 1440, height: 900 },
  { width: 1536, height: 824 },
];
const ZOOMS = [0.8, 0.9, 1, 1.1, 1.25];
const NEXT_STEPS = ["Making Decisions", "Lists and Tuples", "Loops", "Dictionaries and Sets"];
/** Ignores sub-pixel rounding. */
const SLACK = 0.5;

/** Starts a new Adventure and returns its Skill Tree URL. */
async function startAdventure(page: Page, title: string) {
  await page.goto("/");
  return startStarterTree(page, title);
}

/** A Python Basics Adventure with its first three Skills Verified. */
async function startPythonProgress(page: Page) {
  const url = await startAdventure(page, "Python Basics");
  await completeSkills(new URL(url).pathname.split("/").pop()!, [
    [0, "verified"],
    [1, "verified"],
    [2, "verified"],
  ]);
  return url;
}

/** Every card, in pixels from the canvas's top left, and its distance from the controls. */
function readView(page: Page) {
  return page.getByTestId("skill-graph").evaluate((canvas) => {
    const c = canvas.getBoundingClientRect();
    // The controls and (in full screen) the Adventure and legend block.
    const covers = [...document.querySelectorAll(".graph-controls, .graph-legend")]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.top < c.bottom && r.bottom > c.top);
    const zoom = new DOMMatrix(
      getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
    ).a;
    const controls = document.querySelector(".graph-controls")!.getBoundingClientRect();
    return {
      zoom,
      width: c.width,
      height: c.height,
      /** The bottom of the controls. */
      usableTop: controls.bottom - c.top,
      namePx: Math.min(
        ...[...canvas.querySelectorAll('[data-testid^="skill-node-"] .skill-node-name')].map(
          (el) => parseFloat(getComputedStyle(el).fontSize) * zoom,
        ),
      ),
      cards: [
        ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
      ].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.querySelector(".skill-node-name")!.textContent!.trim(),
          left: r.left - c.left,
          top: r.top - c.top,
          right: r.right - c.left,
          bottom: r.bottom - c.top,
          distance: Math.min(
            ...covers.map((k) =>
              Math.hypot(
                Math.max(k.left - r.right, r.left - k.right, 0),
                Math.max(k.top - r.bottom, r.top - k.bottom, 0),
              ),
            ),
          ),
        };
      }),
    };
  });
}

type GraphView = Awaited<ReturnType<typeof readView>>;
type Card = GraphView["cards"][number];

/** The view once it has stopped changing. */
async function settledView(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await readView(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return JSON.parse(last) as GraphView;
}

/** Puts a case's measured graph zoom and canvas height in the test's output. */
function recordZoom(view: GraphView, at: string) {
  const description = `${at}: graph zoom ${view.zoom.toFixed(3)}, canvas ${Math.round(view.height)} px tall`;
  test.info().annotations.push({ type: "measured zoom", description });
  console.log(description);
}

const onCanvas = (view: GraphView) =>
  view.cards.filter(
    (c) => c.right > 0 && c.left < view.width && c.bottom > 0 && c.top < view.height,
  );
const fullyVisible = (view: GraphView, c: Card) =>
  c.left >= -SLACK &&
  c.top >= -SLACK &&
  c.right <= view.width + SLACK &&
  c.bottom <= view.height + SLACK;
const named = (view: GraphView, name: string) => view.cards.find((c) => c.name === name)!;
const cutAtTop = (view: GraphView) =>
  onCanvas(view)
    .filter((c) => c.top < -SLACK)
    .map((c) => c.name);
const closerThan = (view: GraphView, px: number) =>
  onCanvas(view)
    .filter((c) => c.distance < px - 0.1)
    .map((c) => `${c.name}: ${c.distance.toFixed(1)} px`);

for (const windowSize of WINDOWS) {
  const size = `${windowSize.width}×${windowSize.height}`;
  test(`opens at the first level at every browser zoom, ${size}`, async ({ page }) => {
    test.setTimeout(180_000);
    const pythonUrl = await startPythonProgress(page);
    const chessUrl = await startAdventure(page, "Chess Basics");
    for (const zoom of ZOOMS) {
      const at = `${size} at ${zoom * 100}%`;
      const zoomed = await openZoomedBrowser(zoom, windowSize, test.info().project.use.baseURL!);
      try {
        await openZoomedGraph(zoomed.page, pythonUrl);
        const python = await settledView(zoomed.page);
        recordZoom(python, at);
        // The first level fits with the focus at a readable graph zoom.
        expect(Math.round(python.zoom * 1000) / 1000, at).toBeGreaterThanOrEqual(0.88);
        const root = named(python, "Running Python");
        expect(fullyVisible(python, root), at).toBe(true);
        expect(root.top - python.usableTop, at).toBeGreaterThanOrEqual(8);
        expect(root.top - python.usableTop, at).toBeLessThanOrEqual(40);
        for (const name of NEXT_STEPS) {
          expect(fullyVisible(python, named(python, name)), `${name}, ${at}`).toBe(true);
        }
        expect(python.namePx, at).toBeGreaterThanOrEqual(14);
        expect(cutAtTop(python), at).toEqual([]);
        expect(closerThan(python, 12), at).toEqual([]);

        await openZoomedGraph(zoomed.page, chessUrl);
        const chess = await settledView(zoomed.page);
        const first = Math.min(...chess.cards.map((c) => c.top));
        for (const c of chess.cards.filter((c) => c.top <= first + SLACK)) {
          expect(fullyVisible(chess, c), `${c.name}, ${at}`).toBe(true);
        }
        const cutAtSides = onCanvas(chess).filter(
          (c) => c.left < -SLACK || c.right > chess.width + SLACK,
        );
        expect(cutAtSides, at).toEqual([]);
        expect(closerThan(chess, 12), at).toEqual([]);
      } finally {
        await zoomed.close();
      }
    }
  });
}

test("saves a screenshot of the whole zoomed window", async () => {
  const zoomed = await openZoomedBrowser(1.25, WINDOWS[0], test.info().project.use.baseURL!);
  try {
    const file = test.info().outputPath("zoomed.png");
    await saveZoomedScreenshot(zoomed.page, file);
    // A PNG's header holds its width at bytes 16–19 and its height at bytes 20–23.
    const png = readFileSync(file);
    const expected = await zoomed.page.evaluate(() => ({
      width: window.innerWidth * window.devicePixelRatio,
      height: window.innerHeight * window.devicePixelRatio,
    }));
    expect(Math.abs(png.readUInt32BE(16) - expected.width), "width").toBeLessThanOrEqual(2);
    expect(Math.abs(png.readUInt32BE(20) - expected.height), "height").toBeLessThanOrEqual(2);
  } finally {
    await zoomed.close();
  }
});

test("falls back to a later level in a small zoomed window", async ({ page }) => {
  const url = await startPythonProgress(page);
  const zoomed = await openZoomedBrowser(
    1.25,
    { width: 1280, height: 680 },
    test.info().project.use.baseURL!,
  );
  try {
    await openZoomedGraph(zoomed.page, url);
    const view = await settledView(zoomed.page);
    recordZoom(view, "1280×680 at 125%");
    // 1: the next steps are fully visible.
    for (const name of ["Making Decisions", "Lists and Tuples"]) {
      expect(fullyVisible(view, named(view, name)), name).toBe(true);
    }
    // 2 and 3: clear of the controls, with readable names.
    expect(closerThan(view, 8)).toEqual([]);
    expect(view.namePx).toBeGreaterThanOrEqual(14);
    // 4 and 5 are both kept. The canvas (at its 384 px minimum) is too short for the
    // first level and the focus at zoom 0.88. The second level (Variables and Basic
    // Types) starts at the canvas top, beside the controls, where its card fits to their
    // left with the 12 px clearance; Running Python is out of view.
    expect(closerThan(view, 12)).toEqual([]);
    expect(cutAtTop(view)).toEqual([]);
    expect(named(view, "Running Python").bottom).toBeLessThanOrEqual(SLACK);
    const second = named(view, "Variables and Basic Types");
    expect(fullyVisible(view, second)).toBe(true);
    expect(second.top).toBeLessThan(view.usableTop);
  } finally {
    await zoomed.close();
  }
});

test("returns to the opened view, and opens full screen at the first level", async ({
  page,
}) => {
  const url = await startPythonProgress(page);
  const zoomed = await openZoomedBrowser(1, WINDOWS[0], test.info().project.use.baseURL!);
  try {
    await openZoomedGraph(zoomed.page, url);
    const opened = await settledView(zoomed.page);
    const button = (name: string | RegExp) => zoomed.page.getByRole("button", { name });

    await button("Show whole tree").click();
    expect(closerThan(await settledView(zoomed.page), 12)).toEqual([]);
    await button("Back to next step").click();
    await expect
      .poll(async () => {
        const back = await readView(zoomed.page);
        return Math.max(
          ...back.cards.flatMap((c, i) => [
            Math.abs(c.left - opened.cards[i].left),
            Math.abs(c.top - opened.cards[i].top),
          ]),
        );
      })
      .toBeLessThanOrEqual(2);
    expect(closerThan(await settledView(zoomed.page), 12)).toEqual([]);

    await button(/full screen/i).click();
    await expect(zoomed.page.locator(".graph-where")).toBeVisible();
    const full = await settledView(zoomed.page);
    expect(fullyVisible(full, named(full, "Running Python"))).toBe(true);
    expect(closerThan(full, 12)).toEqual([]);
    await button("Show whole tree").click();
    expect(closerThan(await settledView(zoomed.page), 12)).toEqual([]);
    await button("Back to next step").click();
    expect(closerThan(await settledView(zoomed.page), 12)).toEqual([]);
  } finally {
    await zoomed.close();
  }
});
