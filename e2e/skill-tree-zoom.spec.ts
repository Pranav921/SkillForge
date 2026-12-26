import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { openZoomedBrowser, openZoomedGraph, saveZoomedScreenshot } from "./browser-zoom";
import { expect, test } from "./fixtures";
import { completeSkills } from "./complete-skills";
import { makeLarge } from "./large-tree";
import { centre, start, startPython } from "./map-setup";
import { inspectorAction } from "./open-skill";
import {
  type Rect,
  nextCentredAxes,
  openMap,
  prerequisiteNames,
  problemsAfterNext,
  problemsFitted,
  problemsToolbar,
  readMap,
  settledMap,
  type MapView,
} from "./map-measure";

// The opening view at real browser zoom (see `browser-zoom.ts`), with the sidebar visible
// as Learners see the page.

const WINDOWS = [
  { width: 1440, height: 900 },
  { width: 1536, height: 824 },
];
const ZOOMS = [0.8, 0.9, 1, 1.1, 1.25];
/** Ignores sub-pixel rounding. */
const SLACK = 0.5;

/** Puts a case's measured zoom in the test's output. */
function recordZoom(view: MapView, at: string) {
  const description = `${at}: map zoom ${view.zoom.toFixed(3)}, canvas ${Math.round(view.canvas.height)} px tall`;
  test.info().annotations.push({ type: "measured zoom", description });
  console.log(description);
}

/**
 * The opening view is either the whole tree with titles of at least 12 px, or the
 * Recommended next Skill in full at a readable zoom. No node is under a control.
 */
async function expectGoodOpening(page: Page, view: MapView, at: string) {
  const { outside, underControls } = problemsFitted(view);
  const titles = Math.min(...view.nodes.map((n) => n.namePx));
  if (outside.length === 0) {
    expect(titles, `titles when fitted, ${at}`).toBeGreaterThanOrEqual(12 - 0.01);
    expect(underControls, `under controls, ${at}`).toEqual([]);
    return;
  }
  const next = view.nodes.find((n) => n.recommended)!;
  expect(outside, at).not.toContain(next.name);
  // Its Prerequisites come with it.
  for (const name of await prerequisiteNames(page, next.name)) {
    expect(
      view.nodes.some((n) => n.name === name),
      `${name} is drawn, ${at}`,
    ).toBe(true);
    expect(outside, `Prerequisite ${name} of ${next.name}, ${at}`).not.toContain(name);
  }
  expect(next.namePx, `next title, ${at}`).toBeGreaterThanOrEqual(12 - 0.01);
  // Not fitted: the view opens at the readable floor, never above it.
  expect(Math.abs(view.zoom - 12 / 14), `opening zoom, ${at}`).toBeLessThan(0.01);
  expect(underControls, `under controls, ${at}`).not.toContain(next.name);
}

/** The canvas is used: no empty band beyond the tree, the next step clear of the controls. */
async function expectCanvasUsed(page: Page, view: MapView, at: string, mustFit = false) {
  const { canvas, covers } = view;
  const { outside } = problemsFitted(view);
  if (mustFit) expect(outside, `the whole tree is fitted, ${at}`).toEqual([]);
  const overlaps = (a: Rect, b: Rect) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  // A node whole inside the canvas never overlaps a control or the key.
  for (const n of view.nodes.filter((n) => !outside.includes(n.name))) {
    expect(
      covers.some((c) => overlaps(n, c)),
      `${n.name} under a control, ${at}`,
    ).toBe(false);
  }
  if (outside.length === 0) return;
  const tree = {
    top: Math.min(...view.nodes.map((n) => n.top)),
    bottom: Math.max(...view.nodes.map((n) => n.bottom)),
    left: Math.min(...view.nodes.map((n) => n.left)),
    right: Math.max(...view.nodes.map((n) => n.right)),
  };
  const dimensions = [
    { name: "vertical", size: tree.bottom - tree.top, room: canvas.height, near: tree.top - canvas.top, far: canvas.bottom - tree.bottom },
    { name: "horizontal", size: tree.right - tree.left, room: canvas.width, near: tree.left - canvas.left, far: canvas.right - tree.right },
  ];
  for (const d of dimensions) {
    if (d.size > d.room) {
      expect(d.near, `${d.name} band before the tree, ${at}`).toBeLessThanOrEqual(48);
      expect(d.far, `${d.name} band after the tree, ${at}`).toBeLessThanOrEqual(48);
    } else {
      expect(Math.abs(d.near - d.far), `${d.name} centring, ${at}`).toBeLessThanOrEqual(2);
    }
  }
  const next = view.nodes.find((n) => n.recommended);
  if (!next) return;
  for (const name of [next.name, ...(await prerequisiteNames(page, next.name))]) {
    const node = view.nodes.find((n) => n.name === name)!;
    expect(outside, `${name} fully visible, ${at}`).not.toContain(name);
    expect(
      covers.some((c) => overlaps(node, c)),
      `${name} clear of the controls, ${at}`,
    ).toBe(false);
  }
}

test.describe("the opening view uses the canvas", () => {
  for (const size of [
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    test(`the 15-Skill tree at ${size.width}×${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      const large = await start(page, "Python Basics");
      await makeLarge(large.id);
      await openMap(page, large.url);
      await expectCanvasUsed(
        page,
        await settledMap(page),
        `15 Skills, ${size.width}×${size.height}`,
        size.width === 1440,
      );
    });
  }

  test("Next leaves no empty band on the 15-Skill tree at 1440×900", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const large = await start(page, "Python Basics");
    await makeLarge(large.id);
    await openMap(page, large.url);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const view = await settledMap(page);
    const { canvas } = view;
    const top = Math.min(...view.nodes.map((n) => n.top));
    const bottom = Math.max(...view.nodes.map((n) => n.bottom));
    const left = Math.min(...view.nodes.map((n) => n.left));
    const right = Math.max(...view.nodes.map((n) => n.right));
    if (bottom - top > canvas.height) {
      expect(top - canvas.top, "band above the tree").toBeLessThanOrEqual(48);
      expect(canvas.bottom - bottom, "band below the tree").toBeLessThanOrEqual(48);
    } else {
      expect(Math.abs(top - canvas.top - (canvas.bottom - bottom)), "vertical centring").toBeLessThanOrEqual(2);
    }
    if (right - left > canvas.width) {
      expect(left - canvas.left, "band before the tree").toBeLessThanOrEqual(48);
      expect(canvas.right - right, "band after the tree").toBeLessThanOrEqual(48);
    } else {
      expect(Math.abs(left - canvas.left - (canvas.right - right)), "horizontal centring").toBeLessThanOrEqual(2);
    }
  });

  test("Next centres the Recommended next Skill on the 15-Skill tree at 100% zoom", async ({ page }) => {
    // 720 px tall: since ticket 15 shortened the levels, the 15-Skill tree fits a 900 px window
    // at 100%, and Next's centring only applies where the tree is taller than the canvas.
    await page.setViewportSize({ width: 1440, height: 720 });
    const large = await start(page, "Python Basics");
    await makeLarge(large.id);
    // The Skills above the middle level are Completed, so the Recommended next Skill (a
    // level-5 Skill) sits low enough that Next's centring is not clamped away.
    await completeSkills(
      large.id,
      [0, 1, 2, 3, 4, 10, 11, 12].map((position) => [position, "verified"] as [number, "verified"]),
    );
    await openMap(page, large.url);
    // 100% makes the tree taller than the canvas, so Next's centring is not clamped away.
    await page.getByRole("group", { name: "Map controls" }).getByRole("button", { name: /%$/ }).click();
    await expect.poll(async () => (await settledMap(page)).zoom).toBeCloseTo(1, 2);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const view = await settledMap(page);
    expect(problemsAfterNext(view)).toEqual([]);
    expect(nextCentredAxes(view).length, "the centring check applied on an axis").toBeGreaterThan(0);
  });

  test("nothing but nodes and lines rests over the canvas, and the credit is in the toolbar", async ({
    page,
  }) => {
    const { url } = await startPython(page);
    await openMap(page, url);
    await expect(page.locator(".react-flow__attribution")).toHaveCount(0);
    const over = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid="skill-graph"] a, [data-testid="skill-graph"] button, [data-testid="skill-graph"] [data-map-cover], [data-testid="skill-graph"] .react-flow__panel',
        ),
      ]
        .filter((el) => !el.closest(".react-flow__node, .react-flow__edge"))
        .map((el) => el.className || el.tagName),
    );
    expect(over).toEqual([]);
    const credit = page.getByTestId("map-toolbar").getByRole("link", { name: "React Flow" });
    await expect(credit).toHaveAttribute("href", "https://reactflow.dev");
  });

  test("Python Basics with progress at 125% browser zoom", async ({ page }) => {
    const { url } = await startPython(page);
    const zoomed = await openZoomedBrowser(
      1.25,
      { width: 1440, height: 900 },
      test.info().project.use.baseURL!,
    );
    try {
      await openZoomedGraph(zoomed.page, url);
      const view = await settledMap(zoomed.page);
      await expectCanvasUsed(zoomed.page, view, "Python at 125%");
      expect(problemsToolbar(view).under, "under the toolbar, Python at 125%").toEqual([]);
    } finally {
      await zoomed.close();
    }
  });
});

for (const windowSize of WINDOWS) {
  const size = `${windowSize.width}×${windowSize.height}`;
  test(`opens fitted or on the next Skill at every browser zoom, ${size}`, async ({ page }) => {
    test.setTimeout(180_000);
    const python = await startPython(page);
    const chess = await start(page, "Chess Basics");
    for (const zoom of ZOOMS) {
      const at = `${size} at ${zoom * 100}%`;
      const zoomed = await openZoomedBrowser(zoom, windowSize, test.info().project.use.baseURL!);
      try {
        for (const [label, url] of [
          ["Python", python.url],
          ["Chess", chess.url],
        ] as const) {
          await openZoomedGraph(zoomed.page, url);
          // The sidebar is visible, as the Learner sees the page.
          await expect(zoomed.page.locator(".shell-sidebar")).toBeVisible();
          const view = await settledMap(zoomed.page);
          recordZoom(view, `${label}, ${at}`);
          await expectGoodOpening(zoomed.page, view, `${label}, ${at}`);
          expect(view.scrollHeight, at).toBeLessThanOrEqual(view.window.height + SLACK);
        }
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

test("Fit and Next work in a small zoomed window", async ({ page }) => {
  test.setTimeout(180_000);
  const { url } = await startPython(page);
  const zoomed = await openZoomedBrowser(
    1.25,
    { width: 1280, height: 680 },
    test.info().project.use.baseURL!,
  );
  try {
    await openZoomedGraph(zoomed.page, url);
    await expectGoodOpening(zoomed.page, await settledMap(zoomed.page), "1280×680 at 125%");
    await zoomed.page.getByRole("button", { name: "Fit", exact: true }).click();
    const fitted = await settledMap(zoomed.page);
    expect(problemsFitted(fitted)).toEqual({ outside: [], underControls: [] });
    await zoomed.page.getByRole("button", { name: "Next", exact: true }).click();
    const next = await settledMap(zoomed.page);
    expect(problemsFitted({ ...next, nodes: next.nodes.filter((n) => n.recommended) })).toEqual({
      outside: [],
      underControls: [],
    });
  } finally {
    await zoomed.close();
  }
});

test.describe("pan, zoom and the sidebar at 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  /** Puts the pointer over the middle of the canvas. */
  async function pointAtCanvas(page: Page) {
    const box = (await page.getByTestId("skill-graph").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }

  test("a wheel turn moves the nodes and keeps the zoom; Ctrl+wheel zooms within limits", async ({
    page,
  }) => {
    const { url } = await startPython(page);
    await openMap(page, url);
    const before = await settledMap(page);
    await pointAtCanvas(page);
    await page.mouse.wheel(0, 120);
    await expect
      .poll(async () => {
        const now = await settledMap(page);
        const a = before.nodes.find((n) => n.recommended)!;
        const b = now.nodes.find((n) => n.recommended)!;
        return Math.abs(b.top - a.top) + Math.abs(b.left - a.left);
      })
      .toBeGreaterThan(5);
    expect((await settledMap(page)).zoom).toBeCloseTo(before.zoom, 3);

    const zoomed = async (delta: number, times: number) => {
      await page.keyboard.down("Control");
      for (let i = 0; i < times; i++) await page.mouse.wheel(0, delta);
      await page.keyboard.up("Control");
      return (await settledMap(page)).zoom;
    };
    const start = (await settledMap(page)).zoom;
    expect(await zoomed(-300, 1)).toBeGreaterThan(start);
    expect(await zoomed(-300, 40)).toBeLessThanOrEqual(2.001);
    expect(await zoomed(300, 80)).toBeGreaterThanOrEqual(0.0999);
  });

  for (const panned of [false, true]) {
    test(`collapsing and expanding the sidebar keeps the centre and the zoom, ${
      panned ? "after a pan" : "on the opening view"
    }`, async ({ page }) => {
      // The map fills the space beside the sidebar, so the sidebar changes the canvas.
      await page.setViewportSize({ width: 1280, height: 800 });
      const { url } = await startPython(page);
      await openMap(page, url);
      if (panned) {
        await pointAtCanvas(page);
        await page.mouse.wheel(60, 90);
      }
      const offset = async () => {
        const view = await settledMap(page);
        const node = centre(view.nodes.find((n) => n.recommended)!);
        const middle = centre(view.canvas);
        return {
          zoom: view.zoom,
          x: node.x - middle.x,
          y: node.y - middle.y,
          width: view.canvas.width,
        };
      };
      const first = await offset();
      for (const name of ["Collapse sidebar", "Expand sidebar"]) {
        const width = (await offset()).width;
        await page.getByRole("button", { name }).click();
        await expect.poll(async () => (await offset()).width).not.toBe(width);
        const now = await offset();
        expect(now.zoom).toBeCloseTo(first.zoom, 3);
        expect(Math.abs(now.x - first.x)).toBeLessThanOrEqual(2);
        expect(Math.abs(now.y - first.y)).toBeLessThanOrEqual(2);
      }
    });
  }

  test("a window resize of an untouched view re-applies the opening view", async ({ page }) => {
    const { url } = await startPython(page);
    await openMap(page, url);
    await page.setViewportSize({ width: 1100, height: 700 });
    await expect.poll(async () => (await settledMap(page)).canvas.width).toBeLessThan(1100);
    await expectGoodOpening(page, await settledMap(page), "1100×700");
  });

  test("zoom and pan are instant under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { url } = await startPython(page);
    await openMap(page, url);
    const before = await settledMap(page);
    await page
      .getByRole("group", { name: "Map controls" })
      .getByRole("button", { name: "Zoom in" })
      .click();
    const right = await readMap(page);
    expect(right.zoom).toBeGreaterThan(before.zoom);
    expect(right).toEqual(await settledMap(page));
    await page.keyboard.press("f");
    const fitted = await readMap(page);
    expect(fitted).toEqual(await settledMap(page));
  });
});

// The map by touch (ticket 18): taps through Playwright's touch emulation, a drag as raw
// touches through CDP (Playwright has no drag-by-touch API).
test.describe("the map by touch at 1024×768", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

  const controls = (page: Page) => page.getByRole("group", { name: "Map controls" });
  const translation = (page: Page) =>
    page.evaluate(() => {
      const m = new DOMMatrix(
        getComputedStyle(document.querySelector('[data-testid="skill-graph"] .react-flow__viewport')!)
          .transform,
      );
      return { x: m.e, y: m.f };
    });

  /** A point on the canvas away from every node and control. */
  function emptyPoint(view: MapView) {
    const { canvas, nodes, covers } = view;
    const blocked = [...nodes, ...covers];
    for (let y = canvas.top + 60; y < canvas.bottom - 60; y += 20) {
      for (let x = canvas.left + 60; x < canvas.right - 60; x += 20) {
        const hit = blocked.some(
          (r) => x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12,
        );
        if (!hit) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    throw new Error("No empty point on the canvas.");
  }

  test("Zoom in, Zoom out, Fit, Next, a node tap and a one-finger drag all work", async ({
    page,
  }) => {
    const { url } = await startPython(page);
    await openMap(page, url);
    const group = controls(page);

    // Fit shows the whole tree.
    await group.getByRole("button", { name: "Fit", exact: true }).tap();
    const fitted = await settledMap(page);
    expect(problemsFitted(fitted).outside).toEqual([]);

    // Zoom in raises the zoom; Zoom out lowers it.
    await group.getByRole("button", { name: "Zoom in" }).tap();
    const zoomedIn = await settledMap(page);
    expect(zoomedIn.zoom).toBeGreaterThan(fitted.zoom);
    await group.getByRole("button", { name: "Zoom out" }).tap();
    expect((await settledMap(page)).zoom).toBeLessThan(zoomedIn.zoom);

    // One finger drags the canvas: the viewport's translation changes.
    await group.getByRole("button", { name: "Zoom in" }).tap();
    const view = await settledMap(page);
    const from = emptyPoint(view);
    const before = await translation(page);
    const session = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", dx = 0, dy = 0) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: from.x + dx, y: from.y + dy }],
      });
    await touch("touchStart");
    for (let step = 1; step <= 8; step++) await touch("touchMove", -10 * step, -8 * step);
    await touch("touchEnd");
    await expect
      .poll(async () => {
        const now = await translation(page);
        return Math.abs(now.x - before.x) + Math.abs(now.y - before.y);
      })
      .toBeGreaterThan(5);

    // Next centres the Recommended next Skill (and keeps it whole).
    await group.getByRole("button", { name: "Next", exact: true }).tap();
    expect(problemsAfterNext(await settledMap(page))).toEqual([]);

    // A tap on a node opens the inspector with its Lesson action.
    await page.locator(".skill-node-recommended").getByRole("button").tap();
    await expect(page.getByTestId("inspector")).toBeVisible();
    await expect(inspectorAction(page)).toBeVisible();
  });
});

test.describe("the map by touch on a 375×800 phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  test("tapping Map, then a node, opens the sheet; tapping the backdrop closes it", async ({
    page,
  }) => {
    const { url } = await startPython(page);
    await page.goto(url);
    const views = page.getByRole("group", { name: "Skill Tree view" });
    const map = views.getByRole("button", { name: "Map", exact: true });
    await expect(map).toBeVisible();
    await map.tap();
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    const node = page.locator(".skill-node-recommended").getByRole("button");
    await expect(node).toBeVisible();
    await node.tap();
    const sheet = page.getByTestId("inspector");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("data-variant", "sheet");
    const backdrop = page.getByTestId("sheet-backdrop");
    await expect(backdrop).toBeVisible();
    await page.touchscreen.tap(187, 20);
    await expect(sheet).toHaveCount(0);
    await expect(backdrop).toHaveCount(0);
  });
});
