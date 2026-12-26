import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { signedInContext, submitTestSignIn } from "./auth-state";
import { createClient } from "./db";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";

// Account deletion, response caching and what one browser keeps between two
// people. Every test uses its own test users.

test.use({ storageState: { cookies: [], origins: [] } });

async function query(sql: string, ...args: string[]) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    return (await client.execute({ sql, args })).rows;
  } finally {
    client.close();
  }
}

const adventuresOf = (learnerId: string) =>
  query("SELECT id, name FROM adventure WHERE learner_id = ?", learnerId);
const learnerRows = (learnerId: string) => query("SELECT id FROM learner WHERE id = ?", learnerId);

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => v.id)).toEqual([]);
}

test("deleting an account needs the typed word and removes only that person's data", async ({
  page,
  browser,
  baseURL,
}) => {
  const run = Date.now().toString(36);
  const other = await signedInContext(browser, baseURL!, `keep-${run}`);
  await startStarterTree(other.page, "Python Basics");
  await page.goto("/sign-in");
  await submitTestSignIn(page, `gone-${run}`);
  await startStarterTree(page, "Python Basics");
  const kept = await adventuresOf(`test-keep-${run}`);
  expect(kept).toHaveLength(1);

  await page.goto("/account");
  await expect(page.getByTestId("stored-adventures")).toHaveText("1");
  await expect(page.getByTestId("stored-provider")).toHaveText("Test sign-in");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2, name: "Appearance" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "Your data" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "Delete account" })).toBeVisible();
  const appearance = main.getByRole("radiogroup", { name: "Appearance" });
  await appearance.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await appearance.getByRole("radio", { name: "System" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: "Delete account", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Delete your account?" });
  await expect(dialog).toContainText("This is permanent.");
  // Opened with the mouse, the script-focused Cancel still shows the focus ring.
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  const ring = await cancel.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: s.outlineWidth };
  });
  expect(ring).toEqual({ style: "solid", width: "2px" });
  const confirm = dialog.getByRole("button", { name: "Delete my account" });
  const word = dialog.getByLabel("Type DELETE to confirm");
  await expect(confirm).toBeDisabled();
  await word.fill("delete");
  await expect(confirm).toBeDisabled();
  // Enter submits nothing while the button is disabled.
  await word.press("Enter");
  await expect(dialog).toBeVisible();
  expect(await adventuresOf(`test-gone-${run}`)).toHaveLength(1);
  await expectNoSeriousViolations(page);
  for (const size of [
    { width: 1440, height: 900 },
    { width: 375, height: 800 },
  ]) {
    await page.setViewportSize(size);
    await expect(dialog).toBeVisible();
    const gap = await dialog.evaluate((el) => {
      const p = el.querySelector("p.delete-account-text")!;
      const label = el.querySelector("label")!;
      const range = document.createRange();
      range.selectNodeContents(p);
      const rects = range.getClientRects();
      const last = rects[rects.length - 1];
      return label.getBoundingClientRect().top - last.bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(12);
  }
  await word.fill("DELETE");
  await confirm.click();

  await expect(page).toHaveURL(/\/\?account=deleted$/);
  // The landing page's example graph has its own loading status.
  await expect(page.getByRole("status").filter({ hasNotText: "Loading the map" })).toContainText(
    "Your account and learning data have been deleted.",
  );
  await expect(page.locator("header").getByRole("link", { name: "Sign in" })).toBeVisible();
  expect(await learnerRows(`test-gone-${run}`)).toEqual([]);
  expect(await adventuresOf(`test-gone-${run}`)).toEqual([]);
  expect(await adventuresOf(`test-keep-${run}`)).toEqual(kept);

  await page.goto("/sign-in");
  await submitTestSignIn(page, `gone-${run}`);
  await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
  await expect(page.getByTestId("header-xp")).toHaveText("0 XP");
  await other.context.close();
});

test("a direct deletion request needs the session, and can only delete its own account", async ({
  browser,
  baseURL,
  request,
}) => {
  const run = Date.now().toString(36);
  const origin = new URL(baseURL!).origin;
  const victim = await signedInContext(browser, baseURL!, `victim-${run}`);
  await startStarterTree(victim.page, "Python Basics");
  const attacker = await signedInContext(browser, baseURL!, `other-${run}`);
  const form = { confirmation: "DELETE", learnerId: `test-victim-${run}` };
  const options = { headers: { origin }, form, maxRedirects: 0 };

  const signedOut = await request.post("/account/delete", options);
  expect(signedOut.status()).toBe(303);
  expect(signedOut.headers().location).toBe("/sign-in?next=%2Faccount");
  expect(await learnerRows(`test-other-${run}`)).toHaveLength(1);

  const named = await attacker.context.request.post("/account/delete", options);
  expect(named.headers().location).toBe("/?account=deleted");
  expect(await learnerRows(`test-other-${run}`)).toEqual([]);
  expect(await adventuresOf(`test-victim-${run}`)).toHaveLength(1);

  await victim.context.close();
  await attacker.context.close();
});

test("no signed-in page or API response may be cached", async ({ page, baseURL }) => {
  await page.goto("/sign-in");
  await submitTestSignIn(page, `cache-${Date.now().toString(36)}`);
  const treeUrl = new URL(await startStarterTree(page, "Python Basics")).pathname;
  const skillUrl = await page
    .getByRole("main")
    .locator(`a[href^="${treeUrl}/skills/"]`)
    .first()
    .getAttribute("href");

  // The development server replaces a page's header with its own `no-store`;
  // `src/proxy.test.ts` covers the `private, no-store` a production server keeps.
  for (const url of ["/", treeUrl, skillUrl!, "/account"]) {
    const response = await page.request.get(url);
    expect(response.status(), url).toBe(200);
    expect(response.headers()["cache-control"], url).toContain("no-store");
  }
  for (const url of ["/api/adventures/generate", "/api/skills/regenerate-quest"]) {
    const response = await page.request.post(url, {
      headers: { origin: new URL(baseURL!).origin },
      data: {},
    });
    expect(response.headers()["cache-control"], url).toBe("private, no-store");
  }
});

test("after A signs out, B sees nothing of A's by navigating or going back", async ({ page }) => {
  const run = Date.now().toString(36);
  const secret = `Numbat${run}`;
  await page.goto("/sign-in");
  await submitTestSignIn(page, `first-${run}`);
  await startStarterTree(page, "Python Basics");
  await query("UPDATE adventure SET name = ? WHERE learner_id = ?", secret, `test-first-${run}`);

  // A browses by links, so the client router holds these pages.
  const sidebar = page.locator("aside");
  await sidebar.getByRole("link", { name: "SkillForge" }).click();
  await page.getByRole("link", { name: secret, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: secret })).toBeVisible();
  await sidebar.getByRole("button", { name: /^Account menu/ }).click();
  await sidebar.getByRole("link", { name: "Account", exact: true }).click();
  await expect(page.getByTestId("stored-adventures")).toHaveText("1");
  await sidebar.getByRole("button", { name: /^Account menu/ }).click();
  await sidebar.getByRole("button", { name: "Sign out" }).click();
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();

  await header.getByRole("link", { name: "Sign in" }).click();
  await submitTestSignIn(page, `second-${run}`);
  await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();

  /** Nothing of A's on the page, hidden or shown. */
  const expectNothingOfA = async (step: string) => {
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Loading", { exact: false }).filter({ visible: true })).toHaveCount(
      0,
    );
    expect(await page.content(), `${step}: ${page.url()}`).not.toContain(secret);
  };
  await expectNothingOfA("signed in as B");
  for (let step = 1; step <= 6; step++) {
    await page.goBack();
    await expectNothingOfA(`back ${step}`);
  }
  for (let step = 1; step <= 6; step++) {
    await page.goForward();
    await expectNothingOfA(`forward ${step}`);
  }
});
