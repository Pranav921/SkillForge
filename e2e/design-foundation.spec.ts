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
    // The Skill Tree's top bar carries Continue.
    const next = page.locator(".tree-bar").getByRole("link", { name: "Continue" });
    await expectFitsWindow(page, next);

    await next.click();
    const submit = page.getByRole("button", { name: "Submit answers" });
    await expectFitsWindow(page, submit);

    await page.goto("/");
    // The Continue panel's action comes first on Home.
    await expectFitsWindow(
      page,
      page.getByTestId("continue-panel").getByRole("link", { name: /^Continue: / }),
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

test("the sidebar shows the app name, the Level block with its XP bar and text, and the total XP", async ({
  page,
}) => {
  await page.goto("/");
  const sidebar = page.locator("aside");
  await expect(sidebar.getByRole("link", { name: "SkillForge" })).toHaveAttribute("href", "/");

  const levelText = await page.getByTestId("header-level").innerText();
  const level = Number(levelText.match(/^Level (\d+)$/)![1]);
  const totalXp = Number.parseInt(await page.getByTestId("header-xp").innerText(), 10);
  await expect(page.getByTestId("header-xp")).toHaveText(`${totalXp} XP`);

  // The Level block's text states the XP into this Level and the XP it needs.
  const { xpIntoLevel, xpForLevel } = levelProgress(totalXp);
  expect(level).toBe(levelProgress(totalXp).level);
  await expect(page.getByTestId("header-xp-progress")).toHaveText(
    `${xpIntoLevel} / ${xpForLevel} XP`,
  );

  // The bar keeps its accessible name and carries the same numbers.
  const bar = sidebar.getByRole("progressbar", { name: "XP towards next Level" });
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => (el as HTMLProgressElement).value)).toBe(xpIntoLevel);
  expect(await bar.evaluate((el) => (el as HTMLProgressElement).max)).toBe(xpForLevel);

  // The XP explanation sits right after the total, on its line.
  const total = (await page.getByTestId("header-xp").boundingBox())!;
  const help = (await sidebar.getByRole("button", { name: "What is XP?" }).boundingBox())!;
  expect(Math.abs(help.x - (total.x + total.width))).toBeLessThanOrEqual(4);
  expect(Math.abs(help.y + help.height / 2 - (total.y + total.height / 2))).toBeLessThanOrEqual(4);
});

test("Home shows a Continue panel, Adventure rows and Starter Tree cards", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureHref = new URL(page.url()).pathname;
  // The Skill Tree's top bar gives the Skill count.
  const count = `0% complete · 0 of ${SKILL_COUNT} Skills`;
  await expect(page.locator(".tree-bar")).toContainText(`0/${SKILL_COUNT} Skills`);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();

  // The Continue panel: the Adventure, its progress, and the one thing to do next.
  const panel = page.getByTestId("continue-panel");
  const skill = sampleGitBasics.outline.skills[0];
  const resume = panel.getByRole("link", { name: `Continue: ${skill.name}`, exact: true });
  await expect(resume).toHaveAttribute(
    "href",
    new RegExp(`^${adventureHref}\\?skill=[^&]+$`),
  );
  await expect(resume).toHaveClass(/\bbtn-primary\b/);
  const next = `Recommended next: ${skill.name}`;
  await expect(panel).toContainText(next);
  await expect(resume).toHaveAccessibleDescription(next);
  await expect(panel).toContainText(`0/${SKILL_COUNT} Skills`);
  await expect(panel.getByTestId("tree-miniature")).toBeVisible();

  // An Adventure row: name as the link, progress bar and count, Last played, a menu.
  const row = page
    .getByRole("region", { name: "Your Adventures" })
    .locator("li")
    .filter({ has: page.locator(`a[href="${adventureHref}"]`) })
    .first();
  const nameLink = row.getByRole("link").first();
  await expect(nameLink).toBeVisible();
  const name = (await nameLink.innerText()).trim();
  await expect(nameLink).toHaveAttribute("href", adventureHref);
  const progress = row.getByRole("progressbar", { name: `Completion of ${name}` });
  await expect(progress).toBeVisible();
  const percentage = await progress.evaluate((el) => (el as HTMLProgressElement).value);
  await expect(row).toContainText(`${percentage}% complete`);
  await expect(row).toContainText(count);
  await expect(row).toContainText(`0/${SKILL_COUNT} Skills`);
  await expect(row).toContainText("Last played");
  await expect(row.getByRole("button", { name: `More actions for ${name}` })).toBeVisible();

  // A Starter Tree card: title, starting difficulty, Skill count and its Start button.
  // The details every tree shares are said once, in the section's intro line.
  const trees = page.getByRole("region", { name: "Starter Trees" });
  await expect(trees).toContainText(/Starting Difficulty\s*\S+/);
  await expect(trees).toContainText(`${SKILL_COUNT} Skills`);
  const tree = trees.locator("li.starter-row").filter({
    has: page.getByRole("heading", { level: 3, name: TREE_TITLE, exact: true }),
  });
  await expect(tree).toContainText("Track your work with Git");
  await expect(tree).not.toContainText("Skills");

  // The Learner has it already: the row says so and offers one quiet "Start again".
  await expect(tree).toContainText("You have this tree");
  await expect(tree.getByRole("link")).toHaveCount(0);
  await expect(tree.locator("a.btn, button.btn")).toHaveText(["Start again"]);
  await expect(tree.getByRole("button", { name: `Start again ${TREE_TITLE}` })).toHaveClass(
    /\bbtn-secondary\b/,
  );

  // Without a border of its own, the Goal form (or its sentence) sits under its heading.
  const goal = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await expect(goal).not.toHaveClass(/\bcard\b/);
});

test.describe("Forge: fonts, tokens and the theme", () => {
  test("body text is IBM Plex Sans, numbers are IBM Plex Mono, and the canvas paints the page", async ({
    page,
  }) => {
    await page.goto("/");
    const family = (selector: string) =>
      page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
    expect(await family("body")).toContain("IBM Plex Sans");
    expect(await family("[data-testid='header-xp-progress']")).toContain("IBM Plex Mono");
    // The self-hosted files are the ones in use (next/font/local names them after the variable).
    expect(await family("body")).toMatch(/^"?plexSans/);
    expect(await family("[data-testid='header-xp-progress']")).toMatch(/^"?plexMono/);
    // No starfield or gradient: the body paints one flat canvas colour.
    const body = await page.locator("body").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { image: cs.backgroundImage, colour: cs.backgroundColor };
    });
    expect(body.image).toBe("none");
    expect(body.colour).toBe("rgb(14, 15, 18)");
    // main paints no background of its own.
    await expect(page.locator("main").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  });

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("follows the system, and the Theme control overrides and persists it", async ({
      page,
    }) => {
      const messages: string[] = [];
      page.on("console", (m) => {
        if (/hydrat/i.test(m.text())) messages.push(m.text());
      });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/");
      const html = page.locator("html");
      await expect(html).not.toHaveAttribute("data-theme", /.+/);
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 15, 18)");

      const theme = page.getByRole("radiogroup", { name: "Theme" });
      await expect(theme.getByRole("radio", { name: "System" })).toBeChecked();
      // Light chosen while the system prefers dark.
      await theme.getByRole("radio", { name: "Light" }).check();
      await expect(html).toHaveAttribute("data-theme", "light");
      await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 247, 245)");
      expect(await page.evaluate(() => localStorage.getItem("skillforge-theme"))).toBe("light");

      // Persists across a reload.
      await page.reload();
      await expect(html).toHaveAttribute("data-theme", "light");
      await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();

      // System removes the key and the attribute.
      await theme.getByRole("radio", { name: "System" }).check();
      await expect(html).not.toHaveAttribute("data-theme", /.+/);
      expect(await page.evaluate(() => localStorage.getItem("skillforge-theme"))).toBeNull();
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 15, 18)");
      expect(messages).toEqual([]);
    });

    test("a stored choice is applied before the first paint", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.addInitScript(() => localStorage.setItem("skillforge-theme", "dark"));
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      // The dark canvas is already in place at domcontentloaded.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
        "rgb(14, 15, 18)",
      );
    });
  });

  test("the Theme control is in the sidebar of a signed-in page", async ({ page }) => {
    await page.goto("/");
    const theme = page.locator("aside").getByRole("radiogroup", { name: "Theme" });
    await expect(theme).toBeVisible();
    await theme.getByRole("radio", { name: "Light" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await theme.getByRole("radio", { name: "System" }).check();
  });
});
