import { createClient } from "@libsql/client";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { makeWide } from "./wide-tree";
import { startStarterTree } from "./start-starter-tree";

// The Skill Tree graph's arrangement, lines, header and views, measured on screen.
test.use({ reducedMotion: "reduce" });

const DESKTOP = { width: 1440, height: 900 };

async function startAdventure(page: Page, title: string) {
  await page.goto("/");
  await startStarterTree(page, title);
  return new URL(page.url()).pathname.split("/").pop()!;
}

async function openGraph(page: Page, skillCount: number) {
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph.locator('[data-testid^="skill-node-"]')).toHaveCount(skillCount);
  return graph;
}

/** Everything the checks need, read from the page in one go (screen pixels). */
function measure(graph: Locator) {
  return graph.evaluate((canvas) => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width };
    };
    type Rect = ReturnType<typeof rect>;
    const meet = (a: Rect, b: Rect) =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;
    const nodes = [...canvas.querySelectorAll(".react-flow__node")].map((el) => {
      const name = el.querySelector<HTMLElement>(".skill-node-name")!;
      const scale = name.getBoundingClientRect().width / name.offsetWidth;
      return {
        id: el.getAttribute("data-id")!,
        available: !!el.querySelector(".skill-node-available"),
        skill: !!el.querySelector(".skill-node"),
        nameSize: parseFloat(getComputedStyle(name).fontSize) * scale,
        box: rect(el.firstElementChild!),
      };
    });
    const controls = [...document.querySelectorAll(".graph-controls, .graph-legend li")].map(rect);

    // Text inside a node that is cut off, outside the node or over other text.
    const textProblems: string[] = [];
    for (const node of canvas.querySelectorAll(".skill-node, .boss-node")) {
      const outer = rect(node);
      const parts = [
        ...node.querySelectorAll<HTMLElement>(
          // A Skill card's badge, Completion kind and reward, then the Boss Quest card's row.
          ".skill-node-name, .skill-node-status > span, .skill-node-reward, " +
            ".boss-node .skill-node-meta > span, .boss-node .skill-node-meta > a",
        ),
      ].map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [el.getBoundingClientRect(), range.getBoundingClientRect()];
        const box = {
          left: Math.min(...rects.map((r) => r.left)),
          top: Math.min(...rects.map((r) => r.top)),
          right: Math.max(...rects.map((r) => r.right)),
          bottom: Math.max(...rects.map((r) => r.bottom)),
          width: 0,
        };
        const cut = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1;
        return { text: el.textContent, cut, box };
      });
      parts.forEach((a, i) => {
        if (a.cut) textProblems.push(`${a.text} is cut off`);
        const b = a.box;
        if (
          b.left < outer.left - 0.5 ||
          b.top < outer.top - 0.5 ||
          b.right > outer.right + 0.5 ||
          b.bottom > outer.bottom + 0.5
        ) {
          textProblems.push(`${a.text} is outside its node`);
        }
        for (const other of parts.slice(i + 1)) {
          if (meet(b, other.box)) textProblems.push(`${a.text} overlaps ${other.text}`);
        }
      });
    }

    const c = rect(canvas);

    // Lines: where they run, how wide they are and their arrowheads.
    const behind = new Set<string>();
    const strokes = new Set<string>();
    const arrows = new Set<string>();
    let arrowless = 0;
    for (const edge of canvas.querySelectorAll('[data-testid^="rf__edge-"]')) {
      const [kind, from, to] = edge.getAttribute("data-testid")!.replace("rf__edge-", "").split(":");
      const ends = [from, kind === "boss" ? "boss-quest" : to];
      const line = edge.querySelector<SVGPathElement>(".react-flow__edge-path")!;
      strokes.add(getComputedStyle(line).strokeWidth);
      const id = /url\(['"]?#(.+?)['"]?\)/.exec(line.getAttribute("marker-end") ?? "")?.[1];
      const marker = id ? document.getElementById(id) : null;
      if (!marker) arrowless++;
      else {
        const shape = marker.querySelector("polyline, path")!;
        arrows.add(
          [
            marker.getAttribute("markerWidth"),
            marker.getAttribute("markerHeight"),
            shape.getAttribute("points") ?? shape.getAttribute("d"),
          ].join(" "),
        );
      }
      const length = line.getTotalLength();
      const matrix = line.getScreenCTM()!;
      const steps = Math.max(50, Math.ceil(length / 4));
      for (let i = 0; i <= steps; i++) {
        const p = line.getPointAtLength((length * i) / steps).matrixTransform(matrix);
        for (const n of nodes) {
          if (ends.includes(n.id)) continue;
          const r = n.box;
          if (p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom) {
            behind.add(`${from} to ${ends[1]} passes behind ${n.id}`);
          }
        }
      }
    }

    return {
      canvas: c,
      nodes,
      padding: Math.min(
        ...nodes.flatMap(({ box: b }) => [
          b.left - c.left,
          b.top - c.top,
          c.right - b.right,
          c.bottom - b.bottom,
        ]),
      ),
      overlapping: nodes.filter((a, i) => nodes.slice(i + 1).some((b) => meet(a.box, b.box))).length,
      // Only the part of a node inside the canvas is drawn, so only it can be covered.
      underControls: nodes
        .filter(({ box }) => {
          const shown = {
            left: Math.max(box.left, c.left),
            top: Math.max(box.top, c.top),
            right: Math.min(box.right, c.right),
            bottom: Math.min(box.bottom, c.bottom),
            width: 0,
          };
          return (
            shown.left < shown.right &&
            shown.top < shown.bottom &&
            controls.some((r) => meet(shown, r))
          );
        })
        .map((n) => n.id),
      textProblems,
      behind: [...behind],
      strokes: [...strokes],
      arrows: [...arrows],
      arrowless,
    };
  });
}

type Measured = Awaited<ReturnType<typeof measure>>;

/**
 * Problems with the lines' ends and with lines running together, measured along the
 * drawn paths in layout pixels (zoom 1).
 */
function lineProblems(graph: Locator) {
  return graph.evaluate((canvas) => {
    const lines = [...canvas.querySelectorAll('[data-testid^="rf__edge-"]')].map((edge) => {
      const [kind, from, to] = edge.getAttribute("data-testid")!.replace("rf__edge-", "").split(":");
      const path = edge.querySelector<SVGPathElement>(".react-flow__edge-path")!;
      const length = path.getTotalLength();
      const steps = Math.ceil(length);
      return {
        from,
        to: kind === "boss" ? "boss-quest" : to,
        path,
        length,
        step: length / steps,
        points: Array.from({ length: steps + 1 }, (_, i) =>
          path.getPointAtLength((length * i) / steps),
        ),
      };
    });
    // Every node's box in the lines' coordinates.
    const toLines = lines[0].path.getScreenCTM()!.inverse();
    const boxes = new Map(
      [...canvas.querySelectorAll(".react-flow__node")].map((el) => {
        const r = el.firstElementChild!.getBoundingClientRect();
        const a = new DOMPoint(r.left, r.top).matrixTransform(toLines);
        const b = new DOMPoint(r.right, r.bottom).matrixTransform(toLines);
        return [el.getAttribute("data-id")!, { left: a.x, top: a.y, right: b.x, bottom: b.y }];
      }),
    );
    // Top to bottom, the Boss Quest is below every node it has a line from.
    const boss = boxes.get("boss-quest")!;
    const down = lines
      .filter((l) => l.to === "boss-quest")
      .every((l) => boss.top > boxes.get(l.from)!.bottom);
    const across = down ? "x" : "y";
    const along = down ? "y" : "x";

    const problems: string[] = [];
    for (const [id, box] of boxes) {
      for (const incoming of [true, false]) {
        const ends = lines
          .filter((l) => (incoming ? l.to : l.from) === id)
          .map((l) => l.points[incoming ? l.points.length - 1 : 0]);
        const near = down ? box.top : box.left;
        const far = down ? box.bottom : box.right;
        const [low, high] = down ? [box.left, box.right] : [box.top, box.bottom];
        const at = ends.map((p) => p[across]).sort((a, b) => a - b);
        const name = `${id} ${incoming ? "incoming" : "outgoing"}`;
        if (ends.some((p) => Math.abs(p[along] - (incoming ? near : far)) > 1)) {
          problems.push(`${name} off its edge`);
        }
        if (at.some((v) => v < low + 7.5 || v > high - 7.5)) problems.push(`${name} near a corner`);
        if (at.some((v, i) => i > 0 && v - at[i - 1] < 11.9)) problems.push(`${name} too close`);
      }
    }
    for (const line of lines) {
      // The arrowhead's length: 5 of the marker's 20 view box units, in stroke widths.
      const id = /url\(['"]?#(.+?)['"]?\)/.exec(line.path.getAttribute("marker-end")!)![1];
      const marker = document.getElementById(id)!;
      const arrow =
        (Number(marker.getAttribute("markerWidth")) *
          parseFloat(getComputedStyle(line.path).strokeWidth) *
          5) /
        20;
      const end = line.path.getPointAtLength(line.length);
      for (let back = 0.5; back <= arrow + 1; back += 0.5) {
        const p = line.path.getPointAtLength(line.length - back);
        if (Math.abs(p[across] - end[across]) > 0.1 || end[along] - p[along] < back - 0.1) {
          problems.push(`${line.from} to ${line.to} has no straight end`);
          break;
        }
      }
    }
    for (const a of lines) {
      for (const b of lines) {
        if (a.from === b.from || a.to === b.to) continue;
        let run = 0;
        for (const p of a.points) {
          const close = b.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4);
          run = close ? run + a.step : 0;
          if (run > 12) {
            problems.push(`${a.from} to ${a.to} runs along ${b.from} to ${b.to}`);
            break;
          }
        }
      }
    }
    return problems;
  });
}

/** Polls until the view has settled on the whole tree, then checks it. */
async function expectWholeTree(page: Page, graph: Locator, minNameSize: number) {
  await page.getByRole("button", { name: "Show whole tree" }).click();
  await expect.poll(async () => (await measure(graph)).padding).toBeGreaterThanOrEqual(16);
  const m = await measure(graph);
  const skillNames = m.nodes.filter((n) => n.skill).map((n) => n.nameSize);
  expect(Math.min(...skillNames)).toBeGreaterThanOrEqual(minNameSize);
  expect(m.overlapping).toBe(0);
  expect(m.underControls).toEqual([]);
  expect(m.textProblems).toEqual([]);
  expect(m.behind).toEqual([]);
  expect(m.strokes).toHaveLength(1);
  expect(m.arrows).toHaveLength(1);
  expect(m.arrowless).toBe(0);
  expect(await lineProblems(graph)).toEqual([]);
  return m;
}

test.describe("at 1440×900", () => {
  test.use({ viewport: DESKTOP });

  // The smallest Skill name sizes in the page view and in full screen.
  for (const [title, tree, pageSize, fullSize] of [
    ["Python Basics", pythonBasics, 13, 15],
    ["Chess Basics", chessBasics, 14, 15],
    ["Guitar Basics", guitarBasics, 10, 12],
  ] as const) {
    test(`${title}: top to bottom, readable, with clear lines`, async ({ page }) => {
      await startAdventure(page, title);
      const graph = await openGraph(page, tree.outline.skills.length);
      const m = await expectWholeTree(page, graph, pageSize);
      const box = new Map(m.nodes.map((n) => [n.id, n.box]));
      const boss = box.get("boss-quest")!;
      for (const n of m.nodes.filter((n) => n.skill)) expect(boss.top).toBeGreaterThan(n.box.bottom);
      // Between neighbouring levels there are at least 24 px at zoom 1.
      const zoom = m.nodes[0].box.width / 280;
      const tops = [...new Set(m.nodes.map((n) => Math.round(n.box.top)))].sort((a, b) => a - b);
      // The first level's height: all of its cards are as tall as its tallest.
      const height = Math.max(
        ...m.nodes.filter((n) => Math.round(n.box.top) === tops[0]).map((n) => n.box.bottom),
      );
      expect((tops[1] - height) / zoom).toBeGreaterThanOrEqual(23);
      await expect(graph.locator(".react-flow__handle").first()).toHaveCSS("opacity", "0");

      await page.getByRole("button", { name: "Full screen" }).click();
      await expectWholeTree(page, graph, fullSize);
    });
  }

  test("a wide tree is left to right, and top to bottom in a phone-sized window", async ({
    page,
  }) => {
    const adventureId = await startAdventure(page, "Guitar Basics");
    const count = guitarBasics.outline.skills.length;
    expect(await makeWide(adventureId)).toBe(count - 1);
    await page.reload();
    const graph = await openGraph(page, count);
    const m = await expectWholeTree(page, graph, 12);
    const boss = m.nodes.find((n) => n.id === "boss-quest")!;
    const skills = m.nodes.filter((n) => n.skill);
    const root = skills.reduce((a, b) => (a.box.left < b.box.left ? a : b));
    for (const n of skills) {
      if (n !== root) expect(n.box.left).toBeGreaterThan(root.box.right);
      expect(boss.box.left).toBeGreaterThan(n.box.right);
    }

    await page.setViewportSize({ width: 600, height: 900 });
    await expect
      .poll(async () => {
        const now = await measure(graph);
        const last = now.nodes.find((n) => n.id === "boss-quest")!.box;
        return now.nodes.every((n) => n.id === "boss-quest" || last.top > n.box.bottom);
      })
      .toBe(true);
  });

  test("a page opened from inside full screen starts at its top", async ({ page }) => {
    await startAdventure(page, "Python Basics");
    await openGraph(page, pythonBasics.outline.skills.length);
    await page
      .getByRole("group", { name: "Skill Tree view" })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Full screen", exact: true }).click();
    await page
      .locator(".skill-graph-fullscreen")
      .getByRole("link", { name: /, Available,/ })
      .click();
    await expect(page).toHaveURL(/\/skills\//);
    await expect(page.locator(".skill-graph-fullscreen")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Two frames, so any late scrolling has happened.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("the legend shares the view toggle's row and the controls float on the canvas", async ({
    page,
  }) => {
    await startAdventure(page, "Python Basics");
    const graph = await openGraph(page, pythonBasics.outline.skills.length);
    const controls = (await page.locator(".graph-controls").boundingBox())!;
    expect(controls.height).toBeLessThanOrEqual(44);
    const toggle = (await page.getByRole("group", { name: "Skill Tree view" }).boundingBox())!;
    const legend = (await page.getByRole("list", { name: "Legend" }).boundingBox())!;
    expect(legend.x).toBeGreaterThan(toggle.x + toggle.width);
    expect(legend.y).toBeLessThan(toggle.y + toggle.height);
    expect(legend.y + legend.height).toBeGreaterThan(toggle.y);
    const canvas = (await graph.boundingBox())!;
    expect(canvas.y - (toggle.y + toggle.height)).toBeCloseTo(16, 0);
    expect(controls.y).toBeGreaterThanOrEqual(canvas.y);
    for (const name of ["Show whole tree", "Back to next step", "Full screen"]) {
      const label = page.getByRole("button", { name }).getByText(name);
      expect((await label.boundingBox())!.width, name).toBeGreaterThan(20);
    }
  });
});

/** Completes the first Skill directly in the browser tests' database. */
async function completeFirstSkill(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    const result = await client.execute({
      sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
            SELECT lower(hex(randomblob(16))), id, 'self_reported', ?
            FROM skill WHERE adventure_id = ? AND position = 0`,
      args: [Date.now(), adventureId],
    });
    expect(result.rowsAffected).toBe(1);
  } finally {
    client.close();
  }
}

/** The opening view's requirements. */
function nextStepProblems(m: Measured, width: number) {
  const c = m.canvas;
  const problems = [...m.textProblems, ...m.underControls.map((id) => `${id} is under a control`)];
  const available = m.nodes.filter((n) => n.available);
  if (available.length === 0) problems.push("no Available Skill");
  for (const { id, box } of available) {
    if (box.left < c.left || box.top < c.top || box.right > c.right || box.bottom > c.bottom) {
      problems.push(`${id} is not fully visible`);
    }
  }
  for (const n of m.nodes) {
    if (n.nameSize < 14) problems.push(`${n.id} name is ${n.nameSize}px`);
    if (width === 1440 && n.skill && n.box.width < 200) problems.push(`${n.id} is narrow`);
    if (n.box.top < c.top - 0.5 && n.box.bottom > c.top + 0.5) problems.push(`${n.id} is cut`);
  }
  return problems;
}

for (const viewport of [DESKTOP, { width: 1280, height: 650 }, { width: 375, height: 800 }]) {
  test.describe(`views at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("fit the canvas on opening, in full screen and after leaving it", async ({ page }) => {
      await completeFirstSkill(await startAdventure(page, "Python Basics"));
      await page.reload();
      const graph = await openGraph(page, pythonBasics.outline.skills.length);
      const overlay = page.locator(".skill-graph-fullscreen");
      const positions = async () =>
        (await measure(graph)).nodes.flatMap((n) => [n.box.left, n.box.top]);
      const expectNextStep = () =>
        expect.poll(async () => nextStepProblems(await measure(graph), viewport.width)).toEqual([]);
      /** "Back to next step" gives the view the canvas had on arriving, within 1 px. */
      const expectSameAfterBack = async () => {
        const arrived = await positions();
        await page.getByRole("button", { name: "Zoom out" }).click();
        await expect.poll(positions).not.toEqual(arrived);
        await page.getByRole("button", { name: "Back to next step" }).click();
        await expect
          .poll(async () =>
            Math.max(...(await positions()).map((v, i) => Math.abs(v - arrived[i]))),
          )
          .toBeLessThanOrEqual(1);
        expect((await measure(graph)).underControls).toEqual([]);
      };

      await expectNextStep();
      await expectSameAfterBack();

      await page
        .getByRole("group", { name: "Skill Tree view" })
        .evaluate((el) => el.scrollIntoView({ block: "start" }));
      const scrolled = await page.evaluate(() => window.scrollY);
      expect(scrolled).toBeGreaterThan(0);
      const pageView = await positions();

      const enter = page.getByRole("button", { name: "Full screen", exact: true });
      const exit = page.getByRole("button", { name: "Exit full screen" });
      await enter.click();
      await expect(overlay).toHaveCount(1);
      await expect(exit).toHaveText("Exit full screen");
      await expect(exit).not.toHaveAttribute("aria-pressed");
      await expectNextStep();
      await expectSameAfterBack();

      // Leaving restores the scroll position, the page view and the focus.
      const expectRestored = async () => {
        await expect(overlay).toHaveCount(0);
        await expect(enter).toBeFocused();
        await expect
          .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrolled))
          .toBeLessThanOrEqual(2);
      };
      await exit.click();
      await expectRestored();
      await expect
        .poll(async () => Math.max(...(await positions()).map((v, i) => Math.abs(v - pageView[i]))))
        .toBeLessThanOrEqual(2);

      // The whole-tree mode is kept too, fitted to each canvas.
      await page.getByRole("button", { name: "Show whole tree" }).click();
      await expect.poll(async () => (await measure(graph)).padding).toBeGreaterThanOrEqual(16);
      expect((await measure(graph)).underControls).toEqual([]);
      await enter.click();
      await expect.poll(async () => (await measure(graph)).padding).toBeGreaterThanOrEqual(16);
      await page.keyboard.press("Escape");
      await expectRestored();
      await expect.poll(async () => (await measure(graph)).padding).toBeGreaterThanOrEqual(16);
    });
  });
}
