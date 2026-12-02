import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { completeSkills } from "./complete-skills";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import { TIER_XP } from "@/domain/progression";

const TREE_TITLE = "Sample: Git Basics";
const FIRST_SKILL = sampleGitBasics.outline.skills.find(
  (s) => s.prerequisites.length === 0 && s.questType === "knowledge",
)!;
const PRACTICAL = "Staging and Committing";
// The Skills whose only Prerequisite is the Practical one, in Skill Tree order.
const UNLOCKED = sampleGitBasics.outline.skills
  .filter((s) => s.prerequisites.join() === "staging-commits")
  .map((s) => s.name);
const QUEST =sampleGitBasics.skills[FIRST_SKILL.id].quest;
if (QUEST.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = QUEST.questions;

/** Starts the Starter Tree and passes the first Skill's Knowledge Quest. */
async function startAndPass(page: Page) {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  await page.getByRole("link", { name: FIRST_SKILL.name }).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  for (const q of QUESTIONS) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: correct.text, exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit Attempt" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  // A pass may reach a new Level; its modal dialog would make the page behind it inert.
  const levelUp = page.locator("dialog.level-up[open]");
  if ((await levelUp.count()) > 0) {
    await page.keyboard.press("Escape");
    await expect(levelUp).toHaveCount(0);
  }
}

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

function animation(locator: Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return { name: style.animationName, count: style.animationIterationCount };
  });
}

/** The Skill the Skill Tree page recommends next, read in a second tab. */
async function treeNext(page: Page, adventureId: string) {
  const tab = await page.context().newPage();
  await tab.goto(`/adventures/${adventureId}`);
  const text = await tab.locator("#next-step").innerText();
  const href = await tab.getByRole("link", { name: "Continue", exact: true }).getAttribute("href");
  await tab.close();
  return { text, href: href! };
}

const adventureOf = (page: Page) => new URL(page.url()).pathname.split("/")[2];

test("a pass shows the summary first, and Continue reaches the next step", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await startAndPass(page);

  const feedback = page.locator('section[aria-labelledby="feedback-heading"]');
  await expect(
    feedback.getByText(`Score: ${QUESTIONS.length} of ${QUESTIONS.length}`),
  ).toBeVisible();
  await expect(feedback.getByText("XP gained: 100")).toBeVisible();
  await expect(feedback.getByRole("progressbar", { name: "Level progress" })).toBeVisible();
  await expect(feedback.getByText(/^Level \d+ · \d+ of \d+ XP to Level \d+$/)).toBeVisible();

  // The newly Available Skills are links to their pages.
  const fresh = feedback.getByTestId("newly-available");
  await expect(fresh.first()).toBeVisible();
  for (const item of await fresh.all()) {
    await expect(item.getByRole("link")).toHaveAttribute("href", /\/skills\//);
  }

  // The summary precedes the review, and the review is collapsed.
  const order = await feedback.evaluate((el) => {
    const text = el.textContent ?? "";
    return text.indexOf("XP gained") < text.indexOf("Review your answers");
  });
  expect(order).toBe(true);
  await expect(feedback.locator("details.review-item")).toHaveCount(QUESTIONS.length);
  await expect(feedback.locator("details.review-item[open]")).toHaveCount(0);
  await expect(feedback.getByRole("link", { name: "View Skill Tree" })).toBeVisible();

  // The summary names the Skill Tree page's next step.
  const recommended = await treeNext(page, adventureOf(page));
  await expect(feedback.locator("#feedback-next")).toHaveText(recommended.text);

  // Continue alone reaches that Skill's Lesson.
  await feedback.getByRole("link", { name: "Continue", exact: true }).click();
  await page.waitForURL((url) => url.pathname === recommended.href);
  const nextName = recommended.text.replace(/^Recommended next: /, "");
  await expect(page.getByRole("heading", { level: 1, name: nextName, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("a Practical Quest Completion shows a summary with Continue", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await startAndPass(page);
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await page.getByRole("link", { name: PRACTICAL, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
  const skillPath = new URL(page.url()).pathname;

  await page.getByLabel("Reflection (optional)").fill("I committed two files.");
  await page.getByRole("button", { name: "Mark as done" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();

  const record = page.getByTestId("completion-record");
  await expect(record).toContainText("Self-reported");
  await expect(record).toContainText("I committed two files.");
  // The same summary as a passed Knowledge Quest.
  await expect(record.getByRole("heading", { name: "Quest completed" })).toBeVisible();
  const xp = TIER_XP[sampleGitBasics.outline.skills.find((s) => s.name === PRACTICAL)!.tier as 1 | 2 | 3];
  await expect(record.getByText(`XP gained: ${xp}`)).toBeVisible();
  await expect(record.getByRole("progressbar", { name: "Level progress" })).toBeVisible();
  await expect(record.getByText(/^Level \d+ · \d+ of \d+ XP to Level \d+$/)).toBeVisible();

  // The Skills that became Available, each a link to its page.
  const fresh = record.getByTestId("newly-available");
  await expect(fresh.getByRole("link")).toHaveText(UNLOCKED);
  for (const item of await fresh.all()) {
    await expect(item).toContainText("Available");
    await expect(item.getByRole("link")).toHaveAttribute("href", /\/skills\//);
  }

  const next = record.getByRole("link", { name: "Continue", exact: true });
  await expect(next).toBeVisible();
  await expect(next).not.toHaveAttribute("href", skillPath);
  const recommended = await treeNext(page, adventureOf(page));
  await expect(next).toHaveAttribute("href", recommended.href);
  await expect(record.locator(".summary-next")).toHaveText(recommended.text);
  // The reason is given only when the recommendation is not one of the unlocked Skills.
  const unlockedHrefs = await fresh
    .getByRole("link")
    .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  await expect(record.locator(".summary-why")).toHaveCount(
    unlockedHrefs.includes(recommended.href) ? 0 : 1,
  );
  await expect(record.getByRole("link", { name: "View Skill Tree" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Attempt history" })).toHaveCount(0);

  // The Completion and reflection are on the Completed Skill's page after a reload.
  await page.reload();
  await expect(page.getByTestId("completion-record")).toContainText("I committed two files.");
  await expect(page.getByRole("heading", { name: "Attempt history" })).toHaveCount(0);

  await next.click();
  await page.waitForURL((url) => url.pathname !== skillPath && /\/(skills|boss)/.test(url.pathname));

  expect(pageErrors).toEqual([]);
});

test("after Loops, the summary, the Skill Tree and the Dashboard name one next step", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, "Python Basics");
  const adventureId = adventureOf(page);
  const skillName = (id: string) => pythonBasics.outline.skills.find((s) => s.id === id)!.name;
  try {
    // Everything before Loops.
    await completeSkills(
      adventureId,
      [0, 1, 2, 3, 4].map((position) => [position, "verified"]),
    );
    await page.reload();
    await page.getByRole("link", { name: skillName("loops"), exact: true }).click();
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    const record = page.getByTestId("completion-record");
    await expect(record.getByRole("heading", { name: "Quest completed" })).toBeVisible();

    // Loops unlocks Functions, but an earlier Skill is still waiting: it comes next.
    const expected = `Recommended next: ${skillName("dicts-and-sets")}`;
    await expect(record.getByTestId("newly-available").getByRole("link")).toHaveText([
      skillName("functions"),
    ]);
    await expect(record.locator(".summary-next")).toHaveText(expected);
    await expect(record.locator(".summary-why")).toHaveText(
      "SkillForge recommends the earliest Available Skill in the tree, so foundations come " +
        "first. You can also open the newly unlocked Skills from their links above.",
    );
    const tree = await treeNext(page, adventureId);
    expect(tree.text).toBe(expected);
    await expect(record.getByRole("link", { name: "Continue", exact: true })).toHaveAttribute(
      "href",
      tree.href,
    );
    await page.goto("/");
    await expect(page.locator(`#next-${adventureId}`)).toHaveText(expected);
  } finally {
    await deleteAdventure(adventureId);
  }
});

test("a Completed Knowledge Skill's page shows a Verified summary with Continue", async ({
  page,
}) => {
  await startAndPass(page);
  await page.goto(page.url());
  await expect(page.getByText("You have already Completed this Skill.")).toBeVisible();
  const record = page.getByTestId("completion-record");
  await expect(record).toContainText("Verified");
  await expect(record).toContainText(/XP earned: \d+/);
  await expect(record.getByRole("link", { name: "Continue", exact: true })).toBeVisible();
});

test("the passing summary has no serious accessibility violations and fits 375px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await startAndPass(page);
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);

  // Expanded, every correct option and Rationale is still accessible and fits.
  for (const summary of await page.locator("details.review-item > summary").all()) {
    await summary.click();
  }
  await expect(page.locator("details.review-item[open]")).toHaveCount(QUESTIONS.length);
  await expectNoSeriousViolations(page);
  await expectNoHorizontalScroll(page);
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("reward moments animate once, and never loop", async ({ page }) => {
    await startAndPass(page);
    const feedback = page.locator('section[aria-labelledby="feedback-heading"]');
    const bar = feedback.locator(".level-bar");
    await expect.poll(async () => (await animation(bar)).name).toBe("bar-grow");
    expect((await animation(bar)).count).toBe("1");
    const fresh = feedback.getByTestId("newly-available").first();
    expect((await animation(fresh)).count).toBe("1");
    const xp = feedback.locator(".xp-reward .xp-gain");
    expect((await animation(xp)).count).toBe("1");
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("reward moments are static", async ({ page }) => {
    await startAndPass(page);
    const feedback = page.locator('section[aria-labelledby="feedback-heading"]');
    for (const target of [
      feedback.locator(".level-bar"),
      feedback.locator(".xp-reward .xp-gain"),
      feedback.getByTestId("newly-available").first(),
    ]) {
      await expect(target).toBeVisible();
      await expect.poll(async () => (await animation(target)).name).toBe("none");
    }
  });
});
