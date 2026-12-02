import type { Locator, Page } from "@playwright/test";
import { deleteAdventure, deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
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

  test("the header and the Dashboard explain their words", async ({ page }) => {
    await page.goto("/");
    const header = page.locator("header");
    const main = page.getByRole("main");
    await expect(page.getByRole("button", { name: `Start ${TREE_TITLE}` })).toBeVisible();
    const places: [Locator, Term][] = [
      [header, "Level"],
      [header, "XP"],
      [main.getByRole("region", { name: "Build an Adventure from a Goal" }), "Starting Difficulty"],
      [main.getByRole("region", { name: "Starter Trees" }), "Starting Difficulty"],
    ];
    for (const [scope, term] of places) {
      // One explanation of the word in each place, not one per occurrence.
      await expect(triggerFor(scope, term)).toHaveCount(1);
      await checkByTap(page, triggerFor(scope, term), term);
      await checkByKeyboard(page, triggerFor(scope, term), term);
    }
    // Hovering alone opens nothing.
    await triggerFor(header, "Level").hover();
    await expectClosed(page, triggerFor(header, "Level"));
  });

  test("the Skill page and the Skill Tree legend explain their words", async ({ page }) => {
    await startTree(page);
    await page.getByRole("button", { name: "Graph view" }).click();
    const legend = page.getByRole("list", { name: "Legend" });
    for (const term of ["Tier", "Verified", "Self-reported"] as const) {
      await checkByTap(page, triggerFor(legend, term), term);
      await checkByKeyboard(page, triggerFor(legend, term), term);
    }
    await page.getByRole("button", { name: "List view" }).click();
    await page.getByRole("link", { name: FIRST_SKILL.name }).click();
    await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();
    const tier = triggerFor(page.getByRole("main"), "Tier");
    await checkByTap(page, tier, "Tier");
    await checkByKeyboard(page, tier, "Tier");
  });
});

test("the first-visit welcome explains Adventure, Starter Tree and XP", async ({ page }) => {
  await deleteAdventures();
  await page.goto("/");
  const welcome = page.getByRole("region", { name: "Welcome" });
  // Each button follows its punctuation inside one no-wrap group. This server has
  // no AI, so "Starter Tree" ends its sentence.
  for (const [term, textBefore] of [
    ["Adventure", "Adventure:"],
    ["Starter Tree", "Starter Tree."],
  ] as const) {
    const group = welcome.locator("span.whitespace-nowrap", {
      has: page.getByRole("button", { name: `What is ${term}?`, exact: true }),
    });
    await expect(group).toHaveCSS("white-space", "nowrap");
    // All the group's text up to the button, so none sits between the two.
    expect(
      await triggerFor(group, term).evaluate((button) => {
        const range = document.createRange();
        range.setStart(button.closest("span.whitespace-nowrap")!, 0);
        range.setEndBefore(button);
        return range.toString();
      }),
    ).toBe(textBefore);
  }
  for (const term of ["Adventure", "Starter Tree", "XP"] as const) {
    await checkByKeyboard(page, triggerFor(welcome, term), term);
    await triggerFor(welcome, term).click();
    await expectAttached(page, triggerFor(welcome, term), term);
    await page.mouse.click(2, 600);
    await expectClosed(page, triggerFor(welcome, term));
  }
});

test("explains Boss Quest, and the List view's words, apart from the legend's states", async ({
  page,
}) => {
  await deleteAdventures();
  await page.goto("/");
  const welcome = page.getByRole("region", { name: "Welcome" });
  await checkByKeyboard(page, triggerFor(welcome, "Boss Quest"), "Boss Quest");
  // The Starting Difficulty explanation sits between the label and its colon.
  await expect(
    page.getByRole("region", { name: "Starter Trees" }).locator("span.whitespace-nowrap", {
      has: page.getByRole("button", { name: "What is Starting Difficulty?" }),
    }),
  ).toHaveText("Starting Difficulty:");

  await startTree(page);
  const treeUrl = page.url();
  const explanations = page.getByRole("list", { name: "Explanations" });
  for (const term of ["Tier", "Verified", "Self-reported"] as const) {
    await checkByKeyboard(page, triggerFor(explanations, term), term);
  }
  await page.getByRole("button", { name: "Graph view" }).click();
  const legend = page.getByRole("list", { name: "Legend" });
  await expect(triggerFor(legend, "Tier")).toBeVisible();
  await expect(legend.locator("button.badge")).toHaveCount(0);
  await expect(legend.locator("li.graph-legend-terms")).toHaveCSS("border-left-style", "solid");
  // On a phone the legend wraps, so it has no divider that could start a line.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(legend.locator("li.graph-legend-terms")).toHaveCSS("border-left-style", "none");
  await page.setViewportSize(viewport);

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
    await page.getByRole("link", { name: FIRST_SKILL.name }).click();
    const { quest } = sampleGitBasics.skills[FIRST_SKILL.id];
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    for (const q of quest.questions) {
      await page
        .getByRole("group", { name: q.text, exact: true })
        .getByRole("radio", { name: q.options.find((o) => !o.correct)!.text, exact: true })
        .check();
    }
    await page.getByRole("button", { name: "Submit Attempt" }).click();
    await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeVisible();
    // A reload renders the history on the server, then hydrates it.
    await page.reload();
    await expectLocal(page.getByTestId("attempt-history").locator("time").first());

    await page.goto("/");
    const card = page.locator("li.card").filter({ has: page.locator(`#next-${adventureId}`) });
    await expectLocal(card.getByTestId("last-played").locator("time"));
    expect(problems).toEqual([]);
    await deleteAdventure(adventureId);
  });
});
