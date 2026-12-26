import type { Page } from "@playwright/test";

/** Both themes, in the order a journey checks them at each state. */
export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];

/**
 * Switches the page to a theme and waits until it has settled: the browser reports the
 * scheme, the page's own colours resolve to that side (a `light-dark()` probe inherits the
 * root's `color-scheme`), and every running CSS transition and finite animation has
 * finished (`.btn` and the map's nodes and lines fade their colours over 120 to 150 ms).
 * Other emulated media (such as reduced motion) are left as they are.
 */
export async function setTheme(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.waitForFunction((wanted) => {
    const dark = wanted === "dark";
    if (window.matchMedia("(prefers-color-scheme: dark)").matches !== dark) return false;
    const probe = document.createElement("span");
    probe.style.cssText = "position:fixed;visibility:hidden;color:light-dark(rgb(1,2,3),rgb(4,5,6))";
    document.documentElement.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    if (resolved !== (dark ? "rgb(4, 5, 6)" : "rgb(1, 2, 3)")) return false;
    return document.getAnimations().every((a) => {
      const end = a.effect?.getComputedTiming().endTime;
      if (end === Infinity) return true; // an endless loop never finishes
      return !a.pending && a.playState !== "running";
    });
  }, scheme);
  // One frame so a transition started by the switch is already registered, then settle again.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.effect?.getComputedTiming().endTime === Infinity ||
          (!a.pending && a.playState !== "running"),
      ),
  );
}

/** Runs `check` once per theme at the current state (light, then dark), after each switch settles. */
export async function inBothThemes(
  page: Page,
  check: (scheme: Scheme) => Promise<void>,
): Promise<void> {
  for (const scheme of SCHEMES) {
    await setTheme(page, scheme);
    await check(scheme);
  }
}
