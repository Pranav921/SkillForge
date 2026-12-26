import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { problemsFitted, settledMap } from "./map-measure";

// The public landing page and the privacy notice, signed out.
test.use({ storageState: { cookies: [], origins: [] } });

/** Raw touches, so the browser itself decides whether the page scrolls. */
async function swipeUp(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = (await target.boundingBox())!;
  const before = await page.evaluate(() => window.scrollY);
  const session = await page.context().newCDPSession(page);
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: number) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at === undefined ? [] : [{ x, y: at }],
    });
  await touch("touchStart", y);
  for (let moved = 20; moved <= 200; moved += 20) await touch("touchMove", y - moved);
  await touch("touchEnd");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
}

test("the landing page explains SkillForge and offers both ways in", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const main = page.getByRole("main");

  const signIn = main.getByRole("link", { name: "Sign in to start" });
  const explore = main.getByRole("link", { name: "Explore the demo" });
  await expect(signIn).toHaveAttribute("href", "/sign-in");
  await expect(explore).toHaveAttribute("href", "/demo");
  // The first screen: headline, both calls to action and the top of the example tree.
  await expect(
    page.getByRole("heading", { level: 1, name: /Goal into a Skill\sTree of Lessons and Quests/ }),
  ).toBeInViewport();
  await expect(signIn).toBeInViewport({ ratio: 1 });
  await expect(explore).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("skill-node-running-python")).toBeInViewport();

  for (const name of [
    /^Example Skill Tree/,
    "How it works",
    "Reading a Skill",
    "Why it isn't a chatbot",
    "AI content has limits",
  ]) {
    await expect(main.getByRole("heading", { name })).toBeVisible();
  }
  await expect(main.getByRole("link", { name: "Source code on GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/Pranav921/SkillForge",
  );
  // Live components, not screenshots; and no "?" buttons.
  await expect(main.locator("img")).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^What is/ })).toHaveCount(0);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
]) {
  test(`the live tree opens whole and readable at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const graph = page.getByTestId("skill-graph");
    await expect(graph.locator('[data-testid^="skill-node-"]').first()).toBeVisible();
    await expect(graph).not.toHaveClass(/skill-graph-pending/);
    await page.mouse.move(1, 1);
    const view = await settledMap(page);
    expect(problemsFitted(view).outside).toEqual([]);
    for (const n of view.nodes) expect(n.namePx, n.name).toBeGreaterThanOrEqual(11.99);
    const boss = view.nodes.find((n) => n.testId === "boss-node")!;
    expect(boss).toBeDefined();
    expect(boss.left).toBeGreaterThanOrEqual(view.canvas.left - 0.5);
    expect(boss.right).toBeLessThanOrEqual(view.canvas.right + 0.5);
    expect(boss.top).toBeGreaterThanOrEqual(view.canvas.top - 0.5);
    expect(boss.bottom).toBeLessThanOrEqual(view.canvas.bottom + 0.5);
    // The band starts inside the first window; the rest is reached by scrolling the page.
    const band = (await graph.boundingBox())!;
    expect(band.y).toBeLessThan(viewport.height);
  });
}

test("the live map is the only match for a Skill node's test id", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const graph = page.getByTestId("skill-graph");
  await expect(graph.getByTestId("skill-node-running-python")).toBeVisible();
  // The decorative copy in "Reading a Skill" has loaded too, and carries no map test id.
  await expect(page.getByTestId("reading-skill-node")).toBeAttached();
  await expect(page.getByTestId("skill-node-running-python")).toHaveCount(1);
});

test("the landing's pieces line up on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const main = page.getByRole("main");
  const box = async (l: Locator) => (await l.boundingBox())!;
  const near = (a: number, b: number, what: string) =>
    expect(Math.abs(a - b), what).toBeLessThanOrEqual(1);

  // One sentence of support under the headline.
  const lede = main.locator(".landing-lede");
  await expect(lede).toBeVisible();
  expect(((await lede.innerText()).match(/[.!?](\s|$)/g) ?? []).length).toBe(1);

  // The hint sits under the tree's heading, left-aligned with it.
  const heading = main.getByRole("heading", { name: /^Example Skill Tree/ });
  const hint = main.getByText("Read-only. Select a Skill to look inside.");
  await expect(hint).toBeVisible();
  near((await box(hint)).x, (await box(heading)).x, "hint left");
  expect((await box(hint)).y).toBeGreaterThanOrEqual((await box(heading)).y + (await box(heading)).height - 1);

  // Reading a Skill: the parts on the left, their labels beside them, nothing stacked under.
  const read = main.locator(".landing-read");
  await read.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("reading-skill-node")).toBeVisible();
  const node = await box(read.locator(".landing-read-node"));
  const inspector = await box(read.getByTestId("inspector-preview"));
  const labels = read.locator(".landing-read-labels");
  const first = await box(labels.nth(0));
  const second = await box(labels.nth(1));
  expect(first.x).toBeGreaterThan(node.x + node.width);
  expect(second.x).toBeGreaterThan(inspector.x + inspector.width);
  expect(first.y).toBeLessThan(node.y + node.height);
  expect(second.y).toBeLessThan(inspector.y + inspector.height);
  await expect(labels.nth(0)).toContainText("Tier");
  await expect(labels.nth(1)).toContainText("Needs:");
  await expect(labels.nth(1)).toContainText("Read the Lesson");
  // The figure fills the section's width: the labels reach the content's right half.
  const content = await box(main.locator(".landing"));
  expect(first.x + first.width).toBeGreaterThan(content.x + content.width * 0.9);

  // The two closing sections sit side by side, each at most 68ch; the footer link starts
  // at the content's left edge.
  const chatbot = await box(main.getByRole("region", { name: "Why it isn't a chatbot" }));
  const limits = await box(main.getByRole("region", { name: "AI content has limits" }));
  expect(limits.x).toBeGreaterThan(chatbot.x + chatbot.width - 1);
  near(chatbot.y, limits.y, "closing sections share a row");
  const ch = await page.evaluate(() => {
    const s = document.createElement("span");
    s.style.cssText = "position:absolute;width:68ch;visibility:hidden";
    document.querySelector(".landing")!.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return w;
  });
  expect(chatbot.width).toBeLessThanOrEqual(ch + 1);
  expect(limits.width).toBeLessThanOrEqual(ch + 1);
  const footer = await box(page.getByRole("contentinfo").getByRole("link", { name: "Privacy notice" }));
  near(footer.x, content.x, "footer link left");
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
]) {
  test(`Reading a Skill's inspector labels sit beside their parts at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const read = page.getByRole("main").locator(".landing-read");
    await read.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("reading-skill-node")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const parts = { action: ".inspector-action", needs: "#inspector-preview-needs", unlocks: "#inspector-preview-unlocks" };
    await expect
      .poll(async () =>
        read.evaluate((el, sel) => {
          const lis = [...el.querySelectorAll<HTMLElement>(".landing-read-inspector-labels li[data-part]")];
          const insp = el.querySelector(".inspector")!.getBoundingClientRect();
          let prevBottom = -Infinity;
          const out: string[] = [];
          for (const li of lis) {
            const r = li.getBoundingClientRect();
            const p = el.querySelector(sel[li.dataset.part as keyof typeof sel])!.getBoundingClientRect();
            out.push(`${li.dataset.part}:${Math.round(r.top - p.top)}`);
            if (r.top < prevBottom + 4) out.push("overlap");
            if (r.top < p.top - 8) out.push("above");
            if (r.bottom > insp.bottom + 8) out.push("below");
            prevBottom = r.bottom;
          }
          return { order: lis.map((l) => l.dataset.part), out };
        }, parts),
      )
      .toMatchObject({ order: ["action", "needs", "unlocks"] });
    const result = await read.evaluate((el, sel) => {
      const lis = [...el.querySelectorAll<HTMLElement>(".landing-read-inspector-labels li[data-part]")];
      const flags: string[] = [];
      let prevBottom = -Infinity;
      const offsets: number[] = [];
      for (const li of lis) {
        const r = li.getBoundingClientRect();
        const p = el.querySelector(sel[li.dataset.part as keyof typeof sel])!.getBoundingClientRect();
        offsets.push(r.top - p.top);
        if (r.top < prevBottom + 4) flags.push("overlap");
        if (r.top < p.top - 8) flags.push("above");
        prevBottom = r.bottom;
      }
      return { flags, offsets };
    }, parts);
    expect(result.flags).toEqual([]);
    if (viewport.width === 1440) {
      for (const o of result.offsets) expect(Math.abs(o)).toBeLessThanOrEqual(8);
    }
    const labels = read.locator(".landing-read-inspector-labels");
    await expect(labels.locator("li").nth(2)).toContainText("Unlocks: Working with Strings and Making Decisions.");
    // The node's labels stay centred on the node.
    const nodeBox = (await read.locator(".landing-read-node").boundingBox())!;
    const nodeLabels = (await read.locator(".landing-read-labels").first().boundingBox())!;
    expect(
      Math.abs(nodeLabels.y + nodeLabels.height / 2 - (nodeBox.y + nodeBox.height / 2)),
    ).toBeLessThanOrEqual(8);
    // Never far below the inspector.
    const insp = (await read.getByTestId("inspector-preview").boundingBox())!;
    const last = (await labels.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(insp.y + insp.height + 8);
  });
}

test("the footer link shares the public header's brand edge on every public page", async ({
  page,
}) => {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/", "/demo", "/demo/skills/loops", "/privacy", "/sign-in", "/no-such-page"]) {
      await page.goto(url);
      const brand = page.locator(".public-header .public-brand");
      const link = page.getByRole("contentinfo").getByRole("link", { name: "Privacy notice" });
      await expect(link).toBeVisible();
      await expect(brand).toBeVisible();
      const b = (await brand.boundingBox())!;
      const l = (await link.boundingBox())!;
      expect(Math.abs(l.x - b.x), `${url} at ${width}`).toBeLessThanOrEqual(1);
    }
  }
});

test("Reading a Skill stacks on a phone: node, its labels, the inspector, its labels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const read = page.getByRole("main").locator(".landing-read");
  await read.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("reading-skill-node")).toBeVisible();
  const ys = await read.evaluate((el) =>
    [...el.children].map((c) => {
      const r = c.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }),
  );
  expect(ys).toHaveLength(4);
  for (let i = 1; i < ys.length; i++) expect(ys[i].top).toBeGreaterThanOrEqual(ys[i - 1].bottom - 1);
  const scrollX = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(scrollX).toBeLessThanOrEqual(0);
});

test("selecting a Skill in the live tree opens the read-only inspector", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && !r.url().includes("/__nextjs")) writes.push(r.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("skill-node-running-python").getByRole("button").click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByRole("link", { name: "Read the Lesson" })).toHaveAttribute(
    "href",
    "/demo/skills/running-python",
  );
  await expect(inspector.getByRole("link")).toHaveCount(1);
  expect(writes).toEqual([]);
});

test("Esc and Close close the landing inspector and return focus to the node", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const node = page.getByTestId("skill-node-running-python").getByRole("button");
  const inspector = page.getByTestId("inspector");
  await node.click();
  await expect(inspector).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(node).toBeFocused();
  await node.click();
  await inspector.getByRole("button", { name: "Close details" }).click();
  await expect(inspector).toHaveCount(0);
  await expect(node).toBeFocused();
});

test("Esc closes the landing's phone sheet and returns focus to the row", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const row = page.getByTestId("list-row-running-python");
  await row.click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('[data-select-id="running-python"]:visible')).toBeFocused();
});

test("the theme chosen in another tab applies here too", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto("/");
  await second.goto("/");
  // Wait for hydration on both pages, so the click is not lost.
  for (const p of [first, second]) {
    const radio = p.getByRole("radio", { name: "Dark" }).first();
    await expect
      .poll(() => radio.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))))
      .toBe(true);
  }
  await first.getByRole("radio", { name: "Dark" }).first().check({ force: true });
  await expect(first.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(second.locator("html")).toHaveAttribute("data-theme", "dark");
  await first.getByRole("radio", { name: "System" }).first().check({ force: true });
  await expect(second.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  await context.close();
});

test("wheel scrolling over the example tree scrolls the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const graph = page.getByTestId("skill-graph");
  await expect(graph).not.toHaveClass(/skill-graph-pending/, { timeout: 30_000 });
  const box = (await graph.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
});

test.describe("on a touch phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  test("the headline and both actions are on the first screen, with the List for a map", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    for (const name of ["Sign in to start", "Explore the demo"]) {
      await expect(page.getByRole("main").getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByTestId("list-row-running-python")).toBeAttached();
    await expect(page.getByTestId("skill-graph")).toHaveCount(0);
  });

  test("a swipe over the example List scrolls the page", async ({ page }) => {
    await page.goto("/");
    const row = page.getByTestId("list-row-running-python");
    await expect(row).toBeVisible();
    await swipeUp(page, row);
  });
});

test.describe("on a touch tablet", () => {
  test.use({ viewport: { width: 900, height: 800 }, hasTouch: true, isMobile: true });

  test("a swipe over the example map scrolls the page past whole cards", async ({ page }) => {
    await page.goto("/");
    const graph = page.getByTestId("skill-graph");
    await expect(graph).not.toHaveClass(/skill-graph-pending/, { timeout: 30_000 });

    // Every card is inside the graph's left and right edges.
    await expect
      .poll(() =>
        graph.evaluate((canvas) => {
          const c = canvas.getBoundingClientRect();
          return [...canvas.querySelectorAll(".react-flow__node")].filter((node) => {
            const r = node.getBoundingClientRect();
            return r.left < c.left || r.right > c.right;
          }).length;
        }),
      )
      .toBe(0);
    await swipeUp(page, graph);
  });
});

for (const width of [375, 768, 1440]) {
  test(`the example tree loads without a layout shift at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // Scripts wait, so the server-rendered loading placeholder stays on screen.
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\.js(\?|$)/, async (route) => {
      await released;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    const section = page.getByRole("region", { name: /^Example Skill Tree/ });
    // Phones show the List, which the server renders; wider screens show the placeholder.
    if (width > 760) await expect(section.getByText("Loading the map…")).toBeVisible();
    else await expect(page.getByTestId("list-row-running-python")).toBeVisible();
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every(
        (link) => link.sheet,
      ),
    );
    const before = (await section.boundingBox())!.height;
    release();
    if (width > 760) {
      await expect(page.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/, {
        timeout: 30_000,
      });
    } else {
      await page.waitForLoadState("networkidle");
    }
    const after = (await section.boundingBox())!.height;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
  });
}

test("the privacy notice is linked from the landing page, sign-in and the footer", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "How your data is handled" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Anthropic");
  await expect(page.getByRole("main").getByRole("link", { name: "Account page" })).toHaveAttribute(
    "href",
    "/account",
  );

  await page.goto("/sign-in");
  await expect(
    page.getByRole("main").getByRole("link", { name: "What is stored when you sign in" }),
  ).toHaveAttribute("href", "/privacy");
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Privacy notice" }),
  ).toHaveAttribute("href", "/privacy");
});
