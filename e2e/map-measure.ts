import { expect, type Page } from "@playwright/test";

// What the Skill Tree map shows, read from the page. The helpers return data.

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface MapNode extends Rect {
  testId: string;
  name: string;
  text: string;
  recommended: boolean;
  /** The node under the pointer or holding focus, whose connections stand out. */
  highlighted: boolean;
  /** The node's size in layout pixels (zoom 1). */
  layoutWidth: number;
  layoutHeight: number;
  /** Lines of the title that show (the clamp allows two). */
  nameLines: number;
  /** The title's size on screen. */
  namePx: number;
}

export function readMap(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    };
    const canvas = document.querySelector('[data-testid="skill-graph"]')!;
    const zoom = new DOMMatrix(
      getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
    ).a;
    const nodes = [
      ...canvas.querySelectorAll<HTMLElement>(
        '[data-testid^="skill-node-"], [data-testid="boss-node"]',
      ),
    ].map((el) => {
      const name = el.querySelector<HTMLElement>(".skill-node-name")!;
      const style = getComputedStyle(name);
      return {
        testId: el.getAttribute("data-testid")!,
        name: name.textContent!.trim(),
        text: el.innerText,
        recommended: el.classList.contains("skill-node-recommended"),
        highlighted: el.matches(":hover, :focus-within"),
        ...rect(el),
        layoutWidth: el.offsetWidth,
        layoutHeight: el.offsetHeight,
        nameLines: Math.round(name.clientHeight / parseFloat(style.lineHeight)),
        namePx: parseFloat(style.fontSize) * zoom,
      };
    });
    return {
      zoom,
      window: { width: window.innerWidth, height: window.innerHeight },
      scrollHeight: document.documentElement.scrollHeight,
      canvas: rect(canvas),
      toolbar: rect(document.querySelector('[data-testid="map-toolbar"]')!),
      // The toolbar is the only thing besides the canvas; nothing floats over it.
      covers: [
        ...[...canvas.querySelectorAll("[data-map-cover]")].map(rect),
        rect(document.querySelector('[data-testid="map-toolbar"]')!),
      ].filter((r) => r.width > 0 && r.height > 0),
      nodes: nodes as MapNode[],
    };
  });
}

export type MapView = Awaited<ReturnType<typeof readMap>>;

/** The map once it has stopped moving. */
export async function settledMap(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await readMap(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return JSON.parse(last) as MapView;
}

/** Opens an Adventure's Map (the default view) with its first view applied. */
export async function openMap(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  // A phone opens on the List: one tap goes to the Map.
  const views = page.getByRole("group", { name: "Skill Tree view" });
  const map = views.getByRole("button", { name: "Map", exact: true });
  await expect
    .poll(async () => {
      const [onMap, onList] = await Promise.all(
        [map, views.getByRole("button", { name: "List", exact: true })].map((b) =>
          b.getAttribute("aria-pressed"),
        ),
      );
      return onMap === "true" || onList === "true";
    })
    .toBe(true);
  if ((await map.getAttribute("aria-pressed")) !== "true") await map.click();
  const graph = page.getByTestId("skill-graph");
  await expect(graph.locator('[data-testid^="skill-node-"]').first()).toBeVisible();
  await expect(graph).not.toHaveClass(/skill-graph-pending/);
  // Off the nodes, so nothing is highlighted.
  await page.mouse.move(1, 1);
  return graph;
}

/** The names of a Skill's Prerequisites, from its lines' accessible names ("A to B"). */
export function prerequisiteNames(page: Page, name: string) {
  return page.evaluate((target) => {
    const labels = [
      ...document.querySelectorAll('[data-testid="skill-graph"] [aria-label]'),
    ].map((el) => el.getAttribute("aria-label")!);
    const suffix = ` to ${target}`;
    return [
      ...new Set(
        labels.filter((l) => l.endsWith(suffix)).map((l) => l.slice(0, l.length - suffix.length)),
      ),
    ];
  }, name);
}

const overlaps =(a: Rect, b: Rect, slack = 0.5) =>
  a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;

/** Every node is inside the canvas and under no control. */
export function problemsFitted(view: MapView) {
  const { canvas, covers } = view;
  // Every node cut by any canvas edge (top, bottom, left, right), or wholly outside.
  const outside = view.nodes
    .filter(
      (n) =>
        n.left < canvas.left - 0.5 ||
        n.top < canvas.top - 0.5 ||
        n.right > canvas.right + 0.5 ||
        n.bottom > canvas.bottom + 0.5,
    )
    .map((n) => n.name);
  // Only the visible part counts: the canvas clips what lies beyond its edges.
  const underControls = view.nodes
    .filter((n) => {
      const visible = {
        left: Math.max(n.left, canvas.left),
        right: Math.min(n.right, canvas.right),
        top: Math.max(n.top, canvas.top),
        bottom: Math.min(n.bottom, canvas.bottom),
      };
      if (visible.left >= visible.right || visible.top >= visible.bottom) return false;
      return covers.some((c) =>
        overlaps({ ...visible, width: visible.right - visible.left, height: visible.bottom - visible.top }, c),
      );
    })
    .map((n) => n.name);
  return { outside, underControls };
}

/**
 * Nodes whose visible part (the canvas clips what lies outside it) meets the toolbar, and
 * the canvas's gap to the toolbar: the canvas ends at the toolbar's top edge.
 */
export function problemsToolbar(view: MapView) {
  const { canvas, toolbar } = view;
  const under = view.nodes
    .filter((n) => {
      const visible = {
        left: Math.max(n.left, canvas.left),
        right: Math.min(n.right, canvas.right),
        top: Math.max(n.top, canvas.top),
        bottom: Math.min(n.bottom, canvas.bottom),
      };
      return (
        visible.left < visible.right &&
        visible.top < visible.bottom &&
        visible.left < toolbar.right &&
        toolbar.left < visible.right &&
        visible.top < toolbar.bottom &&
        toolbar.top < visible.bottom
      );
    })
    .map((n) => n.name);
  return { under, canvasEnd: Math.abs(canvas.bottom - toolbar.top) <= 1, toolbarHeight: toolbar.height };
}

/** The band `clampToTree` leaves beyond the tree's edge when it binds (`CLAMP_EMPTY`). */
const NEXT_CLAMP_BAND = 40;

const NEXT_AXES = [
  { name: "vertical", lo: "top", hi: "bottom", c0: "top", c1: "bottom" },
  { name: "horizontal", lo: "left", hi: "right", c0: "left", c1: "right" },
] as const;

/**
 * The axes on which Next's centring applies: the tree is larger than the canvas and neither
 * edge band is at the clamp, so the next Skill's centre must sit at the canvas centre.
 */
export function nextCentredAxes(view: MapView) {
  const { canvas, nodes } = view;
  return NEXT_AXES.filter((a) => {
    const lo = Math.min(...nodes.map((n) => n[a.lo]));
    const hi = Math.max(...nodes.map((n) => n[a.hi]));
    const near = lo - canvas[a.c0];
    const far = canvas[a.c1] - hi;
    return (
      hi - lo > canvas[a.c1] - canvas[a.c0] &&
      Math.abs(near - NEXT_CLAMP_BAND) > 2 &&
      Math.abs(far - NEXT_CLAMP_BAND) > 2
    );
  }).map((a) => a.name);
}

/**
 * After Next the camera is clamped to the tree: the next Skill is wholly visible, and on each
 * axis the tree is centred (when it fits) or leaves no band wider than 48 px (when it does not).
 * Where `nextCentredAxes` applies, the next Skill's centre must be within 2 px of the canvas's.
 * Returns the problems found.
 */
export function problemsAfterNext(view: MapView) {
  const { canvas, nodes } = view;
  const problems: string[] = [];
  const next = nodes.find((n) => n.recommended);
  if (next && problemsFitted({ ...view, nodes: [next] }).outside.length > 0) {
    problems.push("next Skill not wholly visible");
  }
  const centred = nextCentredAxes(view);
  for (const a of NEXT_AXES) {
    const lo = Math.min(...nodes.map((n) => n[a.lo]));
    const hi = Math.max(...nodes.map((n) => n[a.hi]));
    if (hi - lo > canvas[a.c1] - canvas[a.c0]) {
      if (lo - canvas[a.c0] > 48 || canvas[a.c1] - hi > 48) problems.push(`${a.name} band`);
    } else if (Math.abs(lo - canvas[a.c0] - (canvas[a.c1] - hi)) > 2) {
      problems.push(`${a.name} centring`);
    }
    if (next && centred.includes(a.name)) {
      const nextCentre = (next[a.lo] + next[a.hi]) / 2;
      const canvasCentre = (canvas[a.c0] + canvas[a.c1]) / 2;
      if (Math.abs(nextCentre - canvasCentre) > 2) problems.push(`${a.name} Next centring`);
    }
  }
  return problems;
}

/** Pairs of nodes that overlap. */
export function overlappingNodes(view: MapView) {
  const pairs: string[] = [];
  view.nodes.forEach((a, i) =>
    view.nodes.slice(i + 1).forEach((b) => {
      if (overlaps(a, b)) pairs.push(`${a.name} / ${b.name}`);
    }),
  );
  return pairs;
}

/**
 * Where a node is against the canvas and the inspector: in the canvas, and clear of the
 * inspector when that floats over the canvas's edge.
 */
export function measureSelected(page: Page, nodeTestId: string) {
  return page.evaluate((testId) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    type B = ReturnType<typeof box>;
    const intersects = (a: B, b: B) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const canvas = box(document.querySelector('[data-testid="skill-graph"]')!);
    const node = box(document.querySelector(`[data-testid="${testId}"]`)!);
    const inspector = document.querySelector('[data-testid="inspector"]');
    return {
      node,
      insideCanvas:
        node.left >= canvas.left - 0.5 &&
        node.top >= canvas.top - 0.5 &&
        node.right <= canvas.right + 0.5 &&
        node.bottom <= canvas.bottom + 0.5,
      underInspector: inspector ? intersects(node, box(inspector)) : false,
    };
  }, nodeTestId);
}
