import type { Locator, Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { completeSkills } from "./complete-skills";
import { deleteAdventure, deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { openSkill } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import { TERMS, type Term } from "@/lib/terms";

const TREE_TITLE = "Sample: Git Basics";
const FIRST_SKILL = sampleGitBasics.outline.skills.find(
  (s) => s.prerequisites.length === 0 && s.questType === "knowledge",
)!;

async function startTree(page: Page) {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
}

const triggerFor = (scope: Page | Locator, term: Term) =>
  scope.getByRole("button", { name: `What is ${term}?`, exact: true });

const openText = (page: Page) => page.locator(".term-tip-panel:popover-open");

/** The open explanation is the trigger's, wholly inside the window and next to it. */
async function expectAttached(page: Page, trigger: Locator, term: Term) {
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(openText(page)).toHaveText(TERMS[term]);
  await expect(openText(page)).toHaveAttribute("id", (await trigger.getAttribute("aria-controls"))!);
  await expect(trigger).toHaveAccessibleDescription(TERMS[term]);
  const text = (await openText(page).boundingBox())!;
  const button = (await trigger.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(text.x).toBeGreaterThanOrEqual(0);
  expect(text.y).toBeGreaterThanOrEqual(0);
  expect(text.x + text.width).toBeLessThanOrEqual(width);
  expect(text.y + text.height).toBeLessThanOrEqual(height);
  const gap = Math.max(button.y - (text.y + text.height), text.y - (button.y + button.height));
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
}

async function expectClosed(page: Page, trigger: Locator) {
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(openText(page)).toHaveCount(0);
}

/** Opens and closes one explanation by keyboard alone. */
async function checkByKeyboard(page: Page, trigger: Locator, term: Term) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expectAttached(page, trigger, term);
  await page.keyboard.press("Escape");
  await expectClosed(page, trigger);
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Space");
  await expectAttached(page, trigger, term);
  await page.keyboard.press("Space");
  await expectClosed(page, trigger);
}

test("the sidebar's Level block explains Level and XP", async ({ page }) => {
  await page.goto("/");
  const sidebar = page.locator("aside");
  for (const term of ["Level", "XP"] as const) {
    // One explanation of the word in the block, not one per occurrence.
    await expect(triggerFor(sidebar, term)).toHaveCount(1);
    await checkByKeyboard(page, triggerFor(sidebar, term), term);
  }
  // Hovering alone opens nothing.
  await triggerFor(sidebar, "Level").hover();
  await expectClosed(page, triggerFor(sidebar, "Level"));
});

test.describe("explanations at 1440 px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("an open explanation never covers the sidebar", async ({ page }) => {
    await startTree(page);
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page
      .locator(".list-row")
      .filter({ has: page.locator(".list-row-title", { hasText: FIRST_SKILL.name }) })
      .first()
      .click();
    const trigger = triggerFor(page.getByTestId("inspector"), "Tier");
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(openText(page)).toHaveText(TERMS.Tier);
    const panel = (await openText(page).boundingBox())!;
    const sidebar = (await page.locator("aside").first().boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
  });
});

test.describe("explanations at 375 px, with touch", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

  /** Opens by tap, closes by the trigger, then opens again and closes by an outside tap. */
  async function checkByTap(page: Page, trigger: Locator, term: Term) {
    await trigger.tap();
    await expectAttached(page, trigger, term);
    await trigger.tap();
    await expectClosed(page, trigger);
    await trigger.tap();
    await expectAttached(page, trigger, term);
    // The window's left edge: nothing to activate, and never under an explanation.
    await page.touchscreen.tap(3, 780);
    await expectClosed(page, trigger);
  }

  test("the Dashboard explains its words", async ({ page }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(
      page.getByRole("button", { name: new RegExp(`^Start (again )?${TREE_TITLE}`) }),
    ).toBeVisible();
    // The Goal form does not exist on the no-AI server, so its place is not checked here.
    const places: [Locator, Term][] = [
      [main.getByRole("region", { name: "Starter Trees" }), "Starting Difficulty"],
    ];
    for (const [scope, term] of places) {
      // One explanation of the word in each place, not one per occurrence.
      await expect(triggerFor(scope, term)).toHaveCount(1);
      await checkByTap(page, triggerFor(scope, term), term);
      await checkByKeyboard(page, triggerFor(scope, term), term);
    }
  });

  test("the Skill page explains Tier in text, and the Skill Tree legend explains its words", async ({ page }) => {
    await startTree(page);
    // Tier is explained in the inspector (the map's key has no terms).
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page
      .locator(".list-row")
      .filter({
        has: page.locator(".list-row-title", { hasText: FIRST_SKILL.name }),
      })
      .first()
      .click();
    const inspector = page.getByTestId("inspector");
    await checkByTap(page, triggerFor(inspector, "Tier"), "Tier");
    await checkByKeyboard(page, triggerFor(inspector, "Tier"), "Tier");
    // The sheet's backdrop covers the List: close the sheet first.
    await page.keyboard.press("Escape");
    await expect(inspector).toHaveCount(0);
    await openSkill(page, FIRST_SKILL.name);
    await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();
    // The facts line stays short: Tier has one "?" button (by tap and by keyboard) and the
    // definition is not spelled out inline.
    const facts = page.locator(".skill-title .skill-facts");
    await expect(triggerFor(facts, "Tier")).toHaveCount(1);
    await checkByTap(page, triggerFor(facts, "Tier"), "Tier");
    await checkByKeyboard(page, triggerFor(facts, "Tier"), "Tier");
    await expect(facts).not.toContainText(TERMS.Tier);
  });
});

test("the first-visit steps explain their words in the line, with no help buttons", async ({
  page,
}) => {
  await deleteAdventures();
  await page.goto("/");
  const welcome = page.getByRole("region", { name: "Welcome" });
  await expect(welcome.getByRole("listitem")).toHaveCount(3);
  await expect(welcome.getByRole("button")).toHaveCount(0);
  // Adventure, Starter Tree, Skill Tree, Skill, Quest, XP and Boss Quest are each
  // explained by the sentence they stand in.
  await expect(welcome).toContainText("an Adventure: a Skill Tree of Skills to learn");
  await expect(welcome).toContainText("Complete Quests to earn XP");
  await expect(welcome).toContainText("beat the Boss Quest to conquer the Adventure");
});

test("explains Boss Quest, and the List's words, apart from the key's states", async ({
  page,
}) => {
  await deleteAdventures();
  await page.goto("/");
  // The intro line has no colon: the term and its explanation button sit together.
  // The Goal form's own explanation is checked with AI in e2e/ai/generate-adventure.spec.ts.
  await expect(
    page.getByRole("region", { name: "Starter Trees" }).locator("span.whitespace-nowrap", {
      has: page.getByRole("button", { name: "What is Starting Difficulty?" }),
    }),
  ).toHaveText("Starting Difficulty");

  await startTree(page);
  const treeUrl = page.url();
  await page.getByRole("button", { name: "List", exact: true }).click();
  // Tier is explained in the inspector; Verified and Self-reported on a Completed Skill's
  // inspector (the List no longer has an Explanations list).
  await expect(page.getByRole("list", { name: "Explanations" })).toHaveCount(0);
  const adventureId = new URL(treeUrl).pathname.split("/").pop()!;
  await completeSkills(adventureId, [
    [0, "verified"],
    [1, "self_reported"],
  ]);
  await page.reload();
  await page.getByRole("button", { name: "List", exact: true }).click();
  const inspector = page.getByTestId("inspector");
  const completed = page.locator(".list-row-completed");
  await expect(completed).toHaveCount(2);
  const seen = new Set<string>();
  for (const i of [0, 1]) {
    await completed.nth(i).click();
    await checkByKeyboard(page, triggerFor(inspector, "Tier"), "Tier");
    const term = (await triggerFor(inspector, "Verified").count()) > 0 ? "Verified" : "Self-reported";
    seen.add(term);
    await checkByKeyboard(page, triggerFor(inspector, term), term);
  }
  expect([...seen].sort()).toEqual(["Self-reported", "Verified"]);
  // The map's key lists the three states only: no term buttons.
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.getByRole("list", { name: "Key" }).locator("button")).toHaveCount(0);

  await page.goto(`${treeUrl}/boss`);
  await checkByKeyboard(page, triggerFor(page.getByRole("main"), "Boss Quest"), "Boss Quest");
});

test.describe("in a time zone that is not UTC", () => {
  const timezoneId = "Asia/Kolkata";
  test.use({ timezoneId });

  /** What a time from today should read as in that zone. */
  const today = (iso: string) =>
    `Today, ${new Intl.DateTimeFormat("en-US", { timeZone: timezoneId, hour: "numeric", minute: "2-digit" })
      .format(new Date(iso))
      .replace(/\u202f/g, " ")}`;

  async function expectLocal(time: Locator) {
    await expect(time).toHaveAttribute("datetime", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
    const iso = (await time.getAttribute("datetime"))!;
    await expect(time).toHaveText(today(iso));
  }

  test("Last played and the Attempt history show local times", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || /hydrat/i.test(m.text())) problems.push(m.text());
    });
    await startTree(page);
    const adventureId = new URL(page.url()).pathname.split("/").pop()!;
    await openSkill(page, FIRST_SKILL.name);
    const { quest } = sampleGitBasics.skills[FIRST_SKILL.id];
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    for (const q of quest.questions) {
      await page
        .getByRole("group", { name: plainText(q.text), exact: true })
        .getByRole("radio", { name: plainText(q.options.find((o) => !o.correct)!.text), exact: true })
        .check();
    }
    await page.getByRole("button", { name: "Submit answers" }).click();
    await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeVisible();
    // A reload renders the history on the server, then hydrates it.
    await page.reload();
    await expectLocal(page.getByTestId("attempt-history").locator("time").first());

    await page.goto("/");
    const row = page
      .getByRole("region", { name: "Your Adventures" })
      .locator("li")
      .filter({ has: page.locator(`a[href="/adventures/${adventureId}"]`) });
    await expectLocal(row.getByTestId("last-played").locator("time"));
    expect(problems).toEqual([]);
    await deleteAdventure(adventureId);
  });
});
