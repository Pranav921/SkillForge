import type { Locator } from "@playwright/test";
import { raiseTotalXp } from "./complete-skills";
import { createClient } from "./db";
import { expect, test } from "./fixtures";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { start, startPython } from "./map-setup";
import {
  problemsAfterNext,
  openMap,
  measureSelected,
  prerequisiteNames,
  problemsFitted,
  settledMap,
  type Rect,
} from "./map-measure";

// The Skill Tree map as a workspace: top bar, clicks, keyboard, controls and shortcuts
// (ticket 04). Rewrites of the Graph view's tests: see the redesign's test-change log for ticket 04.

test.use({ viewport: { width: 1440, height: 900 } });

test("the page does not scroll; a 52 px top bar sits over a canvas that fills the rest", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const view = await settledMap(page);
  expect(view.scrollHeight).toBeLessThanOrEqual(view.window.height);
  const bar = (await page.locator(".tree-bar").boundingBox())!;
  expect(bar.height).toBe(52);
  expect(Math.abs(view.canvas.top - (bar.y + bar.height))).toBeLessThanOrEqual(1);
  // The canvas ends at the 44 px toolbar, which ends at the window's bottom.
  expect(Math.abs(view.toolbar.bottom - view.window.height)).toBeLessThanOrEqual(1);
  expect(view.toolbar.height).toBe(44);
  expect(Math.abs(view.canvas.bottom - view.toolbar.top)).toBeLessThanOrEqual(1);

  const heading = page.getByRole("heading", { level: 1, name: /^Python Basics/ });
  // One line, cut with an ellipsis; the full name is the tooltip.
  await expect(heading).toHaveAttribute("title", /^Python Basics/);
  await expect(heading).toHaveCSS("white-space", "nowrap");
  await expect(page.locator(".tree-bar-count")).toHaveText(/^3\/\d+ Skills$/);
  await expect(page.getByText("Boss Quest: Locked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Map", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Full screen" })).toHaveCount(0);

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByTestId("skill-graph")).toHaveCount(0);
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.getByTestId("skill-graph")).toBeVisible();
});

test("a click selects a Skill without navigating; a Locked Skill's Needs lists its Prerequisites", async ({
  page,
}) => {
  const { url, id } = await startPython(page);
  await openMap(page, url);
  const locked = page.locator('[data-testid^="skill-node-"]', { hasText: "Locked" }).first();
  const lockedName = (await locked.locator(".skill-node-name").innerText()).trim();
  await locked.getByRole("button").click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByRole("heading", { level: 2, name: lockedName })).toBeVisible();
  await expect(page).toHaveURL(/\?skill=/);
  expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
  const needs = inspector.getByRole("region", { name: "Needs" });
  expect(await needs.getByRole("button").count()).toBeGreaterThan(0);
  await expect(needs.getByRole("button").first()).toContainText(/Locked|Available|Completed/);
  // A Locked Skill has no action.
  await expect(inspector.getByRole("link")).toHaveCount(0);

  await page.locator(".skill-node-recommended").getByRole("button").click();
  await expect(inspector.getByRole("link", { name: "Start Lesson" })).toBeVisible();
  await inspector.getByRole("link", { name: "Start Lesson" }).click();
  await expect(page).toHaveURL(new RegExp(`/adventures/${id}/skills/`));
});

test("a selected node stays clear of the inspector, beside the canvas and over its edge", async ({
  page,
}) => {
  const { url } = await startPython(page);
  for (const width of [1440, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    await openMap(page, url);
    const locked = page.locator('[data-testid^="skill-node-"]', { hasText: "Locked" }).last();
    const testId = (await locked.getAttribute("data-testid"))!;
    await locked.getByRole("button").click();
    await expect(page.getByTestId("inspector")).toBeVisible();
    await settledMap(page);
    const measured = await measureSelected(page, testId);
    expect(measured.insideCanvas, `${width}: inside the canvas`).toBe(true);
    expect(measured.underInspector, `${width}: clear of the inspector`).toBe(false);
  }
});

test("Tab reaches every node, the Boss Quest last; Enter selects a Skill", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const count = await page.locator('[data-testid^="skill-node-"]').count();
  await page.locator('[data-testid^="skill-node-"] button').first().focus();
  const seen: string[] = [];
  const focusedId = () =>
    page.evaluate(
      () => document.activeElement?.closest("[data-testid]")?.getAttribute("data-testid") ?? "",
    );
  for (let i = 0; i < count; i++) {
    seen.push(await focusedId());
    await page.keyboard.press("Tab");
  }
  expect(new Set(seen).size).toBe(count);
  expect(await focusedId()).toBe("boss-node");

  // A focused node is in view and not under a control.
  const view = await settledMap(page);
  const focused = view.nodes.find((n) => n.testId === "boss-node")!;
  expect(problemsFitted({ ...view, nodes: [focused] })).toEqual({ outside: [], underControls: [] });

  await page.locator(".skill-node-recommended button").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inspector")).toBeVisible();
  await expect(page).toHaveURL(/\?skill=/);
  expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
});

test("keyboard focus on a deep Skill pans to it with its Prerequisites, ring clear of the controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { url } = await start(page, "Guitar Basics");
  await openMap(page, url);
  const name = "Strumming Patterns";
  await page.locator('[data-testid^="skill-node-"] button').first().focus();
  const focusedName = () =>
    page.evaluate(
      () => document.activeElement?.closest("[data-testid]")?.querySelector(".skill-node-name")?.textContent ?? "",
    );
  for (let i = 0; i < 40 && (await focusedName()).trim() !== name; i++) {
    await page.keyboard.press("Tab");
  }
  expect((await focusedName()).trim()).toBe(name);
  const prerequisites = await prerequisiteNames(page, name);
  expect(prerequisites.length).toBeGreaterThan(0);
  let view = await settledMap(page);
  view = await settledMap(page);
  const overlaps = (a: Rect, b: Rect) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const shown = view.nodes.filter((n) => [name, ...prerequisites].includes(n.name));
  expect(shown).toHaveLength(prerequisites.length + 1);
  expect(problemsFitted({ ...view, nodes: shown }).outside).toEqual([]);
  // The focus ring is the node's box grown by 5 px (offset 3 px plus a 2 px outline).
  const focused = view.nodes.find((n) => n.name === name)!;
  const ring: Rect = {
    left: focused.left - 5,
    top: focused.top - 5,
    right: focused.right + 5,
    bottom: focused.bottom + 5,
    width: focused.width + 10,
    height: focused.height + 10,
  };
  expect(view.covers.length).toBeGreaterThan(0);
  expect(view.covers.filter((c) => overlaps(ring, c))).toEqual([]);
});

test("dragging from a node pans and does not open it", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const node = page.locator(".skill-node-recommended");
  const before = (await node.boundingBox())!;
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 20, { steps: 6 });
  await page.mouse.up();
  await expect(page).toHaveURL(url);
  const after = (await node.boundingBox())!;
  expect(Math.abs(after.x - before.x - 60)).toBeLessThanOrEqual(2);
});

test("the controls are a 32 px group named Map controls, with no shadow", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const group = page.getByRole("group", { name: "Map controls" });
  await expect(group).toBeVisible();
  await expect(group).toHaveCSS("box-shadow", "none");
  for (const name of ["Zoom out", "Zoom in", "Keyboard shortcuts"]) {
    const box = (await group.getByRole("button", { name }).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(32);
    expect(box.height).toBeGreaterThanOrEqual(32);
  }
  await expect(group.getByRole("button", { name: "Fit" })).toBeVisible();
  await expect(group.getByRole("button", { name: "Next" })).toBeVisible();
});

test("zoom stays within its limits and the percentage resets to 100%", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const group = page.getByRole("group", { name: "Map controls" });
  for (let i = 0; i < 20; i++) await group.getByRole("button", { name: "Zoom in" }).click();
  expect((await settledMap(page)).zoom).toBeLessThanOrEqual(2.001);
  for (let i = 0; i < 40; i++) await group.getByRole("button", { name: "Zoom out" }).click();
  expect((await settledMap(page)).zoom).toBeGreaterThanOrEqual(0.0999);
  await group.getByRole("button", { name: /%$/ }).click();
  expect((await settledMap(page)).zoom).toBeCloseTo(1, 2);
});

test("f fits, n goes to the next Skill, + and - zoom", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  await page.keyboard.press("+");
  const zoomedIn = await settledMap(page);
  await page.keyboard.press("-");
  const back = await settledMap(page);
  expect(zoomedIn.zoom).toBeGreaterThan(back.zoom);

  await page.keyboard.press("f");
  expect(problemsFitted(await settledMap(page))).toEqual({ outside: [], underControls: [] });

  await page.keyboard.press("n");
  const next = await settledMap(page);
  expect(problemsAfterNext(next)).toEqual([]);
});

test("? lists every shortcut above the controls, and Esc closes it", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toBeVisible();
  for (const key of ["f", "n", "+", "-", "?", "Esc"]) {
    await expect(help.locator("kbd").filter({ hasText: key }).first()).toBeVisible();
  }
  const helpBox = (await help.boundingBox())!;
  const controls = (await page.getByRole("group", { name: "Map controls" }).boundingBox())!;
  expect(helpBox.y + helpBox.height).toBeLessThanOrEqual(controls.y);
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Keyboard shortcuts" })).toBeFocused();
});

test("the key lists three states and covers no node on opening", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const key = page.getByRole("list", { name: "Key" });
  await expect(key.getByRole("listitem")).toHaveText(["Available", "Locked", "Completed"]);
  expect(problemsFitted(await settledMap(page)).underControls).toEqual([]);
});

test("Prerequisite lines are named with Skill names", async ({ page }) => {
  const { url } = await start(page, "Python Basics");
  await openMap(page, url);
  const graph = page.getByTestId("skill-graph");
  await expect(
    graph.getByRole("img", { name: "Running Python to Variables and Basic Types", exact: true }),
  ).toBeAttached();
  // Every element's accessible name, none with a generated id.
  const labels = await graph
    .locator("[aria-label]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!));
  expect(labels.length).toBeGreaterThan(0);
  expect(labels.filter((l) => /Edge from|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(l))).toEqual([]);
});

test("a Locked Boss Quest node has a dashed border", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const boss = page.locator(".boss-node-locked");
  await expect(boss).toHaveCount(1);
  await expect(boss).toHaveCSS("border-top-style", "dashed");
});

test("a Conquered Adventure's map opens on the whole tree", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { url, id } = await start(page, "Python Basics");
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(
      [
        {
          sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
                SELECT lower(hex(randomblob(16))), id, 'verified', ?
                FROM skill WHERE adventure_id = ?`,
          args: [Date.now(), id],
        },
        ...(["knowledge", "capstone"] as const).map((part) => ({
          sql: `INSERT INTO boss_part_completion (id, adventure_id, part, completed_at)
                VALUES (lower(hex(randomblob(16))), ?, ?, ?)`,
          args: [id, part, Date.now()],
        })),
      ],
      "write",
    );
  } finally {
    client.close();
  }
  await openMap(page, url);
  const view = await settledMap(page);
  expect(view.nodes).toHaveLength(pythonBasics.outline.skills.length + 1);
  expect(problemsFitted(view)).toEqual({ outside: [], underControls: [] });
  expect(view.nodes.find((n) => n.testId === "boss-node")!.text).toContain("Conquered");
  expect(view.nodes.filter((n) => n.recommended)).toEqual([]);
});

test.describe("the phone page with a six-digit total XP", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("the Menu holds the figures and nothing scrolls sideways", async ({ page }) => {
    test.setTimeout(90_000);
    // The XP comes from a filler Adventure, so the map under test keeps its own Skills.
    const filler = await start(page, "Sample: Git Basics");
    const remove = await raiseTotalXp(filler.id, 500);
    try {
      const { url } = await start(page, "Python Basics");
      await openMap(page, url);
      const sideways = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      expect(await sideways()).toBeLessThanOrEqual(0);
      const box = async (l: Locator) => (await l.boundingBox())!;
      // The phone's shell top bar (the Menu row) stays one row, no taller than 56 px.
      const expectBarsOneRow = async () => {
        // The bar streams in after the page: wait for it, not the skeleton.
        await expect(page.locator(".shell-skeleton")).toHaveCount(0);
        expect((await box(page.locator(".shell-topbar:not(.shell-skeleton)"))).height).toBeLessThanOrEqual(56);
        const ring = await box(page.getByTestId("topbar-level"));
        expect(ring.x + ring.width).toBeLessThanOrEqual(375);
      };
      await expectBarsOneRow();
      await page.getByRole("button", { name: "Menu" }).click();
      const menu = page.getByRole("dialog", { name: "Menu" });
      await expect(menu).toBeVisible();
      const total = Number.parseInt(
        ((await page.getByTestId("header-xp").textContent()) ?? "").replace(/\D/g, ""),
        10,
      );
      expect(total).toBeGreaterThanOrEqual(100_000);
      expect(await sideways()).toBeLessThanOrEqual(0);
      const overflow = await menu.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      // The figures are not cut: each is on one line inside the Menu.
      const edge = await box(menu);
      for (const id of ["header-level", "header-xp", "header-xp-progress"]) {
        const part = await box(page.getByTestId(id));
        expect(part.height, id).toBeLessThanOrEqual(26);
        expect(part.x + part.width, id).toBeLessThanOrEqual(edge.x + edge.width);
      }
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);

      // Wider figures than this database holds.
      await page.getByTestId("header-xp-progress").evaluate((el) => {
        el.textContent = "99950 / 100000 XP";
      });
      await page.getByTestId("header-xp").evaluate((el) => {
        el.textContent = "999950 XP";
      });
      await expectBarsOneRow();
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(menu).toBeVisible();
      const wide = await box(menu);
      for (const id of ["header-level", "header-xp", "header-xp-progress"]) {
        const part = await box(page.getByTestId(id));
        expect(part.height, id).toBeLessThanOrEqual(26);
        expect(part.x + part.width, id).toBeLessThanOrEqual(wide.x + wide.width);
      }
    } finally {
      await remove();
    }
  });
});
