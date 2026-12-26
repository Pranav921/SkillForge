import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openAvailableSkill } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";

// The frame the visitor gets: the loading skeleton draws the same frame as the resolved
// shell, the page is not held back, and the content area scrolls in the document.

const SIGNED_OUT = { cookies: [], origins: [] };

/**
 * Holds the fallback on screen: the document is fulfilled with the streamed resolution's
 * completion calls removed, so each <Suspense> keeps showing its fallback.
 */
async function holdFallback(page: Page) {
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (!request.isNavigationRequest() || request.resourceType() !== "document") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const body = (await response.text()).replace(/\$RC\("B:\d+","S:\d+"\)/g, "0");
    const headers = { ...response.headers() };
    delete headers["content-length"];
    delete headers["content-encoding"];
    delete headers["transfer-encoding"];
    await route.fulfill({ status: response.status(), headers, body });
  });
}

interface Frame {
  nav: { x: number; y: number; width: number; height: number };
  content: { x: number; y: number };
}

async function measure(page: Page, navSelector: string): Promise<Frame> {
  const nav = (await page.locator(navSelector).first().boundingBox())!;
  const content = (await page.locator("#shell-content").boundingBox())!;
  return { nav, content: { x: content.x, y: content.y } };
}

function expectSameFrame(held: Frame, resolved: Frame) {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(held.nav[key] - resolved.nav[key]), `nav ${key}`).toBeLessThanOrEqual(1);
  }
  expect(Math.abs(held.content.x - resolved.content.x), "content left").toBeLessThanOrEqual(1);
  expect(Math.abs(held.content.y - resolved.content.y), "content top").toBeLessThanOrEqual(1);
}

const CASES = [
  {
    name: "a first signed-out visit to / at 1440 px",
    signedOut: true,
    viewport: { width: 1440, height: 900 },
    storage: {},
    held: "header.public-header.skel-pub",
    resolved: "header.public-header:not(.skel-pub)",
  },
  {
    name: "a first signed-out visit to / at 375 px",
    signedOut: true,
    viewport: { width: 375, height: 800 },
    storage: {},
    held: "header.public-header.skel-pub",
    resolved: "header.public-header:not(.skel-pub)",
  },
  {
    name: "signed-in Home at 1440 px, sidebar open",
    signedOut: false,
    viewport: { width: 1440, height: 900 },
    storage: { "skillforge-shell": "workspace", "skillforge-sidebar": "open" },
    held: ".shell-sidebar.skel-ws",
    resolved: "#shell-sidebar",
  },
  {
    name: "signed-in Home at 1440 px, as a rail",
    signedOut: false,
    viewport: { width: 1440, height: 900 },
    storage: { "skillforge-shell": "workspace", "skillforge-sidebar": "rail" },
    held: ".shell-sidebar.skel-ws",
    resolved: "#shell-sidebar",
  },
  {
    name: "signed-in Home at 390 px",
    signedOut: false,
    viewport: { width: 390, height: 844 },
    storage: { "skillforge-shell": "workspace" },
    held: ".shell-topbar.skel-ws",
    resolved: ".shell-topbar:not(.skel-ws)",
  },
];

test.describe("the skeleton is the frame the visitor gets", () => {
  for (const c of CASES) {
    test(`the fallback matches the resolved frame: ${c.name}`, async ({ page, context }) => {
      if (c.signedOut) await context.clearCookies();
      await page.setViewportSize(c.viewport);
      await page.addInitScript(
        ({ storage, fresh }) => {
          // A first visit has no hint; the signed-in state file may carry one.
          if (fresh) localStorage.clear();
          for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
        },
        { storage: c.storage, fresh: c.signedOut },
      );

      await holdFallback(page);
      await page.goto("/");
      // The fallback really painted: the skeleton element is there, the real one is not.
      await expect(page.locator(c.held)).toBeVisible();
      await expect(page.locator(c.resolved)).toBeHidden(); // streamed, but still in its hidden template
      const held = await measure(page, c.held);

      await page.unroute("**/*");
      await page.goto("/");
      await expect(page.locator(c.resolved)).toBeVisible();
      await expect(page.locator(".shell-skeleton")).toHaveCount(0);
      expectSameFrame(held, await measure(page, c.resolved));
    });
  }
});

async function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as {
            value: number;
            hadRecentInput: boolean;
          }[]) {
            if (!entry.hadRecentInput) total += entry.value;
          }
        });
        observer.observe({ type: "layout-shift", buffered: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(total);
        }, 500);
      }),
  );
}

test.describe("layout shift", () => {
  test.describe("signed out", () => {
    test.use({ storageState: SIGNED_OUT, viewport: { width: 1440, height: 900 } });
    test("/ shifts less than 0.05 from load to idle", async ({ page }) => {
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      expect(await layoutShift(page)).toBeLessThan(0.05);
    });
  });

  test.describe("signed in", () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test("Home shifts less than 0.05 from load to idle", async ({ page }) => {
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      expect(await layoutShift(page)).toBeLessThan(0.05);
    });
  });
});

test.describe("the content area, signed in at 1440 x 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the document scrolls beside a sticky sidebar", async ({ page }) => {
    await page.goto("/");
    const treeUrl = await startStarterTree(page, "Python Basics");
    // A page taller than the viewport: the Home page with an Adventure, or another long one.
    // (The Skill Tree and the demo are workspaces that never scroll; a Skill page does.)
    const isTall = () =>
      page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 100);
    let tall = false;
    for (const path of ["/", "/privacy", "skill"]) {
      if (path === "skill") {
        await page.goto(treeUrl);
        await openAvailableSkill(page);
        await page.waitForURL(/\/skills\//);
        // The Skill renders after its Lesson and Quest load: wait for them before measuring.
        await expect(page.getByRole("heading", { name: "Lesson" })).toBeVisible();
      } else await page.goto(path);
      await expect(page.locator("#shell-sidebar")).toBeVisible();
      // Polls until the page has laid out, so a page still loading is not read as short.
      tall = await expect
        .poll(isTall)
        .toBe(true)
        .then(
          () => true,
          () => false,
        );
      if (tall) break;
    }
    expect(tall, "a page taller than the viewport").toBe(true);

    const sidebar = page.locator("#shell-sidebar");
    const content = page.locator("#shell-content");
    const before = (await content.boundingBox())!;
    await page.evaluate(() => scrollTo(0, 300));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const side = (await sidebar.boundingBox())!;
    const after = (await content.boundingBox())!;
    expect(side.y).toBe(0);
    expect(Math.round(side.height)).toBe(900);
    expect(after.y).toBeLessThan(before.y);

    // The page's text column is no wider than the page-width maximum (72rem = 1152 px).
    const widest = await page.evaluate(() =>
      Math.max(...[...document.querySelectorAll("main > *")].map((el) => el.getBoundingClientRect().width)),
    );
    expect(widest).toBeLessThanOrEqual(1152);
    await expect(page.locator(".app-footer")).toHaveCount(0);
    await expect(page.locator(".app-header")).toHaveCount(0);
  });

  test("a Skill Tree page spans the full height beside the sidebar", async ({ page }) => {
    await page.goto("/");
    await startStarterTree(page, "Python Basics");
    const side = (await page.locator("#shell-sidebar").boundingBox())!;
    const content = (await page.locator("#shell-content").boundingBox())!;
    expect(content.y).toBe(0);
    expect(content.height).toBeGreaterThanOrEqual(899);
    expect(Math.abs(content.x - (side.x + side.width))).toBeLessThanOrEqual(1);
    await expect(page.locator(".app-footer")).toHaveCount(0);
  });
});

test.describe("the rail", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the Level ring is on the icons' axis and the current Adventure is marked", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("skillforge-sidebar", "rail"));
    await page.goto("/");
    await startStarterTree(page, "Python Basics");
    const sidebar = page.locator("#shell-sidebar");
    await expect(sidebar.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    const centre = async (selector: string) => {
      const box = (await sidebar.locator(selector).first().boundingBox())!;
      return box.x + box.width / 2;
    };
    const ring = await centre(".level-ring");
    expect(Math.abs(ring - (await centre(".sb-icon")))).toBeLessThanOrEqual(1);

    const current = sidebar.locator('.sb-list a[aria-current="page"] .sb-glyph');
    await expect(current).toBeVisible();
    const filled = await current.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(filled).not.toBe("rgba(0, 0, 0, 0)");
  });
});
