import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { completeSkills } from "./complete-skills";
import { expect, test } from "./fixtures";
import { definesGraphLibrary } from "./graph-library";
import { makeLarge } from "./large-tree";
import { start, startPython } from "./map-setup";
import {
  measureSelected,
  openMap,
  prerequisiteNames,
  problemsFitted,
  settledMap,
} from "./map-measure";
import { inspectorAction, listRow, showList } from "./open-skill";
import { inBothThemes } from "./themes";
import { pythonBasics } from "@/domain/content/python-starter-tree";

// The inspector, `?skill=` selection, the List and the phone path (ticket 05).
// The replaced assertions are listed in the redesign's test-change log for ticket 05.

test.use({ viewport: { width: 1440, height: 900 } });

const inspectorOf = (page: Page) => page.getByTestId("inspector");
const skillParam = (page: Page) => new URL(page.url()).searchParams.get("skill");

/** The node's id from its test id. */
async function nodeId(node: ReturnType<Page["locator"]>) {
  return (await node.getAttribute("data-testid"))!.replace("skill-node-", "");
}

test("a click, Enter and a List row each select a Skill without navigating; the address follows", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  // From here on, nothing may be requested from the server by selecting.
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest() || /[?&]_rsc=/.test(r.url())) requests.push(r.url());
  });

  const next = page.locator(".skill-node-recommended");
  const id = await nodeId(next);
  await next.getByRole("button").click();
  await expect(inspectorOf(page)).toBeVisible();
  await expect.poll(() => skillParam(page)).toBe(id);
  expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);

  // Esc closes it, removes the parameter and returns focus to the node.
  await page.keyboard.press("Escape");
  await expect(inspectorOf(page)).toHaveCount(0);
  expect(skillParam(page)).toBeNull();
  await expect(next.getByRole("button")).toBeFocused();

  // Enter and Space select from the keyboard.
  await page.keyboard.press("Enter");
  await expect(inspectorOf(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(next.getByRole("button")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(inspectorOf(page)).toBeVisible();

  // The close button closes it and focus returns to the node.
  await inspectorOf(page).getByRole("button", { name: "Close details" }).click();
  await expect(inspectorOf(page)).toHaveCount(0);
  await expect(next.getByRole("button")).toBeFocused();

  // Clicking empty canvas closes it and the dimming clears.
  await next.getByRole("button").click();
  await expect(page.locator("[data-dimmed]").first()).toBeAttached();
  const canvas = (await page.getByTestId("skill-graph").boundingBox())!;
  await page.mouse.click(canvas.x + 6, canvas.y + 6);
  await expect(inspectorOf(page)).toHaveCount(0);
  await expect(page.locator("[data-dimmed], [data-selected]")).toHaveCount(0);
  expect(skillParam(page)).toBeNull();

  // A List row selects too, and the view stays in the address.
  await showList(page);
  await listRow(page, /./).first().click();
  await expect(inspectorOf(page)).toBeVisible();
  expect(skillParam(page)).not.toBeNull();
  expect(new URL(page.url()).searchParams.get("view")).toBe("list");
  await page.keyboard.press("Escape");
  await expect(inspectorOf(page)).toHaveCount(0);
  await expect(page.locator(".list-row").first()).toBeFocused();

  expect(requests).toEqual([]);
});

test("a ?skill= link opens with that Skill selected and in view; an unknown id is ignored", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const locked = page.locator('[data-testid^="skill-node-"]', { hasText: "Locked" }).last();
  const id = await nodeId(locked);
  const testId = (await locked.getAttribute("data-testid"))!;

  await page.goto(`${url}?skill=${id}`);
  await expect(inspectorOf(page)).toBeVisible();
  await expect(page.getByTestId(testId)).toHaveAttribute("data-selected", "true");
  await settledMap(page);
  const measured = await measureSelected(page, testId);
  expect(measured.insideCanvas).toBe(true);
  expect(measured.underInspector).toBe(false);

  // A reload keeps the selection: the address is the whole state.
  await page.reload();
  await expect(page.getByTestId(testId)).toHaveAttribute("data-selected", "true");

  await page.goto(`${url}?skill=not-a-skill`);
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  await expect(inspectorOf(page)).toHaveCount(0);
  await expect(page.locator("[data-selected], [data-dimmed]")).toHaveCount(0);
});

test("client-side links to a kept Adventure follow the address: ?skill=B wins, no ?skill= agrees", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await page.goto("/");
  const continueLink = page.getByTestId("continue-panel").getByRole("link", { name: /^Continue:/ });
  const wanted = new URL((await continueLink.getAttribute("href"))!, page.url()).searchParams.get(
    "skill",
  )!;

  await page.goto(url);
  await showList(page);
  const other = page.locator(".list-row").last();
  const otherId = (await other.getAttribute("data-select-id"))!;
  expect(otherId).not.toBe(wanted);
  await other.click();
  await expect(inspectorOf(page)).toBeVisible();
  expect(skillParam(page)).toBe(otherId);

  // Home, then the Continue link (?skill=B): B is selected and the address keeps it.
  await page.getByRole("link", { name: "Home", exact: true }).first().click();
  await expect(page.getByTestId("continue-panel")).toBeVisible();
  await page.getByTestId("continue-panel").getByRole("link", { name: /^Continue:/ }).click();
  await expect(inspectorOf(page)).toBeVisible();
  await expect(inspectorAction(page)).toHaveAttribute("href", new RegExp(wanted));
  expect(skillParam(page)).toBe(wanted);

  // Home, then the sidebar's link (no ?skill=): the selection and the address agree.
  // Chosen: the selection is cleared, because the address is the one source.
  await page.getByRole("link", { name: "Home", exact: true }).first().click();
  await expect(page.getByTestId("continue-panel")).toBeVisible();
  await page.getByRole("list", { name: "Adventures" }).getByRole("link").first().click();
  await expect(page.locator(".tree-list")).toBeVisible();
  await expect(inspectorOf(page)).toHaveCount(0);
  expect(skillParam(page)).toBeNull();
});

test("the selected node is outlined in --text, its chain stays at full strength and others dim without opacity", async ({
  page,
}) => {
  // Colours are read at rest: no transition in flight.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { url } = await startPython(page);
  await openMap(page, url);
  const locked = page.locator('[data-testid^="skill-node-"]', { hasText: "Locked" }).last();
  await locked.getByRole("button").click();
  await expect(inspectorOf(page)).toBeVisible();
  const read = await page.evaluate(() => {
    const colour = (v: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${v})`;
      document.body.append(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const selected = document.querySelector("[data-selected]")!;
    const dimmed = document.querySelector("[data-dimmed]")!;
    const kept = [...document.querySelectorAll('[data-testid^="skill-node-"]')].filter(
      (n) => !n.hasAttribute("data-dimmed") && !n.hasAttribute("data-selected"),
    );
    const s = getComputedStyle(selected);
    const d = getComputedStyle(dimmed);
    return {
      text: colour("--text"),
      line: colour("--line"),
      faint: colour("--faint"),
      outline: [s.outlineStyle, s.outlineWidth, s.outlineColor],
      dimmedBorder: d.borderTopColor,
      dimmedName: getComputedStyle(dimmed.querySelector(".skill-node-name")!).color,
      dimmedOpacity: [d.opacity, getComputedStyle(dimmed.querySelector(".node-button")!).opacity],
      keptCount: kept.length,
      keptDimmedLines: document.querySelectorAll(".edge-highlight").length,
    };
  });
  expect(read.outline).toEqual(["solid", "2px", read.text]);
  expect(read.dimmedBorder).toBe(read.line);
  expect(read.dimmedName).toBe(read.faint);
  expect(read.dimmedOpacity).toEqual(["1", "1"]);
  // A deep Locked Skill has Prerequisites: they stay at full strength, with their lines.
  expect(read.keptCount).toBeGreaterThan(0);
  expect(read.keptDimmedLines).toBeGreaterThan(0);
});

test("a Locked Skill's Needs list each Prerequisite with its state, each selectable", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const locked = page.locator('[data-testid^="skill-node-"]', { hasText: "Locked" }).first();
  const name = (await locked.locator(".skill-node-name").innerText()).trim();
  await locked.getByRole("button").click();
  const inspector = inspectorOf(page);
  await expect(inspector.getByRole("heading", { level: 2, name })).toBeVisible();
  // Order: title, state line with Tier · XP, description, (no action), Needs, Unlocks.
  await expect(inspector.locator(".inspector-state")).toContainText(/Locked.*T\d · \d+ XP/);
  await expect(inspector.getByRole("link")).toHaveCount(0);
  const needs = inspector.getByRole("region", { name: "Needs" }).getByRole("button");
  const count = await needs.count();
  expect(count).toBeGreaterThan(0);
  const first = needs.first();
  const firstName = (await first.locator(".inspector-entry-name").innerText()).trim();
  await expect(first).toContainText(/Locked|Available|Recommended next|Completed/);
  await first.click();
  await expect(inspector.getByRole("heading", { level: 2, name: firstName })).toBeVisible();
  // Its Unlocks lead back to the Skill it was reached from.
  await expect(
    inspector.getByRole("region", { name: "Unlocks" }).getByRole("button", { name }),
  ).toBeVisible();
});

test("a Completed Skill shows Self-reported and Review; the Boss Quest shows its two parts, +500 XP and its action", async ({
  page,
}) => {
  const { url, id } = await startPython(page);
  await openMap(page, url);
  const done = page.locator(".skill-node-completed");
  // The second Completed Skill was self-reported.
  await done.nth(1).getByRole("button").click();
  await expect(inspectorOf(page).getByRole("link", { name: "Review Lesson and Quest" })).toBeVisible();
  await expect(inspectorOf(page)).toContainText("Self-reported");

  // Every Skill Completed: the Boss Quest is Available.
  // (The first three are Completed already.)
  await completeSkills(
    id,
    pythonBasics.outline.skills
      .map((_, position): [number, "verified"] => [position, "verified"])
      .slice(3),
  );
  await page.goto(url);
  await expect(page.getByTestId("skill-graph")).toBeVisible();
  await page.getByTestId("boss-node").getByRole("button").click();
  const inspector = inspectorOf(page);
  await expect(inspector).toContainText("+500 XP");
  await expect(inspector.getByRole("region", { name: "Parts" }).getByRole("listitem")).toHaveCount(
    2,
  );
  await expect(inspector.getByRole("link", { name: "Play the Boss Quest" })).toHaveAttribute(
    "href",
    `${new URL(url).pathname}/boss`,
  );
});

test("on a 15-Skill tree with nothing Completed, a Locked chain node reads at full strength and a Locked dimmed node steps down", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  const large = await start(page, "Python Basics");
  await makeLarge(large.id);
  await openMap(page, large.url);
  await page.locator('[data-testid^="skill-node-"]').last().getByRole("button").click();
  await expect(inspectorOf(page)).toBeVisible();
  await settledMap(page);
  const read = await page.evaluate(() => {
    const colour = (v: string, prop: "color" | "backgroundColor") => {
      const probe = document.createElement("span");
      probe.style[prop] = `var(${v})`;
      document.body.append(probe);
      const value = getComputedStyle(probe)[prop];
      probe.remove();
      return value;
    };
    const locked = (sel: string) =>
      [...document.querySelectorAll(`[data-testid^="skill-node-"]${sel}`)].find((n) =>
        n.classList.contains("skill-node-locked"),
      );
    const chain = locked("[data-chain]");
    const dimmed = locked("[data-dimmed]");
    if (!chain || !dimmed) return null;
    const name = (n: Element) => getComputedStyle(n.querySelector(".skill-node-name")!).color;
    return {
      chainName: name(chain),
      dimmedName: name(dimmed),
      chainBg: getComputedStyle(chain).backgroundColor,
      dimmedBg: getComputedStyle(dimmed).backgroundColor,
      text: colour("--text", "color"),
      canvas: colour("--canvas", "backgroundColor"),
    };
  });
  expect(read).not.toBeNull();
  expect(read!.chainName).not.toBe(read!.dimmedName);
  expect(read!.chainBg).not.toBe(read!.dimmedBg);
  expect(read!.chainName).toBe(read!.text);
  expect(read!.dimmedBg).toBe(read!.canvas);
});

test("on a 15-Skill tree, selecting a deep Skill keeps its whole chain in view beside the inspector", async ({
  page,
}) => {
  const large = await start(page, "Python Basics");
  await makeLarge(large.id);
  await openMap(page, large.url);
  const deep = page.locator('[data-testid^="skill-node-"]').last();
  const name = (await deep.locator(".skill-node-name").innerText()).trim();
  await deep.getByRole("button").click();
  await expect(inspectorOf(page)).toBeVisible();
  const view = await settledMap(page);

  const chain = new Set<string>();
  const queue = [name];
  while (queue.length > 0) {
    for (const p of await prerequisiteNames(page, queue.pop()!)) {
      if (!chain.has(p)) {
        chain.add(p);
        queue.push(p);
      }
    }
  }
  expect(chain.size).toBeGreaterThan(0);
  const shown = view.nodes.filter((n) => n.name === name || chain.has(n.name));
  expect(shown).toHaveLength(chain.size + 1);
  expect(problemsFitted({ ...view, nodes: shown }).outside).toEqual([]);
  const measured = await measureSelected(page, (await deep.getAttribute("data-testid"))!);
  expect(measured.underInspector).toBe(false);
});

test("the graph library is downloaded only when the Map is first shown", async ({ page }) => {
  // Starting the Adventure opens its Map on a desktop; only what loads after that counts.
  const { url } = await startPython(page);
  // Every script response body, by URL, so the library is found by content.
  const bodies = new Map<string, Promise<string>>();
  const withGraphLibrary = async () => {
    const found: string[] = [];
    for (const [url, body] of bodies) if (definesGraphLibrary(await body)) found.push(url);
    return found;
  };
  // A fresh page, so nothing the Map loaded before is in its memory.
  const fresh = await page.context().newPage();
  fresh.on("response", (r) => {
    if (r.request().resourceType() === "script") bodies.set(r.url(), r.text().catch(() => ""));
  });
  await fresh.goto(`${url}?view=list`);
  await expect(fresh.locator(".tree-list")).toBeVisible();
  await fresh.waitForLoadState("networkidle");
  await expect(fresh.locator(".react-flow")).toHaveCount(0);
  expect(bodies.size).toBeGreaterThan(0);
  expect(await withGraphLibrary()).toEqual([]);

  await fresh.getByRole("button", { name: "Map", exact: true }).click();
  await expect(fresh.getByTestId("skill-graph")).toBeVisible();
  await expect.poll(async () => (await withGraphLibrary()).length).toBeGreaterThan(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("it opens on the List with Up next first; a row opens a bottom sheet; the Map is a tap away", async ({
    page,
  }) => {
    const { url } = await startPython(page);
    await page.goto(url);
    await expect(page.locator(".tree-list")).toBeVisible();
    await expect(page.getByTestId("skill-graph")).toHaveCount(0);
    const headings = await page.locator(".tree-list").getByRole("heading", { level: 2 }).allInnerTexts();
    expect(headings[0]).toMatch(/^Up next/);
    const noSideScroll = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await noSideScroll()).toBe(true);

    const row = page.locator(".list-row").first();
    await row.click();
    const sheet = inspectorOf(page);
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(sheet).toHaveAttribute("data-variant", "sheet");
    await expect(sheet.locator(".sheet-handle")).toHaveCount(1);
    await expect(sheet.getByRole("button", { name: "Close details" })).toBeVisible();
    // Focus moved into the sheet, and its action shows without scrolling.
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await expect(sheet.locator("a.inspector-action")).toBeInViewport({ ratio: 1 });
    expect(await noSideScroll()).toBe(true);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(row).toBeFocused();

    await row.click();
    await sheet.getByRole("button", { name: "Close details" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(row).toBeFocused();

    // The sheet is not modal: the phone menu opens from the keyboard while it is open, and
    // one Esc closes only the menu; a second closes the sheet.
    await row.click();
    await expect(sheet).toBeVisible();
    const menuButton = page.getByRole("button", { name: "Menu" });
    await menuButton.focus();
    await page.keyboard.press("Enter");
    const overlay = page.getByRole("dialog", { name: "Menu" });
    await expect(overlay).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(overlay).toBeHidden();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await row.click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Close details" }).click();
    await expect(sheet).toHaveCount(0);

    // A backdrop covers the page behind the sheet; tapping it closes the sheet like Close.
    await row.click();
    const backdrop = page.getByTestId("sheet-backdrop");
    await expect(backdrop).toBeVisible();
    expect(await backdrop.boundingBox()).toMatchObject({ x: 0, y: 0, width: 375, height: 800 });
    await page.mouse.click(187, 20);
    await expect(sheet).toHaveCount(0);
    await expect(backdrop).toHaveCount(0);
    await expect(row).toBeFocused();

    // The Map is one tap away, with Fit reachable; it keeps the view in the address.
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    // The map's buttons are 44 px tall; Fit and Next show their words and the zoom hides.
    for (const btn of await page.locator(".map-controls .map-btn:visible").all()) {
      expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole("button", { name: "Fit", exact: true })).toContainText("Fit");
    await expect(page.getByRole("button", { name: "Next", exact: true })).toContainText("Next");
    await expect(page.locator(".map-zoom")).toBeHidden();
    await expect(page.getByRole("button", { name: "Fit", exact: true })).toBeInViewport({
      ratio: 1,
    });
    expect(new URL(page.url()).searchParams.get("view")).toBe("map");
    expect(await noSideScroll()).toBe(true);

    // ?view=map opens on the Map.
    await page.goto(`${url}?view=map`);
    await expect(page.getByTestId("skill-graph")).toBeVisible();
  });

  for (const size of [
    { width: 375, height: 800 },
    { width: 320, height: 640 },
  ]) {
    test(`switching to the Map at ${size.width} px keeps the next Skill whole, with a one-row toolbar`, async ({
      page,
    }) => {
      const { url } = await startPython(page);
      await page.setViewportSize(size);
      await openMap(page, url);
      const next = () => settledMap(page).then((v) => v.nodes.find((n) => n.recommended)!);

      const view = await settledMap(page);
      const recommended = view.nodes.find((n) => n.recommended)!;
      expect(problemsFitted({ ...view, nodes: [recommended] }).outside).toEqual([]);
      // 44 px buttons plus the toolbar's 1 px top border.
      expect(view.toolbar.height).toBe(45);
      const toolbar = page.getByTestId("map-toolbar");
      const controls = await toolbar.locator("button, a").evaluateAll((els) =>
        els
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { name: el.textContent || el.getAttribute("aria-label"), r: r.toJSON() };
          })
          .filter((c) => c.r.width > 0),
      );
      expect(controls.length).toBeGreaterThan(4);
      for (const c of controls) {
        expect(c.r.left, c.name ?? "").toBeGreaterThanOrEqual(view.toolbar.left - 0.5);
        expect(c.r.right, c.name ?? "").toBeLessThanOrEqual(view.toolbar.right + 0.5);
        expect(c.r.top, c.name ?? "").toBeGreaterThanOrEqual(view.toolbar.top - 0.5);
        expect(c.r.bottom, c.name ?? "").toBeLessThanOrEqual(view.toolbar.bottom + 0.5);
      }

      await page.getByRole("button", { name: "Fit", exact: true }).click();
      const fitted = await settledMap(page);
      expect(problemsFitted(fitted).outside).toEqual([]);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      const after = await next();
      expect(problemsFitted({ ...fitted, canvas: view.canvas, nodes: [after] }).outside).toEqual([]);
    });
  }

  for (const size of [
    { width: 375, height: 800 },
    { width: 320, height: 640 },
  ]) {
    test(`the Adventure bar is one compact edge-to-edge bar at ${size.width} px, with the Skills first`, async ({
      page,
    }) => {
      const { url } = await startPython(page);
      await page.setViewportSize(size);
      await page.goto(`${url}?view=list`);
      // The loading skeleton (aria-hidden) can still be in the page while the content arrives.
      const bar = page.locator(".tree-bar:not([aria-hidden])");
      await expect(bar).toBeVisible();
      const box = (await bar.boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(96);
      const content = (await page.locator("main.tree-page").boundingBox())!;
      expect(box.x).toBeCloseTo(content.x, 0);
      expect(box.width).toBeCloseTo(content.width, 0);
      // The name is the only h1, in the accessibility tree, but not visible twice.
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const h1 = (await page.locator(".tree-bar h1").boundingBox())!;
      expect(h1.width).toBeLessThanOrEqual(2);
      // Nothing overflows the bar, and the page does not scroll sideways.
      const overflow = await bar.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return [...el.querySelectorAll("progress, a, button")]
          .map((c) => c.getBoundingClientRect())
          .filter((r) => r.left < b.left - 0.5 || r.right > b.right + 0.5)
          .length;
      });
      expect(overflow).toBe(0);
      // No text in the bar is clipped, and Continue stays on one line.
      const clipped = await bar.evaluate((el) =>
        [...el.querySelectorAll(".tree-bar-count, .tree-bar-continue, .view-toggle button")]
          .filter((c) => c.scrollWidth > c.clientWidth)
          .map((c) => c.className || c.textContent),
      );
      expect(clipped).toEqual([]);
      // The phone bar shows no Boss line: the Boss Quest is in the List and on the map.
      await expect(page.locator(".tree-bar-boss")).toBeHidden();
      // The Map / List segments are at least 44 px tall.
      for (const seg of await page.locator(".view-toggle button").all()) {
        expect((await seg.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const continueBox = await page.locator(".tree-bar-continue").boundingBox();
      if (continueBox) expect(continueBox.height).toBeLessThanOrEqual(40);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      const heading = (await page
        .locator(".tree-list")
        .getByRole("heading", { level: 2 })
        .first()
        .boundingBox())!;
      expect(heading.y).toBeLessThanOrEqual(size.width === 375 ? 200 : 220);
      expect(heading.y).toBeGreaterThanOrEqual(box.y + box.height);

      if (size.width === 375) {
        await page.getByRole("button", { name: "Map", exact: true }).click();
        await expect(page.getByTestId("skill-graph")).toBeVisible();
        expect((await page.getByTestId("skill-graph").boundingBox())!.height).toBeGreaterThanOrEqual(
          580,
        );
      }
    });
  }

  test("nothing scrolls sideways at 320 px, with the sheet open too", async ({ page }) => {
    const { url } = await startPython(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(url);
    await expect(page.locator(".tree-list")).toBeVisible();
    await page.locator(".list-row").first().click();
    await expect(inspectorOf(page)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await expect(inspectorOf(page).locator("a.inspector-action")).toBeInViewport({ ratio: 1 });
  });
});

test.describe("the read-only demo", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the List and inspector read the Lesson and write nothing", async ({ page }) => {
    await page.goto("/demo?view=list");
    await expect(page.locator(".tree-list")).toBeVisible();
    const row = page.locator(".list-row", { hasText: "Running Python" });
    await row.click();
    const inspector = inspectorOf(page);
    await expect(inspector.getByRole("link")).toHaveCount(1);
    await expect(inspector.getByRole("link", { name: "Read the Lesson" })).toHaveAttribute(
      "href",
      "/demo/skills/running-python",
    );
    await expect(inspector.getByRole("button", { name: /Start|Complete|Mark/ })).toHaveCount(0);
    // A Locked Skill reads too.
    await page.locator(".list-row-locked").first().click();
    await expect(inspector.getByRole("link", { name: "Read the Lesson" })).toBeVisible();
  });
});

{
  test("axe reports no violations on the inspector, List and sheet states, in both themes", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const expectNoViolations = (state: string) =>
      inBothThemes(page, async (scheme) => {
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

    const { url } = await startPython(page);
    await openMap(page, url);
    await page.locator(".skill-node-recommended").getByRole("button").click();
    await expect(inspectorOf(page)).toBeVisible();
    await settledMap(page);
    await expectNoViolations("Recommended next selected, dimming");
    await page
      .locator('[data-testid^="skill-node-"]', { hasText: "Locked" })
      .first()
      .getByRole("button")
      .click();
    await expectNoViolations("Locked Skill selected");
    await page.locator(".skill-node-completed").nth(1).getByRole("button").click();
    await expectNoViolations("self-reported Completed Skill selected");
    await page.getByTestId("boss-node").getByRole("button").click();
    await expectNoViolations("Boss Quest selected");
    await page.keyboard.press("Escape");

    await showList(page);
    await expectNoViolations("List");
    await page.locator(".list-row").first().click();
    await expectNoViolations("List with the inspector over the edge or beside it");

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(url);
    await expect(page.locator(".tree-list")).toBeVisible();
    await expectNoViolations("phone List");
    await page.locator(".list-row").first().click();
    await expect(inspectorOf(page)).toHaveAttribute("data-variant", "sheet");
    await expectNoViolations("phone sheet");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page.getByTestId("skill-graph")).toBeVisible();
    await expectNoViolations("phone Map");
  });
}

test("the inspector's action is the same Skill page route, and opens it", async ({ page }) => {
  const { url, id } = await startPython(page);
  await openMap(page, url);
  await page.locator(".skill-node-recommended").getByRole("button").click();
  const action = inspectorAction(page);
  await expect(action).toHaveText("Start Lesson");
  await expect(action).toHaveAttribute("href", new RegExp(`^/adventures/${id}/skills/[^/]+$`));
  await action.click();
  await expect(page).toHaveURL(new RegExp(`/adventures/${id}/skills/`));
});

for (const width of [375, 320]) {
  test(`the phone bar's progress row and Map/List toggle line up with the List at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const { url } = await startPython(page);
    await page.goto(url);
    const count = page.locator(".tree-bar-count");
    const toggle = page.getByRole("group", { name: "Skill Tree view" });
    const content = page.locator(".tree-list > *").first();
    await expect(count).toBeVisible();
    await expect(toggle).toBeVisible();
    await expect(content).toBeVisible();
    const left = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!.x;
    const list = await left(content);
    expect(Math.abs((await left(count)) - list)).toBeLessThanOrEqual(1);
    expect(Math.abs((await left(toggle)) - list)).toBeLessThanOrEqual(1);
  });
}
