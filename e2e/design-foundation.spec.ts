import { completeSkills } from "./complete-skills";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { expectFitsWindow } from "./laptop-and-keyboard";
import { startStarterTree } from "./start-starter-tree";
import { levelProgress } from "@/domain/level-progress";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL_COUNT = sampleGitBasics.outline.skills.length;

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
]) {
  test(`fits a ${viewport.width}×${viewport.height} laptop window`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await deleteAdventures();
    await page.goto("/");
    const start = page.getByRole("button", { name: "Start Python Basics" });
    await expectFitsWindow(page, start);
    const treeUrl = await startStarterTree(page, "Python Basics");
    const adventureId = new URL(treeUrl).pathname.split("/").pop()!;
    // The Skill Tree's List view, the default.
    const next = page.locator(".adventure-next").getByRole("link", { name: "Continue" });
    await expectFitsWindow(page, next);

    await next.click();
    const submit = page.getByRole("button", { name: "Submit Attempt" });
    await expectFitsWindow(page, submit);

    await page.goto("/");
    // The Adventure card's Continue comes first, before the Starter Tree card's.
    await expectFitsWindow(
      page,
      page.getByRole("link", { name: "Continue Python Basics" }).first(),
    );

    await completeSkills(
      adventureId,
      pythonBasics.outline.skills.map((_, position) => [position, "verified"]),
    );
    await page.goto(`${treeUrl}/boss`);
    await expectFitsWindow(page, submit);
    await deleteAdventures();
  });
}

test("the header shows the app name, a Level badge, an XP bar with its text, and the total XP", async ({
  page,
}) => {
  await page.goto("/");
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "SkillForge" })).toHaveAttribute("href", "/");

  const levelText = await page.getByTestId("header-level").innerText();
  const level = Number(levelText.match(/^Level (\d+)$/)![1]);
  const totalXp = Number.parseInt(await page.getByTestId("header-xp").innerText(), 10);
  await expect(page.getByTestId("header-xp")).toHaveText(`${totalXp} XP`);

  // The bar text states the XP into this Level, the XP it needs, and the next Level.
  const { xpIntoLevel, xpForLevel } = levelProgress(totalXp);
  await expect(page.getByTestId("header-xp-progress")).toHaveText(
    `${xpIntoLevel} / ${xpForLevel} XP to Level ${level + 1}`,
  );

  // The bar keeps its accessible name and carries the same numbers.
  const bar = header.getByRole("progressbar", { name: "XP towards next Level" });
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => (el as HTMLProgressElement).value)).toBe(xpIntoLevel);
  expect(await bar.evaluate((el) => (el as HTMLProgressElement).max)).toBe(xpForLevel);

  // The XP explanation sits right after the total, on its line.
  const total = (await page.getByTestId("header-xp").boundingBox())!;
  const help = (await header.getByRole("button", { name: "What is XP?" }).boundingBox())!;
  expect(Math.abs(help.x - (total.x + total.width))).toBeLessThanOrEqual(4);
  expect(Math.abs(help.y + help.height / 2 - (total.y + total.height / 2))).toBeLessThanOrEqual(4);
});

test("the Dashboard lays Adventures and Starter Trees out as cards", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureHref = new URL(page.url()).pathname;
  // The Skill Tree header gives the Skill count beside the percentage.
  const count = `0% complete · 0 of ${SKILL_COUNT} Skills`;
  await expect(page.locator(".adventure-progress:visible")).toContainText(count);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();

  // An Adventure card: name as the link, progress bar and percentage, Last played, controls.
  const card = page
    .locator("li.card")
    .filter({ has: page.locator(`a[href="${adventureHref}"]`) })
    .first();
  // The name link comes first, before the Continue link.
  const nameLink = card.getByRole("link").first();
  await expect(nameLink).toBeVisible();
  const name = (await nameLink.innerText()).trim();

  // Continue is the primary action, with the next step beside it.
  const resume = card.getByRole("link", { name: `Continue ${name}`, exact: true });
  await expect(resume).toHaveAttribute("href", adventureHref);
  await expect(resume).toHaveClass(/\bbtn-primary\b/);
  const next = `Recommended next: ${sampleGitBasics.outline.skills[0].name}`;
  await expect(card).toContainText(next);
  await expect(resume).toHaveAccessibleDescription(next);
  const progress = card.getByRole("progressbar", { name: `Completion of ${name}` });
  await expect(progress).toBeVisible();
  const percentage = await progress.evaluate((el) => (el as HTMLProgressElement).value);
  await expect(card).toContainText(`${percentage}% complete`);
  await expect(card).toContainText(count);
  await expect(card).toContainText("Last played");
  await expect(card.getByRole("button", { name: `Rename ${name}` })).toBeVisible();
  await expect(card.getByRole("button", { name: `Delete ${name}` })).toBeVisible();

  // The buttons keep their natural width instead of stretching across the card.
  const cardWidth = (await card.boundingBox())!.width;
  const deleteWidth = (await card.getByRole("button", { name: `Delete ${name}` }).boundingBox())!
    .width;
  expect(deleteWidth).toBeLessThan(cardWidth / 2);

  // A Starter Tree card: title, starting difficulty, Skill count and its Start button.
  const tree = page.locator("li.card").filter({
    has: page.getByRole("heading", { level: 3, name: TREE_TITLE, exact: true }),
  });
  await expect(tree).toContainText(/Starting Difficulty: \S+/);
  await expect(tree).toContainText("Track your work with Git");
  await expect(tree).toContainText(`${SKILL_COUNT} Skills`);
  await expect(tree.getByRole("button", { name: `Start ${TREE_TITLE}` })).toBeVisible();

  // The Learner has it already: the card says so and offers Continue first.
  await expect(tree).toContainText("You already have this");
  const existing = tree.getByRole("link", { name: `Continue ${name}`, exact: true });
  await expect(existing).toHaveAttribute("href", adventureHref);
  // With Adventures, a Starter Tree card's actions are all secondary.
  await expect(existing).toHaveClass(/\bbtn-secondary\b/);
  await expect(tree.getByRole("button")).toHaveClass(/\bbtn-secondary\b/);
  await expect(tree.locator("a.btn, button.btn")).toHaveText(["Continue", `Start ${TREE_TITLE} again`]);

  // The Goal form sits in a card.
  const goal = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await expect(goal).toHaveClass(/\bcard\b/);
  await expect(goal.getByLabel("Goal", { exact: true })).toHaveClass(/\bfield\b/);
});
