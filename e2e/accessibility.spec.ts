import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { completeBossQuest, completeSkills } from "./complete-skills";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { pressAndCheckFocus, tabTo } from "./laptop-and-keyboard";
import { inspectorAction, openSkill, selectFromList, showList } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { inBothThemes } from "./themes";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL_COUNT = sampleGitBasics.outline.skills.length;
const FIRST_SKILL = sampleGitBasics.outline.skills.find(
  (s) => s.prerequisites.length === 0 && s.questType === "knowledge",
)!;
const PRACTICAL = "Staging and Committing";

async function startTree(page: Page) {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
}

/** Opens the first Skill's Knowledge Quest and answers every question correctly. */
async function passFirstSkill(page: Page) {
  // The Skill's node on the map (the default view).
  await page
    .getByTestId("skill-graph")
    .getByRole("button", { name: new RegExp(`^${FIRST_SKILL.name} `) })
    .click();
  // Selecting opens the inspector; its action opens the Lesson.
  await inspectorAction(page).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const quest = sampleGitBasics.skills[FIRST_SKILL.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(correct.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  // The result takes focus (after the level-up dialog, where one opens).
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeFocused();
}

/** WCAG 2.2 AA rules; only serious and critical violations fail. */
async function expectNoSeriousViolations(page: Page, state = "", scheme = "") {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  const where = state ? `${state} [${scheme}]: ` : "";
  expect(
    serious.map((v) => `${where}${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

/** The same check at the current state, in light and then in dark. */
function expectNoSeriousViolationsInBothThemes(page: Page, state: string) {
  return inBothThemes(page, (scheme) => expectNoSeriousViolations(page, state, scheme));
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("with the keyboard only", () => {
  // The level-up dialog is dismissed by keyboard here, not by the fixture's click.
  test.use({ dismissLevelUp: false });

  test("starts a Starter Tree, passes its next Skill and continues", async ({ page }) => {
    test.setTimeout(120_000);
    await deleteAdventures();
    await page.goto("/");
    const start = page.getByRole("button", { name: `Start ${TREE_TITLE}` });
    // Waits for hydration, so no key press is lost.
    await expect
      .poll(() => start.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))))
      .toBe(true);
    await tabTo(page, start);
    // Back and forth once, so Shift+Tab is covered.
    await pressAndCheckFocus(page, "Shift+Tab");
    await tabTo(page, start);
    await startStarterTree(page, TREE_TITLE, () => page.keyboard.press("Enter"));

    await tabTo(page, page.locator(".tree-bar").getByRole("link", { name: "Continue" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    const skillPath = new URL(page.url()).pathname;
    const skillName = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
    const skill = sampleGitBasics.outline.skills.find((s) => s.name === skillName)!;
    const quest = sampleGitBasics.skills[skill.id].quest;
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    expect(quest.questions).toHaveLength(5);

    await tabTo(page, page.getByRole("link", { name: "Go to the Quest" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#quest-heading$/);

    for (const q of quest.questions) {
      const group = page.getByRole("group", { name: plainText(q.text), exact: true });
      await tabTo(page, group.getByRole("radio").first());
      const correct = group.getByRole("radio", {
        name: plainText(q.options.find((o) => o.correct)!.text),
        exact: true,
      });
      for (let i = 1; i < q.options.length; i++) {
        if (await correct.evaluate((el) => el === document.activeElement)) break;
        await pressAndCheckFocus(page, "ArrowDown");
      }
      await pressAndCheckFocus(page, "Space");
      await expect(correct).toBeChecked();
    }

    await tabTo(page, page.getByRole("button", { name: "Submit answers" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
    const levelUp = page.locator("dialog.level-up[open]");
    if (await levelUp.isVisible()) {
      await tabTo(page, levelUp.getByRole("button", { name: "Continue" }));
      await page.keyboard.press("Enter");
      await expect(levelUp).toHaveCount(0);
    }

    await tabTo(page, page.locator(".summary-actions").getByRole("link", { name: "Continue" }));
    await page.keyboard.press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).not.toBe(skillPath);
    await expect(page).toHaveURL(/\/skills\//);
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(skillName);
  });
});

{
test("axe: Dashboard, Skill Tree (List and graph) and Quest screen with feedback", async ({
  page,
}) => {
  // A long journey with several axe scans: slower machines need more than the default.
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  await expectNoSeriousViolationsInBothThemes(page, "Dashboard");

  // The Map is the default view.
  await startTree(page);
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  await expect(page.getByTestId("skill-graph")).not.toHaveClass(/skill-graph-pending/);
  await expectNoSeriousViolationsInBothThemes(page, "Skill Tree map");

  // The shortcut list over the map.
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await expectNoSeriousViolationsInBothThemes(page, "shortcuts dialog");
  await page.keyboard.press("Escape");

  // A node hovered (its connections highlighted).
  await page.locator(".skill-node-recommended").hover();
  await expectNoSeriousViolationsInBothThemes(page, "hovered node");

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expectNoSeriousViolationsInBothThemes(page, "List");
  await expect(page.locator(".list-row").first()).toBeVisible();
  // A Skill selected (the inspector open).
  await selectFromList(page, FIRST_SKILL.name);
  await expectNoSeriousViolationsInBothThemes(page, "List with a Skill selected");
  await inspectorAction(page).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible({
    timeout: 20_000,
  });
  await expectNoSeriousViolationsInBothThemes(page, "Quest screen");

  // Feedback state: choose a wrong option for every question.
  const quest = sampleGitBasics.skills[FIRST_SKILL.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const wrong = q.options.find((o) => !o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(wrong.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeFocused();
  await expectNoSeriousViolationsInBothThemes(page, "Quest screen with feedback");
});
}

// Home (ticket 08): each state, in both themes, with no axe violation of any impact.
{
  test.describe("Home states, in both themes", () => {
    test("a first visit, at desktop and phone width", async ({ page }) => {
      await deleteAdventures();
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 375, height: 800 },
        { width: 320, height: 640 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto("/");
        await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
        await expectNoViolations(page, `first visit, ${viewport.width}px`);
        await expectNoHorizontalScroll(page);
      }
    });

    test("a returning Learner, a row menu open, copies, and all Conquered", async ({ page }) => {
      test.setTimeout(120_000);
      await deleteAdventures();
      await page.setViewportSize({ width: 1440, height: 900 });
      await startTree(page);
      const adventureId = new URL(page.url()).pathname.split("/").pop()!;
      await page.goto("/");
      await expect(page.getByTestId("continue-panel")).toBeVisible();
      await expectNoViolations(page, "returning Learner");

      await page
        .getByRole("button", { name: /^More actions for / })
        .first()
        .click();
      await expect(page.getByRole("button", { name: /^Rename / })).toBeVisible();
      await expectNoViolations(page, "row menu open");
      await page.keyboard.press("Escape");

      // Two copies of one Starter Tree.
      await page.getByRole("button", { name: `Start again ${TREE_TITLE}` }).click();
      await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), {
        timeout: 30_000,
      });
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Your Adventures" }).locator("li")).toHaveCount(2);
      await expectNoViolations(page, "two copies of one Starter Tree");

      // Rows share one set of column tracks: progress, "Last played" and the menu line up.
      const rows = page.getByRole("region", { name: "Your Adventures" }).locator("li.adv-row");
      const edges = await rows.evaluateAll((els) => {
        const list = els[0].parentElement!.getBoundingClientRect();
        return {
          listRight: list.right,
          rows: els.map((el) => ({
            progress: el.querySelector(".adv-row-progress")!.getBoundingClientRect().left,
            meta: el.querySelector(".adv-row-meta")!.getBoundingClientRect().left,
            menuLeft: el.querySelector(".adv-row-menu")!.getBoundingClientRect().left,
            menuRight: el.querySelector(".adv-row-menu")!.getBoundingClientRect().right,
          })),
        };
      });
      expect(edges.rows.length).toBe(2);
      for (const key of ["progress", "meta", "menuLeft"] as const) {
        expect(Math.abs(edges.rows[0][key] - edges.rows[1][key])).toBeLessThanOrEqual(1);
      }
      for (const row of edges.rows) {
        expect(Math.abs(row.menuRight - edges.listRight)).toBeLessThanOrEqual(1);
      }
      // The Starter Tree buttons end at one right edge, "Start again" included.
      const buttonRights = await page
        .locator(".starter-row .btn")
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
      expect(buttonRights.length).toBeGreaterThan(1);
      for (const right of buttonRights) {
        expect(Math.abs(right - buttonRights[0])).toBeLessThanOrEqual(1);
      }

      // The phone, with the Continue panel first, and the narrowest width.
      await page.setViewportSize({ width: 375, height: 800 });
      await expectNoViolations(page, "two copies, phone");
      await expectNoHorizontalScroll(page);
      await page.setViewportSize({ width: 320, height: 640 });
      await expectNoHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });

      // Every Adventure Conquered.
      await deleteAdventures();
      await startTree(page);
      const conqueredId = new URL(page.url()).pathname.split("/").pop()!;
      await completeSkills(
        conqueredId,
        sampleGitBasics.outline.skills.map((_, position) => [position, "verified"]),
      );
      await completeBossQuest(conqueredId);
      await page.goto("/");
      await expect(page.getByTestId("continue-panel")).toContainText("Every Adventure is Conquered");
      await expectNoViolations(page, "all Conquered");
      expect(adventureId).not.toBe(conqueredId);
      await deleteAdventures();
    });
  });
}

/** WCAG 2.2 AA rules; a violation of any impact fails. */
function expectNoViolations(page: Page, state: string) {
  return inBothThemes(page, async (scheme) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${state} [${scheme}]: ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

{
  test.describe("Skill page states, in both themes", () => {
    test("axe finds nothing on a Knowledge Quest page, its results, a Practical Quest and its result", async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await startTree(page);
      const treeUrl = page.url();
      await openSkill(page, FIRST_SKILL.name);
      await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
      await expectNoViolations(page, "Knowledge Quest page");

      // The same page on a phone, with the questions in view (before any Attempt).
      await page.setViewportSize({ width: 375, height: 800 });
      await page.reload();
      await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
      await page.locator("li.question-card").first().scrollIntoViewIfNeeded();
      await expectNoViolations(page, "Knowledge Quest page, phone");
      await page.setViewportSize({ width: 1440, height: 900 });

      const quest = sampleGitBasics.skills[FIRST_SKILL.id].quest;
      if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
      const answerAll = async (correctly: boolean) => {
        for (const q of quest.questions) {
          const option = q.options.find((o) => Boolean(o.correct) === correctly)!;
          await page
            .getByRole("group", { name: plainText(q.text), exact: true })
            .getByRole("radio", { name: plainText(option.text), exact: true })
            .check();
        }
        await page.getByRole("button", { name: "Submit answers" }).click();
      };

      // The failed result, once its refresh has settled.
      await answerAll(false);
      const failed = page.getByRole("region", { name: "Quest not passed" });
      await expect(failed).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
      await expect(page.getByTestId("attempt-history").getByRole("listitem").first()).toBeVisible();
      await expectNoViolations(page, "failed result");

      // The passed result with Newly Available Skills.
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByRole("button", { name: "Submit answers" })).toBeVisible();
      await answerAll(true);
      const passed = page.getByRole("region", { name: "Quest passed" });
      await expect(passed.getByTestId("newly-available").first()).toBeVisible();
      await expect(page.getByTestId("attempt-history").getByRole("listitem").first()).toBeVisible();
      await expectNoViolations(page, "passed result");

      // A Practical Quest page, then its Self-reported result.
      await page.goto(treeUrl);
      await openSkill(page, PRACTICAL);
      await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
      await expectNoViolations(page, "Practical Quest page");
      await page.getByLabel("Reflection (optional)").fill("Staged and committed a file.");
      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      const record = page.getByTestId("completion-record");
      await expect(record).toContainText("Self-reported");
      await expectNoViolations(page, "Practical Quest result");
    });
  });
}

{
  test.describe("Boss Quest and progress moments, in both themes", () => {
    test.use({ dismissLevelUp: false });

    test("axe finds nothing on the Boss Quest, its Conquered moment and the Level-up dialog", async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteAdventures();
      await startTree(page);
      const treePath = new URL(page.url()).pathname;
      await completeSkills(
        treePath.split("/").pop()!,
        sampleGitBasics.outline.skills.map((_, position) => [position, "verified"]),
      );
      await page.goto(`${treePath}/boss`);
      await expect(page.getByTestId("boss-step-1")).toContainText("Available");
      await expectNoViolations(page, "Boss Quest");

      const questions = sampleGitBasics.bossQuest.questions;
      for (const q of questions) {
        const correct = q.options.find((o) => o.correct)!;
        await page
          .getByRole("group", { name: plainText(q.text), exact: true })
          .getByRole("radio", { name: plainText(correct.text), exact: true })
          .check();
      }
      await page.getByRole("button", { name: "Submit answers" }).click();
      await expect(page.getByTestId("boss-step-1")).toContainText("Passed");
      await expectNoViolations(page, "Boss Quest passed");

      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      const celebration = page.getByTestId("celebration");
      await expect(celebration).toBeVisible();
      // Once its 600 ms fade-in has settled: axe reads colours mid-fade as washed out.
      await page.waitForTimeout(900);
      await expectNoViolations(page, "Conquered moment");
      // The same moment on a phone.
      await page.setViewportSize({ width: 375, height: 800 });
      await celebration.scrollIntoViewIfNeeded();
      await expectNoViolations(page, "Conquered moment, phone");
      await expectNoHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });

      // The Level-up dialog: from no XP, one Verified Skill, then a Practical Quest.
      await deleteAdventures();
      await startTree(page);
      await completeSkills(page.url().split("/").pop()!, [[0, "verified"]]);
      await page.reload();
      await openSkill(page, PRACTICAL, { exact: true });
      await page.getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
      const dialog = page.locator("dialog.level-up[open]");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeFocused();
      await expectNoViolations(page, "Level-up dialog");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("#feedback-heading")).toBeFocused();
    });
  });
}

test.describe("system pages at narrow widths, signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const width of [320, 375]) {
    test(`no sideways scroll at ${width}px on sign-in, its error and not-found`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      for (const path of ["/sign-in", "/sign-in?error=callback", "/no-such-page"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expectNoHorizontalScroll(page);
      }
    });
  }
});

for (const width of [320, 375]) {
  test(`no sideways scroll at ${width}px on the account page and not-found, signed in`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const path of ["/account", "/no-such-page"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });
}

test("a page change moves focus to the new page's heading, the first load does not", async ({
  page,
}) => {
  await startTree(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

  const heading = page.getByRole("heading", { level: 1 });
  // Dashboard to Adventure, with the mouse: focused, with no focus ring.
  await page
    .getByRole("region", { name: "Your Adventures" })
    .getByRole("link", { name: TREE_TITLE, exact: true })
    .first()
    .click();
  await expect(heading).toHaveText(TREE_TITLE);
  await expect(heading).toBeFocused();
  expect(await heading.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");

  // Adventure to Skill (from the inspector's action).
  await openSkill(page, FIRST_SKILL.name);
  await expect(heading).toHaveText(FIRST_SKILL.name);
  await expect(heading).toBeFocused();

  // Skill back to the Adventure (a preserved page), then on to the Dashboard.
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(heading).toHaveText(TREE_TITLE);
  await expect(heading).toBeFocused();
  await page.getByRole("link", { name: "Your Adventures" }).click();
  await expect(heading).toHaveText("Home");
  await expect(heading).toBeFocused();

  // Back to the Adventure, then to the Locked Boss Quest from the List view's card.
  await page.goBack();
  await expect(heading).toHaveText(TREE_TITLE);
  await expect(heading).toBeFocused();
  await showList(page);
  await page.getByTestId("list-row-boss").click();
  await inspectorAction(page).click();
  await expect(heading).toHaveText(/^Boss Quest: /);
  await expect(heading).toBeFocused();
  await expect(page.getByText("The Boss Quest is Locked.")).toBeVisible();
});

test("the graph is reachable by keyboard, named, and selects with Enter", async ({ page }) => {
  await startTree(page);
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  const node = page.getByTestId("skill-graph").getByRole("button", {
    name: new RegExp(`^${FIRST_SKILL.name} (Recommended next|Available) T\\d · \\d+ XP$`),
  });
  await expect(node).toBeVisible();
  // A key press first, so the browser treats focus as keyboard focus.
  await page.keyboard.press("Tab");
  await node.focus();
  await expect(node).toBeFocused();
  const outline = await node.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  const inspector = page.getByTestId("inspector");
  await expect(inspector.getByRole("link", { name: "Start Lesson" })).toBeVisible();
  // Esc closes it and focus returns to the node.
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(node).toBeFocused();

  // A Locked Skill's button takes Enter and shows its Needs.
  const locked = page
    .getByTestId("skill-graph")
    .getByRole("button", { name: / Locked T\d · \d+ XP$/ })
    .first();
  await locked.focus();
  await page.keyboard.press("Enter");
  await expect(inspector.getByRole("region", { name: "Needs" })).toBeVisible();

  // So does the Locked Boss Quest.
  const boss = page
    .getByTestId("skill-graph")
    // The title is the Boss Quest's name alone; the state line says "Boss Quest" once.
    .getByRole("button", { name: /^(?!Boss Quest: ).+ Boss Quest · Locked \+500 XP$/ });
  await boss.focus();
  await expect(boss).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(inspector.getByRole("heading", { level: 2, name: /^Boss Quest: / })).toBeVisible();
  await expect(inspector).toContainText("+500 XP");
  await expectNoSeriousViolations(page);
});

test("every Skill shows its state as text with an icon, in the List view and the graph", async ({
  page,
}) => {
  await startTree(page);
  const treeUrl = page.url();
  // One Skill Completed, so Locked, Available and Completed all appear.
  await passFirstSkill(page);
  await page.goto(treeUrl);
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toBeVisible();

  const seen = new Set<string>();
  const stateText = /^(Locked|Available|Completed)\b/;

  // List view: each Skill's row has the state as visible text, next to an icon.
  await page.getByRole("button", { name: "List", exact: true }).click();
  // Every Skill's row, and the Boss Quest's.
  const rows = page.locator(".list-row");
  await expect(rows).toHaveCount(SKILL_COUNT + 1);
  for (const row of await rows.all()) {
    if ((await row.getAttribute("data-testid")) === "list-row-boss") continue;
    const label = row.locator(".list-row-state");
    await expect(label).toBeVisible();
    await expect(row.locator("svg[aria-hidden='true']")).toHaveCount(1);
    const text = (await label.innerText()).trim();
    seen.add(text.startsWith("Recommended") ? "Available" : text.match(stateText)![1]);
  }
  expect([...seen].sort()).toEqual(["Available", "Completed", "Locked"]);

  // Graph view: the same for every Skill node.
  await page.getByRole("button", { name: "Map", exact: true }).click();
  const nodes = page.locator("[data-testid^='skill-node-']");
  await expect(nodes).toHaveCount(SKILL_COUNT);
  for (const node of await nodes.all()) {
    const label = node.locator(".node-state");
    await expect(label).toBeVisible();
    await expect(label).toHaveText(/^(Locked|Available|Recommended next|Completed)/);
    await expect(node.locator("svg.node-icon[aria-hidden='true']")).toHaveCount(1);
  }
});

test("Available shows a ready-to-start icon, never a lock; Locked and Completed differ too", async ({
  page,
}) => {
  await startTree(page);
  const treeUrl = page.url();
  await passFirstSkill(page);
  await page.goto(treeUrl);
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toBeVisible();

  // In the List, each row's icon follows its state.
  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.locator(".tree-list");
  await expect(list.locator(".list-row-available svg.lucide-circle-play").first()).toBeVisible();
  await expect(list.locator(".list-row-available svg.lucide-lock")).toHaveCount(0);
  await expect(list.locator(".list-row-locked svg.lucide-lock").first()).toBeVisible();
  await expect(list.locator(".list-row-completed svg.lucide-circle-check").first()).toBeVisible();
  // The Boss Quest is Locked until every Skill is Completed, so its row shows a trophy.
  await expect(page.getByTestId("list-row-boss").locator("svg.lucide-trophy")).toBeVisible();
  await expectNoSeriousViolations(page);

  // On the map the icons are on the nodes: play for Available, lock, check; never a lock
  // on an Available node.
  await page.getByRole("button", { name: "Map", exact: true }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph).toBeVisible();
  await expect(graph.locator(".skill-node-available svg.lucide-circle-play").first()).toBeVisible();
  await expect(graph.locator(".skill-node-available svg.lucide-lock")).toHaveCount(0);
  await expect(graph.locator(".skill-node-locked svg.lucide-lock").first()).toBeVisible();
  await expect(graph.locator(".skill-node-completed svg.lucide-circle-check").first()).toBeVisible();
});

test.describe("at phone width", () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test("the List is the default, nothing scrolls sideways, actions are reachable", async ({
    page,
  }) => {
    await page.goto("/");
    await expectNoHorizontalScroll(page);
    await startTree(page);
    await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("skill-graph")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Boss Quest" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoSeriousViolationsInBothThemes(page, "phone List");

    // The navigation drawer open.
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expectNoSeriousViolationsInBothThemes(page, "phone drawer");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);

    // A row's sheet with its backdrop.
    await selectFromList(page, FIRST_SKILL.name);
    await expect(page.getByTestId("sheet-backdrop")).toBeVisible();
    await expectNoSeriousViolationsInBothThemes(page, "phone sheet with backdrop");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("sheet-backdrop")).toHaveCount(0);

    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoSeriousViolationsInBothThemes(page, "phone Map");

    await openSkill(page, FIRST_SKILL.name);
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit answers" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test("the delete confirmation takes focus, closes with Escape and returns focus", async ({
  page,
}) => {
  await startTree(page);
  await page.goto("/");
  // The row's menu opens with Enter; Tab reaches Rename, then Delete.
  const trigger = page.getByRole("button", { name: `More actions for ${TREE_TITLE}` }).first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: `Rename ${TREE_TITLE}` }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: `Delete ${TREE_TITLE}` }).first()).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("the Practical Quest confirmation takes focus, closes with Escape and returns focus", async ({
  page,
}) => {
  await startTree(page);
  const treeUrl = page.url();
  await passFirstSkill(page);
  await page.goto(treeUrl);
  await openSkill(page, PRACTICAL);
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();

  const trigger = page.getByRole("button", { name: "Mark as done" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  // Escape recorded nothing.
  await expect(page.getByTestId("completion-record")).toHaveCount(0);
});

test.describe("the public pages, signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const PAGES = ["/", "/demo", "/demo/skills/running-python", "/demo/skills/loops", "/privacy"];

  /** axe with its default rules, in light and in dark. */
  const expectNoDefaultViolations = (page: Page, state: string) =>
    inBothThemes(page, async (scheme) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${state} [${scheme}] ${v.id}: ${v.nodes.map((n) => n.target)}`)).toEqual(
        [],
      );
    });

  {
    test("the landing page with a Skill selected, in both themes: no axe violations", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await page.getByTestId("skill-node-running-python").getByRole("button").click();
      await expect(page.getByTestId("inspector")).toBeVisible();
      await expectNoDefaultViolations(page, "landing page with a Skill selected");
    });
  }

  for (const width of [320, 375, 768, 1440]) {
    test(`at ${width}px, in both themes: no axe violations, no sideways scroll, headings in order`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        if (path === "/") {
          // The map on wider screens, the List on phones.
          await expect(
            width <= 760
              ? page.getByTestId("list-row-running-python")
              : page.getByTestId("skill-node-running-python"),
          ).toBeVisible();
        }
        await expectNoDefaultViolations(page, `${path} at ${width}px`);
        await expectNoHorizontalScroll(page);
        const levels = await page
          .locator("h1, h2, h3, h4, h5, h6")
          .filter({ visible: true })
          .evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
        expect(levels[0]).toBe(1);
        levels.forEach((level, i) => expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1));
        if (path === "/demo") {
          await page.getByRole("button", { name: "Map", exact: true }).click();
          await expect(page.getByTestId("skill-graph")).toBeVisible();
          await expectNoHorizontalScroll(page);
        }
      }
    });
  }

  test("keyboard focus is visible on the calls to action", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Sign in to start", "Explore the demo"]) {
      const link = page.getByRole("link", { name });
      await tabTo(page, link);
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    }
  });
});
