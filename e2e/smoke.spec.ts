import { expect, test } from "@playwright/test";
import { deleteAdventures } from "./delete-adventures";
import { startStarterTree } from "./start-starter-tree";

const TITLE = "Learn one Quest at a time";

test("the Dashboard shows the app name in the header and one h1 of its own", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("header").getByRole("link", { name: "SkillForge" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

// This removes the Adventures in the browser tests' database, to get a first visit.
test("a first visit explains SkillForge and shows a Starter Tree to start", async ({ page }) => {
  await deleteAdventures();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  const welcome = page.getByRole("region", { name: "Welcome" });
  await expect(welcome).toContainText("SkillForge turns something you want to learn");
  await expect(welcome.getByRole("listitem")).toHaveText([
    // This server has no AI, so the first step doesn't offer a Goal as if it worked.
    "Choose a Starter Tree. Building from a Goal needs AI, which is unavailable.",
    /Lesson and a Quest.*earns XP and unlocks the next Skills/,
    /Boss Quest to conquer the Adventure/,
  ]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page).toHaveTitle("Your Adventures · SkillForge");
  // No empty "Your Adventures" section comes before the Starter Trees.
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toHaveCount(0);
  // The first Starter Tree can be started without scrolling.
  const start = page.getByRole("button", { name: "Start Python Basics" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(start).toHaveClass(/\bbtn-primary\b/);

  await page.setViewportSize({ width: 375, height: 800 });
  await expect(welcome).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(start).toBeInViewport({ ratio: 1 });
  // The heading wraps without leaving one word alone on its last line.
  const lastLineWords = await page.getByRole("heading", { level: 1 }).evaluate((el) => {
    const text = el.firstChild!;
    const tops = [...text.textContent!.matchAll(/\S+/g)].map((word) => {
      const range = document.createRange();
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      return Math.round(range.getBoundingClientRect().top);
    });
    return tops.filter((top) => top === tops.at(-1)).length;
  });
  expect(lastLineWords).toBeGreaterThan(1);

  // With an Adventure, one line replaces the welcome.
  await startStarterTree(page, "Python Basics");
  await page.goto("/");
  await expect(page.getByText("Work through an Adventure's Skill Tree")).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await expect(
    page
      .getByRole("region", { name: "Your Adventures" })
      .getByRole("link", { name: "Continue Python Basics", exact: true }),
  ).toHaveClass(/\bbtn-primary\b/);
  // The Starter Tree card's Continue names its Adventure too, as a secondary action.
  const starterTrees = page.getByRole("region", { name: "Starter Trees" });
  await expect(
    starterTrees.getByRole("link", { name: "Continue Python Basics", exact: true }),
  ).toHaveClass(/\bbtn-secondary\b/);
  await expect(
    starterTrees.getByRole("button", { name: "Start Chess Basics" }),
  ).toHaveClass(/\bbtn-secondary\b/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});
