import { expect, test } from "@playwright/test";

// This project's server has no AI provider (see playwright.config.ts).
test("the Goal form is disabled and points to the Starter Trees, with no AI request", async ({
  page,
}) => {
  const generationRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/adventures/generate")) {
      generationRequests.push(request.url());
    }
  });

  await page.goto("/");
  const section = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await expect(section).toBeVisible();
  await expect(section.getByRole("note")).toContainText("AI is unavailable");
  await expect(section.getByRole("note")).toContainText(
    "building an Adventure from a Goal needs an AI provider",
  );
  await expect(section.getByRole("note")).toContainText("Starter Trees work without one");
  await expect(section.getByRole("link", { name: "start from a Starter Tree" })).toBeVisible();

  await expect(section.getByLabel("Goal", { exact: true })).toBeDisabled();
  await expect(section.getByRole("combobox", { name: "Starting Difficulty" })).toBeDisabled();
  await expect(section.getByLabel("Background (optional)")).toBeDisabled();
  await expect(section.getByRole("button", { name: "Build my Adventure" })).toBeDisabled();

  // Fields that can't be used count nothing.
  await expect(section.getByText(/of \d+ characters/)).toHaveCount(0);

  // The Starter Trees still work.
  await expect(page.getByRole("button", { name: "Start Python Basics" })).toBeVisible();
  expect(generationRequests).toEqual([]);
});

test("without AI, the Goal form is compact and clearly inactive", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const section = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  const goal = section.getByLabel("Goal", { exact: true });
  const difficulty = section.getByRole("combobox", { name: "Starting Difficulty" });
  const background = section.getByLabel("Background (optional)");
  await expect(background).toBeVisible();

  expect((await section.boundingBox())!.height).toBeLessThanOrEqual(320);
  // Goal and Starting Difficulty share a row, and Background is one line.
  const goalTop = (await goal.boundingBox())!.y;
  expect(Math.abs(goalTop - (await difficulty.boundingBox())!.y)).toBeLessThanOrEqual(2);
  expect((await background.boundingBox())!.height).toBeLessThanOrEqual(48);
  for (const field of [goal, difficulty, background]) {
    await expect(field).toHaveCSS("border-top-style", "dashed");
    await expect(field).toHaveCSS("opacity", "0.5");
  }
});

test("without AI, the Starter Trees come before the Goal form", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Build an Adventure from a Goal" })).toBeVisible();
  const headings = await page.getByRole("main").getByRole("heading", { level: 2 }).allInnerTexts();
  // "Your Adventures" is listed only once there is an Adventure.
  expect(headings.filter((h) => h !== "Your Adventures")).toEqual([
    "Starter Trees",
    "Build an Adventure from a Goal",
  ]);
});
