import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { completeSkills } from "./complete-skills";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { openSkill } from "./open-skill";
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
  await openSkill(page, FIRST_SKILL.name);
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
  // The map's one Recommended next node (the map is the page's default view).
  const node = tab.locator(".skill-node-recommended");
  await expect(node).toHaveCount(1);
  const text = `Recommended next: ${(await node.locator(".skill-node-name").innerText()).trim()}`;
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
  // One heading line with the score, then one facts line: XP, progress and Level.
  await expect(feedback.getByRole("heading", { name: "Quest passed" })).toContainText(
    `${QUESTIONS.length} of ${QUESTIONS.length}`,
  );
  const facts = feedback.getByTestId("result-facts");
  await expect(facts).toHaveText(/^\+100\sXP · 1 of \d+ Skills · (Level \d+|Level up! You are Level \d+), \d+ \/ \d+\sXP$/);
  await expect(facts).toContainText(/\d+ \/ \d+\sXP$/);
  // Only the numbers are mono, at the line's own size; the words are in the body font.
  const mono = await facts.evaluate((line) => {
    const lineSize = getComputedStyle(line).fontSize;
    return [line, ...line.querySelectorAll("*")]
      .filter((el) => /monospace/i.test(getComputedStyle(el).fontFamily))
      .map((el) => ({
        text: el.textContent ?? "",
        sameSize: getComputedStyle(el).fontSize === lineSize,
      }));
  });
  expect(mono.length).toBeGreaterThan(0);
  expect(mono[0].text).not.toBe(await facts.textContent());
  for (const item of mono) {
    expect(item.text).toMatch(/^[\d+/ ]+$/);
    expect(item.sameSize).toBe(true);
  }
  // The Level number is mono too; each unit stays with its number (non-breaking space), and the
  // numbers after the comma have a gap of their own, so "Level 1, 100 / 200" never reads "1,100".
  expect(mono.some((item) => /^\d+$/.test(item.text))).toBe(true);
  expect(await facts.textContent()).toMatch(/\+100\u00a0XP/);
  expect(await facts.textContent()).toMatch(/\d+ \/ \d+\u00a0XP$/);
  const gap = await facts
    .locator(".facts-after-comma")
    .evaluate((el) => parseFloat(getComputedStyle(el).marginInlineStart));
  expect(gap).toBeGreaterThanOrEqual(5);
  // The Adventure's new done/total: one Skill is Completed.
  await expect(feedback.getByTestId("adventure-progress")).toHaveText(/^1 of \d+ Skills$/);
  await expect(feedback.getByRole("progressbar")).toHaveCount(0);

  // The newly Available Skills are links that select them on the map.
  const fresh = feedback.getByTestId("newly-available");
  await expect(fresh.first()).toBeVisible();
  for (const item of await fresh.all()) {
    await expect(item.getByRole("link")).toHaveAttribute("href", /\/adventures\/[^/]+\?skill=/);
    // Icon, state word and link share one baseline.
    const tops = await item.evaluate((li) => {
      const bottoms = [li.querySelector(".badge"), li.querySelector("a")].map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el!.lastChild!);
        return range.getBoundingClientRect().bottom;
      });
      return bottoms;
    });
    expect(Math.abs(tops[0] - tops[1])).toBeLessThanOrEqual(2);
  }

  // The summary precedes the review, and the review is collapsed.
  const order = await feedback.evaluate((el) => {
    const text = el.textContent ?? "";
    return text.indexOf("Newly available") < text.indexOf("Review your answers");
  });
  expect(order).toBe(true);
  await expect(feedback.locator("details.review-item")).toHaveCount(QUESTIONS.length);
  await expect(feedback.locator("details.review-item[open]")).toHaveCount(0);
  await expect(feedback.getByRole("link", { name: "View Skill Tree" })).toBeVisible();

  // The next Skill is named once in the list and once on the button: no extra line.
  const recommended = await treeNext(page, adventureOf(page));
  await expect(feedback).not.toContainText("Recommended next");

  // The one primary action names that Skill and alone reaches its Lesson.
  const nextName = recommended.text.replace(/^Recommended next: /, "");
  await feedback.getByRole("link", { name: `Continue: ${nextName}`, exact: true }).click();
  await page.waitForURL((url) => url.pathname === recommended.href);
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
  await openSkill(page, PRACTICAL, { exact: true });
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
  await expect(record.getByTestId("result-facts")).toHaveText(
    new RegExp(`^\\+${xp}\\sXP · \\d+ of \\d+ Skills · Level \\d+(, | up)`),
  );

  // The Skills that became Available, each a link to its page.
  const fresh = record.getByTestId("newly-available");
  await expect(fresh.getByRole("link")).toHaveText(UNLOCKED);
  for (const item of await fresh.all()) {
    await expect(item).toContainText("Available");
    await expect(item.getByRole("link")).toHaveAttribute("href", /\/adventures\/[^/]+\?skill=/);
  }

  const next = record.getByRole("link", { name: /^Continue: / });
  await expect(next).toBeVisible();
  await expect(next).not.toHaveAttribute("href", skillPath);
  const recommended = await treeNext(page, adventureOf(page));
  await expect(next).toHaveAttribute("href", recommended.href);
  // No "Recommended next:" line and no paragraph explaining the difference.
  await expect(record).not.toContainText("Recommended next");
  await expect(record).not.toContainText("SkillForge recommends");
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
    await openSkill(page, skillName("loops"), { exact: true });
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    const record = page.getByTestId("completion-record");
    await expect(record.getByRole("heading", { name: "Quest completed" })).toBeVisible();

    // Loops unlocks Functions, but an earlier Skill is still waiting: it comes next.
    const expected = `Recommended next: ${skillName("dicts-and-sets")}`;
    await expect(record.getByTestId("newly-available").getByRole("link")).toHaveText([
      skillName("functions"),
    ]);
    await expect(record).not.toContainText("Recommended next");
    await expect(record).not.toContainText("SkillForge recommends");
    const tree = await treeNext(page, adventureId);
    expect(tree.text).toBe(expected);
    await expect(
      record.getByRole("link", { name: `Continue: ${skillName("dicts-and-sets")}`, exact: true }),
    ).toHaveAttribute("href", tree.href);
    await page.goto("/");
    const panel = page.getByTestId("continue-panel");
    await expect(panel.locator("#continue-next")).toHaveText(expected);
    // The panel is for this Adventure: its own Continue link points into it.
    await expect(panel.getByRole("link", { name: /^Continue: / })).toHaveAttribute(
      "href",
      new RegExp(`/adventures/${adventureId}\\?`),
    );
    // The Skill Tree links to the Skill's page; Home links to the map with that Skill selected.
    // Both carry the same Skill id.
    const treeSkillId = tree.href.split("/skills/")[1];
    expect(treeSkillId).toBeTruthy();
    await expect(
      panel.getByRole("link", { name: `Continue: ${skillName("dicts-and-sets")}` }),
    ).toHaveAttribute("href", `/adventures/${adventureId}?skill=${treeSkillId}`);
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
  await expect(record).toContainText(/\+\d+ XP/);
  await expect(record.getByRole("link", { name: /^Continue/ })).toBeVisible();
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
    // No pulse: the Skills rows themselves never animate (the map's border emphasis is
    // one-time, on return); the XP counts up once over 600 ms to its final value.
    const fresh = feedback.getByTestId("newly-available").first();
    expect((await animation(fresh)).name).toBe("none");
    const xp = feedback.locator(".xp-reward .xp-count");
    await page.waitForTimeout(800);
    const settled = (await xp.innerText()).trim();
    expect(settled).toMatch(/^[1-9]\d*$/);
    await page.waitForTimeout(800);
    await expect(xp).toHaveText(settled);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("reward moments are static", async ({ page }) => {
    await startAndPass(page);
    const feedback = page.locator('section[aria-labelledby="feedback-heading"]');
    for (const target of [feedback.getByTestId("newly-available").first()]) {
      await expect(target).toBeVisible();
      await expect.poll(async () => (await animation(target)).name).toBe("none");
    }
    // The XP shows its final value at once.
    const xp = feedback.locator(".xp-reward .xp-count");
    const first = (await xp.innerText()).trim();
    expect(first).toMatch(/^[1-9]\d*$/);
    await page.waitForTimeout(800);
    await expect(xp).toHaveText(first);
  });
});
