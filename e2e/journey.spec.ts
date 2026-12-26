import { type Locator, type Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { expect, test } from "./fixtures";
import { listRow, openSkill, showList } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL = sampleGitBasics.skills["repo-basics"];
if (SKILL.quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = SKILL.quest.questions;

/** Picks, in each question's group, the option with this text (never by position). */
async function answerAll(page: Page, pick: "correct" | "wrong") {
  for (const q of QUESTIONS) {
    const option = q.options.find((o) => (pick === "correct" ? o.correct : !o.correct))!;
    const group: Locator = page.getByRole("group", { name: plainText(q.text), exact: true });
    await group.getByRole("radio", { name: plainText(option.text), exact: true }).check();
  }
}

test("start a Starter Tree, fail then pass a Knowledge Quest", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/");
  // The test files share one database, so XP is asserted relative to this start.
  const startXp = Number.parseInt(await page.getByTestId("header-xp").innerText(), 10);
  await startStarterTree(page, TREE_TITLE);

  // The Skill Tree: the first Skill is Available, a dependent one is Locked.
  const heading = page.getByRole("heading", { level: 1, name: TREE_TITLE });
  await expect(heading).toBeVisible();
  // A repeat start is numbered, and the test files share one database.
  const adventureName = await heading.innerText();
  await showList(page);
  await expect(
    page.getByText("Staging and Committing", { exact: true }).locator("xpath=ancestor::li"),
  ).toContainText("Locked");
  await expect(page).toHaveTitle(`${adventureName} · SkillForge`);
  const treePath = new URL(page.url()).pathname;
  await openSkill(page, "Repository Basics");

  // A failing Attempt: feedback is shown and no correct option is revealed.
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  await expect(page).toHaveTitle(`Repository Basics · ${adventureName} · SkillForge`);
  await answerAll(page, "wrong");
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `0 of ${QUESTIONS.length} correct` })).toBeVisible();
  // Scoped to the Quest: the Lesson prose above it may legitimately show the same code.
  const quest = page.locator('section[aria-labelledby="quest-heading"]');
  for (const q of QUESTIONS) {
    const correct = q.options.find((o) => o.correct)!;
    await expect(quest.getByText(plainText(correct.text), { exact: true })).toHaveCount(0);
  }
  await expect(page.getByText(/correct answer/i)).toHaveCount(0);
  await expect(page.getByTestId("header-xp")).toHaveText(`${startXp} XP`);

  // A new Attempt starts clean; only its own result is shown afterwards.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("radio", { checked: true })).toHaveCount(0);
  await answerAll(page, "correct");
  await page.getByRole("button", { name: "Submit answers" }).click();

  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toHaveCount(0);
  await expect(page.getByTestId("result-facts")).toContainText("+100 XP");
  await expect(page.getByRole("heading", { name: "Newly available" })).toBeVisible();
  await expect(page.getByTestId("header-xp")).toHaveText(`${startXp + 100} XP`);

  // The dependent Skill is now Available on the Skill Tree.
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await showList(page);
  await expect(listRow(page, "Staging and Committing", { exact: true })).toContainText("Available");

  await page.goto(`${treePath}/boss`);
  await expect(page.getByRole("heading", { level: 1, name: /Boss Quest/ })).toBeVisible();
  await expect(page).toHaveTitle(`Boss Quest · ${adventureName} · SkillForge`);

  expect(pageErrors).toEqual([]);
});
