import { expect, type Page } from "@playwright/test";

/**
 * Starts a Starter Tree from the Dashboard, which must already be open, and
 * returns the new Adventure's Skill Tree URL. By default it clicks the tree's
 * Start (or "Start again …") button; `activate` starts it another way.
 */
export async function startStarterTree(
  page: Page,
  title: string,
  activate: () => Promise<void> = () =>
    page
      .getByRole("button", {
        name: new RegExp(`^Start (again )?${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
      })
      .click(),
) {
  await activate();
  // This one wait is navigation-scale: starting is a server action and a
  // redirect, which can outlast the default 5 s late in a long run against the
  // development server. It is not for first compiles; the global setup warms
  // the routes.
  await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname), { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return page.url();
}
