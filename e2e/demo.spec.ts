import { expect, test } from "./fixtures";
import { problemsFitted, problemsToolbar, settledMap } from "./map-measure";

// The read-only example Adventure, signed out.
test.use({ storageState: { cookies: [], origins: [] } });

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test(`the demo's whole map and toolbar fit the ${viewport.width}×${viewport.height} window`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/demo");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const graph = page.getByTestId("skill-graph");
    await expect(graph.locator('[data-testid^="skill-node-"]').first()).toBeVisible();
    await expect(graph).not.toHaveClass(/skill-graph-pending/);
    await page.mouse.move(1, 1);
    const view = await settledMap(page);
    // The toolbar and the whole canvas lie inside the window on first load.
    expect(view.canvas.top).toBeGreaterThanOrEqual(0);
    expect(view.canvas.bottom).toBeLessThanOrEqual(view.window.height + 0.5);
    expect(view.toolbar.bottom).toBeLessThanOrEqual(view.window.height + 0.5);
    expect(view.toolbar.top).toBeGreaterThanOrEqual(view.canvas.bottom - 0.5);
    await expect(page.getByRole("group", { name: "Map controls" })).toBeInViewport({ ratio: 1 });
    // The opening view is inside the visible canvas, under nothing: the whole tree, or
    // (when the tree is too big for readable titles) the next step with its neighbours.
    expect(problemsToolbar(view).under).toEqual([]);
    const { outside } = problemsFitted(view);
    const whole = view.nodes.filter((n) => !outside.includes(n.name));
    expect(whole.length).toBeGreaterThanOrEqual(3);
    for (const n of whole) expect(n.namePx, n.name).toBeGreaterThanOrEqual(11.99);
    for (const n of view.nodes.filter((n) => n.recommended)) expect(outside).not.toContain(n.name);
    // A tree that does not fit opens at the readable floor (12 px titles), never above it.
    // At 1440×900 the whole Python Basics tree opens fitted, Boss Quest included.
    if (viewport.width === 1440) {
      expect(outside).toEqual([]);
      // Every Skill and the Boss Quest are in the map, the Boss Quest fully inside the canvas.
      const boss = view.nodes.find((n) => n.testId === "boss-node")!;
      expect(boss).toBeDefined();
      expect(boss.left).toBeGreaterThanOrEqual(view.canvas.left - 0.5);
      expect(boss.right).toBeLessThanOrEqual(view.canvas.right + 0.5);
      expect(boss.top).toBeGreaterThanOrEqual(view.canvas.top - 0.5);
      expect(boss.bottom).toBeLessThanOrEqual(view.canvas.bottom + 0.5);
      for (const n of view.nodes) expect(n.namePx, n.name).toBeGreaterThanOrEqual(11.99);
      // The List has one row per Skill and one for the Boss Quest: the map has as many nodes.
      await page.getByRole("button", { name: "List", exact: true }).click();
      const rows = await page.locator('[data-testid^="list-row-"]').count();
      expect(rows).toBeGreaterThan(1);
      expect(view.nodes).toHaveLength(rows);
    }
    if (outside.length > 0) expect(Math.abs(view.zoom - 12 / 14)).toBeLessThan(0.01);
  });
}

// The read-only notice shares the header's and the bar's edges and sits right under the bar.
for (const width of [1440, 375]) {
  for (const path of ["/demo", "/demo/skills/loops"]) {
    test(`the demo notice lines up with the header and the bar at ${width} on ${path}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const notice = page.getByRole("complementary", { name: "About this example" });
      await expect(notice).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign in to play" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const box = (el: Element) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            innerLeft: r.left + parseFloat(s.paddingLeft),
            innerRight: r.right - parseFloat(s.paddingRight),
          };
        };
        const notice = document.querySelector(".demo-notice")!;
        const bar = document.querySelector(".skill-bar, .tree-bar")!;
        return {
          header: box(document.querySelector(".public-header .page-width")!),
          bar: box(bar),
          notice: box(notice),
          text: box(notice.querySelector("p")!),
          button: box(notice.querySelector(".btn")!),
          scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
      near(m.notice.left, m.bar.left);
      near(m.notice.right, m.bar.right);
      near(m.notice.left, m.header.left);
      near(m.notice.right, m.header.right);
      // The text and the button sit on the header's inner edges.
      near(m.text.left, m.header.innerLeft);
      near(m.button.right, m.header.innerRight);
      // Directly under the bar: no strip between them.
      near(m.notice.top, m.bar.bottom);
      expect(m.scrollX).toBeLessThanOrEqual(0);
    });
  }
}

test("the header marks Demo as the current page on the example's pages", async ({ page }) => {
  for (const path of ["/demo", "/demo/skills/loops"]) {
    await page.goto(path);
    const header = page.locator("header.public-header:not(.shell-skeleton)");
    await expect(header.getByRole("link", { name: "Demo", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(header.getByRole("link", { name: "Sign in", exact: true })).not.toHaveAttribute(
      "aria-current",
      /.+/,
    );
  }
});

test("/demo has one primary action, whether or not a Skill is selected", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  const primaries = page.locator("main .btn-primary:visible");
  await expect(page.getByRole("link", { name: "Sign in to play" })).toHaveClass(/btn-primary/);
  await expect(primaries).toHaveCount(1);
  await page.getByTestId("skill-graph").getByRole("button", { name: /^Variables and Basic Types Locked/ }).click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to play" })).toHaveClass(/btn-secondary/);
  await expect(primaries).toHaveCount(1);
  await expect(inspector.locator(".btn-primary")).toHaveCount(1);
});

test("the example Skill Tree and its Skills can be read, not played", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && !r.url().includes("/__nextjs")) writes.push(r.url());
  });
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1, name: "Python Basics" })).toBeVisible();
  await expect(
    page.getByText("Example Skill Tree, read-only. Sign in to build your own."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to play" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
  // The Map is the default view; a Locked Skill opens too, to be read.
  const graph = page.getByTestId("skill-graph");
  await expect(graph).toBeVisible();
  await graph.getByRole("button", { name: /^Variables and Basic Types Locked/ }).click();
  // Selecting shows the inspector; its one action reads the Lesson.
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByRole("heading", { name: "Variables and Basic Types" })).toBeVisible();
  await expect(page).toHaveURL(/\/demo\?skill=variables-types/);
  await inspector.getByRole("link", { name: "Read the Lesson" }).click();
  await page.waitForURL("/demo/skills/variables-types");
  await page.goBack();
  await expect(graph).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Up next/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Locked/ })).toBeVisible();
  await page.locator(".list-row", { hasText: "Running Python" }).click();
  await expect(page.getByTestId("inspector").getByRole("link")).toHaveText("Read the Lesson");
  await page.getByTestId("inspector").getByRole("link", { name: "Read the Lesson" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Running Python" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const main = page.getByRole("main").filter({ visible: true });
  await expect(main.locator(".question-card")).toHaveCount(5);
  await expect(main.locator("form, input, textarea")).toHaveCount(0);
  await expect(main.getByRole("button", { name: /submit|mark as done/i })).toHaveCount(0);

  // A Skill whose quiz has code shows it as code, never as raw backticks.
  await page.goto("/demo/skills/strings");
  const quiz = page.locator(".question-list");
  await expect(quiz.locator("code").first()).toBeVisible();
  expect(await quiz.innerText()).not.toContain("`");

  await page.goto("/demo/skills/loops");
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
  await expect(page.getByTestId("quest-task")).toBeVisible();
  await expect(page.getByRole("main").locator("form, input, textarea")).toHaveCount(0);
  expect(writes).toEqual([]);
});
