import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { submitTestSignIn } from "./auth-state";
import { expect, test } from "./fixtures";

// Signing in and out, and what a signed-out visitor sees. Each test starts
// signed out and uses its own test user.

test.use({ storageState: { cookies: [], origins: [] } });

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => v.id)).toEqual([]);
}

const signInUrl = (next: string) => new RegExp(`/sign-in\\?next=${encodeURIComponent(next)}$`);

test("a signed-out visitor sees a public home page with a way to sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "SkillForge" })).toBeVisible();
  await expect(page).toHaveTitle("SkillForge");
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toBeVisible();
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByTestId("header-xp")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toHaveCount(0);
  await expectNoSeriousViolations(page);

  await header.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Test user name")).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("a protected page asks for sign-in and returns there; sign out ends it", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(signInUrl("/account"));

  await submitTestSignIn(page, "Ada Lovelace");

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText("Signed in as Ada.")).toBeVisible();

  // The account control, by keyboard.
  const control = page.locator("header").getByRole("button", { name: "Account menu for Ada" });
  const account = page.locator("header").getByRole("link", { name: "Account", exact: true });
  const signOut = page.locator("header").getByRole("button", { name: "Sign out" });
  await expect(control).toHaveAttribute("aria-expanded", "false");
  await expect(signOut).toBeHidden();
  await control.focus();
  await page.keyboard.press("Enter");
  await expect(control).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(account).toBeFocused();
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");
  await expect(control).toBeFocused();
  await expect(signOut).toBeHidden();

  await control.click();
  await signOut.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "SkillForge" })).toBeVisible();
  await expect(page.locator("header").getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL(signInUrl("/account"));
});

test("each signed-in person starts with their own empty Dashboard", async ({ page }) => {
  await page.goto("/sign-in");
  await submitTestSignIn(page, "Grace");

  await expect(page.getByRole("region", { name: "Welcome" })).toBeVisible();
  await expect(page.getByTestId("header-xp")).toHaveText("0 XP");
});

test("Adventure pages and the API refuse a signed-out visitor", async ({ page, baseURL }) => {
  for (const path of [
    "/adventures/some-id",
    "/adventures/some-id/boss",
    "/adventures/some-id/skills/some-skill",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(signInUrl(path));
  }

  for (const path of ["/api/adventures/generate", "/api/skills/regenerate-quest"]) {
    const response = await page.request.post(path, {
      headers: { origin: new URL(baseURL!).origin },
      data: {},
    });
    expect(response.status(), path).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
  }
});

test("a sign-in error shows a fixed message and never the query's text", async ({ page }) => {
  await page.goto("/sign-in?error=callback");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Sign-in didn't finish. Please try again.",
  );

  await page.goto("/sign-in?error=Call%20this%20number");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Sign-in didn't work. Please try again.",
  );
  await expect(page.getByText("Call this number")).toHaveCount(0);

  // A return address on another origin is ignored.
  await page.goto("/sign-in?next=%2F%2Fevil.example");
  await submitTestSignIn(page, "Edsger");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  expect(new URL(page.url()).hostname).toBe("127.0.0.1");
});
