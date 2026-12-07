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
  await expect(shots).toHaveCount(7);
  for (const shot of await shots.all()) {
    await expect(shot).toHaveAttribute("alt", /\S/);
    await shot.scrollIntoViewIfNeeded();
    await expect
      .poll(() => shot.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 30_000 })
      .toBeGreaterThan(0);
  }
});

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
