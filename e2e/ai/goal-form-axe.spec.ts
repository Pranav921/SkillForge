import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "../db";
import { inBothThemes } from "../themes";

// Runs in the `chromium-ai` project (the `fixture` provider, no network): axe on the Goal
// form's AI states, each in both themes. The evidence journey stays capture-only.
async function removeAdventures() {
  const client = createClient({ url: "file:./data/e2e-ai.db" });
  try {
    await client.execute("DELETE FROM adventure");
  } finally {
    client.close();
  }
}

/** WCAG 2.2 AA rules; a violation of any impact fails. Runs in light, then dark. */
function expectNoViolations(page: Page, state: string) {
  return inBothThemes(page, async (scheme) => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${state} [${scheme}]: ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(" | ")}`,
      ),
    ).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${state} [${scheme}]: sideways scroll`).toBeLessThanOrEqual(0);
  });
}

test("axe finds nothing on the first visit, the validation errors and the generating state", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await removeAdventures();
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
    const welcome = page.getByRole("region", { name: "Welcome" });
    await expect(welcome.getByRole("listitem")).toHaveText([
      /^1\s*Set a Goal, or pick a Starter Tree/,
      /^2\s*Follow the Skill Tree/,
      /^3\s*Complete Quests to earn XP/,
    ]);
    await expect(form.getByRole("button", { name: "Build my Adventure" })).toBeEnabled();
    await expectNoViolations(page, "first visit");

    await form.getByRole("button", { name: "Build my Adventure" }).click();
    await expect(form.getByText("Enter a Goal.")).toBeVisible();
    await expect(form.getByText("Choose a Starting Difficulty.")).toBeVisible();
    await expectNoViolations(page, "validation errors");

    await page.reload();
    await page.waitForLoadState("networkidle");
    await form.getByLabel("Goal", { exact: true }).fill("Learn chess openings fixture:slow");
    await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
    await form.getByRole("button", { name: "Build my Adventure" }).click();
    const progress = form.getByRole("status");
    await expect(progress).toContainText("Building your Adventure…");
    await expect(progress.getByTestId("progress-indicator")).toBeVisible();
    await expectNoViolations(page, "generating state");
    await progress.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await removeAdventures();
  }
});
