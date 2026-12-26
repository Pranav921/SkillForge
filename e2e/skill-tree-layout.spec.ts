import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { makeLarge } from "./large-tree";
import { makeLongNames } from "./long-names";
import { start } from "./map-setup";
import {
  problemsAfterNext,
  openMap,
  overlappingNodes,
  problemsFitted,
  problemsToolbar,
  readMap,
  settledMap,
  type MapView,
} from "./map-measure";
import { makeWide } from "./wide-tree";

// Large trees on the map (ticket 04): a 15-Skill tree, a wide tree and long names.

test.use({ viewport: { width: 1440, height: 900 } });

/**
 * Problems with the lines: each end sits on the node's facing edge (the bottom of the
 * source and the top of the target top to bottom; the right and the left left to right)
 * to within 2 px, not near a corner, and no line passes behind another node.
 */
async function lineProblems(page: Page) {
  const problems = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="skill-graph"]')!;
    const lines = [...canvas.querySelectorAll('[data-testid^="rf__edge-"]')].map((edge) => {
      const [kind, from, to] = edge.getAttribute("data-testid")!.replace("rf__edge-", "").split(":");
      return {
        from,
        to: kind === "boss" ? "boss-quest" : to,
        path: edge.querySelector<SVGPathElement>(".react-flow__edge-path")!,
      };
    });
    if (lines.length === 0) return ["no lines"];
    // Every node's box in the lines' coordinates (layout pixels).
    const toLines = lines[0].path.getScreenCTM()!.inverse();
    const boxes = new Map(
      [...canvas.querySelectorAll(".react-flow__node")].map((el) => {
        const r = el.getBoundingClientRect();
        const a = new DOMPoint(r.left, r.top).matrixTransform(toLines);
        const b = new DOMPoint(r.right, r.bottom).matrixTransform(toLines);
        return [el.getAttribute("data-id")!, { left: a.x, top: a.y, right: b.x, bottom: b.y }];
      }),
    );
    // The handles sit on the bottom (top to bottom) or the right (left to right) of a source.
    const down = !!canvas.querySelector(".react-flow__handle-bottom");
    const across = down ? "x" : "y";
    const along = down ? "y" : "x";

    const found: string[] = [];
    const ends = new Map<string, number[]>();
    const paths: { from: string; to: string; samples: { x: number; y: number }[]; step: number }[] =
      [];
    for (const { from, to, path } of lines) {
      const length = path.getTotalLength();
      const matrix = path.getScreenCTM()!;
      const inLines = (p: DOMPoint) => p.matrixTransform(matrix).matrixTransform(toLines);
      const start = inLines(path.getPointAtLength(0));
      const end = inLines(path.getPointAtLength(length));
      const source = boxes.get(from)!;
      const target = boxes.get(to)!;
      const sourceEdge = down ? source.bottom : source.right;
      const targetEdge = down ? target.top : target.left;
      if (Math.abs(start[along] - sourceEdge) > 2) found.push(`${from} to ${to}: start off its edge`);
      if (Math.abs(end[along] - targetEdge) > 2) found.push(`${from} to ${to}: end off its edge`);
      for (const [id, point, box] of [
        [`${from} outgoing`, start, source],
        [`${to} incoming`, end, target],
      ] as const) {
        const [low, high] = down ? [box.left, box.right] : [box.top, box.bottom];
        if (point[across] < low + 7.5 || point[across] > high - 7.5) {
          found.push(`${id} near a corner`);
        }
        ends.set(id, [...(ends.get(id) ?? []), point[across]]);
      }
      const steps = Math.max(50, Math.ceil(length / 4));
      const samples: { x: number; y: number }[] = [];
      for (let i = 0; i <= steps; i++) {
        const p = inLines(path.getPointAtLength((length * i) / steps));
        samples.push({ x: p.x, y: p.y });
        for (const [id, r] of boxes) {
          if (id === from || id === to) continue;
          // Each line clears an unrelated node by at least 6 px (with 0.5 px of slack).
          const m = 5.5;
          if (p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m) {
            found.push(`${from} to ${to} passes behind or too near ${id}`);
          }
        }
      }
      paths.push({ from, to, samples, step: length / steps });
    }
    // Line ends on one node edge are at least 12 px apart.
    for (const [id, at] of ends) {
      const sorted = [...at].sort((a, b) => a - b);
      if (sorted.some((v, i) => i > 0 && v - sorted[i - 1] < 11.9)) found.push(`${id} too close`);
    }
    // Two unrelated lines (no node in common) never run together for more than 12 px.
    paths.forEach((a, i) =>
      paths.slice(i + 1).forEach((b) => {
        if (a.from === b.from || a.to === b.to || a.from === b.to || a.to === b.from) return;
        let run = 0;
        for (const p of a.samples) {
          const near = b.samples.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2.5);
          run = near ? run + a.step : 0;
          if (run > 12) {
            found.push(`${a.from} to ${a.to} runs along ${b.from} to ${b.to}`);
            break;
          }
        }
      }),
    );
    // The gap between levels is at least 24 px in layout pixels.
    const levels = new Map<number, { start: number; end: number }>();
    for (const r of boxes.values()) {
      const start = down ? r.top : r.left;
      const end = down ? r.bottom : r.right;
      const key = Math.round(start / 4);
      const level = levels.get(key);
      levels.set(key, { start, end: Math.max(end, level?.end ?? end) });
    }
    const ordered = [...levels.values()].sort((a, b) => a.start - b.start);
    ordered.forEach((level, i) => {
      if (i > 0 && level.start - ordered[i - 1].end < 23.5) found.push(`levels ${i - 1} and ${i} too close`);
    });
    // No connection handle is visible.
    for (const handle of canvas.querySelectorAll(".react-flow__handle")) {
      if (getComputedStyle(handle).opacity !== "0") found.push("a connection handle is visible");
    }
    return [...new Set(found)];
  });
  return problems;
}

/** Fit shows every node, Next centres the Skill, and no title is cut past two lines. */
async function checkLargeTree(page: Page, url: string) {
  await openMap(page, url);
  await settledMap(page);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const fitted: MapView = await settledMap(page);
  expect(problemsFitted(fitted)).toEqual({ outside: [], underControls: [] });
  expect(overlappingNodes(fitted)).toEqual([]);
  for (const node of fitted.nodes) expect(node.nameLines).toBeLessThanOrEqual(2);
  const unclamped = await page
    .locator(".skill-node-name")
    .evaluateAll((els) => els.filter((el) => getComputedStyle(el).webkitLineClamp !== "2").length);
  expect(unclamped).toBe(0);
  expect(await lineProblems(page)).toEqual([]);
  // The Boss Quest comes after every Skill: below them, or to their right.
  const bossNode = fitted.nodes.find((n) => n.testId === "boss-node")!;
  for (const n of fitted.nodes.filter((n) => n.testId !== "boss-node")) {
    expect(bossNode.top >= n.bottom - 0.5 || bossNode.left >= n.right - 0.5, n.name).toBe(true);
  }

  await page.getByRole("button", { name: "Next", exact: true }).click();
  const next = await settledMap(page);
  expect(problemsAfterNext(next)).toEqual([]);
}

test("a 15-Skill tree opens fully fitted with readable titles, and its lines attach", async ({
  page,
}) => {
  const { url, id } = await start(page, "Python Basics");
  expect(await makeLarge(id)).toBeGreaterThan(0);
  await openMap(page, url);
  const opened = await settledMap(page);
  expect(opened.nodes).toHaveLength(16);
  // The whole tree fits at readable titles: no node is cut, and the zoom is at least 12/14.
  const { outside } = problemsFitted(opened);
  expect(outside).toEqual([]);
  expect(opened.zoom).toBeGreaterThanOrEqual(12 / 14 - 0.001);
  expect(problemsToolbar(opened).under).toEqual([]);
  expect(Math.min(...opened.nodes.map((n) => n.namePx))).toBeGreaterThanOrEqual(11.99);
  await checkLargeTree(page, url);

  expect(await lineProblems(page)).toEqual([]);
});

/** The top bar, canvas and toolbar span from `left` to `right` (within 1 px). */
async function expectSpans(page: Page, left: number, right: number, at: string) {
  for (const id of ["skill-graph", "map-toolbar"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(Math.abs(box.x - left), `${id} left edge, ${at}`).toBeLessThanOrEqual(1);
    expect(Math.abs(box.x + box.width - right), `${id} right edge, ${at}`).toBeLessThanOrEqual(1);
  }
  const bar = (await page.locator(".tree-bar").boundingBox())!;
  expect(Math.abs(bar.x - left), `top bar left edge, ${at}`).toBeLessThanOrEqual(1);
  expect(Math.abs(bar.x + bar.width - right), `top bar right edge, ${at}`).toBeLessThanOrEqual(1);
}

test("the map fills the space beside the sidebar at 1920×1080", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const { url } = await start(page, "Python Basics");
  await openMap(page, url);
  const sidebar = (await page.locator(".shell-sidebar").boundingBox())!;
  await expectSpans(page, sidebar.x + sidebar.width, 1920, "1920×1080 with the sidebar");
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the demo map fills the window at 1440×900", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    await expectSpans(page, 0, 1440, "demo at 1440×900");
  });
});

test("Enter opens a node after a drag that started on it and ended outside it", async ({
  page,
}) => {
  const { url } = await start(page, "Python Basics");
  await openMap(page, url);
  const node = page.getByTestId("skill-node-running-python").or(
    page.locator('[data-testid^="skill-node-"]').first(),
  ).first();
  const box = (await node.boundingBox())!;
  const canvas = (await page.getByTestId("skill-graph").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 40, { steps: 5 });
  await page.mouse.move(canvas.x + canvas.width - 20, canvas.y + 20, { steps: 5 });
  await page.mouse.up();
  await node.getByRole("button").focus();
  await page.keyboard.press("Enter");
  // Enter selects the node; the inspector's action then opens its page.
  await expect(page.getByTestId("inspector")).toBeVisible();
  await page.getByTestId("inspector").locator("a.inspector-action").click();
  await expect(page).toHaveURL(/\/skills\//);
});

/** No node is under the toolbar, which is 44 px and sits right under the canvas. */
function expectClearOfToolbar(view: MapView, at: string) {
  const { under, canvasEnd, toolbarHeight } = problemsToolbar(view);
  expect(under, `under the toolbar, ${at}`).toEqual([]);
  expect(canvasEnd, `canvas ends at the toolbar, ${at}`).toBe(true);
  expect(Math.round(toolbarHeight), at).toBe(44);
}

for (const size of [
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]) {
  test(`the 15-Skill tree has no node under the toolbar at ${size.width}×${size.height}, opened and after n`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const { url, id } = await start(page, "Python Basics");
    expect(await makeLarge(id)).toBeGreaterThan(0);
    await openMap(page, url);
    expectClearOfToolbar(await settledMap(page), "opened");
    await page.keyboard.press("n");
    expectClearOfToolbar(await settledMap(page), "after n");
  });
}

test("the Chess Basics tree has no node under the toolbar at 1440×900", async ({ page }) => {
  const { url } = await start(page, "Chess Basics");
  await openMap(page, url);
  expectClearOfToolbar(await settledMap(page), "opened");
});

test("a wide tree fits with no node under the controls", async ({ page }) => {
  const { url, id } = await start(page, "Python Basics");
  expect(await makeWide(id)).toBeGreaterThan(0);
  await checkLargeTree(page, url);

  // A wide tree runs left to right: each level is to the right of the one before.
  const wide = await settledMap(page);
  const boss = wide.nodes.find((n) => n.testId === "boss-node")!;
  const skills = wide.nodes.filter((n) => n.testId !== "boss-node");
  const root = skills.reduce((a, b) => (a.left < b.left ? a : b));
  for (const n of skills) {
    if (n !== root) expect(n.left, n.name).toBeGreaterThan(root.right);
    expect(boss.left).toBeGreaterThan(n.right);
  }

  // In a phone-sized window the same tree runs top to bottom.
  await page.setViewportSize({ width: 600, height: 900 });
  await expect
    .poll(async () => {
      const now = await settledMap(page);
      const last = now.nodes.find((n) => n.testId === "boss-node")!;
      return now.nodes.every((n) => n.testId === "boss-node" || last.top > n.bottom);
    })
    .toBe(true);
});

test("long names stay within the two-line clamp", async ({ page }) => {
  const { url, id } = await start(page, "Python Basics");
  expect(await makeLongNames(id)).toBeGreaterThan(0);
  await checkLargeTree(page, url);
  expect((await readMap(page)).nodes.some((n) => n.nameLines === 2)).toBe(true);
});
