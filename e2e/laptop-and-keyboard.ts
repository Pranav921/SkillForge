import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Elements whose text is cut off: text wider or taller than a box that hides or
 * clips it, or that reaches past the window's sides. Screen-reader-only text is
 * clipped on purpose.
 */
export async function clippedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.body.querySelectorAll<HTMLElement>("*")].flatMap((el) => {
      const hasText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim(),
      );
      const box = el.getBoundingClientRect();
      if (!hasText || box.width <= 1 || !el.checkVisibility()) return [];
      const style = getComputedStyle(el);
      const hides = (value: string) => value === "hidden" || value === "clip";
      const cut =
        (hides(style.overflowX) && el.scrollWidth > el.clientWidth + 1) ||
        (hides(style.overflowY) && el.scrollHeight > el.clientHeight + 1) ||
        box.left < -1 ||
        box.right > width + 1;
      return cut ? [`${el.tagName} ${el.textContent!.trim().slice(0, 60)}`] : [];
    });
  });
}

/** No horizontal scrolling, no clipped text, and the primary action within the width. */
export async function expectFitsWindow(page: Page, primary: Locator) {
  await expect(primary).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(await clippedText(page)).toEqual([]);
  const box = (await primary.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/**
 * Whether the focused element shows a focus indicator: a non-zero outline or a
 * box-shadow on it or on its `::after` (Skill cards). An answer option counts
 * only a non-zero outline, on it or its input: a selected option has a
 * box-shadow with or without focus.
 */
async function focusIndicatorShown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement!;
    const outlined = (style: CSSStyleDeclaration) =>
      style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    const option = el.closest(".option");
    if (option !== null) {
      return outlined(getComputedStyle(el)) || outlined(getComputedStyle(option));
    }
    const shown = (style: CSSStyleDeclaration) => outlined(style) || style.boxShadow !== "none";
    return shown(getComputedStyle(el)) || shown(getComputedStyle(el, "::after"));
  });
}

/** Presses one key and checks that what then has focus shows it. */
export async function pressAndCheckFocus(page: Page, key: string) {
  await page.keyboard.press(key);
  // The page itself, and the development server's own overlay, are not controls.
  const onPage = await page.evaluate(
    () => !document.activeElement!.matches("body, nextjs-portal"),
  );
  if (!onPage) return;
  const focused = await page.evaluate(() => document.activeElement!.outerHTML.slice(0, 200));
  expect(await focusIndicatorShown(page), `after ${key}, on ${focused}`).toBe(true);
}

/** Tabs (or Shift+Tabs) until the target has focus. */
export async function tabTo(page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab") {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 80; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await pressAndCheckFocus(page, key);
  }
  throw new Error(`${key} never reached ${target}`);
}
