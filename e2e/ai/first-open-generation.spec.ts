import { createClient } from "../db";
import { expect, test } from "@playwright/test";
import { listRow, openSkill, showList } from "../open-skill";

// This project's server uses the test-only `fixture` AI provider (see
// playwright.config.ts). Every provider call, including the fixture's, takes one
// unit of the daily cap, so the call counter in the project's own database shows
// whether a page load made an AI call. No test here uses the network or an API key.

const DATABASE_URL = "file:./data/e2e-ai.db";

/** Provider calls made so far, summed over every day. */
async function providerCalls(): Promise<number> {
  const client = createClient({ url: DATABASE_URL });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    const result = await client.execute(
      "SELECT COALESCE(SUM(calls), 0) AS n FROM ai_call_counter",
    );
    return Number(result.rows[0].n);
  } finally {
    client.close();
  }
}

test("opening a Skill generates its Lesson and Quest once, then reloads from the database", async ({
  page,
}) => {
  const goal = "Learn chess endgames fixture:valid-tree";
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await form.getByLabel("Goal", { exact: true }).fill(goal);
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(page).toHaveURL(/\/adventures\/[\w-]+$/);
  await showList(page);
  await expect(listRow(page, "Skill 1", { exact: true })).toBeVisible();

  // The first open generates the Lesson and the Quest together (one AI call).
  const beforeOpen = await providerCalls();
  await openSkill(page, "Skill 1", { exact: true });
  await page.waitForURL(/\/skills\//);
  await expect(page.getByRole("heading", { level: 1, name: "Skill 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  await expect(page.getByText("Question number 1?")).toBeVisible();
  expect(await providerCalls()).toBe(beforeOpen + 1);

  const lesson = page.locator("section[aria-labelledby='lesson-heading']");
  const lessonText = await lesson.innerText();
  expect(lessonText).toContain("word0");

  // A reload shows the same content, served from the database with no AI call.
  const afterOpen = await providerCalls();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  await expect(page.getByText("Question number 1?")).toBeVisible();
  expect(await lesson.innerText()).toBe(lessonText);
  expect(await providerCalls()).toBe(afterOpen);
});
