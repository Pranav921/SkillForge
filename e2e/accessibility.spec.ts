import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { pressAndCheckFocus, tabTo } from "./laptop-and-keyboard";
import { startStarterTree } from "./start-starter-tree";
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
  await page.getByRole("link", { name: FIRST_SKILL.name }).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const quest = sampleGitBasics.skills[FIRST_SKILL.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: correct.text, exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit Attempt" }).click();
  // The result takes focus (after the level-up dialog, where one opens).
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeFocused();
}

/** WCAG 2.2 AA rules; only serious and critical violations fail. */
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

    await tabTo(page, page.locator(".adventure-next").getByRole("link", { name: "Continue" }));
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
      const group = page.getByRole("group", { name: q.text, exact: true });
      await tabTo(page, group.getByRole("radio").first());
      const correct = group.getByRole("radio", {
        name: q.options.find((o) => o.correct)!.text,
        exact: true,
      });
      for (let i = 1; i < q.options.length; i++) {
        if (await correct.evaluate((el) => el === document.activeElement)) break;
        await pressAndCheckFocus(page, "ArrowDown");
      }
      await pressAndCheckFocus(page, "Space");
      await expect(correct).toBeChecked();
    }

    await tabTo(page, page.getByRole("button", { name: "Submit Attempt" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
    const levelUp = page.locator("dialog.level-up[open]");
    if (await levelUp.isVisible()) {
      await tabTo(page, levelUp.getByRole("button", { name: "Close" }));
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

test("axe: Dashboard, Skill Tree (List and graph) and Quest screen with feedback", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  await expectNoSeriousViolations(page);

  await startTree(page);
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Graph view" }).click();
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  await expectNoSeriousViolations(page);

  // The graph in full screen.
  const fullScreen = page.getByRole("button", { name: "Full screen" });
  await fullScreen.click();
  await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
  await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(1);
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");
  await expect(page.locator(".skill-graph-fullscreen")).toHaveCount(0);
  await expect(fullScreen).toBeFocused();

  await page.getByRole("button", { name: "List view" }).click();
  await page.getByRole("link", { name: FIRST_SKILL.name }).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  await expectNoSeriousViolations(page);

  // Feedback state: choose a wrong option for every question.
  const quest = sampleGitBasics.skills[FIRST_SKILL.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const wrong = q.options.find((o) => !o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: wrong.text, exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit Attempt" }).click();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeFocused();
  await expectNoSeriousViolations(page);
});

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

  // Adventure to Skill.
  await page.getByRole("link", { name: FIRST_SKILL.name }).click();
  await expect(heading).toHaveText(FIRST_SKILL.name);
  await expect(heading).toBeFocused();

  // Skill back to the Adventure (a preserved page), then on to the Dashboard.
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(heading).toHaveText(TREE_TITLE);
  await expect(heading).toBeFocused();
  await page.getByRole("link", { name: "Your Adventures" }).click();
  await expect(heading).toHaveText("Learn one Quest at a time");
  await expect(heading).toBeFocused();

  // Back to the Adventure, then to the Locked Boss Quest from the List view's card.
  await page.goBack();
  await expect(heading).toHaveText(TREE_TITLE);
  await expect(heading).toBeFocused();
  await page.getByRole("link", { name: "See what the Boss Quest needs" }).click();
  await expect(heading).toHaveText(/^Boss Quest: /);
  await expect(heading).toBeFocused();
  await expect(page.getByText("The Boss Quest is Locked.")).toBeVisible();
});

test("the graph is reachable by keyboard, named, and opens with Enter", async ({ page }) => {
  await startTree(page);
  await page.getByRole("button", { name: "Graph view" }).click();
  const node = page.getByTestId("skill-graph").getByRole("link", {
    name: new RegExp(`^${FIRST_SKILL.name}, Available, Tier \\d+, \\d+ XP$`),
  });
  await expect(node).toBeVisible();
  // A key press first, so the browser treats focus as keyboard focus.
  await page.keyboard.press("Tab");
  await node.focus();
  await expect(node).toBeFocused();
  const outline = await node.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/skills\//);

  // A Locked Skill's button takes Enter and shows its Prerequisites.
  await page.goBack();
  await page.getByRole("button", { name: "Graph view" }).click();
  const locked = page
    .getByTestId("skill-graph")
    .getByRole("button", { name: /, Locked, Tier \d+, \d+ XP$/ })
    .first();
  await locked.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("locked-prerequisites")).toContainText("needs first");

  // So does the Locked Boss Quest.
  const boss = page
    .getByTestId("skill-graph")
    .getByRole("button", { name: /^Boss Quest: .*, Locked$/ });
  await boss.focus();
  await expect(boss).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("locked-prerequisites")).toHaveText(
    "Boss Quest: every Skill must be Completed first.",
  );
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
  const rows = page.locator("section[aria-labelledby^='group-'] li");
  await expect(rows).toHaveCount(SKILL_COUNT);
  for (const row of await rows.all()) {
    const label = row.locator("span.inline-flex", { hasText: stateText }).first();
    await expect(label).toBeVisible();
    await expect(label.locator("svg[aria-hidden='true']")).toHaveCount(1);
    seen.add((await label.innerText()).trim().match(stateText)![1]);
  }
  expect([...seen].sort()).toEqual(["Available", "Completed", "Locked"]);

  // Graph view: the same for every Skill node.
  await page.getByRole("button", { name: "Graph view" }).click();
  const nodes = page.locator("[data-testid^='skill-node-']");
  await expect(nodes).toHaveCount(SKILL_COUNT);
  for (const node of await nodes.all()) {
    const label = node.locator("span.inline-flex", { hasText: stateText }).first();
    await expect(label).toBeVisible();
    await expect(label.locator("svg[aria-hidden='true']")).toHaveCount(1);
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

  const badges = (scope: Locator, state: string) =>
    scope.locator(`span.badge[data-state='${state}']`);
  const expectStateIcons = async (scope: Locator) => {
    const available = badges(scope, "available");
    await expect(available.first()).toContainText("Available");
    for (const badge of await available.all()) {
      await expect(badge.locator("svg[data-icon='circle-play']")).toHaveCount(1);
      await expect(badge.locator("svg[data-icon='lock']")).toHaveCount(0);
    }
    await expect(badges(scope, "locked").first().locator("svg[data-icon='lock']")).toHaveCount(1);
    await expect(badges(scope, "locked").first()).toHaveClass(/badge-locked/);
    await expect(
      badges(scope, "completed").first().locator("svg[data-icon='circle-check']"),
    ).toHaveCount(1);
    // The Boss Quest is Locked until every Skill is Completed, so its badge shows the lock.
    await expect(scope.locator("svg[data-icon='lock']").first()).toBeVisible();
  };

  await expectStateIcons(page.locator("main"));
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: "Graph view" }).click();
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  await expectStateIcons(page.getByTestId("skill-graph"));
});

test.describe("at phone width", () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test("the List view is the default, nothing scrolls sideways, actions are reachable", async ({
    page,
  }) => {
    await page.goto("/");
    await expectNoHorizontalScroll(page);
    await startTree(page);
    await expect(page.getByTestId("skill-graph")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("heading", { name: "Boss Quest" })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.getByRole("button", { name: "Graph view" }).click();
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "List view" }).click();

    await page.getByRole("link", { name: FIRST_SKILL.name }).click();
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit Attempt" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test("the delete confirmation takes focus, closes with Escape and returns focus", async ({
  page,
}) => {
  await startTree(page);
  await page.goto("/");
  const trigger = page.getByRole("button", { name: `Delete ${TREE_TITLE}` }).first();
  await trigger.focus();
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
  await page.getByRole("link", { name: PRACTICAL }).click();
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

  for (const width of [375, 768, 1440]) {
    test(`at ${width}px: no axe violations, no sideways scroll, headings in order`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        if (path === "/") await expect(page.getByTestId("skill-node-running-python")).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target)}`)).toEqual(
          [],
        );
        await expectNoHorizontalScroll(page);
        const levels = await page
          .locator("h1, h2, h3, h4, h5, h6")
          .filter({ visible: true })
          .evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
        expect(levels[0]).toBe(1);
        levels.forEach((level, i) => expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1));
        if (path === "/demo") {
          await page.getByRole("button", { name: "Graph view" }).click();
          await expect(page.getByTestId("skill-graph")).toBeVisible();
          await expectNoHorizontalScroll(page);
        }
      }
    });
  }

  test("keyboard focus is visible on the calls to action", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Sign in to start", "Explore an example"]) {
      const link = page.getByRole("link", { name });
      await tabTo(page, link);
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    }
  });
});
