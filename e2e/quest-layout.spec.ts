import { type Page } from "@playwright/test";
import { completeSkills, skillIdAt } from "./complete-skills";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";

const TREE_TITLE = "Python Basics";
// The first Python Skill has no Prerequisites and its Lesson holds fenced code blocks.
const OUTLINE = pythonBasics.outline.skills.find((s) => s.id === "running-python")!;
const LESSON = pythonBasics.skills["running-python"].lesson;

async function openFirstSkill(page: Page) {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  await page.getByRole("link", { name: OUTLINE.name, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
}

async function pageOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test("Quest screen order: back link, Skill header, Lesson, Quest, Attempt history", async ({
  page,
}) => {
  await openFirstSkill(page);

  const top = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
  const back = page.getByRole("link", { name: "Back to Skill Tree" });
  const title = page.getByRole("heading", { level: 1, name: OUTLINE.name });
  const lesson = page.getByRole("heading", { level: 2, name: "Lesson" });
  const quest = page.getByRole("heading", { level: 2, name: "Knowledge Quest" });
  const history = page.getByRole("heading", { level: 2, name: "Attempt history" });
  const ys = [await top(back), await top(title), await top(lesson), await top(quest), await top(history)];
  expect(ys).toEqual([...ys].sort((a, b) => a - b));

  // The header card: description, state badge, Tier and XP reward, and a small Edit action.
  const header = page.locator(".quest-header");
  await expect(header.getByTestId("skill-description")).toHaveText(OUTLINE.description);
  await expect(header.locator("span.badge[data-state='available']")).toContainText("Available");
  await expect(header).toContainText(`Tier ${OUTLINE.tier}`);
  await expect(header).toContainText(/\d+ XP reward/);
  const edit = header.getByRole("button", { name: "Edit Skill" });
  expect((await edit.boundingBox())!.width).toBeLessThan(
    (await header.boundingBox())!.width / 2,
  );

  // Learning objectives come first, in a highlighted card; the rest is in "Further study".
  const objectives = page.getByTestId("learning-objectives");
  await expect(objectives).toBeVisible();
  for (const objective of LESSON.learningObjectives) {
    await expect(objectives).toContainText(objective);
  }
  expect(await top(objectives)).toBeLessThan(await top(page.getByTestId("lesson-body")));
  const further = page.getByTestId("further-study");
  await expect(further).toContainText("Further study");
  for (const phrase of LESSON.searchPhrases) await expect(further).toContainText(phrase);

  // Question cards are numbered, with large options and a visible selected state.
  const cards = page.locator("li.question-card");
  await expect(cards.first()).toBeVisible();
  const first = cards.first().getByRole("radio").first();
  const option = cards.first().locator("label.option").first();
  expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await first.check();
  expect(await option.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await first.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(first).toBeFocused();
  await expect(option).toHaveCSS("outline-style", "solid");
  await expect(page.getByRole("button", { name: "Submit Attempt" })).toHaveClass(/btn-primary/);
});

test.describe("at desktop width", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the Lesson has one centred reading width with comfortable lines", async ({ page }) => {
    await openFirstSkill(page);
    const box = async (testId: string) => (await page.getByTestId(testId).boundingBox())!;
    const body = await box("lesson-body");
    for (const testId of ["learning-objectives", "further-study"]) {
      const other = await box(testId);
      expect(Math.abs(other.x - body.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(other.width - body.width)).toBeLessThanOrEqual(1);
    }
    // Centred, so it is not a column beside an empty half of the page.
    const pageWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(Math.abs(body.x - (pageWidth - body.x - body.width))).toBeLessThanOrEqual(2);

    // The average length of the full (not last) lines of the body's paragraphs.
    const lineLength = await page.getByTestId("lesson-body").evaluate((el) => {
      const lengths: number[] = [];
      for (const paragraph of el.querySelectorAll("p")) {
        const lines = new Map<number, number>();
        const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (let i = 0; i < node.textContent!.length; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = range.getBoundingClientRect();
            // Inline code sits a little off the text's baseline: group by line.
            const line = Math.round(
              (rect.top - paragraph.getBoundingClientRect().top) /
                parseFloat(getComputedStyle(paragraph).lineHeight),
            );
            lines.set(line, (lines.get(line) ?? 0) + 1);
          }
        }
        lengths.push(...[...lines.values()].slice(0, -1));
      }
      return lengths.reduce((a, b) => a + b, 0) / lengths.length;
    });
    expect(lineLength).toBeGreaterThanOrEqual(60);
    expect(lineLength).toBeLessThanOrEqual(80);
  });
});

/** Practical tasks and capstones are shown as an ordered list of steps. */
const STEP_CASES = [
  { tree: TREE_TITLE, content: pythonBasics, skillId: "loops", steps: 6 },
  { tree: "Chess Basics", content: chessBasics, skillId: "piece-movement", steps: 5 },
];

for (const { tree, content, skillId, steps } of STEP_CASES) {
  test(`a ${tree} Practical task reads as numbered steps`, async ({ page }) => {
    await page.goto("/");
    await startStarterTree(page, tree);
    const adventureId = new URL(page.url()).pathname.split("/").pop()!;
    const index = content.outline.skills.findIndex((s) => s.id === skillId);
    // Every Skill before it is Completed, so its Prerequisites are met.
    await completeSkills(
      adventureId,
      Array.from({ length: index }, (_, i) => [i, "verified"] as [number, "verified"]),
    );
    await page.goto(`/adventures/${adventureId}/skills/${await skillIdAt(adventureId, index)}`);
    await expect(page.getByTestId("quest-task").locator("ol > li")).toHaveCount(steps);
  });
}

test.describe("the Boss Quest at desktop width", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("shares the Skill page's reading column and shows the capstone as steps", async ({
    page,
  }) => {
    await openFirstSkill(page);
    const skillMain = (await page.locator("main.quest-page:visible").boundingBox())!;
    const adventurePath = new URL(page.url()).pathname.split("/skills/")[0];
    await completeSkills(
      adventurePath.split("/").pop()!,
      pythonBasics.outline.skills.map((_, i) => [i, "verified"] as [number, "verified"]),
    );

    await page.goto(`${adventurePath}/boss`);
    await expect(page.getByTestId("capstone-task").locator("ol > li")).toHaveCount(5);
    const main = (await page.locator("main.quest-page:visible").boundingBox())!;
    expect(Math.abs(main.width - skillMain.width)).toBeLessThanOrEqual(1);
    // Nothing in either part is wider than the column's content box (2rem padding).
    for (const locator of [
      page.locator(".quest-header:visible"),
      page.getByTestId("capstone-task"),
      page.locator("li.question-card:visible").first(),
      page.locator("label.option:visible").first(),
    ]) {
      expect((await locator.boundingBox())!.width).toBeLessThanOrEqual(skillMain.width - 63);
    }
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test("a Locked Skill's page links each missing Prerequisite", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const locked = pythonBasics.outline.skills.find((s) => s.prerequisites.length > 1)!;
  const missing = pythonBasics.outline.skills.filter((s) => locked.prerequisites.includes(s.id));
  const adventureId = new URL(page.url()).pathname.split("/").pop()!;
  const skillId = await skillIdAt(adventureId, pythonBasics.outline.skills.indexOf(locked));
  const lockedUrl = `/adventures/${adventureId}/skills/${skillId}`;

  await page.goto(lockedUrl);
  const section = page.getByRole("region", { name: "Prerequisites" });
  await expect(section.getByRole("link")).toHaveText(missing.map((s) => s.name));
  await section.getByRole("link", { name: missing[0].name, exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: missing[0].name, exact: true }),
  ).toBeVisible();

  // A Completed Prerequisite is no longer listed.
  await completeSkills(adventureId, [
    [pythonBasics.outline.skills.indexOf(missing[0]), "verified"],
  ]);
  await page.goto(lockedUrl);
  await expect(section.getByRole("link")).toHaveText(missing.slice(1).map((s) => s.name));
});

test.describe("at phone width", () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test("a Lesson code block is monospace and scrolls inside its own box", async ({ page }) => {
    await openFirstSkill(page);
    const body = page.getByTestId("lesson-body");

    const pre = body.locator("pre").first();
    await expect(pre).toBeVisible();
    const style = await pre.evaluate((el) => {
      const s = getComputedStyle(el);
      return { font: s.fontFamily, overflowX: s.overflowX };
    });
    expect(style.font).toMatch(/mono/i);
    expect(style.overflowX).toBe("auto");
    // Reachable by keyboard, because it can scroll.
    await pre.focus();
    await expect(pre).toBeFocused();

    // A very long line scrolls inside the block and never widens the page.
    await pre.evaluate((el) => {
      el.querySelector("code")!.append(` # ${"long ".repeat(80)}`);
    });
    expect(await pre.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

    // The learning objectives card is shown.
    await expect(page.getByTestId("learning-objectives")).toBeVisible();
  });
});

test("a Locked Boss Quest page shares the layout and says what is needed", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventurePath = new URL(page.url()).pathname;

  await page.goto(`${adventurePath}/boss`);
  await expect(page.getByRole("heading", { level: 1, name: /Boss Quest/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Skill Tree" })).toHaveAttribute(
    "href",
    adventurePath,
  );
  await expect(page.locator(".quest-header span.badge[data-state='locked']")).toBeVisible();
  await expect(page.getByText("The Boss Quest is Locked.")).toBeVisible();
  await expect(page.getByText("Complete these Skills first:")).toBeVisible();
});
