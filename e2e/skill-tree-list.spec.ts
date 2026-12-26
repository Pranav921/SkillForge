import { createClient } from "./db";
import { plainText } from "./quiz-text";
import { expect, test } from "./fixtures";
import { listRow, showList } from "./open-skill";
import { start } from "./map-setup";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

// The Skill Tree page's List view (restored from the Graph-view era's tests; ticket 05
// redesigns the List, until then its current behaviour stays tested).

const TREE_TITLE = "Sample: Git Basics";
const SKILLS = sampleGitBasics.outline.skills;
// Prerequisite order puts the root Skills first, in the tree's own order.
const FIRST = SKILLS.find((s) => s.id === "repo-basics")!;
const SECOND_ROOT = SKILLS.find((s) => s.id === "git-config")!;

/** Completes every Skill, directly in the database. */
async function completeAll(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.execute({
      sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
            SELECT lower(hex(randomblob(16))), id, 'verified', ?
            FROM skill WHERE adventure_id = ?`,
      args: [Date.now(), adventureId],
    });
  } finally {
    client.close();
  }
}

test("the List view shows Skill cards, a progress header and a Continue action", async ({
  page,
}) => {
  await start(page, TREE_TITLE);
  await showList(page);

  // Progress: the top bar's bar and count (the List no longer repeats them in a summary).
  await expect(page.getByRole("progressbar", { name: "Adventure progress" })).toBeVisible();
  await expect(page.locator(".tree-bar-count")).toHaveText(/^0\/\d+ Skills$/);

  // Continue (in the top bar) goes to the first Available Skill in Prerequisite order.
  const list = page.locator(".tree-list");
  const next = page.locator(".tree-bar").getByRole("link", { name: "Continue", exact: true });
  await expect(next).toHaveAttribute("href", /\/skills\//);
  // The Recommended next row is marked, and is the only one.
  await expect(list.locator('.list-row[data-next="true"]')).toHaveCount(1);
  await expect(listRow(page, FIRST.name)).toHaveAttribute("data-next", "true");

  // Skills are grouped by state with counts: Up next first, then Locked, then the Boss Quest.
  const groups = await list.getByRole("heading", { level: 2 }).allInnerTexts();
  expect(groups.map((g) => g.replace(/\s+/g, " ").toLowerCase())).toEqual([
    expect.stringMatching(/^up next ?\d+$/),
    expect.stringMatching(/^locked ?\d+$/),
    "boss quest",
  ]);
  // Up next starts with the Recommended next Skill; rows read icon, title, state, T{n} · XP.
  const first = listRow(page, FIRST.name);
  await expect(page.locator(".list-row").first()).toHaveText(new RegExp(`^${FIRST.name}`));
  await expect(first).toContainText("Recommended next");
  await expect(first).toContainText(`T${FIRST.tier} · `);
  await expect(first).toContainText(" XP");
  // Its inspector's action goes where Continue goes.
  await first.click();
  await expect(page.getByTestId("inspector").getByRole("link")).toHaveAttribute(
    "href",
    (await next.getAttribute("href"))!,
  );

  // A Locked row selects too: the inspector's Needs names its Prerequisite; no action.
  await listRow(page, "Staging and Committing").click();
  const inspector = page.getByTestId("inspector");
  await expect(listRow(page, "Staging and Committing")).toContainText("Locked");
  await expect(inspector.getByRole("region", { name: "Needs" })).toContainText(FIRST.name);
  await expect(inspector.getByRole("link")).toHaveCount(0);

  // The Boss Quest is a distinct row: Locked, its only link goes to what it needs.
  await page.getByTestId("list-row-boss").click();
  await expect(page.getByTestId("list-row-boss")).toContainText("Locked");
  await expect(inspector.getByRole("link")).toHaveCount(1);
  await expect(inspector.getByRole("link")).toHaveAttribute(
    "href",
    `${new URL(page.url()).pathname}/boss`,
  );

  // Pass the first Skill: its row shows Completed and Continue moves on.
  await next.click();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const quest = sampleGitBasics.skills[FIRST.id].quest;
  if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
  for (const q of quest.questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(correct.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Skill Tree" }).click();
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toBeVisible();
  await showList(page);
  await expect(listRow(page, FIRST.name)).toContainText("Completed");
  await listRow(page, FIRST.name).click();
  await expect(page.getByTestId("inspector")).toContainText("Verified");
  await listRow(page, SECOND_ROOT.name).click();
  await expect(page.getByTestId("inspector").getByRole("link")).toHaveAttribute(
    "href",
    (await page
      .locator(".tree-bar")
      .getByRole("link", { name: "Continue", exact: true })
      .getAttribute("href"))!,
  );
  await expect(listRow(page, SECOND_ROOT.name)).toHaveAttribute("data-next", "true");
});

test("at 1440 the List is a readable column of divided groups, with no summary or term chips after", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, TREE_TITLE);
  await showList(page);
  const heading = page.locator(".tree-list").getByRole("heading", { level: 2 }).first();
  await expect(heading).toHaveText(/^Up next/i);
  expect((await heading.boundingBox())!.y).toBeLessThanOrEqual(120);
  // Neither the summary panel nor the term chips follow the List.
  await expect(page.getByRole("region", { name: "Adventure summary" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Explanations" })).toHaveCount(0);
  // The column is at most about 46rem (736 px) wide and starts at the bar's left padding.
  const column = (await page.locator(".skill-path").first().boundingBox())!;
  expect(column.width).toBeLessThanOrEqual(740);
  const bar = (await page.locator(".tree-bar").boundingBox())!;
  expect(column.x - bar.x).toBeLessThanOrEqual(20);
  // Rows are divided by hairlines, not boxed one by one.
  const border = await page
    .locator(".list-row")
    .first()
    .evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(border).toBe("0px");
  // The Recommended next row differs from an Available row in more than words.
  const fill = (el: Element) => getComputedStyle(el).backgroundColor;
  const nextFill = await page.locator('.list-row[data-next="true"]').evaluate(fill);
  const plain = page.locator(".list-row-locked").first();
  expect(nextFill).not.toBe(await plain.evaluate(fill));
});

test("the Skill Tree page links back, and shows an Available Boss Quest after the groups", async ({
  page,
}) => {
  const { id } = await start(page, "Python Basics");
  const main = page.getByRole("main");
  await showList(page);
  // The Starting Difficulty is in the List's intro line.
  await expect(main.locator(".list-intro")).toContainText("Starting Difficulty: Beginner");

  await completeAll(id);
  await page.reload();
  await showList(page);
  // With every Skill Completed, the Boss Quest is Available and the groups are Completed
  // then the Boss Quest.
  await expect(main.locator(".tree-list").getByRole("heading", { level: 2 })).toHaveText([
    /^completed ?\d+$/i,
    /^boss quest$/i,
  ]);
  await page.getByTestId("list-row-boss").click();
  await expect(page.getByTestId("inspector").getByRole("link")).toHaveText("Play the Boss Quest");

  await main.getByRole("link", { name: "Your Adventures", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});
