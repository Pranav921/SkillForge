import { type Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { completeSkills } from "./complete-skills";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { inspectorAction, openAvailableSkill, showList } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL_COUNT = sampleGitBasics.outline.skills.length;
const BOSS_QUESTIONS = sampleGitBasics.bossQuest.questions;
const FRAMING =
  "The Boss Quest proves you can use this whole Adventure together, not one Skill at a time.";
// What it earns is said once, until the Adventure is Conquered.
const BOTH_PARTS = `${FRAMING} Pass the Knowledge part and report the Practical part to conquer the Adventure and earn +500 XP.`;

/** One victory moment that agrees with the header, with its miniature and links. */
async function expectCleanVictory(page: Page, treePath: string) {
  const celebration = page.getByTestId("celebration");
  await expect(celebration).toHaveCount(1);
  await expect(celebration.getByRole("heading", { name: "Conquered!" })).toBeVisible();
  await expect(celebration).toContainText(TREE_TITLE);
  await expect(page.getByTestId("celebration-xp")).toHaveText("+500 XP");
  const level = (await page.getByTestId("header-level").innerText()).trim();
  await expect(celebration).toContainText(`You are ${level}.`);
  await expect(celebration.getByTestId("tree-miniature")).toBeVisible();
  await expect(celebration.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  await expect(celebration.getByRole("link", { name: "View Skill Tree" })).toHaveAttribute(
    "href",
    treePath,
  );
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: /^Continue/ })).toHaveCount(0);
  await expect(main.getByText(/XP to Level/)).toHaveCount(0);
  await expect(main.getByText(/\+0 XP|Practical part remains/)).toHaveCount(0);
  // Both steps are done, and the explanation of what the Boss Quest earns is gone.
  await expect(page.getByTestId("boss-step-1")).toContainText("Passed");
  await expect(page.getByTestId("boss-step-2")).toContainText("Reported");
  await expect(page.getByTestId("boss-parts")).toHaveText(FRAMING);
}

async function headerXp(page: Page): Promise<number> {
  const text = await page.getByTestId("header-xp").innerText();
  return Number.parseInt(text, 10);
}

async function answer(page: Page, questions: readonly (typeof BOSS_QUESTIONS)[number][]) {
  for (const q of questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(correct.text), exact: true })
      .check();
  }
}

/** Plays every Skill, always opening one that is Available, until none are left. */
async function playAllSkills(page: Page, treeUrl: string) {
  for (let played = 0; played < SKILL_COUNT; played++) {
    await page.goto(treeUrl);
    await openAvailableSkill(page);
    await page.waitForURL(/\/skills\//);
    await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toHaveCount(0);
    const name = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
    const outline = sampleGitBasics.outline.skills.find((s) => s.name === name)!;
    if (outline.questType === "practical") {
      await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      await expect(page.getByTestId("completion-record")).toContainText("Self-reported");
    } else {
      const quest = sampleGitBasics.skills[outline.id].quest;
      if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
      await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
      await answer(page, quest.questions);
      await page.getByRole("button", { name: "Submit answers" }).click();
      await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
    }
  }
}

test("the capstone done first says so, and unanswered Boss questions are named", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const treePath = new URL(page.url()).pathname;
  const adventureId = treePath.split("/").pop()!;
  try {
    await completeSkills(
      adventureId,
      Array.from({ length: SKILL_COUNT }, (_, position) => [position, "verified"]),
    );
    await page.goto(`${treePath}/boss`);
    // Starter Tree content carries no AI-content notice.
    await expect(page.getByRole("heading", { name: "Knowledge part" })).toBeVisible();
    await expect(page.getByTestId("ai-content-notice")).toHaveCount(0);

    // Every question but the first is answered.
    await answer(page, BOSS_QUESTIONS.slice(1));
    await page.getByRole("button", { name: "Submit answers" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "1 question is unanswered. Answer it, then submit again.",
    );
    await expect(
      page.getByRole("group", { name: plainText(BOSS_QUESTIONS[0].text), exact: true }).getByRole("radio").first(),
    ).toBeFocused();
    await expect(page.getByText("No Attempts yet.")).toBeVisible();

    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    const record = page.getByTestId("capstone-record");
    await expect(record.getByRole("heading", { name: "Practical part done" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Quest completed" })).toHaveCount(0);
  } finally {
    await deleteAdventure(adventureId);
  }
});

// A 10-Skill play-through plus the Boss Quest: long by design, not a slow compile.
test("play the sample tree through the Boss Quest to Conquered", async ({ page }) => {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const treeUrl = page.url();
  const adventureHref = new URL(treeUrl).pathname;

  // While a Skill is not Completed the Boss Quest is Locked and can't be played.
  await expect(page.getByRole("link", { name: "Play the Boss Quest" })).toHaveCount(0);
  await page.goto(`${treeUrl}/boss`);
  await expect(page.getByText("The Boss Quest is Locked.")).toBeVisible();
  // One list item for each Skill still to Complete, so a name's commas can't confuse.
  await expect(
    page.getByRole("region", { name: "Prerequisites" }).getByRole("listitem"),
  ).toHaveCount(SKILL_COUNT);
  await expect(page.getByTestId("boss-parts")).toHaveText(BOTH_PARTS);
  await expect(page.getByRole("button", { name: "Submit answers" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark as done" })).toHaveCount(0);

  await playAllSkills(page, treeUrl);

  // Home's Continue panel leads to the Boss Quest once every Skill is Completed.
  await page.goto("/");
  const continuePanel = page.getByTestId("continue-panel");
  await expect(continuePanel.getByRole("heading", { level: 2 })).toContainText(TREE_TITLE);
  await expect(continuePanel.locator("#continue-next")).toHaveText(
    "Recommended next: the Boss Quest",
  );
  await expect(continuePanel.getByRole("link", { name: "Play the Boss Quest" })).toHaveAttribute(
    "href",
    `${adventureHref}/boss`,
  );

  // Unlocked. The knowledge part earns nothing on its own.
  await page.goto(treeUrl);
  await showList(page);
  await page.getByTestId("list-row-boss").click();
  await inspectorAction(page).click();
  await expect(page.getByRole("heading", { level: 1, name: /Boss Quest/ })).toBeVisible();
  await expect(page.getByTestId("celebration")).toHaveCount(0);
  await expect(page.getByTestId("boss-parts")).toHaveText(BOTH_PARTS);
  // The top bar's back link reopens the map with the Boss Quest selected.
  await expect(page.getByTestId("skill-bar").getByRole("link", { name: "Back to Skill Tree" })).toHaveAttribute(
    "href",
    `${adventureHref}?skill=boss-quest`,
  );
  await expect(page.getByTestId("boss-step-1")).toContainText("Available");
  await expect(page.getByTestId("boss-step-2")).toContainText("Available");
  const xpBeforeBoss = await headerXp(page);
  expect(BOSS_QUESTIONS).toHaveLength(10);
  await expect(page.getByTestId("quest-rules")).toContainText("Pass mark: 8 of 10 correct");
  await expect(page.getByTestId("quest-rules")).toContainText("Unlimited retries");
  await answer(page, BOSS_QUESTIONS);
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toContainText("10 of 10");
  const result = page.getByRole("region", { name: "Quest passed" });
  await expect(result).toContainText(
    "The Knowledge part is done. The Practical part remains: finish it to conquer the Adventure.",
  );
  // Two numbered steps with their own state: the first Passed, the second still Available.
  await expect(page.getByTestId("boss-step-1")).toContainText("Passed");
  await expect(page.getByTestId("boss-step-2")).toContainText("Available");
  // Scoped to the visible page: the Skill Tree just left stays in the DOM, hidden.
  await expect(page.getByRole("main").getByTestId("result-facts")).toHaveCount(0);
  await expect(result.getByRole("progressbar")).toHaveCount(0);
  await expect(
    result.getByRole("link", { name: "Continue: the Practical part", exact: true }),
  ).toHaveAttribute(
    "href",
    "#capstone-heading",
  );
  // The next step is named once, on the button: no extra "Recommended next:" line.
  await expect(result).not.toContainText("Recommended next");
  await expect(page.getByText("Knowledge part done.")).toHaveCount(0);
  await expect(page.getByTestId("celebration")).toHaveCount(0);
  expect(await headerXp(page)).toBe(xpBeforeBoss);

  // Reloaded, the knowledge part stays done and is not playable again.
  await page.reload();
  await expect(page.getByText("Knowledge part done.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit answers" })).toHaveCount(0);
  await expect(page.getByTestId("attempt-history")).toContainText("10 of 10 correct");
  // The whole row, with a space on each side of both separators.
  await expect(page.getByTestId("attempt-history").getByRole("listitem").first()).toHaveText(
    /^[^·]+\S · 10 of 10 correct · Passed$/,
    { useInnerText: true },
  );
  // The same review a Completed Skill shows.
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
  const reviews = page.locator("details.review-item:visible");
  await expect(reviews).toHaveCount(BOSS_QUESTIONS.length);
  await expect(reviews.locator("summary .review-verdict")).toHaveText(
    BOSS_QUESTIONS.map(() => "Correct"),
  );

  // The capstone: explicit confirmation, then the celebration and the bonus XP.
  await page.getByLabel("Reflection (optional)").fill("Built a small project.");
  await page.getByRole("button", { name: "Mark as done" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Self-reported");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  const celebration = page.getByTestId("celebration");
  await expect(celebration).toContainText("Conquered!");
  // Announced once, by the live region.
  await expect(page.getByTestId("celebration-status")).toContainText("Conquered!");
  await expect(page.getByTestId("capstone-record")).toContainText("Built a small project.");
  await expect.poll(() => headerXp(page)).toBe(xpBeforeBoss + 500);
  await expectCleanVictory(page, adventureHref);
  // The same on a later visit, which announces nothing.
  await page.reload();
  await expectCleanVictory(page, adventureHref);
  await expect(page.getByTestId("celebration-status")).toHaveText("");

  // The dashboard shows the Conquered badge and 100% complete.
  await page.goto("/");
  const row = page
    .getByRole("region", { name: "Your Adventures" })
    .locator("li")
    .filter({ has: page.locator(`a[href="${adventureHref}"]`) });
  await expect(row.getByText("Conquered", { exact: true })).toBeVisible();
  await expect(row.getByTestId("conquered-badge")).toBeVisible();
  await expect(row).toContainText(`100% complete · ${SKILL_COUNT} of ${SKILL_COUNT} Skills`);
  await expect(row).not.toContainText("Boss Quest to go");
  // Nothing to continue: the row opens the Skill Tree, and its Starter Tree row only offers to start again.
  await expect(row.getByRole("link", { name: /^Continue/ })).toHaveCount(0);
  await expect(row.getByRole("link").first()).toHaveAttribute("href", adventureHref);
  const treeCard = page
    .getByRole("region", { name: "Starter Trees" })
    .locator("li")
    .filter({ has: page.getByRole("button", { name: `Start again ${TREE_TITLE}` }) });
  await expect(treeCard).toContainText("You have this tree");
  await expect(treeCard.getByRole("link")).toHaveCount(0);

  expect(pageErrors).toEqual([]);
});
