import { expect, test } from "@playwright/test";
import { deleteAdventures } from "./delete-adventures";
import { startStarterTree } from "./start-starter-tree";

const TITLE = "SkillForge turns a Goal into a Skill Tree you work through";

test("Home shows the app name in the sidebar and one h1 of its own", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("aside").getByRole("link", { name: "SkillForge" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

// This removes the Adventures in the browser tests' database, to get a first visit.
test("a first visit explains SkillForge and shows a Starter Tree to start", async ({ page }) => {
  await deleteAdventures();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  const welcome = page.getByRole("region", { name: "Welcome" });
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(welcome.getByRole("listitem")).toHaveText([
    /^1\s*Pick a Starter Tree to get an Adventure.*Building from a Goal needs AI, which is unavailable\.$/,
    /^2\s*Follow the Skill Tree/,
    /^3\s*Complete Quests to earn XP/,
  ]);
  // The explanation carries no "?" buttons: each term is explained in its line.
  await expect(welcome.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page).toHaveTitle("Home · SkillForge");
  // No Continue panel and no empty "Your Adventures" section.
  await expect(page.getByTestId("continue-panel")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toHaveCount(0);
  const start = page.getByRole("button", { name: "Start Python Basics" });
  await expect(start).toBeVisible();
  await expect(start).toHaveClass(/\bbtn-secondary\b/);
  // Without AI, Home has no primary button and no dead Goal form.
  await expect(page.locator("main .btn-primary")).toHaveCount(0);
  await expect(page.locator("main input:disabled, main button:disabled")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  await expect(welcome).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // With an Adventure, the Continue panel and the list replace the explanation.
  await startStarterTree(page, "Python Basics");
  await page.goto("/");
  await expect(welcome).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
  await expect(
    page.getByTestId("continue-panel").getByRole("link", { name: /^Continue: / }),
  ).toHaveClass(/\bbtn-primary\b/);
  await expect(
    page
      .getByRole("region", { name: "Your Adventures" })
      .getByRole("link", { name: "Python Basics", exact: true }),
  ).toBeVisible();
  // The Starter Tree row has no second way in: the Continue panel and the Adventure row resume.
  const starterTrees = page.getByRole("region", { name: "Starter Trees" });
  await expect(starterTrees.getByRole("link", { name: /^Continue / })).toHaveCount(0);
  await expect(starterTrees).toContainText("You have this tree");
  await expect(
    starterTrees.getByRole("button", { name: "Start Chess Basics" }),
  ).toHaveClass(/\bbtn-secondary\b/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});
