import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { completeSkills } from "./complete-skills";
import { measureCardFit } from "./graph-measure";
import { renameAdventure } from "./long-names";
import { startStarterTree } from "./start-starter-tree";

// Connection highlighting, clickable cards, the full-screen progress block and the
// Locked Boss Quest, read from computed styles.
test.use({ viewport: { width: 1440, height: 900 } });

const GOLD = "rgb(255, 211, 107)";
const ACCENT = "rgb(159, 176, 255)";
const MUTED = "rgb(170, 179, 214)";
const FOREGROUND = "rgb(232, 236, 255)";

async function openTree(page: Page, title: string, completed = 0) {
  await page.goto("/");
  await startStarterTree(page, title);
  if (completed > 0) {
    await completeSkills(
      new URL(page.url()).pathname.split("/").pop()!,
      Array.from({ length: completed }, (_, i) => [i, "verified"]),
    );
    await page.reload();
  }
  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph).toBeVisible();
  await expect(graph).not.toHaveClass(/skill-graph-pending/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return graph;
}

const card = (graph: Locator, name: string) =>
  graph
    .locator('[data-testid^="skill-node-"]')
    .filter({ has: graph.page().getByText(name, { exact: true }) });

/** A Skill's generated id, as its card and lines carry it. */
const idOf = async (graph: Locator, name: string) =>
  (await card(graph, name).getAttribute("data-testid"))!.replace("skill-node-", "");

/** Every line's and card's computed look, and where each card is. */
const looks = (graph: Locator) =>
  graph.evaluate((canvas) => {
    const lines = [...canvas.querySelectorAll('[data-testid^="rf__edge-"]')].map((edge) => {
      const path = edge.querySelector(".react-flow__edge-path")!;
      const style = getComputedStyle(path);
      const markerId = /#(.*?)['"]?\)/.exec(path.getAttribute("marker-end")!)![1];
      const head = document.getElementById(markerId)!.querySelector("polyline")!;
      return {
        id: edge.getAttribute("data-testid")!.replace("rf__edge-", ""),
        opacity: Number(getComputedStyle(edge).opacity),
        stroke: style.stroke,
        strokeOpacity: Number(style.strokeOpacity),
        width: parseFloat(style.strokeWidth),
        head: getComputedStyle(head).fill,
      };
    });
    const cards = [
      ...canvas.querySelectorAll<HTMLElement>(
        '[data-testid^="skill-node-"], [data-testid="boss-node"]',
      ),
    ].map((el) => {
      const style = getComputedStyle(el);
      return {
        id: el.closest(".react-flow__node")!.getAttribute("data-id")!,
        boxShadow: style.boxShadow,
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        outlineStyle: style.outlineStyle,
        border: `${style.borderTopStyle} ${style.borderTopColor}`,
        focused: el.matches(":focus-within"),
        size: `${el.offsetWidth}x${el.offsetHeight} at ${el.offsetLeft},${el.offsetTop}`,
      };
    });
    return { lines, cards };
  });

type Looks = Awaited<ReturnType<typeof looks>>;

/** The card whose lines are highlighted now, or none: checked against every line. */
async function expectHighlight(graph: Locator, id: string, atRest: Looks) {
  const touches = (line: string) => {
    const [kind, from, to] = line.split(":");
    return from === id || (kind === "boss" ? "boss-quest" : to) === id;
  };
  await expect
    .poll(async () => {
      const { lines } = await looks(graph);
      return lines.every((l) =>
        touches(l.id)
          ? l.opacity === 1 && l.strokeOpacity === 1 && l.width <= 2.5
          : l.opacity >= 0.12 && l.opacity <= 0.3,
      );
    })
    .toBe(true);
  const now = await looks(graph);
  const related = new Set<string>();
  for (const line of now.lines.filter((l) => touches(l.id))) {
    const [kind, from, to] = line.id.split(":");
    related.add(from === id ? (kind === "boss" ? "boss-quest" : to) : from);
    // A Completed Skill's lines stay gold, and each arrowhead matches its line.
    const wasGold = atRest.lines.find((l) => l.id === line.id)!.stroke === GOLD;
    expect(line.stroke, line.id).toBe(wasGold ? GOLD : ACCENT);
    expect(line.head, line.id).toBe(line.stroke);
  }
  for (const c of now.cards) {
    const before = atRest.cards.find((r) => r.id === c.id)!;
    expect(c.size, c.id).toBe(before.size);
    expect(c.boxShadow, c.id).toBe(before.boxShadow);
    if (related.has(c.id)) expect(c.outlineStyle, c.id).toBe("solid");
    else if (c.id !== id && !c.focused) expect(c.outline, c.id).toBe(before.outline);
  }
  expect((await measureCardFit(graph.page())).cardsWithClippedContent).toEqual([]);
  return related;
}

/** Every line and card has exactly the look it had before the interaction. */
async function expectAtRest(graph: Locator, atRest: Looks) {
  await expect.poll(() => looks(graph)).toEqual(atRest);
}

/** What a highlight can leave behind: lines' opacity and stroke, cards' outline and shadow. */
const marks = async (graph: Locator) => {
  const { lines, cards } = await looks(graph);
  return {
    lines: lines.map(({ id, opacity, stroke }) => ({ id, opacity, stroke })),
    cards: cards.map(({ id, outline, boxShadow }) => ({ id, outline, boxShadow })),
  };
};

/** With the pointer off the cards, every mark is as it was at rest in this view. */
async function expectNoMarkLeft(graph: Locator, atRest: Awaited<ReturnType<typeof marks>>) {
  await pointAway(graph);
  await expect.poll(() => marks(graph)).toEqual(atRest);
}

const STATE_BADGES = ["Locked", "Available", "Completed"];

/** Each Skill-state legend badge's text colour (the page's legend also explains terms). */
const badgeColours = async (page: Page) => {
  const all = await page
    .getByRole("list", { name: "Legend" })
    .locator(".badge")
    .evaluateAll((badges) =>
      badges.map((b) => ({ badge: b.textContent ?? "", colour: getComputedStyle(b).color })),
    );
  return all.filter(({ badge }) => STATE_BADGES.includes(badge));
};

/** Moves the pointer to the canvas's bottom-left corner, where no card is. */
async function pointAway(graph: Locator) {
  const box = (await graph.boundingBox())!;
  await graph.page().mouse.move(box.x + 4, Math.min(box.y + box.height, 900) - 4);
}

const underline = (name: Locator) =>
  name.evaluate((el) => getComputedStyle(el).textDecorationLine);

/** How many cards are under the full-screen block or the controls. */
const covered = (graph: Locator) =>
  graph.evaluate((canvas) => {
    const covers = [...document.querySelectorAll(".graph-where, .graph-controls")].map((el) =>
      el.getBoundingClientRect(),
    );
    return [...canvas.querySelectorAll(".skill-node, .boss-node")].filter((el) => {
      const n = el.getBoundingClientRect();
      return covers.some(
        (c) => n.left < c.right && c.left < n.right && n.top < c.bottom && c.top < n.bottom,
      );
    }).length;
  });

test("hovering a card highlights its connections until the pointer leaves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const graph = await openTree(page, "Chess Basics");
  await page.getByRole("button", { name: "Show whole tree" }).click();
  await pointAway(graph);
  const atRest = await looks(graph);

  const mates = card(graph, "Basic Checkmates");
  const border = () => mates.evaluate((el) => getComputedStyle(el).borderTopColor);
  const restingBorder = await border();
  // The reward is part of the card, and the name's button or link covers it.
  await mates.locator(".skill-node-reward").hover({ force: true });
  const id = (await mates.getAttribute("data-testid"))!.replace("skill-node-", "");
  const related = await expectHighlight(graph, id, atRest);
  expect(related.size).toBe(4);
  // The mark is drawn inside the card's box, so the canvas edge never cuts it.
  const leftmost = await graph.evaluate((canvas) => {
    const [first] = [...canvas.querySelectorAll("[data-related]")].sort(
      (a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x,
    );
    const style = getComputedStyle(first);
    return {
      name: first.querySelector(".skill-node-name")!.textContent,
      style: style.outlineStyle,
      colour: style.outlineColor,
      width: parseFloat(style.outlineWidth),
      offset: parseFloat(style.outlineOffset),
    };
  });
  expect(leftmost.name).toContain("Check, Checkmate and Stalemate");
  expect(leftmost).toMatchObject({ style: "solid", colour: FOREGROUND, width: 2 });
  // The outline's outer edge, measured outwards from the border box.
  expect(leftmost.offset + leftmost.width).toBeLessThanOrEqual(0);
  // The mark looks like no Skill state: compare with an unrelated Available card.
  const board = card(graph, "The Board and Setting Up");
  await expect(board).toHaveClass(/skill-node-available/);
  const boardId = await idOf(graph, "The Board and Setting Up");
  expect(related.has(boardId)).toBe(false);
  const { cards } = await looks(graph);
  const available = cards.find((c) => c.id === boardId)!;
  for (const c of cards.filter((c) => related.has(c.id))) {
    expect(c.outline, c.id).toBe(`solid 2px ${FOREGROUND}`);
    expect(c.outline, c.id).not.toBe(available.outline);
    expect(available.border, c.id).not.toContain(FOREGROUND);
    expect(available.boxShadow, c.id).not.toContain(FOREGROUND);
  }
  await expect.poll(border).not.toBe(restingBorder);
  expect(await underline(mates.locator(".skill-node-name"))).toBe("underline");
  // What is under the pointer there is the name's own button or link.
  const hit = await mates.locator(".skill-node-reward").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)!;
    return { tag: top.tagName, cursor: getComputedStyle(top).cursor };
  });
  expect(hit).toEqual({ tag: "BUTTON", cursor: "pointer" });

  // Moving to another card moves the highlight there; the Boss Quest has its own.
  await card(graph, "King and Pawn Endgames").hover();
  await expectHighlight(graph, await idOf(graph, "King and Pawn Endgames"), atRest);
  await graph.getByTestId("boss-node").hover();
  await expectHighlight(graph, "boss-quest", atRest);
  await pointAway(graph);
  await expectAtRest(graph, atRest);

  await mates.hover();
  await page.mouse.move(1, 1);
  await expectAtRest(graph, atRest);

  // Zooming after a highlight leaves none behind.
  await mates.hover();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expectAtRest(graph, atRest);

  // Changes are quick, and instant under reduced motion.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const durations = () =>
    graph.evaluate((canvas) =>
      [
        ...canvas.querySelectorAll(
          ".react-flow__edge, .react-flow__edge-path, .skill-node, .boss-node",
        ),
      ].flatMap((el) => getComputedStyle(el).transitionDuration.split(",").map(parseFloat)),
    );
  expect(Math.max(...(await durations()))).toBeLessThanOrEqual(0.2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(Math.max(...(await durations()))).toBe(0);

  // The Locked Boss Quest is dashed, with no ring, unlike a Completed Skill.
  const boss = graph.getByTestId("boss-node");
  await expect(boss).toHaveCSS("border-top-style", "dashed");
  await expect(boss).toHaveCSS("box-shadow", "none");
});

test("keyboard focus highlights, and a pointer leaving falls back to it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const graph = await openTree(page, "Python Basics", 3);
  await pointAway(graph);
  const atRest = await looks(graph);
  const name = graph.getByRole("link", { name: /^Making Decisions,/ });
  const skillCard = card(graph, "Making Decisions");

  // Tab from the card before it.
  await page.keyboard.press("Tab");
  await graph.getByRole("link", { name: /^Working with Strings,/ }).focus();
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  const decisions = await idOf(graph, "Making Decisions");
  await expectHighlight(graph, decisions, atRest);
  await expect(skillCard).toHaveCSS("outline-color", GOLD);
  expect(await underline(name)).toBe("underline");
  const variables = await idOf(graph, "Variables and Basic Types");
  const gold = (await looks(graph)).lines.find(
    (l) => l.id === `prereq:${variables}:${decisions}`,
  );
  expect(gold?.stroke).toBe(GOLD);

  await card(graph, "Working with Strings").hover();
  await expectHighlight(graph, await idOf(graph, "Working with Strings"), atRest);
  await pointAway(graph);
  await expectHighlight(graph, decisions, atRest);

  // Leaving the card with the keyboard ends it.
  await page.getByRole("button", { name: "Zoom in" }).focus();
  await expectAtRest(graph, atRest);
});

test("the whole card opens its Skill, and a drag from a card only pans", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const graph = await openTree(page, "Python Basics", 3);
  const url = page.url();
  const open = card(graph, "Making Decisions");

  const from = (await open.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height - 12);
  await page.mouse.down();
  await page.mouse.move(from.x + 140, from.y + from.height + 28, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await open.boundingBox())!.x - from.x).toBeGreaterThan(50);
  expect(page.url()).toBe(url);
  await pointAway(graph);
  const resting = await looks(graph);
  expect(resting.lines.every((l) => l.opacity === 1)).toBe(true);

  // A click on a Locked card's reward shows its message.
  const locked = card(graph, "Loops");
  await locked.locator(".skill-node-reward").click({ force: true });
  await expect(page.getByTestId("locked-prerequisites")).toContainText("Loops needs first:");
  expect(page.url()).toBe(url);

  const id = await idOf(graph, "Making Decisions");
  await open.locator(".skill-node-reward").click({ force: true });
  await expect(page).toHaveURL(new RegExp(`/skills/${id}$`));
});

test("full screen names the Adventure and progress, and leaves no highlight", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const graph = await openTree(page, "Python Basics", 3);
  const block = page.locator(".graph-where");
  await expect(block).toHaveCount(0);
  await pointAway(graph);
  const pageRest = await marks(graph);
  const pageBadges = await badgeColours(page);
  expect(pageBadges.map((b) => b.badge)).toEqual(STATE_BADGES);

  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(block).toContainText("Python Basics");
  const progress = "27% complete · 3 of 10 Skills · Boss Quest to go";
  await expect(block).toContainText(progress);
  await expect(block.getByRole("list", { name: "Legend" })).toBeVisible();
  // Only the progress text is muted; the badges keep the colours they have in the page.
  expect(await badgeColours(page)).toEqual(pageBadges);
  await expect(block.getByText(progress)).toHaveCSS("color", MUTED);
  await expect.poll(() => covered(graph)).toBe(0);
  const showView = async (view: string) => {
    await page.getByRole("button", { name: view }).click();
    await expect.poll(() => covered(graph)).toBe(0);
  };
  // Each view at rest, read before any card has been highlighted in full screen.
  const views = [];
  for (const name of ["Show whole tree", "Back to next step"]) {
    await showView(name);
    await pointAway(graph);
    views.push({ name, rest: await marks(graph) });
  }
  for (const { name, rest } of views) {
    await card(graph, "Making Decisions").hover();
    await showView(name);
    await expectNoMarkLeft(graph, rest);
  }
  await pointAway(graph);
  const atRest = await looks(graph);
  const decisions = await idOf(graph, "Making Decisions");
  await card(graph, "Making Decisions").hover();
  await expectHighlight(graph, decisions, atRest);
  await pointAway(graph);
  await expectAtRest(graph, atRest);
  await page.keyboard.press("Tab");
  await graph.getByRole("link", { name: /^Making Decisions,/ }).focus();
  await expectHighlight(graph, decisions, atRest);
  await page.keyboard.press("Escape");
  await expect(block).toHaveCount(0);
  await expectNoMarkLeft(graph, pageRest);
});

test("a long Adventure name wraps in full screen, clear of the controls", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const graph = await openTree(page, "Python Basics");
  const name = "Python Basics for Careful Beginners Who Want to Practise a Little Every Weekdays";
  expect(name).toHaveLength(80);
  const adventureId = new URL(page.url()).pathname.split("/").pop()!;
  expect(await renameAdventure(adventureId, name)).toBe(1);
  await page.reload();
  await page.getByRole("button", { name: "Graph view" }).click();
  await expect(graph).not.toHaveClass(/skill-graph-pending/);

  const block = page.locator(".graph-where");
  const controls = page.getByRole("group", { name: "Graph view controls" });
  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Full screen" }).click();
    await expect(block).toContainText(name);
    await expect(block.getByRole("list", { name: "Legend" })).toBeVisible();
    const b = (await block.boundingBox())!;
    const c = (await controls.boundingBox())!;
    const apart =
      b.x + b.width <= c.x ||
      c.x + c.width <= b.x ||
      b.y + b.height <= c.y ||
      c.y + c.height <= b.y;
    expect(apart, JSON.stringify({ viewport, block: b, controls: c })).toBe(true);
    // The name wraps inside the block instead of spilling out of it.
    expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await expect.poll(() => covered(graph)).toBe(0);
    for (const view of ["Show whole tree", "Back to next step"]) {
      await page.getByRole("button", { name: view }).click();
      await expect.poll(() => covered(graph)).toBe(0);
    }
    await page.keyboard.press("Escape");
    await expect(block).toHaveCount(0);
  }
});
