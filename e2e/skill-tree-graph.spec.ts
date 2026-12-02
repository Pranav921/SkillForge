import { createClient } from "@libsql/client";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { definesGraphLibrary } from "./graph-library";
import { measureCardFit } from "./graph-measure";
import { measureLockedMessage } from "./locked-message";
import { startStarterTree } from "./start-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILLS = sampleGitBasics.outline.skills;
const PREREQUISITE_COUNT = SKILLS.reduce((n, s) => n + s.prerequisites.length, 0);
// Prerequisite order puts the root Skills first, in the tree's own order.
const FIRST = SKILLS.find((s) => s.id === "repo-basics")!;
const SECOND_ROOT = SKILLS.find((s) => s.id === "git-config")!;

async function startTree(page: Page) {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
}

/** A Skill's graph node, found by its name (an Adventure's Skill ids are generated). */
function nodeNamed(graph: Locator, name: string) {
  return graph.locator('[data-testid^="skill-node-"]', { hasText: new RegExp(`^${name}`) });
}

/** True when the whole element is inside the graph area. */
async function insideGraph(graph: Locator, el: Locator) {
  const g = await graph.boundingBox();
  const b = await el.boundingBox();
  if (!g || !b) return false;
  return (
    b.x >= g.x && b.y >= g.y && b.x + b.width <= g.x + g.width && b.y + b.height <= g.y + g.height
  );
}

test("the graph shows every Skill, the Boss Quest and every Prerequisite line", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);

  // The List view is the default.
  await expect(page.getByTestId("skill-graph")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Repository Basics" })).toBeVisible();

  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph).toBeVisible();
  await expect(graph.locator('[data-testid^="skill-node-"]')).toHaveCount(SKILLS.length);
  await expect(graph.getByTestId("boss-node")).toBeVisible();
  await expect(graph.locator('[data-testid^="rf__edge-prereq:"]')).toHaveCount(
    PREREQUISITE_COUNT,
  );
  await expect(page.getByRole("link", { name: "Repository Basics" })).toBeVisible();

  // A Locked Skill shows its remaining Prerequisites.
  await graph.getByRole("button", { name: "Staging and Committing" }).click();
  await expect(page.getByTestId("locked-prerequisites")).toContainText(
    "Staging and Committing needs first: Repository Basics",
  );

  // Back to the List view.
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByTestId("skill-graph")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Boss Quest" })).toBeVisible();
});

test.describe("at 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  // The next two tests need a tree too tall to fit in the opened view: the sample tree
  // fits at a readable zoom, Boss Quest included.
  const TALL_SKILLS = pythonBasics.outline.skills;
  const TALL_FIRST = TALL_SKILLS.find((s) => s.name === "Running Python")!;
  const TALL_DEEPEST = TALL_SKILLS.find((s) => s.name === "Files and Exceptions")!;

  async function startTallTree(page: Page) {
    await page.goto("/");
    await startStarterTree(page, "Python Basics");
  }

  test("the graph opens readable on the next step, with zoom and whole-tree controls", async ({
    page,
  }) => {
    await startTallTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    const graph = page.getByTestId("skill-graph");
    await expect(graph).toBeVisible();
    const nodes = graph.locator('[data-testid^="skill-node-"]');
    await expect(nodes).toHaveCount(TALL_SKILLS.length);
    const boss = graph.getByTestId("boss-node");
    const first = nodeNamed(graph, TALL_FIRST.name);

    // It opens on the next step and the Skills around it, not on the whole tree.
    await expect.poll(() => insideGraph(graph, first)).toBe(true);
    expect(await insideGraph(graph, nodeNamed(graph, TALL_DEEPEST.name))).toBe(false);
    expect(await insideGraph(graph, boss)).toBe(false);

    // The graph fills the screen height that is left.
    expect((await graph.boundingBox())!.height).toBeGreaterThan(600);

    // Every node is at least 200 px wide, and its name is at least 14 px tall on screen.
    for (const node of await nodes.all()) {
      expect((await node.boundingBox())!.width).toBeGreaterThanOrEqual(200);
    }
    const nameSize = await first.getByRole("link").evaluate((el) => {
      const scale = el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth;
      return parseFloat(getComputedStyle(el).fontSize) * scale;
    });
    expect(nameSize).toBeGreaterThanOrEqual(14);

    // A legend explains the three states.
    const legend = page.getByRole("list", { name: "Legend" });
    for (const state of ["Locked", "Available", "Completed"]) {
      await expect(legend).toContainText(state);
    }

    // The controls have names, take the keyboard, and change the view.
    const width = async () => (await first.boundingBox())!.width;
    const before = await width();
    const zoomIn = page.getByRole("button", { name: "Zoom in" });
    await zoomIn.focus();
    await page.keyboard.press("Enter");
    await expect.poll(width).toBeGreaterThan(before);
    const zoomed = await width();
    const zoomOut = page.getByRole("button", { name: "Zoom out" });
    await zoomOut.focus();
    await page.keyboard.press("Enter");
    await expect.poll(width).toBeLessThan(zoomed);

    const whole = page.getByRole("button", { name: "Show whole tree" });
    await whole.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => insideGraph(graph, boss)).toBe(true);
    for (const node of await nodes.all()) {
      expect(await insideGraph(graph, node)).toBe(true);
    }

    // Back to the next step at a readable size.
    await page.getByRole("button", { name: "Back to next step" }).click();
    await expect.poll(() => insideGraph(graph, boss)).toBe(false);
    await expect.poll(width).toBeGreaterThanOrEqual(200);
  });

  test("keyboard focus on a Skill pans the graph to it", async ({ page }) => {
    await startTallTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    const graph = page.getByTestId("skill-graph");
    await expect(nodeNamed(graph, TALL_FIRST.name)).toBeVisible();
    await expect.poll(() => insideGraph(graph, nodeNamed(graph, TALL_FIRST.name))).toBe(true);

    const far = nodeNamed(graph, TALL_DEEPEST.name);
    expect(await insideGraph(graph, far)).toBe(false);
    await page.keyboard.press("Tab");
    await graph.getByRole("button", { name: new RegExp(`^${TALL_DEEPEST.name}, Locked`) }).focus();
    await expect.poll(() => insideGraph(graph, far)).toBe(true);
  });
});

const SKILL_NODES = '[data-testid^="skill-node-"]';
const ALL_NODES = `${SKILL_NODES}, [data-testid="boss-node"]`;
const TRANSPARENT = "rgba(0, 0, 0, 0)";

/** The smallest on-screen size of a Skill name in the graph, in px. */
function smallestNameSize(graph: Locator) {
  return graph.locator(`${SKILL_NODES} .skill-node-name`).evaluateAll((els) =>
    Math.min(
      ...els.map((el) => {
        const scale = el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth;
        return parseFloat(getComputedStyle(el).fontSize) * scale;
      }),
    ),
  );
}

/** True when every Skill node and the Boss Quest is inside the graph and none overlap. */
async function wholeTreeShownWithoutOverlap(graph: Locator) {
  const g = await graph.boundingBox();
  if (!g) return false;
  const boxes = await graph.locator(ALL_NODES).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  const inside = boxes.every(
    (b) => b.x >= g.x && b.y >= g.y && b.x + b.w <= g.x + g.width && b.y + b.h <= g.y + g.height,
  );
  const overlap = boxes.some((a, i) =>
    boxes.some(
      (b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h,
    ),
  );
  return inside && !overlap;
}

const VIEWPORTS = [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 375, height: 800 }],
] as const;

for (const [name, viewport] of VIEWPORTS) {
  test.describe(`the open canvas on a ${name}`, () => {
    test.use({ viewport });

    test("has no border, rounded box or panel, and is as wide as the page content", async ({
      page,
    }) => {
      await startTree(page);
      await page.getByRole("button", { name: "Graph view" }).click();
      const graph = page.getByTestId("skill-graph");
      await expect(graph).toBeVisible();

      const style = await graph.evaluate((el) => {
        const of = (e: Element) => {
          const cs = getComputedStyle(e);
          return {
            borders: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
            radius: cs.borderTopLeftRadius,
            background: cs.backgroundColor,
            image: cs.backgroundImage,
          };
        };
        return {
          canvas: of(el),
          flow: of(el.querySelector(".react-flow")!),
          row: of(document.querySelector(".view-row")!),
        };
      });
      for (const part of [style.canvas, style.flow, style.row]) {
        expect(part.borders).toEqual(["0px", "0px", "0px", "0px"]);
        expect(part.radius).toBe("0px");
        expect(part.background).toBe(TRANSPARENT);
        expect(part.image).toBe("none");
      }

      // As wide as the content column (the header card above it spans that column).
      const content = (await page
        .locator("section[aria-labelledby='adventure-title']")
        .boundingBox())!;
      const box = (await graph.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(content.width - 1);
      // Between 60% and 100% of the window height, so it can be on screen at once.
      expect(box.height).toBeGreaterThanOrEqual(viewport.height * 0.6);
      expect(box.height).toBeLessThanOrEqual(viewport.height);

      // The toggle and legend row sits directly above the canvas.
      const row = (await page.locator(".view-row").boundingBox())!;
      expect(box.y - (row.y + row.height)).toBeLessThanOrEqual(24);
      expect(box.y - (row.y + row.height)).toBeGreaterThanOrEqual(0);
      // The controls float inside the canvas, at its top-right.
      const controls = (await page.locator(".graph-controls").boundingBox())!;
      expect(controls.y - box.y).toBeCloseTo(10, 0);
      expect(box.x + box.width - (controls.x + controls.width)).toBeCloseTo(10, 0);
    });
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test.describe(`the Locked Skill message on a ${name}`, () => {
    test.use({ viewport, reducedMotion: "reduce" });

    const LOCKED = pythonBasics.outline.skills.find((s) => s.id === "variables-types")!;
    const ROOT = pythonBasics.outline.skills.find((s) => s.id === "running-python")!;
    const CLEAR = { insideWindow: true, insideCanvas: true, covers: [] };

    async function placement(page: Page) {
      const { insideWindow, insideCanvas, covers } = await measureLockedMessage(page, LOCKED.name);
      return { insideWindow, insideCanvas, covers };
    }

    test("shows in view on the canvas, clear of the chosen Skill and the controls", async ({
      page,
    }) => {
      await page.goto("/");
      await startStarterTree(page, "Python Basics");
      const graph = page.getByTestId("skill-graph");
      const chosen = nodeNamed(graph, LOCKED.name);
      const button = chosen.getByRole("button");
      const message = page.getByTestId("locked-prerequisites");
      const text = `${LOCKED.name} needs first: ${ROOT.name}`;
      const toggle = page.getByRole("group", { name: "Skill Tree view" });
      const toggleToTop = () => toggle.evaluate((el) => el.scrollIntoView({ block: "start" }));
      /** Waits for the opening view, then brings the Locked Skill onto the canvas. */
      async function reachLockedSkill() {
        await expect.poll(() => insideGraph(graph, nodeNamed(graph, ROOT.name))).toBe(true);
        await button.focus();
        await expect.poll(() => insideGraph(graph, chosen)).toBe(true);
      }

      // In the page view, with the List/Graph toggle at the top of the window.
      await page.getByRole("button", { name: "Graph view" }).click();
      await reachLockedSkill();
      await toggleToTop();
      await button.click();
      await expect(message).toHaveText(text);
      await expect(message).toHaveRole("status");
      expect(Math.abs((await toggle.boundingBox())!.y)).toBeLessThanOrEqual(1);
      await expect.poll(() => placement(page)).toEqual(CLEAR);

      // Panning the chosen Skill under the message moves the message out of its way.
      const from = (await chosen.boundingBox())!;
      const to = (await message.boundingBox())!;
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
      await page.mouse.up();
      await expect.poll(async () => (await message.boundingBox())!.y).toBeLessThan(to.y);
      await expect.poll(() => placement(page)).toEqual(CLEAR);

      // Chosen in full screen.
      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Graph view" }).click();
      await page.getByRole("button", { name: "Full screen" }).click();
      await reachLockedSkill();
      await button.click();
      await expect(message).toHaveText(text);
      await expect.poll(() => placement(page)).toEqual(CLEAR);

      // Leaving the view dismisses it.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "List view" }).click();
      await expect(message).toHaveCount(0);
    });
  });
}

test.describe("exploring the graph at 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  async function openGraph(page: Page) {
    await startTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    const graph = page.getByTestId("skill-graph");
    const first = nodeNamed(graph, FIRST.name);
    await expect(first).toBeVisible();
    await expect.poll(() => insideGraph(graph, first)).toBe(true);
    return { graph, first };
  }

  test("dragging an empty part of the canvas pans the graph", async ({ page }) => {
    const { graph, first } = await openGraph(page);
    const g = (await graph.boundingBox())!;
    const before = (await first.boundingBox())!;
    // Empty space at the left edge, clear of every node.
    const x = g.x + 30;
    const y = g.y + 120;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 40, { steps: 10 });
    await page.mouse.move(x + 120, y + 80, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => {
        const after = (await first.boundingBox())!;
        return [Math.round(after.x - before.x), Math.round(after.y - before.y)];
      })
      .toEqual([120, 80]);
    // Zoom did not change.
    expect((await first.boundingBox())!.width).toBeCloseTo(before.width, 0);
  });

  test("the wheel scrolls the page, and zooms only in full screen", async ({ page }) => {
    const { graph, first } = await openGraph(page);
    const scrollY = () => page.evaluate(() => window.scrollY);
    const g = (await graph.boundingBox())!;
    await page.mouse.move(g.x + 30, Math.max(g.y, 0) + 150);
    const width = (await first.boundingBox())!.width;
    const top = await scrollY();
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollY).toBeGreaterThan(top);
    expect((await first.boundingBox())!.width).toBeCloseTo(width, 0);

    // In full screen the wheel zooms and the page stays where it is.
    await page.getByRole("button", { name: "Full screen" }).click();
    const fixed = await scrollY();
    await expect.poll(() => insideGraph(graph, first)).toBe(true);
    const fullWidth = (await first.boundingBox())!.width;
    const area = (await graph.boundingBox())!;
    await page.mouse.move(area.x + 30, area.y + 150);
    await page.mouse.wheel(0, -300);
    await expect.poll(async () => (await first.boundingBox())!.width).toBeGreaterThan(fullWidth);
    expect(await scrollY()).toBe(fixed);
  });

  test("full screen fills the window; Escape and the control exit and return focus", async ({
    page,
  }) => {
    const { graph, first } = await openGraph(page);
    const button = page.getByRole("button", { name: "Full screen" });
    const overlay = page.locator(".skill-graph-wrap");
    const htmlOverflow = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).overflow);
    const exit = page.getByRole("button", { name: "Exit full screen" });
    await expect(button).toHaveText("Full screen");
    await expect(button).not.toHaveAttribute("aria-pressed");
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(0);
    const pageHeight = (await graph.boundingBox())!.height;

    await button.focus();
    await page.keyboard.press("Enter");
    await expect(exit).toHaveText("Exit full screen");
    await expect(exit).toBeFocused();
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(1);
    expect(await overlay.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
    expect(await htmlOverflow()).toBe("hidden");
    await expect.poll(() => insideGraph(graph, first)).toBe(true);

    // Escape exits, even with focus on a Skill, and returns focus to the control.
    await first.getByRole("link").focus();
    await page.keyboard.press("Escape");
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await htmlOverflow()).not.toBe("hidden");
    expect((await graph.boundingBox())!.height).toBe(pageHeight);

    // The same control exits too.
    await button.click();
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(1);
    await exit.click();
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test.describe("the whole Python Basics tree at 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

  async function openPythonGraph(page: Page) {
    await page.goto("/");
    await startStarterTree(page, "Python Basics");
    await page.getByRole("button", { name: "Graph view" }).click();
    const graph = page.getByTestId("skill-graph");
    await expect(graph.locator(SKILL_NODES)).toHaveCount(pythonBasics.outline.skills.length);
    return graph;
  }

  test("shows every Skill and the Boss Quest, apart, with names readable", async ({ page }) => {
    const graph = await openPythonGraph(page);
    await page.getByRole("button", { name: "Show whole tree" }).click();
    await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
    expect(await graph.locator(ALL_NODES).count()).toBe(pythonBasics.outline.skills.length + 1);
    expect(await smallestNameSize(graph)).toBeGreaterThanOrEqual(10);

    // The same in full screen, where the names are larger.
    await page.getByRole("button", { name: "Full screen" }).click();
    await page.getByRole("button", { name: "Show whole tree" }).click();
    await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
    expect(await smallestNameSize(graph)).toBeGreaterThanOrEqual(12);
  });

  test("zoom and pan are static with reduced motion", async ({ page }) => {
    const graph = await openPythonGraph(page);
    const first = nodeNamed(graph, pythonBasics.outline.skills[0].name);
    const width = async () => (await first.boundingBox())!.width;
    const frames = () =>
      page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
    await expect(first).toBeVisible();
    await frames();
    const before = await width();
    await page.getByRole("button", { name: "Zoom out" }).click();
    await frames();
    const jumped = await width();
    expect(jumped).toBeLessThan(before);
    // No glide: the size is already final one frame later and stays there.
    await page.waitForTimeout(400);
    expect(await width()).toBeCloseTo(jumped, 0);
  });
});

test("the List view shows Skill cards, a progress header and a Continue action", async ({
  page,
}) => {
  await startTree(page);

  // Progress header: a completion bar, the percentage and XP earned.
  await expect(page.getByRole("progressbar", { name: "Adventure progress" })).toBeVisible();
  await expect(
    page.getByText(/^\d+% complete · \d+ of \d+ Skills · Boss Quest to go · \d+ XP earned$/),
  ).toBeVisible();

  // Continue goes to the first Available Skill in Prerequisite order.
  const next = page.getByRole("link", { name: "Continue", exact: true });
  const firstHref = await page
    .getByRole("link", { name: FIRST.name, exact: true })
    .getAttribute("href");
  expect(firstHref).toMatch(/\/skills\//);
  await expect(next).toHaveAttribute("href", firstHref!);
  // Scoped to the visible page: earlier routes stay in the DOM, hidden.
  await expect(page.getByRole("main").getByText(`Recommended next: ${FIRST.name}`)).toBeVisible();

  // Skills are grouped by state, then the Boss Quest.
  const groups = await page.getByRole("heading", { level: 2 }).allInnerTexts();
  expect(groups.map((g) => g.toLowerCase())).toEqual(["available", "locked", "boss quest"]);
  // Each section is named by its capitalised state.
  for (const name of ["Available", "Locked"]) {
    await expect(
      page.getByRole("main").getByRole("region", { name, exact: true }),
    ).toBeVisible();
  }

  const card = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
  const available = card(FIRST.name);
  await expect(available).toContainText("Available");
  await expect(available).toContainText(`Tier ${FIRST.tier}`);
  await expect(available).toContainText("XP");
  await expect(available.getByRole("link", { name: FIRST.name, exact: true })).toBeVisible();

  const locked = card("Staging and Committing");
  await expect(locked).toContainText("Locked");
  await expect(locked).toContainText(`Needs first: ${FIRST.name}`);
  await expect(locked.getByRole("link")).toHaveCount(0);

  // The Boss Quest is a distinct card: Locked, with only a link to its page,
  // which explains what it needs.
  const bossCard = page.locator("section[aria-labelledby='boss-quest']");
  await expect(bossCard).toContainText("Locked");
  await expect(bossCard.getByRole("link")).toHaveCount(1);
  await expect(bossCard.getByRole("link")).toHaveAttribute(
    "href",
    `${new URL(page.url()).pathname}/boss`,
  );

  // Pass the first Skill: its card shows Verified and Continue moves on.
  await next.click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const quest = sampleGitBasics.skills[FIRST.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: correct.text, exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit Attempt" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toBeVisible();
  await expect(card(FIRST.name)).toContainText("Completed");
  await expect(card(FIRST.name)).toContainText("Verified");
  const secondHref = await page
    .getByRole("link", { name: SECOND_ROOT.name, exact: true })
    .getAttribute("href");
  await expect(page.getByRole("link", { name: "Continue", exact: true })).toHaveAttribute(
    "href",
    secondHref!,
  );
  await expect(page.getByRole("main").getByText(`Recommended next: ${SECOND_ROOT.name}`)).toBeVisible();
});

test("the graph library is downloaded only when the Graph view is first shown", async ({
  page,
}) => {
  // Every script response body, by URL, so the graph library is found by content.
  const bodies = new Map<string, Promise<string>>();
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") {
      bodies.set(r.url(), r.text().catch(() => ""));
    }
  });
  const withGraphLibrary = async () => {
    const found: string[] = [];
    for (const [url, body] of bodies) {
      if (definesGraphLibrary(await body)) found.push(url);
    }
    return found;
  };

  await startTree(page);
  await expect(page.getByRole("link", { name: FIRST.name })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".react-flow")).toHaveCount(0);
  // The List view's scripts do not contain the graph library.
  expect(bodies.size).toBeGreaterThan(0);
  expect(await withGraphLibrary()).toEqual([]);

  await page.getByRole("button", { name: "Graph view" }).click();
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  // A script containing it loads after Graph view is clicked.
  await expect.poll(async () => (await withGraphLibrary()).length).toBeGreaterThan(0);
});

test.describe("full screen keeps focus inside the overlay at 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Tab and Shift+Tab never leave the overlay, and the page behind is inert", async ({
    page,
  }) => {
    await startTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    await expect(nodeNamed(page.getByTestId("skill-graph"), FIRST.name)).toBeVisible();
    const button = page.getByRole("button", { name: "Full screen" });
    await button.click();
    await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(1);

    const insideOverlay = () =>
      page.evaluate(() => !!document.activeElement?.closest(".skill-graph-fullscreen"));
    // The header and the view toggle sit behind the overlay, so they are inert.
    const behindIsInert = await page.evaluate(() => {
      const behind = [
        ...document.querySelectorAll("header a, header button"),
        ...document.querySelectorAll("[aria-label='Skill Tree view'] button"),
      ];
      return behind.length > 0 && behind.every((el) => !!el.closest("[inert]"));
    });
    expect(behindIsInert).toBe(true);

    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      expect(await insideOverlay(), `Tab press ${i + 1}`).toBe(true);
    }
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await insideOverlay(), `Shift+Tab press ${i + 1}`).toBe(true);
    }

    // Leaving full screen restores the page and returns focus to the control.
    await page.keyboard.press("Escape");
    await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page.locator("[inert]")).toHaveCount(0);
  });
});

test.describe("the Boss Quest name wraps, never clipped", () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const BOSS_NAME = `Boss Quest: ${pythonBasics.outline.bossQuests[0].name}`;

  /** The name shows in full: its text fits its box, and the box fits inside the node. */
  async function expectNameUnclipped(graph: Locator) {
    const name = graph.locator('[data-testid="boss-node"] .boss-node-name');
    await expect(name).toContainText(BOSS_NAME);
    const result = await name.evaluate((el) => {
      const cs = getComputedStyle(el);
      const node = el.closest('[data-testid="boss-node"]')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        fitsHeight: el.scrollHeight <= el.clientHeight + 1,
        fitsWidth: el.scrollWidth <= el.clientWidth + 1,
        clamp: cs.getPropertyValue("-webkit-line-clamp"),
        ellipsis: cs.textOverflow === "ellipsis",
        insideNode: box.bottom <= node.bottom + 0.5 && box.right <= node.right + 0.5,
      };
    });
    expect(result.fitsHeight).toBe(true);
    expect(result.fitsWidth).toBe(true);
    expect(result.ellipsis).toBe(false);
    expect(["none", ""]).toContain(result.clamp);
    expect(result.insideNode).toBe(true);
  }

  test("is fully visible in the default view, the whole tree and full screen", async ({
    page,
  }) => {
    await page.goto("/");
    await startStarterTree(page, "Python Basics");
    const graph = page.getByTestId("skill-graph");
    const openGraph = async () => {
      await page.getByRole("button", { name: "Graph view" }).click();
      await expect(graph.locator(SKILL_NODES)).toHaveCount(pythonBasics.outline.skills.length);
    };
    await openGraph();
    await expectNameUnclipped(graph);
    // The node is as tall as its content, with no stretched space, and a short name
    // takes one line (unzoomed px).
    const boss = graph.getByTestId("boss-node");
    const sizes = () =>
      boss.evaluate((el) => {
        const card = el as HTMLElement;
        const content = card.querySelector<HTMLElement>(".skill-node-content")!;
        const name = card.querySelector<HTMLElement>(".boss-node-name")!;
        const borders = card.offsetHeight - card.clientHeight;
        return {
          stretched: Math.abs(card.offsetHeight - (content.offsetHeight + borders)),
          nameLines: Math.round(name.offsetHeight / parseFloat(getComputedStyle(name).lineHeight)),
        };
      });
    const expectNaturalHeight = async () => {
      await expect.poll(async () => (await sizes()).stretched).toBeLessThanOrEqual(1);
      const fit = await measureCardFit(page);
      expect(fit.cardsWithClippedContent.filter((c) => c.card === "Boss Quest")).toEqual([]);
      expect(fit.namesCut.filter((c) => c.card === "Boss Quest")).toEqual([]);
    };
    await expectNaturalHeight();

    await page.getByRole("button", { name: "Show whole tree" }).click();
    await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
    await expectNameUnclipped(graph);

    await page.getByRole("button", { name: "Full screen" }).click();
    await page.getByRole("button", { name: "Show whole tree" }).click();
    await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
    await expectNameUnclipped(graph);

    // A short name, in this test's own Adventure, takes one line.
    const client = createClient({ url: "file:./data/e2e.db" });
    try {
      await client.execute("PRAGMA busy_timeout = 10000");
      await client.execute({
        sql: "UPDATE boss_quest SET name = ? WHERE adventure_id = ?",
        args: ["Finale", new URL(page.url()).pathname.split("/").pop()!],
      });
    } finally {
      client.close();
    }
    await page.reload();
    await openGraph();
    await expectNaturalHeight();
    expect((await sizes()).nameLines).toBe(1);
  });
});

test.describe("a long Boss Quest name stays clear of its state and play link", () => {
  test.use({ reducedMotion: "reduce" });
  // 79 characters; generated names have no length limit.
  const LONG_NAME =
    "The Python Apprentice's Grand Capstone: Build and Ship a Real Command-Line Tool";

  /** Changes the test's own Adventure directly in the browser tests' database. */
  async function writeDatabase(sql: string, args: (string | number)[]) {
    const client = createClient({ url: "file:./data/e2e.db" });
    try {
      await client.execute("PRAGMA busy_timeout = 10000");
      return (await client.execute({ sql, args })).rowsAffected;
    } finally {
      client.close();
    }
  }

  /**
   * The name, the state badge and (when Available) the play link are shown in full,
   * inside the Boss node, and none of them intersect.
   */
  async function expectBossNodeLaidOut(graph: Locator, state: "Locked" | "Available") {
    const boss = graph.getByTestId("boss-node");
    await expect(boss.locator(".boss-node-name")).toHaveText(`Boss Quest: ${LONG_NAME}`);
    await expect(boss.locator("[data-state]")).toHaveText(state);
    await expect(boss.getByRole("link", { name: "Play the Boss Quest" })).toHaveCount(
      state === "Available" ? 1 : 0,
    );

    const problems = await boss.evaluate((node) => {
      const outer = node.getBoundingClientRect();
      const parts = [...node.querySelectorAll<HTMLElement>(".boss-node-name, [data-state], a")];
      const boxes = parts.map((el) => {
        // The drawn text counts too, so lines spilling out of a squeezed box are seen.
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [el.getBoundingClientRect(), range.getBoundingClientRect()];
        return {
          part: el.textContent,
          cut: el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0,
          left: Math.min(...rects.map((r) => r.left)),
          top: Math.min(...rects.map((r) => r.top)),
          right: Math.max(...rects.map((r) => r.right)),
          bottom: Math.max(...rects.map((r) => r.bottom)),
        };
      });
      const slack = 0.5;
      const found: string[] = [];
      boxes.forEach((a, i) => {
        if (a.cut) found.push(`${a.part} is cut off`);
        if (
          a.left < outer.left - slack ||
          a.top < outer.top - slack ||
          a.right > outer.right + slack ||
          a.bottom > outer.bottom + slack
        ) {
          found.push(`${a.part} is outside the node`);
        }
        for (const b of boxes.slice(i + 1)) {
          if (
            a.left < b.right - slack &&
            b.left < a.right - slack &&
            a.top < b.bottom - slack &&
            b.top < a.bottom - slack
          ) {
            found.push(`${a.part} overlaps ${b.part}`);
          }
        }
      });
      return found;
    });
    expect(problems).toEqual([]);
  }

  for (const state of ["Locked", "Available"] as const) {
    test(`when ${state}, on a desktop and a phone`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await startStarterTree(page, "Python Basics");
      const adventureId = new URL(page.url()).pathname.split("/").pop()!;
      expect(
        await writeDatabase("UPDATE boss_quest SET name = ? WHERE adventure_id = ?", [
          LONG_NAME,
          adventureId,
        ]),
      ).toBe(1);
      if (state === "Available") {
        // Every Skill Completed unlocks the Boss Quest.
        expect(
          await writeDatabase(
            `INSERT INTO completion (id, skill_id, kind, completed_at)
             SELECT lower(hex(randomblob(16))), id, 'self_reported', ?
             FROM skill WHERE adventure_id = ?`,
            [Date.now(), adventureId],
          ),
        ).toBe(pythonBasics.outline.skills.length);
      }

      const graph = page.getByTestId("skill-graph");
      const boss = graph.getByTestId("boss-node");
      const openGraph = async () => {
        await page.reload();
        await page.getByRole("button", { name: "Graph view" }).click();
        await expect(graph.locator(SKILL_NODES)).toHaveCount(pythonBasics.outline.skills.length);
      };
      /** The default view; an Available Boss Quest is the next step, so it is on screen. */
      const checkDefaultView = async () => {
        await openGraph();
        if (state === "Available") {
          await expect.poll(() => insideGraph(graph, boss)).toBe(true);
          await boss.getByRole("link", { name: "Play the Boss Quest" }).click({ trial: true });
        }
        await expectBossNodeLaidOut(graph, state);
      };

      await checkDefaultView();

      await page.getByRole("button", { name: "Show whole tree" }).click();
      await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
      await expectBossNodeLaidOut(graph, state);

      await page.getByRole("button", { name: "Full screen" }).click();
      await page.getByRole("button", { name: "Show whole tree" }).click();
      await expect.poll(() => wholeTreeShownWithoutOverlap(graph)).toBe(true);
      await expectBossNodeLaidOut(graph, state);

      await page.setViewportSize({ width: 375, height: 800 });
      await checkDefaultView();
    });
  }
});

test.describe("compact graph controls on a phone", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("the legend and controls are short, named and tappable, and the first Skill is close", async ({
    page,
  }) => {
    await startTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    const graph = page.getByTestId("skill-graph");
    const first = nodeNamed(graph, FIRST.name);
    await expect(first).toBeVisible();
    await expect.poll(() => insideGraph(graph, first)).toBe(true);

    const legend = (await page.getByRole("list", { name: "Legend" }).boundingBox())!;
    expect(legend.height).toBeLessThanOrEqual(60);
    const controls = (await page.locator(".graph-controls").boundingBox())!;
    expect(controls.height).toBeLessThanOrEqual(44);

    // The first Skill starts close under the controls.
    const gap = async () => (await first.boundingBox())!.y - (controls.y + controls.height);
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
    await expect.poll(gap).toBeLessThanOrEqual(48);

    // Every control keeps its name and a touch target of at least 24×24 px.
    const names = ["Zoom in", "Zoom out", "Show whole tree", "Back to next step", "Full screen"];
    for (const name of names) {
      const control = page.getByRole("button", { name });
      await expect(control).toBeVisible();
      const box = (await control.boundingBox())!;
      expect(box.width, name).toBeGreaterThanOrEqual(24);
      expect(box.height, name).toBeGreaterThanOrEqual(24);
    }

    // Keyboard operable.
    const width = async () => (await first.boundingBox())!.width;
    const before = await width();
    await page.getByRole("button", { name: "Zoom in" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(width).toBeGreaterThan(before);
  });
});

/** Starts an Adventure and returns its id. */
async function startNamed(page: Page, title: string) {
  await page.goto("/");
  await startStarterTree(page, title);
  return new URL(page.url()).pathname.split("/").pop()!;
}

/** Completes every Skill and the named Boss Quest parts, directly in the database. */
async function completeAll(adventureId: string, bossParts: ("knowledge" | "capstone")[]) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(
      [
        {
          sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
                SELECT lower(hex(randomblob(16))), id, 'verified', ?
                FROM skill WHERE adventure_id = ?`,
          args: [Date.now(), adventureId],
        },
        ...bossParts.map((part) => ({
          sql: `INSERT INTO boss_part_completion (id, adventure_id, part, completed_at)
                VALUES (lower(hex(randomblob(16))), ?, ?, ?)`,
          args: [adventureId, part, Date.now()],
        })),
      ],
      "write",
    );
  } finally {
    client.close();
  }
}

/**
 * The named cards (all of them by default) that are cut at an edge of the canvas or the
 * window, and those under the graph controls.
 */
function cardProblems(graph: Locator, names?: string[]) {
  return graph.evaluate((canvas, names) => {
    const c = canvas.getBoundingClientRect();
    const k = canvas.querySelector(".graph-controls")!.getBoundingClientRect();
    const cards = [
      ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
    ]
      .map((el) => ({
        name: el.querySelector(".skill-node-name")!.textContent!.trim(),
        r: el.getBoundingClientRect(),
      }))
      .filter((card) => !names || names.includes(card.name));
    return {
      count: cards.length,
      cut: cards
        .filter(
          ({ r }) =>
            r.left < Math.max(c.left, 0) - 0.5 ||
            r.top < Math.max(c.top, 0) - 0.5 ||
            r.right > Math.min(c.right, window.innerWidth) + 0.5 ||
            r.bottom > Math.min(c.bottom, window.innerHeight) + 0.5,
        )
        .map((card) => card.name),
      cutAtTop: cards.filter(({ r }) => r.top < c.top - 0.5).map((card) => card.name),
      covered: cards
        .filter(
          ({ r }) => r.left < k.right && k.left < r.right && r.top < k.bottom && k.top < r.bottom,
        )
        .map((card) => card.name),
    };
  }, names);
}

test("a Conquered Adventure's graph opens on the whole tree, or on a phone its first level", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await completeAll(await startNamed(page, "Python Basics"), ["knowledge", "capstone"]);
  const url = page.url();
  const graph = page.getByTestId("skill-graph");
  const open = async () => {
    await page.goto(url);
    await page.getByRole("button", { name: "Graph view" }).click();
    await expect(graph).toBeVisible();
    await expect(graph).not.toHaveClass(/skill-graph-pending/);
  };

  // In the List and Graph views the Boss Quest card reads as Conquered.
  const expectConqueredBoss = async (boss: ReturnType<typeof page.locator>) => {
    await expect(boss.locator("[data-state]")).toHaveText("Conquered");
    await expect(boss.getByText("Available")).toHaveCount(0);
    await expect(boss.getByRole("link", { name: "Play the Boss Quest" })).toHaveCount(0);
    await expect(boss.getByRole("link", { name: "View the Boss Quest" })).toHaveAttribute(
      "href",
      /\/boss$/,
    );
  };
  await page.goto(url);
  await expectConqueredBoss(page.getByRole("region", { name: "Boss Quest" }));

  await open();
  await expectConqueredBoss(graph.getByTestId("boss-node"));
  await expect
    .poll(() => cardProblems(graph))
    .toMatchObject({ count: pythonBasics.outline.skills.length + 1, cut: [], covered: [] });
  await expect(page.getByRole("button", { name: "Show whole tree" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to next step" })).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  await open();
  await expect
    .poll(() => cardProblems(graph))
    .toMatchObject({ cutAtTop: [], covered: [] });
  expect((await cardProblems(graph, ["Running Python"])).cut).toEqual([]);
  expect(await smallestNameSize(graph)).toBeGreaterThanOrEqual(14);
});

test("keyboard selection keeps a Skill and its Prerequisites in view", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await startNamed(page, "Guitar Basics");
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph).not.toHaveClass(/skill-graph-pending/);
  const { skills } = guitarBasics.outline;
  const chosen = skills.find((s) => s.name === "Strumming Patterns")!;
  const names = [chosen.id, ...chosen.prerequisites].map(
    (id) => skills.find((s) => s.id === id)!.name,
  );

  await page.keyboard.press("Tab");
  await graph.getByRole("button", { name: /^Strumming Patterns, Locked/ }).focus();
  const shown = { count: names.length, cut: [], covered: [] };
  await expect.poll(() => cardProblems(graph, names)).toMatchObject(shown);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("locked-prerequisites")).toBeVisible();
  await expect.poll(() => cardProblems(graph, names)).toMatchObject(shown);
  expect(await smallestNameSize(graph)).toBeGreaterThanOrEqual(14);
});

test("Prerequisite lines are named with Skill names", async ({ page }) => {
  await startNamed(page, "Python Basics");
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(
    graph.getByRole("img", { name: "Running Python to Variables and Basic Types", exact: true }),
  ).toBeAttached();
  // Every element's accessible name, none with a generated id.
  const labels = await graph
    .locator("[aria-label]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!));
  expect(labels.filter((l) => /Edge from|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(l))).toEqual([]);
});

test("the Skill Tree page links back, and shows an Available Boss Quest first", async ({
  page,
}) => {
  const id = await startNamed(page, "Python Basics");
  const main = page.getByRole("main");
  await expect(main.getByText("Starting Difficulty: Beginner")).toBeVisible();

  await completeAll(id, []);
  await page.reload();
  await expect(main.getByRole("heading", { level: 2 }).first()).toHaveText("Boss Quest");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText([/boss quest/i, /completed/i]);

  await main.getByRole("link", { name: "Your Adventures", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});
