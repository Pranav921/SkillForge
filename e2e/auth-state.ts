import { readFileSync } from "node:fs";
import path from "node:path";
import type { Cookie, Page } from "@playwright/test";

// The browser tests sign in through the test-only auth provider. The global
// setup signs one user in on each server and saves the browser state, which
// every test of that project starts with.

export const E2E_USER = "Playwright";

export const authStateFile = (port: number | string) =>
  path.join(__dirname, ".auth", `${port}.json`);

export const savedCookies = (file: string): Cookie[] =>
  JSON.parse(readFileSync(file, "utf8")).cookies;

/** Fills in the test sign-in form of the page that is open. */
export async function submitTestSignIn(page: Page, name: string) {
  await page.getByLabel("Test user name").fill(name);
  await page.getByRole("button", { name: "Sign in as test user" }).click();
}
