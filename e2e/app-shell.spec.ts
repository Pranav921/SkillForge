import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { inBothThemes } from "./themes";
import { levelProgress } from "@/domain/level-progress";
import { pythonBasics } from "@/domain/content/python-starter-tree";

// The app shell: the sidebar, the rail, the phone's top bar and overlay, and the public
// header. Each test starts its own Adventure and asserts relative changes.

const DESKTOP = { width: 1440, height: 900 };
const SKILLS = pythonBasics.outline.skills.length;
const STORAGE_KEY = "skillforge-sidebar";

// Not "aside": the example Adventure's notice is one too.
const sidebar = (page: Page) => page.locator("#shell-sidebar");
const widthOf = async (page: Page) => Math.round((await sidebar(page).boundingBox())!.width);

/** Starts Python Basics and returns the Adventure's path. */
async function startPython(page: Page) {
  await page.goto("/");
  const url = await startStarterTree(page, "Python Basics");
  return new URL(url).pathname;
}

/** axe at the current state, in light and then in dark. */
function expectNoViolations(page: Page, label: string) {
  return inBothThemes(page, async (scheme) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      violations.map(
        (v) => `${label} [${scheme}] ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("the sidebar, wider than 1100 px", () => {
  test.use({ viewport: DESKTOP });

  test("lists the Adventures, marks the current one, and shows the Level block", async ({
    page,
  }) => {
    const path = await startPython(page);
    const nav = sidebar(page);
    expect(await widthOf(page)).toBe(232);
    await expect(nav.getByRole("link", { name: "SkillForge" })).toHaveAttribute("href", "/");

    // On the Skill Tree, the Adventure is the current page; Home is not.
    const link = nav.getByRole("list", { name: "Adventures" }).locator(`a[href="${path}"]`);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(link).toContainText("Python Basics");
    await expect(link).toContainText(new RegExp(`\\d+/${SKILLS}$`));
    await expect(nav.getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
      /.+/,
    );

    // Home is current on the Dashboard, and the Adventure is a link to its Skill Tree.
    await nav.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(link).not.toHaveAttribute("aria-current", /.+/);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));

    // New Adventure goes to the Goal form on Home.
    await nav.getByRole("link", { name: "New Adventure" }).click();
    await expect(page).toHaveURL(/\/#new-adventure$/);
    await expect(page.getByRole("region", { name: "Build an Adventure from a Goal" })).toBeVisible();

    // The Level block: the same numbers the old header showed.
    const totalXp = Number.parseInt((await page.getByTestId("header-xp").textContent())!, 10);
    const { level, xpIntoLevel, xpForLevel } = levelProgress(totalXp);
    await expect(page.getByTestId("header-level")).toHaveText(`Level ${level}`);
    await expect(page.getByTestId("header-xp-progress")).toHaveText(
      `${xpIntoLevel} / ${xpForLevel} XP`,
    );
    await expect(nav.getByRole("button", { name: "What is XP?" })).toBeVisible();

    // The Theme switch and the account menu.
    await expect(nav.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    await nav.getByRole("button", { name: /^Account menu/ }).click();
    await expect(nav.getByRole("link", { name: "Account", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Privacy notice" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(nav.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("collapses to a rail by button and by the [ key, and remembers it", async ({ page }) => {
    await startPython(page);
    const collapse = page.getByRole("button", { name: "Collapse sidebar" });
    await collapse.click();
    expect(await widthOf(page)).toBe(52);
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBe("rail");

    // The rail keeps named icon buttons and links, and the Level ring.
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await expect(sidebar(page).getByRole("link", { name: "Home" })).toBeVisible();
    await expect(sidebar(page).getByRole("link", { name: "New Adventure" })).toBeVisible();
    await expect(sidebar(page).getByRole("button", { name: /^Account menu/ })).toBeVisible();
    await expect(sidebar(page).locator(".level-ring")).toBeVisible();
    await expect(sidebar(page).getByRole("link", { name: "Home" })).toHaveAttribute(
      "title",
      "Home",
    );
    // The content widens.
    const main = (await page.getByRole("main").boundingBox())!;
    expect(main.x).toBeLessThan(232);

    // Remembered across a reload, from the first paint.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "rail");
    // The navigation streams in after the page; wait for it.
    await expect(sidebar(page)).toBeVisible();
    expect(await widthOf(page)).toBe(52);

    // The [ key toggles it, but never while typing in a field.
    await page.keyboard.press("[");
    expect(await widthOf(page)).toBe(232);
    await page.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", '<input id="probe" aria-label="Probe">');
    });
    await page.locator("#probe").focus();
    await page.keyboard.type("[");
    await expect(page.locator("#probe")).toHaveValue("[");
    expect(await widthOf(page)).toBe(232);
    await page.locator("#probe").evaluate((el) => (el as HTMLElement).blur());
    await page.keyboard.press("[");
    expect(await widthOf(page)).toBe(52);
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBe("rail");
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    expect(await widthOf(page)).toBe(232);
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBe("open");
  });
});

test.describe("the sidebar at 761 to 1100 px", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("starts as a rail unless the Learner opened it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    expect(await widthOf(page)).toBe(52);
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    expect(await widthOf(page)).toBe(232);
    await page.reload();
    // The navigation streams in after the page; wait for it before measuring.
    await expect(sidebar(page)).toBeVisible();
    expect(await widthOf(page)).toBe(232);
    await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
  });
});

test.describe("the phone", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("a top bar with Menu, the title and the Level ring; no sideways scroll", async ({
    page,
  }) => {
    await page.goto("/");
    // The bar streams in after the page: wait for it, not the skeleton.
    await expect(page.locator(".shell-skeleton")).toHaveCount(0);
    const bar = page.locator(".shell-topbar:not(.shell-skeleton)");
    expect(Math.round((await bar.boundingBox())!.height)).toBe(52);
    await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible();
    await expect(bar.getByText("Home", { exact: true })).toBeVisible();
    await expect(page.getByTestId("topbar-level")).toBeVisible();
    await expect(page.getByTestId("topbar-level")).toHaveAccessibleName(/^Level \d+, \d+ of \d+ XP$/);
    await expect(sidebar(page)).toBeHidden();
    await expectNoHorizontalScroll(page);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalScroll(page);
    await expect(page.getByTestId("topbar-level")).toBeInViewport();
  });

  test("the top bar is the page's banner, and the open drawer fills the screen's height", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator(".shell-skeleton")).toHaveCount(0);
    const banner = page.getByRole("banner");
    await expect(banner).toContainText("Home");
    await expect(banner.locator(".topbar-title")).toHaveText("Home");
    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    expect(await drawer.boundingBox()).toMatchObject({ x: 0, y: 0, height: 800 });
  });

  test("Menu opens a modal overlay that holds the focus and closes four ways", async ({
    page,
  }) => {
    const path = await startPython(page);
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu" });
    const overlay = page.getByRole("dialog", { name: "Menu" });
    await menu.click();
    await expect(overlay).toBeVisible();
    await expect(overlay.getByRole("button", { name: "Close menu" })).toBeFocused();
    await expect(overlay.getByTestId("header-level")).toBeVisible();
    await expect(overlay.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    await expect(overlay.getByRole("list", { name: "Adventures" })).toBeVisible();

    // Tab stays inside, in both directions.
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("aside") !== null)).toBe(
        true,
      );
    }
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("aside") !== null)).toBe(
        true,
      );
    }

    // Esc closes it and returns the focus to Menu.
    await page.keyboard.press("Escape");
    await expect(overlay).toBeHidden();
    await expect(menu).toBeFocused();

    // The close button.
    await menu.click();
    await overlay.getByRole("button", { name: "Close menu" }).click();
    await expect(overlay).toBeHidden();
    await expect(menu).toBeFocused();

    // The backdrop covers the page, and a click on it closes the menu.
    await menu.click();
    await expect(overlay).toBeVisible();
    const backdrop = page.locator(".shell-backdrop");
    const box = (await backdrop.boundingBox())!;
    expect(box).toMatchObject({ x: 0, y: 0, width: 375, height: 800 });
    await page.mouse.click(360, 400);
    await expect(overlay).toBeHidden();
    await expect(menu).toBeFocused();

    // Choosing a link closes it.
    await menu.click();
    await overlay.getByRole("list", { name: "Adventures" }).locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(overlay).toBeHidden();
    await expect(page.locator(".shell-topbar:not(.shell-skeleton)").getByText("Python Basics")).toBeVisible();
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: DESKTOP });

  for (const path of ["/", "/demo", "/privacy", "/sign-in"]) {
    test(`${path} has the public header and a footer with the Privacy notice link`, async ({
      page,
    }) => {
      await page.goto(path);
      const header = page.locator("header");
      await expect(header.getByRole("link", { name: "SkillForge" })).toHaveAttribute("href", "/");
      await expect(header.getByRole("link", { name: "Demo" })).toHaveAttribute("href", "/demo");
      await expect(header.getByRole("link", { name: "Privacy notice" })).toHaveAttribute(
        "href",
        "/privacy",
      );
      await expect(header.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
      await expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/sign-in",
      );
      await expect(
        page.getByRole("contentinfo").getByRole("link", { name: "Privacy notice" }),
      ).toBeVisible();
      await expect(sidebar(page)).toHaveCount(0);
    });
  }

  test("the header fits on one row at 375 and 320 px", async ({ page }) => {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      // The navigation streams in after the page; the skeleton is a header too.
      const header = page.locator("header.public-header:not(.skel-pub)");
      await expect(header).toBeVisible();
      const bar = (await header.boundingBox())!;
      expect(bar.height).toBeLessThanOrEqual(60);
      const signIn = (await header.getByRole("link", { name: "Sign in" }).boundingBox())!;
      expect(signIn.x + signIn.width).toBeLessThanOrEqual(width);
      await expectNoHorizontalScroll(page);
    }
  });
});

test.describe("signed in, on public pages", () => {
  test.use({ viewport: DESKTOP });

  test("/privacy and /demo show the signed-in shell, not the public header", async ({ page }) => {
    for (const path of ["/privacy", "/demo"]) {
      await page.goto(path);
      await expect(sidebar(page)).toBeVisible();
      await expect(page.locator(".public-header")).toHaveCount(0);
      await expect(page.locator(".app-footer")).toHaveCount(0);
    }
  });
});

test.describe("accessibility of the shell", () => {
  {
    test("no axe violations on the sidebar, rail and phone states, in both themes", async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(DESKTOP);
      await startPython(page);
      await page.goto("/");
      await expect(sidebar(page).getByRole("list", { name: "Adventures" })).toBeVisible();
      await expectNoViolations(page, "sidebar");

      await sidebar(page).getByRole("button", { name: /^Account menu/ }).click();
      await expect(sidebar(page).getByRole("button", { name: "Sign out" })).toBeVisible();
      await expectNoViolations(page, "account menu");
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
      await expectNoViolations(page, "rail");
      await page.getByRole("button", { name: "Expand sidebar" }).click();

      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
      await expectNoViolations(page, "phone");
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
      await expectNoViolations(page, "phone menu");
    });
  }

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    {
      test("no axe violations on the public header and footer, in both themes", async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: "reduce" });
        for (const size of [DESKTOP, { width: 375, height: 800 }]) {
          await page.setViewportSize(size);
          for (const path of ["/privacy", "/sign-in"]) {
            await page.goto(path);
            // The navigation streams in after the page; wait for it, not the skeleton.
            await expect(page.locator(".public-header:not(.skel-pub)")).toBeVisible();
            await expect(page.locator(".shell-skeleton")).toHaveCount(0);
            await expectNoViolations(page, `public ${path} ${size.width}`);
          }
        }
      });
    }
  });
});
