import type { Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";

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
  await card.getByRole("button", { name: /^Rename / }).click();
  await card.getByLabel("Adventure name").fill("Never saved");
  await card.getByRole("button", { name: "Save name" }).click();

  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { level: 1, name: "Something went wrong" });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Something went wrong · SkillForge");
  // Inside the root layout, so the header stays.
  await expect(page.getByTestId("header-xp")).toBeVisible();
  await expect(main.getByRole("link", { name: "Go to the Dashboard" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(main).not.toContainText("SQLITE_ERROR");

  await page.unroute("**/*", failActions);
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(card).toBeVisible();
  await expect(heading).toHaveCount(0);
  await expect(page).toHaveTitle("Your Adventures · SkillForge");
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
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
    await expect(page).toHaveTitle("Not found · SkillForge");
    await expect(page.getByTestId("header-xp")).toBeVisible();
    const back = page.getByRole("link", { name: "Go to your Adventures" });
    await expect(back).toHaveAttribute("href", "/");
    await back.click();
    await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();
  }
});
