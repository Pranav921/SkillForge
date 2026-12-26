import { test as base, expect } from "@playwright/test";

/**
 * The level-up dialog is modal, so it blocks every click behind it. Tests that
 * are not about it dismiss it automatically (the Level a pass reaches depends on
 * the XP the shared database already holds). Set `dismissLevelUp: false` to see it.
 */
export const test = base.extend<{ dismissLevelUp: boolean }>({
  dismissLevelUp: [true, { option: true }],
  page: async ({ page, dismissLevelUp }, provide) => {
    if (dismissLevelUp) {
      await page.addLocatorHandler(page.locator("dialog.level-up[open]"), async (dialog) => {
        await dialog.getByRole("button", { name: "Continue" }).click();
      });
    }
    await provide(page);
  },
});

export { expect };
