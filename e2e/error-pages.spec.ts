import AxeBuilder from "@axe-core/playwright";
import type { Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { setTheme } from "./themes";

const TREE_TITLE = "Sample: Git Basics";
const SERVER_DETAIL = "SQLITE_ERROR: no such table: adventure";

test("a failed server action shows the error view, and Try again recovers", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureHref = new URL(page.url()).pathname;
  await page.goto("/");
  const card = page
    .getByRole("region", { name: "Your Adventures" })
    .locator("li")
    .filter({ has: page.locator(`a[href="${adventureHref}"]`) });

  // Server actions are POSTs with a Next-Action header. Rename's client code
  // does not catch a rejected one.
  const failActions = (route: Route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.fulfill({ status: 500, contentType: "text/plain", body: SERVER_DETAIL })
      : route.fallback();
  await page.route("**/*", failActions);
  const more = card.getByRole("button", { name: /^More actions for / });
  // Waits for hydration, so the click is not lost.
  await expect
    .poll(() => more.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))))
    .toBe(true);
  await more.click();
  await card.getByRole("button", { name: /^Rename / }).click();
  await card.getByLabel("Adventure name").fill("Never saved");
  await card.getByRole("button", { name: "Save name" }).click();

  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { level: 1, name: "Something went wrong" });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Something went wrong · SkillForge");
  await expect(main.getByText("This page could not be shown.", { exact: true })).toBeVisible();
  // Inside the root layout, so the navigation stays.
  await expect(page.locator("aside").first()).toBeVisible();
  await expect(main.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  await expect(main).not.toContainText("SQLITE_ERROR");
  await expect(main).not.toContainText("Error reference");

  for (const colorScheme of ["light", "dark"] as const) {
    await setTheme(page, colorScheme);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}`),
      `axe on the error view, ${colorScheme}`,
    ).toEqual([]);
  }

  await page.unroute("**/*", failActions);
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(card).toBeVisible();
  await expect(heading).toHaveCount(0);
  await expect(page).toHaveTitle("Home · SkillForge");
});

test("an unknown Adventure or route shows the not-found view", async ({ page }) => {
  // A real Adventure, for the unknown Skill inside it.
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureHref = new URL(page.url()).pathname;

  for (const path of [
    "/adventures/no-such-adventure",
    "/adventures/no-such-adventure/boss",
    "/adventures/no-such-adventure/skills/no-such-skill",
    `${adventureHref}/skills/no-such-skill`,
    "/no-such-page",
  ]) {
    const response = await page.goto(path);
    // Only an unknown route is decided before the response starts streaming.
    if (path === "/no-such-page") expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    // An unknown Adventure or Skill keeps the title its page sets.
    await expect(page).toHaveTitle(/^(Page not found|Not found) · SkillForge$/);
    await expect(page.getByTestId("header-xp")).toBeVisible();
    const back = page.getByRole("link", { name: "Go to Home" });
    await expect(back).toHaveAttribute("href", "/");
    await back.click();
    await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();
  }
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an unknown route offers the demo, with a 404 status", async ({ page }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    const demo = page.getByRole("main").getByRole("link", { name: "Explore the demo" });
    await expect(demo).toHaveAttribute("href", "/demo");
    await expect(page.getByRole("main").getByRole("link", { name: "Go to Home" })).toHaveCount(0);
  });
});
