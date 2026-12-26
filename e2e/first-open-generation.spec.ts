import { createClient } from "./db";
import { type Page } from "@playwright/test";
import { completeSkills, skillIdAt } from "./complete-skills";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

// This project's server has no AI provider. A Starter Tree's stored content is
// removed to reach the "not generated yet" screens.

const TREE_TITLE = "Sample: Git Basics";
const SKILL_COUNT = sampleGitBasics.outline.skills.length;

async function removeContent(statements: { sql: string; args: string[] }[]) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(statements, "write");
  } finally {
    client.close();
  }
}

/** Says AI isn't set up, with a way back and nothing to retry. */
async function expectNotSetUp(page: Page, what: string, treePath: string) {
  const notice = page.getByRole("main").getByRole("alert");
  await expect(notice).toContainText("AI is unavailable");
  await expect(notice).toContainText(
    `Generating the ${what} needs an AI provider, and none is set up.`,
  );
  await expect(notice).not.toContainText(/try again/i);
  await expect(notice.getByRole("button")).toHaveCount(0);
  await expect(notice.getByRole("link", { name: "Back to the Skill Tree" })).toHaveAttribute(
    "href",
    treePath,
  );
}

test("without AI, content that isn't generated says AI isn't set up", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const treePath = new URL(page.url()).pathname;
  const adventureId = treePath.split("/").pop()!;
  try {
    // The first Skill has no Prerequisites, so it is Available.
    const skillId = await skillIdAt(adventureId, 0);
    await removeContent([
      { sql: "DELETE FROM lesson WHERE skill_id = ?", args: [skillId] },
      { sql: "DELETE FROM quest_version WHERE skill_id = ?", args: [skillId] },
      { sql: "UPDATE skill SET content_state = 'not_generated' WHERE id = ?", args: [skillId] },
    ]);
    await page.goto(`${treePath}/skills/${skillId}`);
    await expectNotSetUp(page, "Lesson and Quest", treePath);

    await completeSkills(
      adventureId,
      Array.from({ length: SKILL_COUNT }, (_, position) => [position, "verified"]),
    );
    await removeContent([
      { sql: "DELETE FROM boss_quest_version WHERE adventure_id = ?", args: [adventureId] },
    ]);
    await page.goto(`${treePath}/boss`);
    await expectNotSetUp(page, "Boss Quest", treePath);
  } finally {
    await deleteAdventure(adventureId);
  }
});
