import type { Page } from "@playwright/test";

// Measurements of the Skill Tree graph for what screenshots can't prove. The
// helpers return data and never assert.

/**
 * Content that does not fit its card, for every Skill card and the Boss Quest card.
 * Lengths are in the card's own CSS pixels, so they don't depend on the zoom.
 */
export function measureCardFit(page: Page) {
  return page.getByTestId("skill-graph").evaluate((canvas) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const zoom = new DOMMatrix(
      getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
    ).a;
    const cards = [
      ...canvas.querySelectorAll<HTMLElement>(
        '[data-testid^="skill-node-"], [data-testid="boss-node"]',
      ),
    ];
    const cardsWithClippedContent: { card: string; element: string; overflowPx: number }[] = [];
    const namesCut: { card: string; element: string; overflowPx: number }[] = [];

    for (const card of cards) {
      const name =
        card.getAttribute("data-testid") === "boss-node"
          ? "Boss Quest"
          : card.querySelector(".skill-node-name")!.textContent!.trim();
      const box = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      const border = (side: "Top" | "Right" | "Bottom" | "Left") =>
        parseFloat(style[`border${side}Width`]) * zoom;
      // The padding box: the card without its border.
      const inner = {
        left: box.left + border("Left"),
        top: box.top + border("Top"),
        right: box.right - border("Right"),
        bottom: box.bottom - border("Bottom"),
      };
      for (const el of card.querySelectorAll("*")) {
        // An icon counts as one box, and connection handles are not content.
        if (!(el instanceof HTMLElement) && el.tagName.toLowerCase() !== "svg") continue;
        if (el.classList.contains("react-flow__handle")) continue;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        // Nothing to see: no box, or text kept for screen readers only.
        if (r.width === 0 && r.height === 0) continue;
        if (s.visibility === "hidden") continue;
        if (el instanceof HTMLElement && el.offsetWidth === 1 && el.offsetHeight === 1) continue;

        const text = el.textContent!.trim().replace(/\s+/g, " ");
        const element = `${el.tagName.toLowerCase()}${[...el.classList]
          .map((c) => `.${c}`)
          .join("")}${text ? ` "${text}"` : ""}`;
        const past =
          Math.max(
            inner.left - r.left,
            inner.top - r.top,
            r.right - inner.right,
            r.bottom - inner.bottom,
          ) / zoom;
        if (past > 0.5) {
          cardsWithClippedContent.push({ card: name, element, overflowPx: round(past) });
        }

        const hasText = [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "",
        );
        // An inline box has no client box of its own to be cut by.
        if (!hasText || el.clientWidth === 0 || el.clientHeight === 0) continue;
        const cut = Math.max(
          el.scrollHeight - el.clientHeight,
          el.scrollWidth - el.clientWidth,
        );
        if (cut > 1) namesCut.push({ card: name, element, overflowPx: cut });
      }
    }
    return { cardsChecked: cards.length, cardsWithClippedContent, namesCut };
  });
}

/**
 * The page around the graph, and what of the tree is in view. Positions are in
 * window pixels. A card is visible where it is inside both the canvas and the window.
 */
export async function measurePageAndView(page: Page) {
  // In full screen the header is behind the graph and inert, so hidden roles count.
  const header = await page
    .getByRole("region", { includeHidden: true })
    .filter({ has: page.getByRole("heading", { level: 1, includeHidden: true }) })
    .first()
    .boundingBox();
  const controls = await page.getByRole("group", { name: "Graph view controls" }).boundingBox();

  return page.getByTestId("skill-graph").evaluate(
    (canvas, { headerHeight, controls }) => {
      /** Ignores sub-pixel rounding at an edge. */
      const SLACK = 0.5;
      const round = (n: number) => Math.round(n * 10) / 10;
      const c = canvas.getBoundingClientRect();
      const area = {
        left: Math.max(c.left, 0),
        top: Math.max(c.top, 0),
        right: Math.min(c.right, window.innerWidth),
        bottom: Math.min(c.bottom, window.innerHeight),
      };
      type Edges = typeof area;
      const intersects = (a: Edges, b: Edges) =>
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const controlEdges = controls && {
        left: controls.x,
        top: controls.y,
        right: controls.x + controls.width,
        bottom: controls.y + controls.height,
      };
      const usableTop =
        controlEdges && intersects(controlEdges, c) ? controlEdges.bottom : c.top;

      const cards = [
        ...canvas.querySelectorAll('[data-testid^="skill-node-"], [data-testid="boss-node"]'),
      ].map((el) => ({
        id: el.closest(".react-flow__node")!.getAttribute("data-id")!,
        name:
          el.getAttribute("data-testid") === "boss-node"
            ? "Boss Quest"
            : el.querySelector(".skill-node-name")!.textContent!.trim(),
        box: el.getBoundingClientRect(),
      }));
      const visible = cards.filter((n) => intersects(n.box, area));
      const names = (matches: (r: DOMRect) => boolean) =>
        visible.filter((n) => matches(n.box)).map((n) => n.name);

      const byId = new Map(cards.map((n) => [n.id, n]));
      let below = 0;
      let rightOf = 0;
      for (const edge of canvas.querySelectorAll('[data-testid^="rf__edge-prereq:"]')) {
        const [, fromId, toId] = edge.getAttribute("data-testid")!.split(":");
        const from = byId.get(fromId)!.box;
        const to = byId.get(toId)!.box;
        if (to.top >= from.bottom - SLACK) below++;
        if (to.left >= from.right - SLACK) rightOf++;
      }
      const leftToRight = rightOf > below;

      const zoom = new DOMMatrix(
        getComputedStyle(canvas.querySelector(".react-flow__viewport")!).transform,
      ).a;
      const nameSizes = [
        ...canvas.querySelectorAll('[data-testid^="skill-node-"] .skill-node-name'),
      ].map((el) => parseFloat(getComputedStyle(el).fontSize));

      return {
        window: { width: window.innerWidth, height: window.innerHeight },
        scrollY: round(window.scrollY),
        headerCardHeightPx: headerHeight === null ? null : round(headerHeight),
        canvasTopPx: round(c.top),
        canvasBottomPx: round(c.bottom),
        controlsBox: controls && {
          x: round(controls.x),
          y: round(controls.y),
          width: round(controls.width),
          height: round(controls.height),
        },
        usableCanvasTopPx: round(usableTop),
        layoutDirection: leftToRight ? "left-to-right" : "top-to-bottom",
        // Along the direction of the tree: from the usable top, or from the left edge.
        emptyBeforeFirstLevelPx: visible.length
          ? round(
              leftToRight
                ? Math.min(...visible.map((n) => n.box.left)) - c.left
                : Math.min(...visible.map((n) => n.box.top)) - usableTop,
            )
          : null,
        zoom: Math.round(zoom * 1000) / 1000,
        nameScreenPx: round(Math.min(...nameSizes) * zoom),
        cardsFullyVisible: names(
          (r) =>
            r.left >= area.left - SLACK &&
            r.top >= area.top - SLACK &&
            r.right <= area.right + SLACK &&
            r.bottom <= area.bottom + SLACK,
        ),
        cardsCut: {
          top: names((r) => r.top < area.top - SLACK),
          left: names((r) => r.left < area.left - SLACK),
          right: names((r) => r.right > area.right + SLACK),
          bottom: names((r) => r.bottom > area.bottom + SLACK),
        },
        // Only the part of a card in view can be under the controls.
        cardsUnderControls: visible
          .filter(({ box }) => {
            const shown = {
              left: Math.max(box.left, area.left),
              top: Math.max(box.top, area.top),
              right: Math.min(box.right, area.right),
              bottom: Math.min(box.bottom, area.bottom),
            };
            return controlEdges !== null && intersects(shown, controlEdges);
          })
          .map((n) => n.name),
      };
    },
    { headerHeight: header?.height ?? null, controls },
  );
}

/**
 * The lines, arrowheads, handles and card shadows. Lengths are in layout units
 * (zoom 1), from the SVG path coordinates and the node positions.
 */
export function measureLines(page: Page) {
  return page.getByTestId("skill-graph").evaluate((canvas) => {
    /** Distance between the points sampled along a line. */
    const STEP = 4;
    const round = (n: number) => Math.round(n * 10) / 10;
    const cards = [
      ...canvas.querySelectorAll<HTMLElement>(
        '[data-testid^="skill-node-"], [data-testid="boss-node"]',
      ),
    ].map((el) => {
      const node = el.closest(".react-flow__node")!;
      const position = new DOMMatrix(getComputedStyle(node).transform);
      const boss = el.getAttribute("data-testid") === "boss-node";
      return {
        el,
        boss,
        id: node.getAttribute("data-id")!,
        name: boss ? "Boss Quest" : el.querySelector(".skill-node-name")!.textContent!.trim(),
        state: el.querySelector("[data-state]")!.getAttribute("data-state")!,
        left: position.e,
        top: position.f,
        right: position.e + el.offsetWidth,
        bottom: position.f + el.offsetHeight,
      };
    });
    type Card = (typeof cards)[number];
    /** From a point to a card: 0 inside it. */
    const distance = (p: DOMPoint, c: Card) =>
      Math.hypot(
        Math.max(c.left - p.x, 0, p.x - c.right),
        Math.max(c.top - p.y, 0, p.y - c.bottom),
      );
    /** From a point to a card's edge, from inside or outside. */
    const edgeGap = (p: DOMPoint, c: Card) =>
      distance(p, c) || Math.min(p.x - c.left, c.right - p.x, p.y - c.top, c.bottom - p.y);

    /** The size of a line's arrowhead, from its marker's shapes and scale. */
    const arrowhead = (path: SVGPathElement, strokeWidth: number) => {
      const url = path.getAttribute("marker-end") ?? getComputedStyle(path).markerEnd;
      const id = /url\(\s*["']?[^#]*#(.*?)["']?\s*\)$/.exec(url)?.[1];
      const marker = id ? document.getElementById(id) : null;
      if (!(marker instanceof SVGMarkerElement)) return null;
      const boxes = [
        ...marker.querySelectorAll<SVGGraphicsElement>(
          "path, polyline, polygon, circle, ellipse, rect, line",
        ),
      ].map((shape) => shape.getBBox());
      if (boxes.length === 0) return null;
      const units = marker.getAttribute("markerUnits") === "userSpaceOnUse" ? 1 : strokeWidth;
      const view = marker.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
      // A marker is 3 × 3 units by default; a viewBox is scaled to fit inside it.
      const scale = view
        ? Math.min(
            (Number(marker.getAttribute("markerWidth") ?? 3) * units) / view[2],
            (Number(marker.getAttribute("markerHeight") ?? 3) * units) / view[3],
          )
        : units;
      const span = (start: "x" | "y", size: "width" | "height") =>
        (Math.max(...boxes.map((b) => b[start] + b[size])) -
          Math.min(...boxes.map((b) => b[start]))) *
        scale;
      // A marker points along its x axis.
      return { length: span("x", "width"), width: span("y", "height") };
    };

    const lines: {
      line: string;
      filter: string;
      strokeWidth: number;
      opacity: number;
      stroke: string;
    }[] = [];
    const heads: { fromCompleted: boolean; length: number; width: number }[] = [];
    const linesWithoutArrowhead: string[] = [];
    let startGap: { px: number; line: string } | null = null;
    let endGap: { px: number; line: string } | null = null;
    let nearest: { px: number; line: string; card: string } | null = null;

    for (const edge of canvas.querySelectorAll(
      '[data-testid^="rf__edge-prereq:"], [data-testid^="rf__edge-boss:"]',
    )) {
      const [kind, fromId, toId] = edge
        .getAttribute("data-testid")!
        .replace("rf__edge-", "")
        .split(":");
      const from = cards.find((c) => c.id === fromId)!;
      const to = cards.find((c) => (kind === "boss" ? c.boss : c.id === toId))!;
      const line = `${from.name} → ${to.name}`;
      const path = edge.querySelector<SVGPathElement>(".react-flow__edge-path")!;
      const style = getComputedStyle(path);
      const strokeWidth = parseFloat(style.strokeWidth);
      const filter = style.filter !== "none" ? style.filter : getComputedStyle(edge).filter;
      const opacity = Number(getComputedStyle(edge).opacity);
      lines.push({ line, filter, strokeWidth, opacity, stroke: style.stroke });

      const head = arrowhead(path, strokeWidth);
      if (head) heads.push({ fromCompleted: from.state === "completed", ...head });
      else linesWithoutArrowhead.push(line);

      const length = path.getTotalLength();
      const start = edgeGap(path.getPointAtLength(0), from);
      if (!startGap || start > startGap.px) startGap = { px: start, line };
      const end = edgeGap(path.getPointAtLength(length), to);
      if (!endGap || end > endGap.px) endGap = { px: end, line };

      const steps = Math.ceil(length / STEP);
      for (let i = 0; i <= steps; i++) {
        const p = path.getPointAtLength(Math.min(i * STEP, length));
        for (const card of cards) {
          if (card === from || card === to) continue;
          const px = distance(p, card);
          if (!nearest || px < nearest.px) nearest = { px, line, card: card.name };
        }
      }
    }

    const range = (values: number[]) =>
      values.length
        ? { min: round(Math.min(...values)), max: round(Math.max(...values)) }
        : null;
    const sizes = (of: typeof heads) => ({
      length: range(of.map((h) => h.length)),
      width: range(of.map((h) => h.width)),
    });
    const rounded = <T extends { px: number }>(found: T | null) =>
      found && { ...found, px: round(found.px) };

    const cardBoxShadows: Record<string, string[]> = {};
    for (const card of cards) {
      const key = card.boss ? `boss-${card.state}` : card.state;
      const shadow = getComputedStyle(card.el).boxShadow;
      const found = (cardBoxShadows[key] ??= []);
      if (!found.includes(shadow)) found.push(shadow);
    }

    return {
      arrowheads: {
        all: sizes(heads),
        fromCompleted: sizes(heads.filter((h) => h.fromCompleted)),
        linesWithoutArrowhead,
      },
      largestStartGap: rounded<{ px: number; line: string }>(startGap),
      largestEndGap: rounded<{ px: number; line: string }>(endGap),
      nearestUnrelatedCard: rounded<{ px: number; line: string; card: string }>(nearest),
      lines,
      visibleHandles: [...canvas.querySelectorAll<HTMLElement>(".react-flow__handle")].filter(
        (el) => {
          const s = getComputedStyle(el);
          return (
            el.offsetWidth > 0 &&
            el.offsetHeight > 0 &&
            s.visibility !== "hidden" &&
            parseFloat(s.opacity) > 0
          );
        },
      ).length,
      cardBoxShadows,
      relatedCards: cards.filter((c) => c.el.hasAttribute("data-related")).map((c) => c.name),
    };
  });
}

/** Where every Skill's card is in the window. */
export function measureSkillPositions(page: Page) {
  return page.getByTestId("skill-graph").evaluate((canvas) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    return [...canvas.querySelectorAll('[data-testid^="skill-node-"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        name: el.querySelector(".skill-node-name")!.textContent!.trim(),
        x: round(r.x),
        y: round(r.y),
        width: round(r.width),
        height: round(r.height),
      };
    });
  });
}
