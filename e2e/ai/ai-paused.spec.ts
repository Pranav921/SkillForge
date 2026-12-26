import { createClient } from "../db";
import { plainText } from "../quiz-text";
import { expect, test } from "@playwright/test";
import { openSkill } from "../open-skill";
import { startStarterTree } from "../start-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";

// Runs in the `chromium-ai` project (the test-only `fixture` provider). The
// emergency disable flag lives in the database, so flipping it needs no restart:
// it is checked when a provider call is reserved. No network, no API key.

const DATABASE_URL = "file:./data/e2e-ai.db";

const FIRST_SKILL = pythonBasics.outline.skills.find(
  (s) => s.prerequisites.length === 0 && s.questType === "knowledge",
)!;
const QUEST = pythonBasics.skills[FIRST_SKILL.id].quest;
if (QUEST.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = QUEST.questions;

async function execute(sql: string, args: string[] = []) {
  const client = createClient({ url: DATABASE_URL });
  try {
    await client.execute({ sql, args });
  } finally {
    client.close();
  }
}

const setPaused = (paused: boolean) =>
  execute(`UPDATE skillforge.ai_control SET disabled = ${paused}`);

/** The Adventure this spec started, removed so later specs can start the tree afresh. */
let adventureId: string | undefined;

test.afterEach(async () => {
  await setPaused(false);
  if (adventureId) await execute("DELETE FROM adventure WHERE id = ?", [adventureId]);
  adventureId = undefined;
});

test("with AI paused in the database, the Goal form explains it and Starter Trees still work", async ({
  page,
}) => {
  await setPaused(true);
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await form.getByLabel("Goal", { exact: true }).fill("Learn chess endgames fixture:valid-tree");
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  const message = page.getByRole("alert").filter({ hasText: "AI is paused for now" });
  await expect(message).toBeVisible();
  await expect(message).toContainText("Starter Trees still work");
  // Nothing about anyone's usage or any setting value.
  await expect(message).not.toContainText(/\d/);

  // A Starter Tree starts and its first Knowledge Quest is passed, with AI still paused.
  await page.goto("/");
  const treeUrl = await startStarterTree(page, "Python Basics");
  adventureId = new URL(treeUrl).pathname.split("/").pop();
  await openSkill(page, FIRST_SKILL.name, { exact: true });
  await page.waitForURL(/\/skills\//);
  for (const q of QUESTIONS) {
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(q.options.find((o) => o.correct)!.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();

  // The Completion was saved: a reload still shows the Skill as Completed.
  await page.reload();
  await expect(page.getByText("You have already Completed this Skill.")).toBeVisible();
});
