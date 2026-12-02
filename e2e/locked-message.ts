import type { Page } from "@playwright/test";

/**
 * Where the Locked Skill message is, measured against the window, the graph canvas,
 * the chosen Skill's node, the graph's controls and its legend.
 */
export function measureLockedMessage(page: Page, skillName: string) {
  return page.getByTestId("skill-graph").evaluate((canvas, skillName) => {
    /** Ignores sub-pixel rounding at an edge. */
    const SLACK = 0.5;
    const round = (n: number) => Math.round(n * 10) / 10;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height) };
    };
    type Rect = ReturnType<typeof box>;
    const inside = (a: Rect, b: Rect) =>
      a.x >= b.x - SLACK &&
      a.y >= b.y - SLACK &&
      a.x + a.width <= b.x + b.width + SLACK &&
      a.y + a.height <= b.y + b.height + SLACK;
    const intersects = (a: Rect, b: Rect) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

    const node = [...canvas.querySelectorAll('[data-testid^="skill-node-"]')].find(
      (el) => el.querySelector(".skill-node-name")!.textContent!.trim() === skillName,
    )!;
    const message = box(document.querySelector('[data-testid="locked-prerequisites"]')!);
    const windowBox = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
    const canvasBox = box(canvas);
    const chosenNode = box(node);
    const controls = box(
      document.querySelector('[role="group"][aria-label="Graph view controls"]')!,
    );
    const legend = box(document.querySelector('[aria-label="Legend"]')!);
    return {
      message,
      window: windowBox,
      canvas: canvasBox,
      chosenNode,
      controls,
      legend,
      insideWindow: inside(message, windowBox),
      insideCanvas: inside(message, canvasBox),
      covers: Object.entries({ "chosen node": chosenNode, controls, legend })
        .filter(([, part]) => intersects(message, part))
        .map(([name]) => name),
    };
  }, skillName);
}
