import { expect, test } from "./fixtures";

// The public landing page and the privacy notice, signed out.
test.use({ storageState: { cookies: [], origins: [] } });

test("the landing page explains SkillForge and offers both ways in", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const main = page.getByRole("main");

  const signIn = main.getByRole("link", { name: "Sign in to start" });
  const explore = main.getByRole("link", { name: "Explore an example" });
  await expect(signIn).toHaveAttribute("href", "/sign-in");
  await expect(explore).toHaveAttribute("href", "/demo");
  // The first screen: headline, both calls to action and the example tree.
  await expect(page.getByRole("heading", { level: 1, name: "SkillForge" })).toBeInViewport();
  await expect(signIn).toBeInViewport({ ratio: 1 });
  await expect(explore).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("skill-node-running-python")).toBeInViewport();

  for (const name of [
    "How a personalized Skill Tree works",
    "RPG-style progression",
    "AI-written Lessons and Quests",
    "Why it isn't a chatbot",
    "AI content has limits",
  ]) {
    await expect(main.getByRole("heading", { name })).toBeVisible();
  }
  await expect(main.getByRole("link", { name: "Source code on GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/Pranav921/SkillForge",
  );
  // Each screenshot loads, with alt text.
  const shots = main.locator("img.landing-shot");
  await expect(shots).toHaveCount(4);
  await expect(main.locator("figcaption")).toHaveCount(4);
  for (const shot of await shots.all()) {
    await expect(shot).toHaveAttribute("alt", /\S/);
    await shot.scrollIntoViewIfNeeded();
    await expect
      .poll(() => shot.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 30_000 })
      .toBeGreaterThan(0);
  }
});

test.describe("on a touch phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  test("a swipe over the example tree scrolls the page past whole cards", async ({ page }) => {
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

    await graph.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const box = (await graph.boundingBox())!;
    const before = await page.evaluate(() => window.scrollY);
    // Raw touches, so the browser itself decides whether the page scrolls.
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
    await expect(section.getByText("Loading the graph…")).toBeVisible();
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every(
        (link) => link.sheet,
      ),
    );
    const before = (await section.boundingBox())!.height;
    release();
    await expect(page.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/, {
      timeout: 30_000,
    });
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
