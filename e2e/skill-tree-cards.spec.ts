import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { completeSkills, raiseTotalXp } from "./complete-skills";
import { measureCardFit, measureLines, measurePageAndView } from "./graph-measure";
import { makeLongNames } from "./long-names";
import { makeWide } from "./wide-tree";
import { startStarterTree } from "./start-starter-tree";

// The Skill Tree graph's cards, lines, page and opening views, measured on screen.
test.use({ reducedMotion: "reduce" });

type Tree = typeof pythonBasics;

interface Case {
  name: string;
  title: string;
  tree: Tree;
  prepare?: (adventureId: string) => Promise<unknown>;
}

const CASES: Case[] = [
  { name: "Python Basics fresh", title: "Python Basics", tree: pythonBasics },
  {
    name: "Python Basics with three Verified Skills",
    title: "Python Basics",
    tree: pythonBasics,
    prepare: (id) =>
      completeSkills(id, [
        [0, "verified"],
        [1, "verified"],
        [2, "verified"],
      ]),
  },
  { name: "Chess Basics", title: "Chess Basics", tree: chessBasics },
  {
    name: "Guitar Basics with Verified and Self-reported Skills",
    title: "Guitar Basics",
    tree: guitarBasics,
    prepare: (id) =>
      completeSkills(id, [
        [0, "verified"],
        [1, "self_reported"],
      ]),
  },
  { name: "long names", title: "Python Basics", tree: pythonBasics, prepare: makeLongNames },
  { name: "a wide tree", title: "Guitar Basics", tree: guitarBasics, prepare: makeWide },
];

async function openTree(page: Page, { title, tree, prepare }: Case) {
  await page.goto("/");
  await startStarterTree(page, title);
  if (prepare) {
    await prepare(new URL(page.url()).pathname.split("/").pop()!);
    await page.reload();
  }
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph.locator('[data-testid^="skill-node-"]')).toHaveCount(
    tree.outline.skills.length,
  );
  // Shown once the cards are measured and the first view is applied.
  await expect(graph).not.toHaveClass(/skill-graph-pending/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return graph;
}

/** Two frames, so a view change has been drawn. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** How many pairs of cards intersect. */
const overlaps = (page: Page) =>
  page.getByTestId("skill-graph").evaluate((canvas) => {
    const boxes = [
      ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
    ].map((el) => el.getBoundingClientRect());
    return boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
        ),
    ).length;
  });

async function expectCardsAndLines(page: Page, view: string) {
  await settle(page);
  const fit = await measureCardFit(page);
  expect(fit.cardsWithClippedContent, view).toEqual([]);
  expect(fit.namesCut, view).toEqual([]);
  expect(await overlaps(page), view).toBe(0);
  const lines = await measureLines(page);
  expect(lines.visibleHandles, view).toBe(0);
  for (const line of lines.lines) {
    expect(line.filter, view).toBe("none");
    expect(line.strokeWidth, view).toBe(1.5);
  }
  expect(lines.arrowheads.linesWithoutArrowhead, view).toEqual([]);
  for (const size of [lines.arrowheads.all.length!, lines.arrowheads.all.width!]) {
    expect(size.min, view).toBeGreaterThanOrEqual(6);
    expect(size.max, view).toBeLessThanOrEqual(10);
    expect(size.max - size.min, view).toBe(0);
  }
  expect(lines.largestStartGap!.px, view).toBeLessThanOrEqual(2);
  expect(lines.largestEndGap!.px, view).toBeLessThanOrEqual(2);
  expect(lines.nearestUnrelatedCard!.px, view).toBeGreaterThanOrEqual(6);
}

/** A view that starts at the tree: no card under the controls. */
async function expectClearOfControls(page: Page, view: string) {
  await expect
    .poll(async () => (await measurePageAndView(page)).cardsUnderControls, { message: view })
    .toEqual([]);
}

/** Every card is inside the canvas, with 16 px to spare. */
async function expectWholeTreePadding(page: Page, view: string) {
  const padding = () =>
    page.getByTestId("skill-graph").evaluate((canvas) => {
      const c = canvas.getBoundingClientRect();
      return Math.min(
        ...[
          ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
        ].flatMap((el) => {
          const r = el.getBoundingClientRect();
          return [r.left - c.left, r.top - c.top, c.right - r.right, c.bottom - r.bottom];
        }),
      );
    });
  await expect.poll(padding, { message: view }).toBeGreaterThanOrEqual(16);
}

async function zoomInFully(page: Page) {
  // Each click is a fixed step, so this many reaches the maximum from any opening view.
  for (let i = 0; i < 16; i++) {
    await page.getByRole("button", { name: "Zoom in" }).click();
    await settle(page);
  }
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 800 },
]) {
  test.describe(`cards at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    for (const c of CASES) {
      test(`${c.name}: cards fit, lines attach and views clear the controls`, async ({ page }) => {
        await openTree(page, c);
        const whole = page.getByRole("button", { name: "Show whole tree" });
        for (const place of ["page", "full screen"]) {
          if (place === "full screen") {
            await page.getByRole("button", { name: "Full screen", exact: true }).click();
          }
          await expectClearOfControls(page, `${place}, opened`);
          await expectCardsAndLines(page, `${place}, opened`);
          await whole.click();
          await expectWholeTreePadding(page, `${place}, whole tree`);
          await expectClearOfControls(page, `${place}, whole tree`);
          await expectCardsAndLines(page, `${place}, whole tree`);
          await page.getByRole("button", { name: "Back to next step" }).click();
          await expectClearOfControls(page, `${place}, next step`);
          await zoomInFully(page);
          await expectCardsAndLines(page, `${place}, zoomed in`);
          await page.getByRole("button", { name: "Back to next step" }).click();
        }
      });
    }
  });
}

/** The phone header: the name, Level badge and total on one row, the XP bar under them. */
async function expectTwoHeaderRows(page: Page) {
  const header = page.locator("header");
  await expect(header.getByText("Total", { exact: true })).toBeVisible();
  const box = async (l: Locator) => (await l.boundingBox())!;
  const name = await box(header.getByRole("link", { name: "SkillForge" }));
  const level = await box(page.getByTestId("header-level"));
  const total = await box(page.getByTestId("header-xp"));
  const text = await box(page.getByTestId("header-xp-progress"));
  const bar = await box(header.getByRole("progressbar"));
  for (const part of [level, total]) {
    expect(part.y).toBeLessThan(name.y + name.height);
    expect(part.y + part.height).toBeGreaterThan(name.y);
  }
  for (const part of [text, bar]) {
    expect(part.y).toBeGreaterThanOrEqual(name.y + name.height);
  }
  // One line of text each, inside the window, and no third row.
  for (const part of [level, total, text]) {
    expect(part.height).toBeLessThanOrEqual(26);
    expect(part.x + part.width).toBeLessThanOrEqual(375);
  }
  expect((await box(header)).height).toBeLessThanOrEqual(85);
}

test.describe("the phone page with a six-digit total XP", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  // Python Basics with three Verified Skills, and Chess Basics.
  for (const c of CASES.slice(1, 3)) {
    test(`${c.name}: a two-row header and a canvas within 340 px`, async ({ page }) => {
      await page.goto("/");
      const filler = "Sample: Git Basics";
      await startStarterTree(page, filler);
      const remove = await raiseTotalXp(new URL(page.url()).pathname.split("/").pop()!, 500);
      try {
        await openTree(page, c);
        const total = Number.parseInt(await page.getByTestId("header-xp").innerText(), 10);
        expect(total).toBeGreaterThanOrEqual(100_000);
        await expectTwoHeaderRows(page);
        expect((await measurePageAndView(page)).canvasTopPx).toBeLessThanOrEqual(340);

        // Wider figures than this database holds.
        await page.getByTestId("header-xp-progress").evaluate((el) => {
          el.textContent = "99950 / 100000 XP to Level 99";
        });
        await page.getByTestId("header-xp").evaluate((el) => {
          el.textContent = "999950 XP";
        });
        await expectTwoHeaderRows(page);
        expect((await measurePageAndView(page)).canvasTopPx).toBeLessThanOrEqual(340);
      } finally {
        await remove();
      }
    });
  }
});

for (const size of [
  { width: 1440, height: 900, top: 280 },
  { width: 1920, height: 1080, top: 280 },
  { width: 375, height: 800, top: 340 },
]) {
  test.describe(`the page at ${size.width}×${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const c of CASES.slice(0, 3)) {
      test(`${c.name}: a compact header and a view that starts at the tree`, async ({ page }) => {
        const graph = await openTree(page, c);
        const m = await measurePageAndView(page);
        expect(m.canvasTopPx).toBeLessThanOrEqual(size.top);
        expect((await graph.boundingBox())!.height).toBeCloseTo(
          Math.max(384, size.height - 96),
          0,
        );
        // Scoped to the visible page: the Dashboard stays in the DOM, hidden.
        const nextLine = page.getByRole("main").getByText(/^Recommended next: /);
        await expect(nextLine).toBeVisible();
        // The next step's card is fully inside the window.
        const nextName = (await nextLine.textContent())!.replace("Recommended next: ", "");
        expect(m.cardsFullyVisible).toContain(nextName);
        expect(m.nameScreenPx).toBeGreaterThanOrEqual(14);
        expect(m.cardsUnderControls).toEqual([]);
        expect(m.cardsCut.top).toEqual([]);
        if (size.width > 640) {
          if (size.width === 1440) expect(m.headerCardHeightPx).toBeLessThanOrEqual(112);
          expect(m.emptyBeforeFirstLevelPx).toBeLessThanOrEqual(40);
          if (!c.prepare) expect(m.emptyBeforeFirstLevelPx).toBeGreaterThanOrEqual(8);
        }

        await page.getByRole("button", { name: "Show whole tree" }).click();
        await expect
          .poll(async () => {
            const box = (await graph.boundingBox())!;
            return box.y >= -1 && box.y + box.height <= size.height + 1;
          })
          .toBe(true);

        await page.getByRole("button", { name: "Full screen", exact: true }).click();
        await page.getByRole("button", { name: "Back to next step" }).click();
        await settle(page);
        const full = await measurePageAndView(page);
        expect(full.cardsUnderControls).toEqual([]);
        expect(full.cardsCut.top).toEqual([]);
        expect(full.cardsFullyVisible).toContain(nextName);
        if (!c.prepare) {
          expect(full.emptyBeforeFirstLevelPx).toBeGreaterThanOrEqual(8);
          expect(full.emptyBeforeFirstLevelPx).toBeLessThanOrEqual(40);
        }
      });
    }
  });
}

for (const width of [641, 700]) {
  test(`a long "Next: …" leaves the header's name and meter their room at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openTree(page, CASES.find((c) => c.name === "long names")!);
    const boxOf = async (el: Locator) => (await el.boundingBox())!;
    const header = await boxOf(page.locator(".adventure-header"));
    const title = await boxOf(page.getByRole("heading", { level: 1 }));
    const meter = await boxOf(page.getByRole("progressbar", { name: "Adventure progress" }));
    const next = await boxOf(page.getByRole("main").getByText(/^Recommended next: /));
    const go = await boxOf(page.getByRole("link", { name: "Continue", exact: true }));

    const rightColumn = Math.min(next.x, go.x);
    expect(title.x + title.width).toBeLessThanOrEqual(rightColumn);
    expect(meter.x + meter.width).toBeLessThanOrEqual(rightColumn);
    expect(meter.width).toBeGreaterThanOrEqual(80);
    expect(next.x + next.width).toBeLessThanOrEqual(header.x + header.width);
  });
}

for (const width of [641, 768]) {
  test(`in full screen the legend and the controls stay apart at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openTree(page, CASES[0]);
    await page.getByRole("button", { name: "Full screen", exact: true }).click();
    await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
    const legend = (await page.getByRole("list", { name: "Legend" }).boundingBox())!;
    const controls = (await page
      .getByRole("group", { name: "Graph view controls" })
      .boundingBox())!;
    const intersect =
      legend.x < controls.x + controls.width &&
      controls.x < legend.x + legend.width &&
      legend.y < controls.y + controls.height &&
      controls.y < legend.y + legend.height;
    expect(intersect).toBe(false);
    await expectClearOfControls(page, "full screen, opened");
  });
}

test("a Skill's name is underlined only on hover or keyboard focus", async ({ page }) => {
  const graph = await openTree(page, CASES[0]);
  const name = graph.locator("a.skill-node-name").first();
  await expect(name).toHaveCSS("text-decoration-line", "none");
  await name.hover();
  await expect(name).toHaveCSS("text-decoration-line", "underline");
  await expect(name).toHaveCSS("text-underline-offset", "3px");
});
