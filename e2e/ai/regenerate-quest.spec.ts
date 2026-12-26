import { completeSkills } from "../complete-skills";
import { expect, test } from "../fixtures";
import { openSkill } from "../open-skill";
import { startStarterTree } from "../start-starter-tree";

// Runs in the `chromium-ai` project, whose server uses the test-only `fixture`
// AI provider (see playwright.config.ts). No network, no API key.

test("Regenerate Quest replaces the questions and tags earlier Attempts", async ({ page }) => {
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await form.getByLabel("Goal", { exact: true }).fill("Learn chess endgames fixture:valid-tree");
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(page).toHaveURL(/\/adventures\/[\w-]+$/);
  await openSkill(page, "Skill 1", { exact: true });
  await page.waitForURL(/\/skills\//);
  await expect(page.getByText("Question number 1?")).toBeVisible();

  // A failed Attempt on the first Quest version.
  for (let n = 1; n <= 5; n++) {
    await page
      .getByRole("group", { name: `Question number ${n}?`, exact: true })
      .getByRole("radio", { name: `Choice ${n}-1`, exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest not passed" })).toBeVisible();
  const history = page.getByTestId("attempt-history");
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).not.toContainText("earlier version");

  // Regenerate: new questions, the Lesson stays, and the Attempt is tagged.
  const lessonBefore = await page.getByTestId("lesson-body").innerText();
  await page.getByRole("button", { name: "Try again" }).click();
  const opener = page.getByRole("button", { name: "Regenerate Quest" });
  await expect(
    page.getByText(
      "Regenerating replaces this Quest's questions. The Lesson and your Attempt history stay.",
    ),
  ).toBeVisible();
  // It comes after the questions, not before them.
  // Both boxes are read in one evaluate, in document coordinates, so a scroll
  // between two calls cannot skew the comparison.
  const [submitBox, openerBox] = await Promise.all([
    page.getByRole("button", { name: "Submit answers" }).elementHandle(),
    opener.elementHandle(),
  ]);
  const tops = await page.evaluate(
    ([a, b]) => {
      const top = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
      return { submit: top(a), regenerate: top(b) };
    },
    [submitBox!, openerBox!] as const,
  );
  expect(tops.regenerate).toBeGreaterThan(tops.submit);

  // Cancelling keeps the questions and the selected answers.
  const selected = page.getByRole("radio", { name: "Choice 1-1", exact: true });
  await selected.check();
  await opener.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(selected).toBeChecked();
  await expect(page.getByText("Question number 1?", { exact: true })).toBeVisible();

  await opener.click();
  await dialog.getByRole("button", { name: "Replace questions" }).click();
  await expect(page.getByText("Replacement question number 1?")).toBeVisible();
  // A short status says so, and focus lands on the Quest's heading.
  await expect(
    page.getByRole("status").filter({ hasText: "The new questions are ready." }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeFocused();
  await expect(page.getByText("Question number 1?", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit answers" })).toBeVisible();
  expect(await page.getByTestId("lesson-body").innerText()).toBe(lessonBefore);
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("earlier version");
});

test("a regenerated Starter Tree Quest says AI wrote it", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, "Python Basics");
  await openSkill(page, "Running Python", { exact: true });
  await page.waitForURL(/\/skills\//);
  const quest = page.getByRole("region", { name: "Knowledge Quest" });
  const notice = page.getByTestId("ai-content-notice");
  await expect(quest.getByRole("button", { name: "Submit answers" })).toBeVisible();
  await expect(notice).toHaveCount(0);

  await page.getByRole("button", { name: "Regenerate Quest" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace questions" }).click();
  await expect(page.getByText("Replacement question number 1?")).toBeVisible();
  // One notice, in the Quest section: the Lesson is still the hand-written one.
  await expect(quest.getByTestId("ai-content-notice")).toBeVisible();
  await expect(notice).toHaveCount(1);
});

test("a Practical Quest's Regenerate says only that the Lesson stays", async ({ page }) => {
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await form.getByLabel("Goal", { exact: true }).fill("Learn chess tactics fixture:valid-tree");
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(page).toHaveURL(/\/adventures\/[\w-]+$/);
  // The second Skill has a Practical Quest, behind the first.
  await completeSkills(
    new URL(page.url()).pathname.split("/").pop()!,
    [[0, "verified"]],
    "file:./data/e2e-ai.db",
  );
  await page.reload();
  await openSkill(page, "Skill 2", { exact: true });
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
  await expect(
    page.getByText("Regenerating replaces this Quest's task. The Lesson stays.", { exact: true }),
  ).toBeVisible();
});
