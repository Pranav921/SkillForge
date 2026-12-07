import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { authStateFile, savedCookies } from "./auth-state";

// A browser at real page zoom, as a learner sets it. A resized viewport is not the
// same: zoom also changes `devicePixelRatio` and keeps the window's size.

/**
 * Starts Chromium with a window of this size and this default zoom (1 is 100%).
 * Only the new headless mode (`channel: "chromium"`) applies the zoom preference.
 * Fails when the page doesn't report the zoom.
 */
export async function openZoomedBrowser(
  zoom: number,
  windowSize: { width: number; height: number },
  baseURL: string,
) {
  const userData = mkdtempSync(path.join(tmpdir(), "skillforge-zoom-"));
  mkdirSync(path.join(userData, "Default"));
  writeFileSync(
    path.join(userData, "Default", "Preferences"),
    JSON.stringify({
      partition: { default_zoom_level: { x: Math.log(zoom) / Math.log(1.2) } },
    }),
  );
  const context = await chromium.launchPersistentContext(userData, {
    channel: "chromium",
    viewport: null,
    // The test runner adds the project's device options, which `viewport: null` rejects.
    deviceScaleFactor: undefined,
    isMobile: undefined,
    hasTouch: undefined,
    baseURL,
    reducedMotion: "reduce",
    args: [`--window-size=${windowSize.width},${windowSize.height}`],
  });
  const close = async () => {
    await context.close();
    rmSync(userData, { recursive: true, force: true, maxRetries: 5 });
  };
  try {
    // A persistent context takes no storage state, so it is signed in here.
    await context.addCookies(savedCookies(authStateFile(new URL(baseURL).port)));
    const page = context.pages()[0] ?? (await context.newPage());
    await page.addLocatorHandler(page.locator("dialog.level-up[open]"), async (dialog) => {
      await dialog.getByRole("button", { name: "Close" }).click();
    });
    await page.goto("/");
    const reported = await page.evaluate(() => ({
      devicePixelRatio: window.devicePixelRatio,
      cssViewport: { width: window.innerWidth, height: window.innerHeight },
    }));
    expect(reported.devicePixelRatio, "browser zoom").toBeCloseTo(zoom, 2);
    // The CSS viewport is the window's width divided by the zoom, a frame aside
    // (measured on Windows: 17.5–18.4 px of the window's width at 80–125%).
    expect(
      Math.abs(reported.cssViewport.width * zoom - windowSize.width),
      "CSS viewport width",
    ).toBeLessThanOrEqual(20);
    return { page, windowSize, zoom, ...reported, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * Saves a PNG of a zoomed page's whole window. `page.screenshot` crops a page at
 * browser zoom, so this uses Chromium's own screenshot command.
 */
export async function saveZoomedScreenshot(page: Page, file: string) {
  const session = await page.context().newCDPSession(page);
  try {
    const { data } = await session.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(file, Buffer.from(data, "base64"));
  } finally {
    await session.detach();
  }
}

/** Opens an Adventure's Graph view, with the page at its top and the view applied. */
export async function openZoomedGraph(page: Page, treeUrl: string) {
  await page.goto(treeUrl);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph.locator('[data-testid^="skill-node-"]').first()).toBeVisible();
  // Shown once the cards are measured and the first view is applied.
  await expect(graph).not.toHaveClass(/skill-graph-pending/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  // Off the cards, so nothing is highlighted.
  await page.mouse.move(1, 1);
  return graph;
}
