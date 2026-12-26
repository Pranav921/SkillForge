import { expect, test } from "@playwright/test";

// This project's server has no AI provider (see playwright.config.ts).
test("without AI the Goal section is one sentence and a link, with no AI request", async ({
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
  await expect(section).toContainText(
    "Building an Adventure from a Goal needs AI, which is unavailable.",
  );
  await expect(section.getByRole("link", { name: "Start from a Starter Tree" })).toHaveAttribute(
    "href",
    "#starter-trees-heading",
  );

  // No dead form: no fields and no button.
  await expect(section.locator("input, select, textarea, button")).toHaveCount(0);

  // The Starter Trees still work.
  await expect(page.getByRole("button", { name: "Start Python Basics" })).toBeVisible();
  expect(generationRequests).toEqual([]);
});

test("without AI, the Goal section has no box of its own", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const section = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await expect(section).toBeVisible();
  await expect(section).toHaveCSS("border-top-width", "0px");
  await expect(section).toHaveCSS("border-top-left-radius", "0px");
  expect((await section.boundingBox())!.height).toBeLessThanOrEqual(120);
});

test("without AI, the Starter Trees come before the Goal section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Build an Adventure from a Goal" })).toBeVisible();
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
    "Starter Trees",
    "Build an Adventure from a Goal",
  ]);
});
