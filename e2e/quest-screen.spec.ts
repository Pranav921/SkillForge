import AxeBuilder from "@axe-core/playwright";
import { type Locator, type Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { completeSkills, skillIdAt } from "./complete-skills";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { openSkill } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { setTheme } from "./themes";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL = sampleGitBasics.skills["repo-basics"];
if (SKILL.quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = SKILL.quest.questions;

async function answerAll(page: Page, pick: "correct" | "wrong") {
  for (const q of QUESTIONS) {
    const option = q.options.find((o) => (pick === "correct" ? o.correct : !o.correct))!;
    const group: Locator = page.getByRole("group", { name: plainText(q.text), exact: true });
    await group.getByRole("radio", { name: plainText(option.text), exact: true }).check();
  }
}

test("the Python Lesson shows the main guard as real Python, in the monospace face", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, "Python Basics");
  const treePath = new URL(page.url()).pathname;
  const adventureId = treePath.split("/").pop()!;
  try {
    // Everything before "Modules and Virtual Environments", so its Lesson opens.
    await completeSkills(
      adventureId,
      Array.from({ length: 9 }, (_, position) => [position, "verified"]),
    );
    await page.goto(`${treePath}/skills/${await skillIdAt(adventureId, 9)}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Modules and Virtual Environments" }),
    ).toBeVisible();
    const body = page.getByTestId("lesson-body");
    const guard = body.locator("p code", { hasText: 'if __name__ == "__main__":' });
    await expect(guard).toBeVisible();
    await expect(guard).toHaveCSS("font-family", /monospace/);
    await expect(body.locator("strong")).toHaveCount(0);
  } finally {
    await deleteAdventure(adventureId);
  }
});

test("a passed review marks each closed row Correct or Incorrect", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureId = new URL(page.url()).pathname.split("/").pop()!;
  try {
    await openSkill(page, "Repository Basics");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();

    // 4 of 5 passes, with the first question answered wrongly.
    await answerAll(page, "correct");
    const missed = QUESTIONS[0];
    await page
      .getByRole("group", { name: plainText(missed.text), exact: true })
      .getByRole("radio", { name: plainText(missed.options.find((o) => !o.correct)!.text), exact: true })
      .check();
    await page.getByRole("button", { name: "Submit answers" }).click();
    await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();

    // Right after passing, and again on a later visit.
    for (const visit of ["after the pass", "on revisit"]) {
      if (visit === "on revisit") {
        await page.reload();
        await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
      }
      const reviews = page.locator("details.review-item:visible");
      await expect(reviews).toHaveCount(QUESTIONS.length);
      for (const q of QUESTIONS) {
        const item = reviews.filter({ has: page.locator("summary", { hasText: plainText(q.text) }) });
        await expect(item).not.toHaveAttribute("open");
        const verdict = item.locator("summary .review-verdict");
        await expect(verdict, visit).toHaveText(q === missed ? "Incorrect" : "Correct");
        await expect(verdict).toBeVisible();
        await expect(verdict.locator("svg")).toBeVisible();
      }
      // Each marker ends at its row's right edge, whatever the question's length.
      const insets = await reviews.locator("summary .review-verdict").evaluateAll((all) =>
        all.map((el) => {
          const row = el.parentElement!.getBoundingClientRect();
          const mark = el.getBoundingClientRect();
          return `${Math.round(row.right - mark.right)},${Math.round(mark.top - row.top)}`;
        }),
      );
      expect(new Set(insets), visit).toEqual(new Set(["0,0"]));
    }
  } finally {
    await deleteAdventure(adventureId);
  }
});

test("submitting with unanswered questions names them inline and sends nothing", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureId = new URL(page.url()).pathname.split("/").pop()!;
  try {
    await openSkill(page, "Repository Basics");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") sent.push(r.url());
    });
    const submit = page.getByRole("button", { name: "Submit answers" });
    const quest = page.locator('section[aria-labelledby="quest-heading"]');
    const message = quest.getByRole("alert");
    // By position on the page: each Attempt shuffles the questions.
    const radios = (i: number) => quest.locator("li.question-card").nth(i).getByRole("radio");

    await submit.click();
    await expect(message).toHaveText(
      `${QUESTIONS.length} questions are unanswered. Answer them all, then submit again.`,
    );
    await expect(message).toHaveClass(/\bnotice-error\b/);
    await expect(message).toBeInViewport();
    await expect(radios(0).first()).toBeFocused();
    // The browser's own validation, and so its bubble, is off.
    await expect(quest.locator("form")).toHaveAttribute("novalidate", "");

    // All but the third: it is named and takes focus.
    for (const i of [0, 1, 3, 4]) await radios(i).first().check();
    await expect(message).toHaveCount(0);
    await submit.click();
    await expect(message).toHaveText("1 question is unanswered. Answer it, then submit again.");
    await expect(radios(2).first()).toBeFocused();
    expect(sent).toEqual([]);
    await expect(page.getByText("No Attempts yet.")).toBeVisible();
  } finally {
    await deleteAdventure(adventureId);
  }
});

test("submitting while signed out shows an error Message and keeps the answers", async ({
  page,
}) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureId = new URL(page.url()).pathname.split("/").pop()!;
  try {
    await openSkill(page, "Repository Basics");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await answerAll(page, "correct");
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Submit answers" }).click();

    const quest = page.locator('section[aria-labelledby="quest-heading"]');
    const message = quest.getByRole("alert");
    await expect(message).toBeVisible();
    await expect(message.locator(".message-title")).toHaveText("Your answers weren't submitted");
    await expect(message.locator(".message-text")).toHaveText("Sign in to continue.");
    await expect(message.locator("svg")).toBeVisible();
    for (const q of QUESTIONS) {
      const option = q.options.find((o) => o.correct)!;
      await expect(
        page
          .getByRole("group", { name: plainText(q.text), exact: true })
          .getByRole("radio", { name: plainText(option.text), exact: true }),
      ).toBeChecked();
    }
    for (const scheme of ["light", "dark"] as const) {
      await setTheme(page, scheme);
      await expect(message).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations.map((v) => v.id), scheme).toEqual([]);
    }
  } finally {
    await deleteAdventure(adventureId);
  }
});

test("Quest screen: Lesson, failed and passing feedback, history and read-only view", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  await openSkill(page, "Repository Basics");
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const questUrl = page.url();

  // The Lesson: objectives, Markdown body (numbered worked example) and search phrases.
  for (const objective of SKILL.lesson.learningObjectives) {
    await expect(page.getByText(plainText(objective), { exact: true })).toBeVisible();
  }
  const body = page.getByTestId("lesson-body");
  // Starter Tree content carries no AI-content notice.
  await expect(body).toBeVisible();
  await expect(page.getByTestId("ai-content-notice")).toHaveCount(0);
  await expect(body).toContainText("Worked example");
  await expect(body.locator("ol > li")).toHaveCount(4);
  for (const phrase of SKILL.lesson.searchPhrases) {
    await expect(page.getByText(phrase, { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("attempt-history")).toHaveCount(0);
  await expect(page.getByText("No Attempts yet.")).toBeVisible();

  // The header names the Quest type and jumps to the Quest section.
  const header = page.locator(".skill-title");
  await expect(header).toContainText("Knowledge Quest");
  const questHeading = page.getByRole("heading", { level: 2, name: "Knowledge Quest" });
  await expect(questHeading).not.toBeInViewport();
  await header.getByRole("link", { name: "Go to the Quest" }).click();
  await expect(questHeading).toBeInViewport();

  // The rules are stated above the questions.
  const rules = page.getByTestId("quest-rules");
  expect(QUESTIONS).toHaveLength(5);
  await expect(rules).toContainText("Pass mark: 4 of 5 correct");
  await expect(rules).toContainText("Unlimited retries");
  await expect(rules).toContainText(/Awards \d+ XP/);
  expect((await rules.boundingBox())!.y).toBeLessThan(
    (await page.locator("li.question-card").first().boundingBox())!.y,
  );

  // A failed Attempt: score and wrong questions, and no correct option anywhere in the Quest.
  await answerAll(page, "wrong");
  await page.getByRole("button", { name: "Submit answers" }).click();
  const resultHeading = page.getByRole("heading", { name: "Quest not passed" });
  await expect(resultHeading).toBeInViewport();
  await expect(resultHeading.locator("svg")).toHaveCount(1);
  // One heading line with the score, then a divided list of the missed questions.
  await expect(resultHeading).toContainText("0 of 5 correct");
  const quest = page.locator('section[aria-labelledby="quest-heading"]');
  // No per-question "Incorrect" markers, red bars or cards: the list is plain rows.
  await expect(quest.getByText("Incorrect", { exact: true })).toHaveCount(0);
  await expect(quest.getByTestId("wrong-question")).toHaveCount(QUESTIONS.length);
  for (const q of QUESTIONS) {
    const item = quest.getByTestId("wrong-question").filter({ hasText: plainText(q.text) });
    const wrong = q.options.find((o) => !o.correct)!;
    await expect(item).toContainText(`Your answer: ${plainText(wrong.text)}`);
    await expect(item).toContainText(wrong.rationale);
    await expect(item.locator(".missed-question")).toHaveCSS("font-weight", "600");
    await expect(item.locator(".missed-rationale")).toHaveCSS("color", /.+/);
  }
  const failedHtml = await quest.innerHTML();
  const missedText = (await quest.getByTestId("wrong-question").allInnerTexts()).join("\n");
  for (const q of QUESTIONS) {
    const wrong = q.options.find((o) => !o.correct)!;
    await expect(quest).toContainText(wrong.rationale);
    expect(missedText).not.toContain(`Your answer: ${plainText(q.options.find((o) => o.correct)!.text)}`);
  }
  expect(failedHtml).not.toMatch(/correct answer|\(correct|checked|data-correct/i);

  // The history lists the failed Attempt.
  const history = page.getByTestId("attempt-history");
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText(`0 of ${QUESTIONS.length} correct`);
  await expect(history).toContainText("Not passed");
  await expect(history).not.toContainText("earlier version");
  // The whole row, with a space on each side of both separators.
  await expect(history.getByRole("listitem")).toHaveText(
    new RegExp(`^[^·]+\\S · 0 of ${QUESTIONS.length} correct · Not passed$`),
    { useInnerText: true },
  );

  // A passing Attempt shows every correct option and every Rationale.
  await expect(page.getByRole("button", { name: "Try again" })).toHaveClass(
    /\bbtn-primary\b/,
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await answerAll(page, "correct");
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  // The summary comes first; the per-question review is collapsed by default.
  await expect(quest.getByTestId("result-facts")).toContainText(/^\+\d+\sXP/);
  await expect(quest.getByRole("link", { name: /^Continue/ })).toBeVisible();
  const reviews = quest.locator("details.review-item");
  await expect(reviews).toHaveCount(QUESTIONS.length);
  for (const review of await reviews.all()) await expect(review).not.toHaveAttribute("open");
  await expect(quest.getByText(/^Correct answer:/).first()).toBeHidden();
  // Closed, each row already says whether the answer was right, with an icon.
  for (const review of await reviews.all()) {
    const verdict = review.locator("summary .review-verdict");
    await expect(verdict).toBeVisible();
    await expect(verdict).toHaveText("Correct");
    await expect(verdict.locator("svg")).toBeVisible();
  }
  // Each section's summary shows the question; expanded, it shows the correct
  // option and every Rationale.
  await expect(quest.getByText(/^Correct answer:/)).toHaveCount(QUESTIONS.length);
  for (const q of QUESTIONS) {
    const item = reviews.filter({ has: page.locator("summary", { hasText: plainText(q.text) }) });
    await expect(item).toHaveCount(1);
    await item.locator("summary").click();
    await expect(item).toHaveAttribute("open");
    await expect(
      item.getByText(`Correct answer: ${plainText(q.options.find((o) => o.correct)!.text)}`, {
        exact: true,
      }),
    ).toBeVisible();
    for (const o of q.options) {
      await expect(item).toContainText(o.rationale);
      await expect(
        item.getByText(`${plainText(o.text)}: ${o.rationale}`, { exact: true }),
      ).toBeVisible();
    }
  }
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history).toContainText("Passed");
  await expect(history).toContainText(`${QUESTIONS.length} of ${QUESTIONS.length} correct`);

  // A Completed Skill is read-only: Lesson, results and history, and no way to submit.
  await page.goto(questUrl);
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  await expect(page.getByText("You have already Completed this Skill.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();
  // The same review as right after passing, with each option's state marked.
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
  await expect(reviews).toHaveCount(QUESTIONS.length);
  for (const q of QUESTIONS) {
    const item = reviews.filter({ has: page.locator("summary", { hasText: plainText(q.text) }) });
    await item.locator("summary").click();
    const correct = q.options.find((o) => o.correct)!;
    await expect(
      item.getByText(`Correct answer: ${plainText(correct.text)}`, { exact: true }),
    ).toBeVisible();
    // The passing Attempt chose the correct option: it alone carries both marks.
    const marked = item.locator("li.review-option[data-correct][data-chosen]");
    await expect(marked).toHaveCount(1);
    await expect(marked).toContainText(correct.rationale);
    await expect(marked.locator(".mark-correct svg")).toBeVisible();
    await expect(marked.locator(".mark-chosen")).toHaveText("Your answer");
    await expect(item.locator(".mark")).toHaveCount(2);
    for (const o of q.options) {
      await expect(
        item.getByText(`${plainText(o.text)}: ${o.rationale}`, { exact: true }),
      ).toBeVisible();
    }
  }
  await expect(page.getByRole("button", { name: /Submit answers|Try again/ })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId("attempt-history").getByRole("listitem")).toHaveCount(2);

  // A Skill under a different Adventure id in the URL is not found.
  const skillId = questUrl.split("/skills/")[1];
  await page.goto(`/adventures/not-this-adventure/skills/${skillId}`);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson" })).toHaveCount(0);

  expect(pageErrors).toEqual([]);
});
