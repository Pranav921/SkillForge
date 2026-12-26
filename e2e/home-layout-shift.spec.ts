import type { Page } from "@playwright/test";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";

const TREE_TITLE = "Sample: Git Basics";

/** The first Starter Tree's Start button and every Adventure row, measured in the document. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const button = document.querySelector<HTMLElement>("#starter-trees-heading ~ ul button");
    const top = button ? button.getBoundingClientRect().top + window.scrollY : -1;
    const rows = [...document.querySelectorAll<HTMLElement>(".adv-row")].map(
      (r) => r.getBoundingClientRect().height,
    );
    return { top, rows };
  });
}

test.describe("Home keeps its layout at hydration", () => {
  test.setTimeout(240_000);

  // One setup serves both widths: the tests only read Home.
  test.describe.configure({ mode: "serial" });
  // The first test (and a retry of it) makes the 12 Adventures through its own page.
  let started = false;
  test.beforeEach(async ({ page }) => {
    if (started) return;
    await deleteAdventures();
    await page.goto("/");
    for (let i = 0; i < 12; i++) {
      await page.goto("/");
      await startStarterTree(page, TREE_TITLE);
    }
    started = true;
  });
  test.afterAll(async () => {
    await deleteAdventures();
  });

  for (const size of [
    { width: 375, height: 700 },
    { width: 320, height: 640 },
  ]) {
    test(`rows and the Start button do not move at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);

      // Streamed HTML and CSS only: React never hydrates, so times stay in UTC.
      await page.route(/\.js(\?.*)?$/, (route) => route.abort());
      await page.goto("/");
      await expect(page.locator(".adv-row")).toHaveCount(12);
      await expect(page.getByTestId("last-played").first()).toContainText("UTC");
      // React 19 may keep streamed content in a hidden node for up to 300 ms.
      await expect(page.locator(".adv-row").first()).toBeVisible();
      await expect(page.locator("#starter-trees-heading")).toBeVisible();
      const before = await measure(page);
      expect(before.top).toBeGreaterThan(0);
      await page.unrouteAll({ behavior: "wait" });

      await page.goto("/");
      await expect(async () => {
        const texts = await page.getByTestId("last-played").allInnerTexts();
        expect(texts).toHaveLength(12);
        for (const t of texts) expect(t.trim().endsWith("UTC")).toBe(false);
      }).toPass();
      await expect(page.locator(".adv-row").first()).toBeVisible();
      await expect(page.locator("#starter-trees-heading")).toBeVisible();
      const after = await measure(page);

      expect(after.rows).toHaveLength(before.rows.length);
      expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
      after.rows.forEach((h, i) => expect(Math.abs(h - before.rows[i])).toBeLessThanOrEqual(1));
    });
  }
});

test.describe("the Continue panel's miniature", () => {
  test("shows wider than 640 px and not at 640 px or narrower", async ({ page }) => {
    await deleteAdventures();
    try {
      await page.goto("/");
      await startStarterTree(page, TREE_TITLE);
      await page.goto("/");
      const mini = page.getByTestId("continue-panel").locator(".tree-mini");
      await page.setViewportSize({ width: 641, height: 800 });
      await expect(mini).toBeVisible();
      await page.setViewportSize({ width: 640, height: 800 });
      await expect(mini).toBeHidden();
      await page.setViewportSize({ width: 375, height: 800 });
      await expect(mini).toBeHidden();
      await expect(page.getByTestId("continue-panel").locator("#continue-next")).toBeVisible();
    } finally {
      await deleteAdventures();
    }
  });
});
