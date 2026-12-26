import { type Page, type Route } from "@playwright/test";
import { plainText } from "./quiz-text";
import { expect, test } from "./fixtures";
import { openSkill, showList } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const KNOWLEDGE = sampleGitBasics.skills["repo-basics"];
if (KNOWLEDGE.quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = KNOWLEDGE.quest.questions;
const PRACTICAL = "Staging and Committing";

async function headerXp(page: Page): Promise<number> {
  const text = await page.getByTestId("header-xp").innerText();
  return Number.parseInt(text, 10);
}

/** A new Adventure with Repository Basics passed, so the Practical Quest is Available. */
async function unlockPractical(page: Page) {
  await page.goto("/");
  const treeUrl = await startStarterTree(page, TREE_TITLE);
  await openSkill(page, "Repository Basics");
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  for (const q of QUESTIONS) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(correct.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  await page.goto(treeUrl);
  await openSkill(page, PRACTICAL);
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
  return treeUrl;
}

test("drafts: quiz selections and a reflection survive a reload", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  await openSkill(page, "Repository Basics");
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();

  const first = QUESTIONS[0];
  const pick = first.options.find((o) => !o.correct)!;
  const radio = page
    .getByRole("group", { name: plainText(first.text), exact: true })
    .getByRole("radio", { name: plainText(pick.text), exact: true });
  await radio.check();
  await page.reload();
  await expect(radio).toBeChecked();
  // Draft only: nothing was submitted.
  await expect(page.getByText("No Attempts yet.")).toBeVisible();

  // A reflection draft on a Practical Quest.
  await unlockPractical(page);
  const reflection = page.getByLabel("Reflection (optional)");
  await reflection.fill("Half-written thoughts");
  await page.reload();
  await expect(reflection).toHaveValue("Half-written thoughts");
  await expect(page.getByRole("button", { name: "Mark as done" })).toBeVisible();
});

test("drafts: a failed quiz submit keeps the answers, a confirmed one clears them", async ({
  page,
}) => {
  const quizDraftKeys = () =>
    page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.startsWith("skillforge:draft:quiz:")),
    );
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  await openSkill(page, "Repository Basics");
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();

  const radioFor = (q: (typeof QUESTIONS)[number], optionText: string) =>
    page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(optionText), exact: true });
  for (const q of QUESTIONS) {
    await radioFor(q, q.options.find((o) => o.correct)!.text).check();
  }
  await expect.poll(quizDraftKeys).toHaveLength(1);

  // Abort the server-action request: the submit fails and nothing is saved.
  const abortActions = (route: Route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.abort()
      : route.continue();
  await page.route("**/*", abortActions);
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText("The Attempt could not be submitted")).toBeVisible();
  await expect(page.getByText("Your answers are kept, so try again.")).toBeVisible();
  await page.unroute("**/*", abortActions);
  expect(await quizDraftKeys()).toHaveLength(1);

  await page.reload();
  for (const q of QUESTIONS) {
    await expect(radioFor(q, q.options.find((o) => o.correct)!.text)).toBeChecked();
  }
  await expect(page.getByText("No Attempts yet.")).toBeVisible();

  // A confirmed submit clears the draft, so a reload shows none.
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  expect(await quizDraftKeys()).toHaveLength(0);
  await page.reload();
  expect(await quizDraftKeys()).toHaveLength(0);
  await expect(page.getByRole("main").getByRole("radio", { checked: true })).toHaveCount(0);
});

test("Practical Quest: cancelling records nothing, confirming records a Self-reported Completion", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const treeUrl = await unlockPractical(page);
  const skillUrl = page.url();

  // Cancel: the confirmation says what the Completion means; nothing changes.
  const xpBefore = await headerXp(page);
  await page.getByRole("button", { name: "Mark as done" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Self-reported");
  await expect(dialog).toContainText("permanent");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Mark as done" })).toBeVisible();
  expect(await headerXp(page)).toBe(xpBefore);
  await page.goto(treeUrl);
  await showList(page);
  const row = page.getByText(PRACTICAL, { exact: true }).locator("xpath=ancestor::li");
  await expect(row).toContainText("Available");
  await expect(row).not.toContainText("Self-reported");

  // Confirm: the Completed view shows the Self-reported Completion and reflection.
  await page.goto(skillUrl);
  await page.getByLabel("Reflection (optional)").fill("I committed two files.");
  await page.getByRole("button", { name: "Mark as done" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
  const record = page.getByTestId("completion-record");
  await expect(record).toContainText("Self-reported");
  await expect(record).toContainText("I committed two files.");
  // The result takes focus (after the level-up dialog, where one opens).
  await expect(record.getByRole("heading", { name: "Quest completed" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Mark as done" })).toHaveCount(0);
  await expect.poll(() => headerXp(page)).toBeGreaterThan(xpBefore);

  // The reflection draft is gone after submit, and the List view marks the Completion.
  await page.goto(treeUrl);
  await showList(page);
  await expect(
    page.getByText(PRACTICAL, { exact: true }).locator("xpath=ancestor::li"),
  ).toContainText("Completed · self-reported");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.getByTestId("skill-graph").getByText("Self-reported")).toHaveCount(1);

  expect(pageErrors).toEqual([]);
});
