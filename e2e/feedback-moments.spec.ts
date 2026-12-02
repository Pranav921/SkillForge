import { type Locator, type Page } from "@playwright/test";
import { completeSkills } from "./complete-skills";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

// The level-up dialog is checked here, so it must not be dismissed automatically.
test.use({ dismissLevelUp: false });

const TREE_TITLE = "Sample: Git Basics";
const SKILL_COUNT = sampleGitBasics.outline.skills.length;
const BOSS_QUESTIONS = sampleGitBasics.bossQuest.questions;

async function answer(page: Page, questions: readonly (typeof BOSS_QUESTIONS)[number][]) {
  for (const q of questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: correct.text, exact: true })
      .check();
  }
}

/** After the last Skill, the summary's Continue action leads to the Boss Quest. */
async function expectContinueToBoss(summary: Locator) {
  const next = summary.getByRole("link", { name: "Continue", exact: true });
  await expect(next).toHaveAttribute("href", /\/boss$/);
  await expect(summary.getByText("Recommended next: the Boss Quest")).toBeAttached();
}

/** What the browser computes for the element's animation and transition. */
function motion(locator: Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return { animation: style.animationName, transition: style.transitionDuration };
  });
}

async function expectMotion(locator: Locator, name: string, reduced: boolean) {
  if (reduced) {
    await expect.poll(async () => (await motion(locator)).animation).toBe("none");
    await expect.poll(async () => (await motion(locator)).transition).toMatch(/^0s(, 0s)*$/);
  } else {
    await expect.poll(async () => (await motion(locator)).animation).toBe(name);
  }
}

/** From no XP, completes a Practical Quest that reaches Level 2. */
async function reachLevelTwo(page: Page) {
  // One Verified tier-1 Skill (100 XP), then the Practical Quest passes Level 2.
  await deleteAdventures();
  await page.goto("/");
  const treeUrl = await startStarterTree(page, TREE_TITLE);
  await completeSkills(new URL(treeUrl).pathname.split("/").pop()!, [[0, "verified"]]);
  await page.reload();
  await page.getByRole("link", { name: "Staging and Committing", exact: true }).click();
  await page.getByRole("button", { name: "Mark as done" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
}

test("a Practical Quest that reaches a new Level opens the level-up dialog", async ({ page }) => {
  await reachLevelTwo(page);

  const dialog = page.locator("dialog.level-up");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Level 2 reached");
  await expect(dialog).toContainText("Levels show your total progress across every Adventure.");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#feedback-heading")).toBeFocused();
  // The page's own Continue, to the next step, is the only one.
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Continue", exact: true })).toHaveCount(1);
  await expect(main.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await expect(page.getByTestId("completion-record")).toContainText("Level up! You are Level 2.");

  // Away and back within the app: the preserved summary stays, the moment is over.
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toBeVisible();
  await page.getByRole("link", { name: "Staging and Committing", exact: true }).click();
  await expect(page.getByTestId("completion-record")).toContainText("Level up! You are Level 2.");
  await expect(dialog).toHaveCount(0);
});

test("the level-up dialog's Close button closes it", async ({ page }) => {
  await reachLevelTwo(page);

  const dialog = page.locator("dialog.level-up");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#feedback-heading")).toBeFocused();
});

// Both orders of the two parts: whichever comes second conquers the Adventure.
for (const last of ["capstone", "knowledge"] as const) {
  test(`a Boss bonus that reaches a new Level, ${last} part last`, async ({ page }) => {
    // From no XP: every Skill gives 1500 XP (Level 4), and the bonus reaches Level 5.
    await deleteAdventures();
    await page.goto("/");
    await startStarterTree(page, TREE_TITLE);
    const treePath = new URL(page.url()).pathname;
    await completeSkills(
      treePath.split("/").pop()!,
      sampleGitBasics.outline.skills.map((_, position) => [position, "verified"]),
    );
    await page.goto(`${treePath}/boss`);
    await expect(page.getByTestId("header-level")).toHaveText("Level 4");

    const passKnowledge = async () => {
      await answer(page, BOSS_QUESTIONS);
      await page.getByRole("button", { name: "Submit Attempt" }).click();
      await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
    };
    const markCapstone = async () => {
      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      await expect(page.getByTestId("capstone-record")).toBeVisible();
    };
    const [first, second] =
      last === "capstone" ? [passKnowledge, markCapstone] : [markCapstone, passKnowledge];
    const dialog = page.locator("dialog.level-up");
    await first();
    await expect(page.getByTestId("celebration")).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await second();

    // One celebration: the summary takes the focus, and no dialog opens over it.
    await expect(page.locator("#celebration-heading")).toBeFocused();
    await expect(dialog).toHaveCount(0);

    const celebration = page.getByTestId("celebration");
    await expect(celebration).toBeInViewport();
    await expect(celebration).toContainText("Bonus XP gained: 500");
    await expect(celebration).toContainText("Level up! You are Level 5.");
    await expect(page.getByTestId("header-level")).toHaveText("Level 5");
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Continue" })).toHaveCount(0);
    await expect(main.getByText(/XP to Level|XP gained: 0|capstone part remains/)).toHaveCount(0);

    // Away and back within the app: the moment is not shown again.
    await celebration.getByRole("link", { name: "Back to your Adventures" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Learn one Quest at a time" }),
    ).toBeVisible();
    await page.goBack();
    await expect(celebration).toContainText("Level up! You are Level 5.");
    await expect(dialog).toHaveCount(0);

    // The moment belongs to the visit that earned the bonus.
    await page.reload();
    await expect(celebration).toContainText("You are Level 5.");
    await expect(dialog).toHaveCount(0);
  });
}

for (const reduced of [false, true]) {
  test.describe(reduced ? "with reduced motion" : "with motion", () => {
    test.use({ reducedMotion: reduced ? "reduce" : "no-preference" });

    test("the four feedback moments", async ({ page }) => {
      test.setTimeout(900_000);
      const pageErrors: string[] = [];
      page.on("pageerror", (e) => pageErrors.push(e.message));

      let sawXp = false;
      let sawAvailable = false;
      let sawLevelUp = false;
      let treeUrl = "";
      // The tests share one database, so how much XP the next Level needs is not
      // known here: play whole Adventures until a Level is reached (the first one
      // is also used for the Boss Quest below).
      for (let tree = 0; tree < 5 && !(tree > 0 && sawLevelUp); tree++) {
      await page.goto("/");
      treeUrl = await startStarterTree(page, TREE_TITLE);

      for (let played = 0; played < SKILL_COUNT; played++) {
        await page.goto(treeUrl);
        await page
          .locator("li", { hasText: "Available" })
          .getByRole("link")
          .first()
          .click();
        await page.waitForURL(/\/skills\//);
        const name = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
        const outline = sampleGitBasics.outline.skills.find((s) => s.name === name)!;
        if (outline.questType === "practical") {
          await page.getByRole("button", { name: "Mark as done" }).click();
          await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
          const record = page.getByTestId("completion-record");
          await expect(record).toContainText("Self-reported");
          if (played === SKILL_COUNT - 1) await expectContinueToBoss(record);
          continue;
        }
        const quest = sampleGitBasics.skills[outline.id].quest;
        if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");

        if (played === 0) {
          // Readability: Lesson text is at least 16px and has a limited line length.
          const body = page.getByTestId("lesson-body");
          const { size, maxWidth } = await body.evaluate((el) => {
            const style = getComputedStyle(el);
            return { size: parseFloat(style.fontSize), maxWidth: style.maxWidth };
          });
          expect(size).toBeGreaterThanOrEqual(16);
          expect(maxWidth).not.toBe("none");
        }

        await answer(page, quest.questions);
        await page.getByRole("button", { name: "Submit Attempt" }).click();
        await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();

        // Passing the last Skill makes Continue lead to the Boss Quest.
        if (played === SKILL_COUNT - 1) {
          await expectContinueToBoss(page.locator('section[aria-labelledby="feedback-heading"]'));
        }

        // The XP counter shows the new value and animates only without reduced motion.
        if (!sawXp) {
          sawXp = true;
          await expectMotion(page.getByTestId("header-xp"), "xp-pop", reduced);
        }

        // Newly Available Skills: shown as icon and text, and pulse only with motion.
        const fresh = page.getByTestId("newly-available");
        if (!sawAvailable && (await fresh.count()) > 0) {
          sawAvailable = true;
          await expect(fresh.first()).toContainText("Available");
          await expectMotion(fresh.first(), "available-pulse", reduced);
        }

        // Level-up: a modal native dialog that takes focus and gives it back.
        if ((await page.getByText(/^Level up!/).count()) > 0) {
          const dialog = page.locator("dialog.level-up");
          await expect(dialog).toBeVisible();
          await expect(dialog).toContainText(/Level \d+ reached/);
          await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
          if (!sawLevelUp) {
            sawLevelUp = true;
            await expectMotion(dialog, "dialog-in", reduced);
          }
          await page.keyboard.press("Escape");
          await expect(dialog).toBeHidden();
          await expect(page.locator("#feedback-heading")).toBeFocused();
        }
      }
      }
      expect(sawXp).toBe(true);
      expect(sawAvailable).toBe(true);
      expect(sawLevelUp).toBe(true);

      // Prerequisite lines light up once their Skill is Completed.
      await page.goto(treeUrl);
      await page.getByRole("button", { name: "Graph view" }).click();
      await expect(page.locator(".react-flow__edge.edge-lit").first()).toBeAttached();

      // The Boss Quest, then the celebration once the capstone is done.
      await page.getByRole("link", { name: "Play the Boss Quest" }).click();
      await expect(page.getByRole("heading", { level: 1, name: /Boss Quest/ })).toBeVisible();
      await answer(page, BOSS_QUESTIONS);
      await page.getByRole("button", { name: "Submit Attempt" }).click();
      await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
      await page.reload();
      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      const celebration = page.getByTestId("celebration");
      await expect(celebration).toContainText("Adventure Conquered!");
      await expectMotion(celebration, "celebrate-in", reduced);

      expect(pageErrors).toEqual([]);
    });
  });
}
