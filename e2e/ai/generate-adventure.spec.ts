import { expect, test, type Page } from "@playwright/test";
import { TERMS } from "@/lib/terms";
import { completeSkills } from "../complete-skills";
import { listRow, openSkill, showList } from "../open-skill";

// This project's server uses the test-only `fixture` AI provider with its test
// flag (see playwright.config.ts). The Goal text picks the fixture scenario
// (`fixture:<name>`). No test here uses the network or an API key.

const GENERATE_PATH = "/api/adventures/generate";

async function fillGoal(page: Page, goal: string, difficulty = "Beginner") {
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await form.getByLabel("Goal", { exact: true }).fill(goal);
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption(difficulty);
  return form;
}

/** How many Adventures with this exact name the Dashboard lists. */
async function listedCount(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  return page.getByRole("link", { name, exact: true }).count();
}

test("the form is enabled and comes first when AI is available", async ({ page }) => {
  const form = await fillGoal(page, "Anything fixture:valid-tree");
  await expect(form.getByRole("note")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Build my Adventure" })).toBeEnabled();
  await expect(
    form.getByText("AI writes the Skills, Lessons and Quests, and it can make factual mistakes."),
  ).toBeVisible();
  const headings = await page
    .getByRole("main")
    .locator("h2")
    .evaluateAll((all) =>
      all
        .filter((h) => !h.closest("[data-testid=continue-panel]"))
        .map((h) => (h as HTMLElement).innerText),
    );
  // "Your Adventures" is listed only once there is an Adventure.
  expect(headings.filter((h) => h !== "Your Adventures")).toEqual([
    "Build an Adventure from a Goal",
    "Starter Trees",
  ]);

  // The form's one explanation of Starting Difficulty.
  const trigger = form.getByRole("button", { name: "What is Starting Difficulty?" });
  await expect(trigger).toHaveCount(1);
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".term-tip-panel:popover-open")).toHaveText(
    TERMS["Starting Difficulty"],
  );
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator(".term-tip-panel:popover-open")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("a Goal needs text and a Starting Difficulty before anything is sent", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(GENERATE_PATH)) requests.push(r.url());
  });
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });

  const goal = form.getByLabel("Goal", { exact: true });
  const difficulty = form.getByRole("combobox", { name: "Starting Difficulty" });
  await expect(goal).not.toHaveAttribute("aria-invalid");

  // Every invalid field is reported at once, each linked to its own message.
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(form.getByRole("alert")).toHaveText([
    "Enter a Goal.",
    "Choose a Starting Difficulty.",
  ]);
  await expect(goal).toHaveAttribute("aria-invalid", "true");
  await expect(goal).toHaveAccessibleDescription("Enter a Goal. 0 of 120 characters");
  await expect(goal).toHaveAttribute("aria-describedby", /\S/);
  await expect(difficulty).toHaveAttribute("aria-invalid", "true");
  await expect(difficulty).toHaveAccessibleDescription("Choose a Starting Difficulty.");
  await expect(difficulty).toHaveAttribute("aria-describedby", /\S/);
  // Focus moves to the first invalid field.
  await expect(goal).toBeFocused();

  await goal.fill("Learn chess");
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(form.getByRole("alert")).toHaveText("Choose a Starting Difficulty.");
  await expect(goal).not.toHaveAttribute("aria-invalid");
  // The error is no longer linked; only the counter describes the field.
  await expect(goal).toHaveAttribute("aria-describedby", "goal-count");
  await expect(difficulty).toBeFocused();

  await expect(form.getByLabel("Goal", { exact: true })).toHaveAttribute("maxlength", "120");
  await expect(form.getByLabel("Background (optional)")).toHaveAttribute("maxlength", "300");
  expect(requests).toEqual([]);
});

test("generates an Adventure from a Goal", async ({ page }) => {
  const goal = "Learn chess openings fixture:valid-tree";
  const form = await fillGoal(page, goal, "Intermediate");
  await form.getByLabel("Background (optional)").fill("I know the rules.");
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  await expect(page).toHaveURL(/\/adventures\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: goal })).toBeVisible();
  // The fixture outline has a chain of Skills; only the first is Available.
  await showList(page);
  await expect(listRow(page, "Skill 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Boss Quest" })).toBeVisible();

  expect(await listedCount(page, goal)).toBe(1);
});

test("a generated Adventure's Skill and Boss Quest pages say AI wrote them", async ({ page }) => {
  const goal = `Learn chess notation ${Date.now()} fixture:valid-tree`;
  const form = await fillGoal(page, goal);
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(page).toHaveURL(/\/adventures\/[\w-]+$/);
  const treePath = new URL(page.url()).pathname;
  const notice = page.getByRole("main").getByText(
    "This content was written by AI and can contain factual mistakes, so check important facts against a trusted source.",
  );

  await openSkill(page, "Skill 1", { exact: true });
  await expect(page.getByTestId("lesson-body")).toBeVisible();
  await expect(notice).toBeVisible();

  // Every fixture Skill Completed, so the Boss Quest is unlocked.
  await completeSkills(
    treePath.split("/").pop()!,
    Array.from({ length: 10 }, (_, position) => [position, "verified"]),
    "file:./data/e2e-ai.db",
  );
  await page.goto(`${treePath}/boss`);
  await expect(page.getByRole("heading", { name: "Knowledge part" })).toBeVisible();
  await expect(notice).toBeVisible();
});

test("shows a Goal refusal in place of a tree and saves nothing", async ({ page }) => {
  const goal = "Do something unsafe fixture:refusal-unsafe";
  const before = await listedCount(page, goal);
  const form = await fillGoal(page, goal);
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  // Scoped to the form's section: Next.js has its own alert for route changes.
  const refusal = form.getByRole("alert");
  await expect(refusal).toContainText("This Goal can't be made into an Adventure.");
  await expect(refusal).toContainText("This Goal is not allowed.");
  await expect(page).toHaveURL(/\/$/);
  await expect(refusal.getByRole("link", { name: "Start from a Starter Tree" })).toBeVisible();
  const edit = refusal.getByRole("button", { name: "Edit the Goal" });
  await expect(edit).toHaveClass(/btn-primary/);
  await expect(refusal.getByRole("button", { name: "Try again" })).toHaveClass(/btn-secondary/);
  await edit.click();
  await expect(form.getByLabel("Goal", { exact: true })).toBeFocused();

  expect(await listedCount(page, goal)).toBe(before);
});

test("shows an invalid-output failure with ways forward and saves nothing", async ({ page }) => {
  const goal = "A tree with a cycle fixture:cycle";
  const before = await listedCount(page, goal);
  const form = await fillGoal(page, goal);
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  const failure = form.getByRole("alert");
  await expect(failure).toContainText("The Adventure could not be built.");
  await expect(failure).toContainText("The AI returned content that did not pass the checks.");
  await expect(failure).toContainText(
    "Nothing was saved, so try again or rephrase the Goal.",
  );
  await expect(failure.getByRole("button", { name: "Try again" })).toHaveClass(/btn-secondary/);
  await expect(failure.getByRole("button", { name: "Edit the Goal" })).toHaveClass(/btn-primary/);
  await expect(failure.getByRole("link", { name: "Start from a Starter Tree" })).toBeVisible();

  // Trying again makes a fresh request, which fails the same way.
  const retry = page.waitForRequest((r) => r.url().includes(GENERATE_PATH));
  await failure.getByRole("button", { name: "Try again" }).click();
  await retry;
  await expect(failure).toContainText("did not pass the checks");
  await failure.getByRole("button", { name: "Edit the Goal" }).click();
  await expect(form.getByLabel("Goal", { exact: true })).toBeFocused();

  expect(await listedCount(page, goal)).toBe(before);
});

test("a rate limit says to wait and mentions the free-tier quota", async ({ page }) => {
  const goal = "A busy AI service fixture:rate-limit";
  const before = await listedCount(page, goal);
  const form = await fillGoal(page, goal);
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  const failure = form.getByRole("alert");
  await expect(failure).toContainText("The AI service is rate limited right now.");
  await expect(failure).toContainText(
    "Wait a minute, then try again; on a free tier, today's request quota may be used up.",
  );
  await expect(failure.getByRole("button", { name: "Try again" })).toHaveClass(/btn-primary/);
  await expect(failure.getByRole("button", { name: "Edit the Goal" })).toHaveClass(/btn-secondary/);

  expect(await listedCount(page, goal)).toBe(before);
});

test("an Adventure saved just before Cancel appears straight away", async ({ page }) => {
  const goal = `Learn chess openings ${Date.now()} fixture:valid-tree`;
  let saved = false;
  let answerLate = async () => {};
  // The server finishes and saves, but its answer is held until after Cancel.
  await page.route(`**${GENERATE_PATH}`, async (route) => {
    const response = await route.fetch();
    answerLate = () => route.fulfill({ response });
    saved = true;
  });
  const form = await fillGoal(page, goal);
  const links = page.getByRole("region", { name: "Your Adventures" }).getByRole("listitem");
  // Counted by the Adventure pages linked, so a shared database does not matter.
  const hrefs = () =>
    links
      .locator("a.adv-row-name")
      .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  const before = await hrefs();
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect.poll(() => saved).toBe(true);
  await form.getByRole("button", { name: "Cancel" }).click();

  await expect
    .poll(async () => (await hrefs()).filter((h) => !before.includes(h)).length)
    .toBe(1);
  const added = (await hrefs()).find((h) => !before.includes(h))!;
  const told = form.getByRole("status");
  await expect(told).toContainText("It finished building before you cancelled.");
  await expect(told.getByRole("link", { name: /^Open Learn chess openings/ })).toHaveAttribute(
    "href",
    added,
  );
  // The answer arriving now changes nothing; the browser has already dropped the request.
  await answerLate().catch(() => {});
  await expect(told).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("the Goal form shows an example, a hint and live character counts", async ({ page }) => {
  await page.goto("/");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  const goal = form.getByLabel("Goal", { exact: true });
  const background = form.getByLabel("Background (optional)");
  await expect(goal).toHaveAttribute("placeholder", "e.g. Bake sourdough bread at home");
  await expect(background).toHaveAccessibleDescription(
    "What you already know, or what you want to focus on. 0 of 300 characters",
  );
  await expect(goal).toHaveAccessibleDescription("0 of 120 characters");
  for (const [field, max] of [
    [goal, 120],
    [background, 300],
  ] as const) {
    const count = form.getByText(new RegExp(`of ${max} characters$`));
    await expect(count).toHaveText(`0 of ${max} characters`);
    // The count itself is silent; only nearing and reaching the limit are announced.
    await expect(count).not.toHaveAttribute("aria-live");
    const announced = count.locator("xpath=following-sibling::p[@aria-live='polite']");
    await field.fill("Chess");
    await expect(count).toHaveText(`5 of ${max} characters`);
    await expect(announced).toHaveText("");
    const near = Math.ceil(max * 0.9);
    await field.fill("a".repeat(near - 1));
    await expect(announced).toHaveText("");
    for (const length of [near, max - 1]) {
      await field.fill("a".repeat(length));
      await expect(announced).toHaveText(`You are close to the limit of ${max} characters.`);
    }
    await field.fill("a".repeat(max));
    await expect(announced).toHaveText(`You reached the limit of ${max} characters.`);
  }
});

test("cancelling ends the wait, aborts the request and saves nothing", async ({ page }) => {
  const goal = "A very slow answer fixture:slow";
  const aborted: string[] = [];
  page.on("requestfailed", (r) => {
    if (r.url().includes(GENERATE_PATH)) aborted.push(r.failure()?.errorText ?? "");
  });
  const before = await listedCount(page, goal);
  const form = await fillGoal(page, goal);
  await form.getByRole("button", { name: "Build my Adventure" }).click();

  const progress = form.getByRole("status");
  await expect(progress).toContainText("Building your Adventure…");
  await expect(progress).toContainText("It usually takes under a minute.");
  await expect(progress).toContainText(`Your Goal: ${goal}`);
  const indicator = progress.getByTestId("progress-indicator");
  await expect(indicator).toBeVisible();
  const animation = () => indicator.evaluate((el) => getComputedStyle(el).animationName);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await animation()).not.toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await animation()).toBe("none");
  await expect(progress.getByRole("button", { name: "Cancel" })).toBeFocused();
  await progress.getByRole("button", { name: "Cancel" }).click();

  // Back at the form, on its submit button, with what the Learner typed still in it.
  await expect(form.getByRole("button", { name: "Build my Adventure" })).toBeFocused();
  await expect(form.getByLabel("Goal", { exact: true })).toHaveValue(goal);
  await expect.poll(() => aborted.length).toBe(1);
  await expect(form.getByText("It finished building before you cancelled.")).toHaveCount(0);

  expect(await listedCount(page, goal)).toBe(before);
});
