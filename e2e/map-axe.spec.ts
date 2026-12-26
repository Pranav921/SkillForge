import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openZoomedBrowser, openZoomedGraph } from "./browser-zoom";
import { completeSkills } from "./complete-skills";
import { makeLarge } from "./large-tree";
import { start, startPython } from "./map-setup";
import { openMap, settledMap } from "./map-measure";
import { inBothThemes } from "./themes";

// axe on the Skill Tree map in both themes: WCAG A and AA tags, no impact filter.
// One journey per test; each state is scanned in light, then in dark (e2e/themes.ts).

test.use({ viewport: { width: 1440, height: 900 } });

function expectNoViolations(page: Page, state: string) {
  return inBothThemes(page, async (scheme) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      violations.map(
        (v) =>
          `${state} [${scheme}]: ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

test("axe reports no violations on the map's states, in both themes", async ({ page }) => {
  test.setTimeout(120_000);
  const { url } = await startPython(page);

  await openMap(page, url);
  await expectNoViolations(page, "opened map");

  await page.locator(".skill-node-recommended").hover();
  // A line that comes straight down has no width, so it is attached rather than "visible".
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
  await expectNoViolations(page, "hovered node with its highlight");
  await page.mouse.move(1, 1);

  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await expectNoViolations(page, "shortcuts popover");
  await page.keyboard.press("Escape");

  await page
    .locator('[data-testid^="skill-node-"]', { hasText: "Locked" })
    .first()
    .getByRole("button")
    .click();
  await expect(page.getByTestId("inspector").getByRole("region", { name: "Needs" })).toBeVisible();
  await expectNoViolations(page, "Locked node selected, its Needs in the inspector");
});

test("axe reports no violations on every declared map state, in both themes", async ({ page }) => {
  test.setTimeout(240_000);

  const chess = await start(page, "Chess Basics");
  await openMap(page, chess.url);
  await expectNoViolations(page, "Chess Basics fresh, 1440×900");
  // The pointer on a Locked node: it takes the emphasis, its neighbours keep their borders.
  await page.locator(".skill-node-locked").first().hover();
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
  await expectNoViolations(page, "Chess Basics, the pointer on a Locked node");
  await page.mouse.move(1, 1);

  const guitar = await start(page, "Guitar Basics");
  await completeSkills(guitar.id, [
    [0, "verified"],
    [1, "verified"],
  ]);
  await openMap(page, guitar.url);
  await expectNoViolations(page, "Guitar Basics in progress, 1440×900");

  const large = await start(page, "Python Basics");
  await makeLarge(large.id);
  await openMap(page, large.url);
  await expectNoViolations(page, "15-Skill tree, 1440×900");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await settledMap(page);
  await expectNoViolations(page, "15-Skill tree after Next, 1440×900");

  await page.setViewportSize({ width: 1024, height: 768 });
  await openMap(page, large.url);
  await expectNoViolations(page, "15-Skill tree, 1024×768");

  const { url } = await startPython(page);
  const zoomed = await openZoomedBrowser(
    1.25,
    { width: 1280, height: 800 },
    test.info().project.use.baseURL!,
  );
  try {
    await openZoomedGraph(zoomed.page, url);
    await expectNoViolations(zoomed.page, "Python Basics in progress, 125% zoom");
  } finally {
    await zoomed.close();
  }
});
