import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "../db";

// Runs in the `chromium-ai` project (the `fixture` provider, no network). It saves the Goal
// form's states for the UI review into the same folder and manifest as
// e2e/ui-evidence.spec.ts, which runs in the no-AI project.
const OUT_DIR = path.join(process.cwd(), "ui-evidence");
const JOURNEY = "e2e/ai/ui-evidence-goal.spec.ts";
const STATES = ["home-first-visit-1440-goal-form", "goal-generating-1440"];

async function removeAdventures() {
  const client = createClient({ url: "file:./data/e2e-ai.db" });
  try {
    await client.execute("DELETE FROM adventure");
  } finally {
    client.close();
  }
}

test("saves the Goal form states for the UI review", async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(OUT_DIR, { recursive: true });
  const captures: object[] = [];

  async function capture(
    state: string,
    label: string,
    action: string,
    scheme: "dark" | "light",
    measurements: object,
  ) {
    await page.mouse.move(1, 1);
    const file = `${state}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), animations: "disabled" });
    const { width, height } = page.viewportSize()!;
    captures.push({
      file,
      state,
      label: `${label}, ${width}×${height}${scheme === "light" ? " (light theme)" : ""}`,
      viewport: `${width}x${height}`,
      journey: JOURNEY,
      action,
      measurements: {
        horizontalOverflowPx: await horizontalOverflow(page),
        ...measurements,
      },
    });
  }

  await removeAdventures();
  await page.setViewportSize({ width: 1440, height: 900 });

  // A first visit with AI: pressing Build with nothing typed shows the errors.
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("region", { name: "Build an Adventure from a Goal" });
  await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  await expect(form.getByText("Enter a Goal.")).toBeVisible();
  await expect(form.getByText("Choose a Starting Difficulty.")).toBeVisible();
  await form.scrollIntoViewIfNeeded();
  await capture(
    "home-first-visit-1440-goal-form",
    "Home on a first visit, the Goal form with its validation errors",
    'Pressed "Build my Adventure" with nothing typed',
    "dark",
    {
      errors: await form.getByRole("alert").allInnerTexts(),
      goalFocused: await form.getByLabel("Goal", { exact: true }).evaluate(
        (el) => el === document.activeElement,
      ),
    },
  );

  // Generating, with the provider held by the `slow` scenario; cancelled afterwards.
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "light" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await form.getByLabel("Goal", { exact: true }).fill("Learn chess openings fixture:slow");
  await form.getByRole("combobox", { name: "Starting Difficulty" }).selectOption("Beginner");
  await form.getByRole("button", { name: "Build my Adventure" }).click();
  const progress = form.getByRole("status");
  await expect(progress).toContainText("Building your Adventure…");
  await expect(progress.getByTestId("progress-indicator")).toBeVisible();
  await form.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await capture(
    "goal-generating-1440",
    "The Goal form while generating (fixture provider)",
    "Filled the Goal and pressed Build my Adventure",
    "light",
    { progressText: await progress.innerText() },
  );
  await progress.getByRole("button", { name: "Cancel" }).click();

  const manifest = path.join(OUT_DIR, "manifest.json");
  const earlier: { state: string }[] = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, "utf8")).captures
    : [];
  const kept = earlier.filter((e) => !STATES.includes(e.state));
  writeFileSync(manifest, `${JSON.stringify({ captures: [...kept, ...captures] }, null, 2)}\n`);
  await removeAdventures();
});

function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}
