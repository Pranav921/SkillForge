import { describe, expect, it } from "vitest";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import {
  BOSS_ID,
  LAYOUT_NODE_HEIGHT as H,
  LAYOUT_NODE_WIDTH as W,
  chooseDirection,
  clampToTree,
  countCrossings,
  layoutExtent,
  layoutSkillTree,
  LINE_TRACK_SPACING,
  NEXT_STEP_MIN_ZOOM,
  nextStepView,
  noNextStepView,
  prerequisiteOrder,
  revealView,
  routeCurves,
  wholeTreeView,
  withClearance,
  type Direction,
  type GraphLayout,
} from "./graph-layout";

const sk = (id: string, ...prerequisites: string[]) => ({ id, prerequisites });

/** The smallest gap between levels, top to bottom: the room a shorter node gave back. */
const LEVEL_GAP = 38;
/** A level and the gap after it, when no lines turn there. */
const STEP = H + LEVEL_GAP;

describe("noNextStepView", () => {
  const card = (y: number) => ({ x: 0, y, width: 280, height: 80 });
  const tree = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900].map(card);
  const levels = tree.map((b) => b.y);

  it("shows the whole tree on a desktop, however small", () => {
    const canvas = { width: 1200, height: 600 };
    expect(noNextStepView(tree, canvas, "top-to-bottom", levels)).toEqual(
      wholeTreeView(tree, canvas),
    );
  });

  it("starts a phone at the first level, below the controls, when the whole tree is unreadable", () => {
    const controls = { x: 150, y: 0, width: 200, height: 60 };
    const view = noNextStepView(tree, { width: 360, height: 500 }, "top-to-bottom", levels, [
      controls,
    ]);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
    expect(view.y).toBeGreaterThanOrEqual(60);
    expect(view.y).toBeLessThanOrEqual(80);
  });
});

describe("revealView", () => {
  const canvas = { width: 1000, height: 600 };
  const controls = [{ x: 790, y: 10, width: 200, height: 40 }];
  const still = { x: 0, y: 0, zoom: 1 };
  const card = (x: number, y: number) => ({ x, y, width: 280, height: 80 });
  const clear = (
    boxes: ReturnType<typeof card>[],
    view: { x: number; y: number; zoom: number },
  ) =>
    boxes.every((b) => {
      const x = view.x + b.x * view.zoom;
      const y = view.y + b.y * view.zoom;
      const right = x + b.width * view.zoom;
      const bottom = y + b.height * view.zoom;
      const c = controls[0];
      const covered = x < c.x + c.width && c.x < right && y < c.y + c.height && c.y < bottom;
      return !covered && x >= 0 && y >= 0 && right <= canvas.width && bottom <= canvas.height;
    });

  it("stays when the cards are all in view", () => {
    expect(revealView(card(100, 300), [card(100, 150)], canvas, still, controls)).toBeNull();
  });

  it("shows the selected card and its related cards, clear of the controls", () => {
    const boxes = [card(900, 700), card(700, 400), card(1100, 400)];
    const view = revealView(boxes[0], boxes.slice(1), canvas, still, controls)!;
    expect(clear(boxes, view)).toBe(true);
    expect(view.zoom).toBe(1);
  });

  it("zooms out only as far as names stay readable", () => {
    const boxes = [card(0, 560), card(0, 0)];
    const view = revealView(boxes[0], boxes.slice(1), canvas, still, controls)!;
    expect(clear(boxes, view)).toBe(true);
    expect(view.zoom).toBeLessThan(1);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
  });

  it("shows the selected card when its related cards can't fit", () => {
    const selected = card(0, 3000);
    const view = revealView(selected, [card(0, 0)], canvas, still, controls)!;
    expect(clear([selected], view)).toBe(true);
    expect(view.zoom).toBe(1);
  });
});

function crossingsOf(layout: GraphLayout, direction: Direction = "top-to-bottom"): number {
  const layerOf = new Map(layout.nodes.map((n) => [n.id, n.layer]));
  // Each node's place across its level: left to right, a level shares one `x`.
  const across = new Map(
    layout.nodes.map((n) => [n.id, direction === "top-to-bottom" ? n.x : n.y + n.height / 2]),
  );
  return countCrossings(layerOf, layout.prerequisiteEdges, across);
}

const layerTable: [string, ReturnType<typeof sk>[], Record<string, number>][] = [
  ["single root", [sk("a")], { a: 0 }],
  ["chain", [sk("a"), sk("b", "a"), sk("c", "b")], { a: 0, b: 1, c: 2 }],
  [
    "longest path wins",
    [sk("a"), sk("b", "a"), sk("c", "a", "b")],
    { a: 0, b: 1, c: 2 },
  ],
  [
    "diamond",
    [sk("a"), sk("b", "a"), sk("c", "a"), sk("d", "b", "c")],
    { a: 0, b: 1, c: 1, d: 2 },
  ],
];

describe("layoutSkillTree", () => {
  it.each(layerTable)("layers: %s", (_name, skills, expected) => {
    const layout = layoutSkillTree(skills);
    expect(Object.fromEntries(layout.nodes.map((n) => [n.id, n.layer]))).toEqual(
      expected,
    );
    // One height per level, each a smallest gap (or a few tracks more) below the last.
    const tops = layout.nodes.reduce(
      (found, n) => found.set(n.layer, (found.get(n.layer) ?? new Set()).add(n.y)),
      new Map<number, Set<number>>(),
    );
    for (const [layer, ys] of tops) {
      expect(ys.size).toBe(1);
      if (layer === 0) expect([...ys]).toEqual([0]);
      else {
        const gap = [...ys][0] - [...tops.get(layer - 1)!][0] - H;
        expect(gap).toBeGreaterThanOrEqual(LEVEL_GAP);
        expect(gap).toBeLessThanOrEqual(LEVEL_GAP + 2 * LINE_TRACK_SPACING);
      }
    }
  });

  it("orders Skills after their Prerequisites, even when Tiers are equal or the input is shuffled", () => {
    const skills = [sk("c", "b"), sk("b", "a"), sk("d"), sk("a")];
    const order = prerequisiteOrder(skills).map((s) => s.id);
    expect(order).toEqual(["d", "a", "b", "c"]);
    for (const s of skills)
      for (const p of s.prerequisites) expect(order.indexOf(p)).toBeLessThan(order.indexOf(s.id));
  });

  it("places the Boss Quest centred after the last layer, with no line to it", () => {
    const layout = layoutSkillTree([sk("a"), sk("b", "a"), sk("c", "a")]);
    expect(layout.boss.layer).toBe(2);
    expect(layout.boss.y).toBeGreaterThan(Math.max(...layout.nodes.map((n) => n.y)));
    expect(layout.boss.y).toBe(2 * STEP);
    expect(layout.boss.x).toBe(0);
    // The Skills nothing else needs (b, c) draw no line of their own to the Boss Quest.
    expect(layout).not.toHaveProperty("bossEdges");
    expect(layout.prerequisiteEdges.map((e) => `${e.from}>${e.to}`).sort()).toEqual([
      "a>b",
      "a>c",
    ]);
  });

  it("draws no line to the Boss Quest on the starter trees, and none outside the tree's box", () => {
    for (const tree of [pythonBasics, chessBasics, guitarBasics]) {
      const layout = layoutSkillTree(tree.outline.skills);
      expect(layout.boss.x).toBe(0);
      expect(layout.prerequisiteEdges.some((e) => e.to === BOSS_ID)).toBe(false);
      const left = Math.min(...layout.nodes.map((n) => n.x)) - W / 2;
      const right = Math.max(...layout.nodes.map((n) => n.x)) + W / 2;
      for (const e of layout.prerequisiteEdges) {
        for (const [p0, p1, p2, p3] of routeCurves(e, "top-to-bottom")) {
          for (const p of [p0, p1, p2, p3]) {
            expect(p.x).toBeGreaterThanOrEqual(left);
            expect(p.x).toBeLessThanOrEqual(right);
          }
        }
      }
    }
  });

  it("has one edge per Prerequisite", () => {
    const layout = layoutSkillTree([sk("a"), sk("b", "a"), sk("c", "a", "b")]);
    expect(layout.prerequisiteEdges).toHaveLength(3);
  });

  it("reduces crossings on a tree whose input order crosses", () => {
    // Input order puts c (needs b) before d (needs a): the lines cross.
    const skills = [sk("a"), sk("b"), sk("c", "b"), sk("d", "a")];
    const naive = layoutSkillTree(skills);
    expect(crossingsOf(naive)).toBe(0);
    const xOf = (id: string) => naive.nodes.find((n) => n.id === id)!.x;
    expect(xOf("d")).toBeLessThan(xOf("c"));
    // Without the ordering pass the same input would have crossed once.
    const layerOf = new Map([["a", 0], ["b", 0], ["c", 1], ["d", 1]]);
    const inputX = new Map([["a", -0.5], ["b", 0.5], ["c", -0.5], ["d", 0.5]]);
    expect(countCrossings(layerOf, naive.prerequisiteEdges, inputX)).toBe(1);
  });

  it("is deterministic", () => {
    const skills = sampleGitBasics.outline.skills;
    expect(layoutSkillTree(skills)).toEqual(layoutSkillTree(skills));
  });

  it("lays out the sample tree with 10 Skills and every Prerequisite", () => {
    const skills = sampleGitBasics.outline.skills;
    const layout = layoutSkillTree(skills);
    expect(layout.nodes).toHaveLength(10);
    expect(layout.prerequisiteEdges).toHaveLength(
      skills.reduce((n, s) => n + s.prerequisites.length, 0),
    );
  });

  it("ignores unknown Prerequisites and survives a cycle", () => {
    expect(layoutSkillTree([sk("a", "ghost")]).nodes[0].layer).toBe(0);
    expect(layoutSkillTree([sk("a", "b"), sk("b", "a")]).nodes).toHaveLength(2);
  });
});

const DIRECTIONS: Direction[] = ["top-to-bottom", "left-to-right"];

describe("the adjacent-swap pass", () => {
  it.each(DIRECTIONS)("leaves Guitar Basics at most one crossing, %s", (direction) => {
    const layout = layoutSkillTree(guitarBasics.outline.skills, direction);
    expect(crossingsOf(layout, direction)).toBeLessThanOrEqual(1);
  });

  it("leaves Guitar Basics without crossings top to bottom (it was one before ticket 15)", () => {
    expect(crossingsOf(layoutSkillTree(guitarBasics.outline.skills))).toBe(0);
  });

  it("leaves Chess Basics at its fewest crossings, with fewer and shorter sideways runs", () => {
    // Seven is the fewest any order of Chess Basics' levels gives (checked over every order
    // when ticket 15 was written), and what it gave before; a worse ordering fails here.
    const layout = layoutSkillTree(chessBasics.outline.skills);
    expect(crossingsOf(layout)).toBeLessThanOrEqual(7);
    // Straighter: before ticket 15, 15 of the 16 lines turned, 3540 layout px sideways in all.
    const sideways = layout.prerequisiteEdges.reduce(
      (sum, e) =>
        [e.source, ...e.waypoints, e.target].reduce(
          (total, p, i, all) => (i === 0 ? total : total + Math.abs(p.x - all[i - 1].x)),
          sum,
        ),
      0,
    );
    const turning = layout.prerequisiteEdges.filter((e) => e.source.x !== e.target.x);
    expect(turning.length).toBeLessThanOrEqual(11);
    expect(sideways).toBeLessThanOrEqual(2700);
  });

  it.each(DIRECTIONS)("leaves Python Basics without crossings, %s", (direction) => {
    const layout = layoutSkillTree(pythonBasics.outline.skills, direction);
    expect(crossingsOf(layout, direction)).toBe(0);
  });

  it("keeps Chess Basics' node order and positions", () => {
    const positions = DIRECTIONS.map((d) => {
      const l = layoutSkillTree(chessBasics.outline.skills, d);
      return [...l.nodes, { ...l.boss, id: BOSS_ID }]
        .map((n) => `${n.id} ${n.x},${n.y}`)
        .join("; ");
    });
    expect(positions).toEqual([
      "board-and-setup 0,0; piece-movement 0,98; check-checkmate -450,196; algebraic-notation -150,196; piece-values 150,196; special-moves 450,196; basic-tactics -314,339; basic-checkmates -14,339; opening-principles 286,339; king-pawn-endgames 0,437; boss-quest 0,535",
      "board-and-setup 140,-30; piece-movement 480,-30; check-checkmate 820,-138; algebraic-notation 820,-66; piece-values 820,6; special-moves 820,78; basic-tactics 1188,-142; basic-checkmates 1188,-50; opening-principles 1188,42; king-pawn-endgames 1528,-34; boss-quest 1868,-30",
    ]);
  });
});
const wide = [sk("s0"), ...Array.from({ length: 9 }, (_, i) => sk(`s${i + 1}`, "s0"))];
// Shaped like a generated Adventure: several roots and lines that skip levels.
const generated = [
  sk("a"),
  sk("b"),
  sk("c"),
  sk("d", "a"),
  sk("e", "a", "b"),
  sk("f", "d"),
  sk("g", "f", "c"),
  sk("h", "a", "g"),
  sk("i", "e"),
  sk("j", "b", "h"),
];
const routedTrees = [
  ["Python Basics", pythonBasics.outline.skills],
  ["Chess Basics", chessBasics.outline.skills],
  ["Guitar Basics", guitarBasics.outline.skills],
  ["Git Basics", sampleGitBasics.outline.skills],
  ["generated", generated],
  ["wide", wide],
] as const;

/** Every line's sampled points that fall inside a node other than the line's own ends. */
function linesBehindNodes(layout: GraphLayout, direction: Direction) {
  const boxes = new Map(
    [...layout.nodes, { ...layout.boss, id: BOSS_ID }].map((n) => [
      n.id,
      { left: n.x - W / 2, right: n.x + W / 2, top: n.y, bottom: n.y + n.height },
    ]),
  );
  const found = new Set<string>();
  for (const e of layout.prerequisiteEdges) {
    for (const [p0, p1, p2, p3] of routeCurves(e, direction)) {
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const u = 1 - t;
        const at = (k: "x" | "y") =>
          u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k];
        for (const [id, box] of boxes) {
          if (id === e.from || id === e.to) continue;
          const x = at("x");
          const y = at("y");
          if (x > box.left && x < box.right && y > box.top && y < box.bottom) {
            found.add(`${e.from} to ${e.to} passes behind ${id}`);
          }
        }
      }
    }
  }
  return [...found];
}

describe("line routes", () => {
  it.each(routedTrees)("pass behind no unrelated node: %s", (_name, skills) => {
    for (const direction of DIRECTIONS) {
      expect(linesBehindNodes(layoutSkillTree([...skills], direction), direction)).toEqual([]);
    }
  });

  it("reserve a place in each level a line crosses", () => {
    const layout = layoutSkillTree([sk("a"), sk("b", "a"), sk("c", "b"), sk("d", "c", "a")]);
    const long = layout.prerequisiteEdges.find((e) => e.from === "a" && e.to === "d")!;
    expect(long.waypoints).toHaveLength(4);
  });

  it.each(routedTrees)("keep layers and Prerequisite direction: %s", (_name, skills) => {
    const layers = (l: GraphLayout) => Object.fromEntries(l.nodes.map((n) => [n.id, n.layer]));
    for (const direction of DIRECTIONS) {
      const layout = layoutSkillTree([...skills], direction);
      const axis = direction === "top-to-bottom" ? "y" : "x";
      const byId = new Map(layout.nodes.map((n) => [n.id, n]));
      for (const e of layout.prerequisiteEdges) {
        expect(byId.get(e.to)![axis]).toBeGreaterThan(byId.get(e.from)![axis]);
      }
      for (const n of layout.nodes) expect(layout.boss[axis]).toBeGreaterThan(n[axis]);
      expect(layers(layout)).toEqual(layers(layoutSkillTree([...skills])));
    }
  });
});

describe("line ends", () => {
  it.each(routedTrees)("are distinct, inside their edges and in order: %s", (_name, skills) => {
    for (const direction of DIRECTIONS) {
      const layout = layoutSkillTree([...skills], direction);
      const down = direction === "top-to-bottom";
      const across = down ? "x" : "y";
      const along = down ? "y" : "x";
      const lines = layout.prerequisiteEdges;
      for (const n of [...layout.nodes, { ...layout.boss, id: BOSS_ID }]) {
        const near = down ? n.y : n.x - W / 2;
        const far = near + (down ? n.height : W);
        const low = down ? n.x - W / 2 : n.y;
        const high = low + (down ? W : n.height);
        for (const [end, edgeAt, group] of [
          ["target", near, lines.filter((e) => e.to === n.id)],
          ["source", far, lines.filter((e) => e.from === n.id)],
        ] as const) {
          for (const e of group) expect(e[end][along]).toBeCloseTo(edgeAt);
          const at = group.map((e) => e[end][across]).sort((a, b) => a - b);
          at.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(low + 8 - 0.001);
            expect(v).toBeLessThanOrEqual(high - 8 + 0.001);
            if (i > 0) expect(v - at[i - 1]).toBeGreaterThanOrEqual(12 - 0.001);
          });
        }
        // Ends are in the order the lines arrive in, so they do not cross at the node.
        const approach = (e: (typeof lines)[number]) => (e.waypoints.at(-1) ?? e.source)[across];
        const ends = lines
          .filter((e) => e.to === n.id)
          .sort((a, b) => approach(a) - approach(b))
          .map((e) => e.target[across]);
        expect(ends).toEqual([...ends].sort((a, b) => a - b));
      }
    }
  });

  it.each(routedTrees)("run along no unrelated line: %s", (_name, skills) => {
    for (const direction of DIRECTIONS) {
      const layout = layoutSkillTree([...skills], direction);
      // Each line sampled about every 1 px.
      const lines = layout.prerequisiteEdges.map((e) => ({
        ...e,
        points: routeCurves(e, direction).flatMap(([p0, p1, p2, p3]) => {
          const steps = Math.max(1, Math.ceil(Math.hypot(p3.x - p0.x, p3.y - p0.y)));
          return Array.from({ length: steps }, (_, i) => {
            const t = i / steps;
            const u = 1 - t;
            const at = (k: "x" | "y") =>
              u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k];
            return { x: at("x"), y: at("y") };
          });
        }),
      }));
      const bundled: string[] = [];
      for (const a of lines) {
        for (const b of lines) {
          if (a.from === b.from || a.to === b.to) continue;
          let run = 0;
          let longest = 0;
          a.points.forEach((p, i) => {
            const previous = a.points[i - 1] ?? p;
            const close = b.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4);
            run = close ? run + Math.hypot(p.x - previous.x, p.y - previous.y) : 0;
            longest = Math.max(longest, run);
          });
          if (longest > 12) bundled.push(`${a.from}-${a.to} along ${b.from}-${b.to}`);
        }
      }
      expect(bundled).toEqual([]);
    }
  });
});

describe("level gaps", () => {
  /** `count` roots, and as many Skills each needing one root and the next. */
  const woven = (count: number) => [
    ...Array.from({ length: count }, (_, i) => sk(`r${i}`)),
    ...Array.from({ length: count }, (_, i) => sk(`d${i}`, `r${i}`, `r${(i + 1) % count}`)),
  ];

  it("grow with the lines that turn in them, each on its own track", () => {
    const sizes = [2, 4].map((count) => {
      const layout = layoutSkillTree(woven(count));
      const bottom = layout.nodes.find((n) => n.layer === 1)!.y;
      const turning = layout.prerequisiteEdges.filter((e) => e.source.x !== e.target.x);
      const tracks = turning.map((e) => e.tracks[0]).sort((a, b) => a - b);
      tracks.forEach((t, i) => {
        if (i > 0) expect(t - tracks[i - 1]).toBeCloseTo(LINE_TRACK_SPACING);
      });
      // Room before the arrowhead for a straight end.
      expect(tracks[0]).toBeGreaterThanOrEqual(H + 7);
      expect(tracks.at(-1)!).toBeLessThanOrEqual(bottom - 12);
      expect(bottom - H).toBe(Math.max(LEVEL_GAP, 19 + LINE_TRACK_SPACING * (turning.length - 1)));
      return bottom - H;
    });
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
  });

  it("come with taller nodes left to right where many lines need the room", () => {
    const layout = layoutSkillTree(wide, "left-to-right");
    // The Boss Quest has no line, so it keeps the standard height.
    expect(layout.boss.height).toBe(H);
    expect(layout.nodes.find((n) => n.id === "s0")!.height).toBeGreaterThanOrEqual(16 + 12 * 8);
    expect(layout.nodes.find((n) => n.id === "s1")!.height).toBe(H);
  });
});

describe("chooseDirection", () => {
  const desktop = { width: 1440, height: 900 };
  const choose = (skills: ReturnType<typeof sk>[], window = desktop) =>
    chooseDirection(
      {
        "top-to-bottom": layoutExtent(layoutSkillTree(skills, "top-to-bottom")),
        "left-to-right": layoutExtent(layoutSkillTree(skills, "left-to-right")),
      },
      window,
    );

  it("keeps Python, Chess and Guitar Basics top to bottom", () => {
    for (const tree of [pythonBasics, chessBasics, guitarBasics]) {
      expect(choose(tree.outline.skills)).toBe("top-to-bottom");
    }
  });

  it("turns a wide tree left to right, but not on a phone", () => {
    expect(choose(wide)).toBe("left-to-right");
    expect(choose(wide, { width: 640, height: 900 })).toBe("top-to-bottom");
  });

  it("gives top to bottom on a tie", () => {
    const size = { width: 100, height: 100 };
    const extents = { "top-to-bottom": size, "left-to-right": size };
    expect(chooseDirection(extents, desktop)).toBe("top-to-bottom");
  });
});

/** Heights that differ from node to node, as measured cards do. */
const unevenHeights = (skills: readonly { id: string }[]) =>
  new Map([...skills.map((s) => s.id), BOSS_ID].map((id, i) => [id, 72 + (i % 4) * 21]));

describe("measured heights", () => {
  it("give every node in a level its tallest height, and place the next level after it", () => {
    const heights = new Map([["a", 70], ["b", 120], ["c", 90], [BOSS_ID, 100]]);
    const layout = layoutSkillTree([sk("a"), sk("b"), sk("c", "a")], "top-to-bottom", heights);
    const node = (id: string) => layout.nodes.find((n) => n.id === id)!;
    expect([node("a").height, node("b").height, node("c").height]).toEqual([120, 120, 90]);
    expect(node("c").y).toBe(120 + LEVEL_GAP);
    // No line leads to the Boss Quest, so the last gap is the smallest.
    expect(layout.boss).toMatchObject({ y: 120 + LEVEL_GAP + 90 + LEVEL_GAP, height: 100 });
    for (const e of layout.prerequisiteEdges) {
      expect(e.source.y).toBe(120);
      expect(e.target.y).toBe(120 + LEVEL_GAP);
    }
  });

  it("are each node's own left to right", () => {
    const heights = new Map([["a", 90], ["b", 130], [BOSS_ID, 80]]);
    const layout = layoutSkillTree([sk("a"), sk("b")], "left-to-right", heights);
    expect(layout.nodes.map((n) => n.height).sort((a, b) => a - b)).toEqual([90, 130]);
    expect(layout.boss.height).toBe(80);
  });

  it.each(routedTrees)("keep %s's lines 6 px clear of unrelated nodes", (_name, skills) => {
    for (const direction of DIRECTIONS) {
      for (const heights of [undefined, unevenHeights(skills)]) {
        const layout = layoutSkillTree([...skills], direction, heights);
        const nodes = [...layout.nodes, { ...layout.boss, id: BOSS_ID }];
        const near = new Set<string>();
        for (const e of layout.prerequisiteEdges) {
          for (const [p0, p1, p2, p3] of routeCurves(e, direction)) {
            for (let i = 0; i <= 100; i++) {
              const t = i / 100;
              const u = 1 - t;
              const at = (k: "x" | "y") =>
                u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k];
              for (const n of nodes) {
                if (n.id === e.from || n.id === e.to) continue;
                const dx = Math.max(n.x - W / 2 - at("x"), 0, at("x") - n.x - W / 2);
                const dy = Math.max(n.y - at("y"), 0, at("y") - n.y - n.height);
                if (Math.hypot(dx, dy) < 6) near.add(`${e.from} to ${e.to} near ${n.id}`);
              }
            }
          }
        }
        expect([...near]).toEqual([]);
      }
    }
  });
});

describe("views around the controls", () => {
  const card = (x: number, y: number) => ({ x, y, width: W, height: H });
  const canvas = { width: 1088, height: 800 };
  const controls = { x: 578, y: 10, width: 500, height: 50 };
  const tree = Array.from({ length: 12 }, (_, i) => card(0, i * STEP));
  const open = (next: number) =>
    nextStepView([[tree[next]]], canvas, "top-to-bottom", tree.map((b) => b.y), {
      covered: [controls],
      tree,
    });

  it("starts a fresh tree 8 to 40 px under the covered box", () => {
    const gap = open(0).y - (controls.y + controls.height);
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThanOrEqual(40);
  });

  it("clamps the view to the end of the tree", () => {
    const view = open(11);
    const end = view.y + (11 * STEP + H) * view.zoom;
    expect(end).toBeLessThanOrEqual(canvas.height);
    expect(canvas.height - end).toBeLessThanOrEqual(40);
  });

  it("moves a whole tree below the controls only when a node would be under them", () => {
    const beside = [card(0, 0), card(0, 600)];
    const narrow = { x: 900, y: 10, width: 180, height: 50 };
    expect(wholeTreeView(beside, canvas, [narrow])).toEqual(wholeTreeView(beside, canvas));
    const view = wholeTreeView(tree, canvas, [{ ...controls, x: 500 }]);
    expect(view.y).toBeGreaterThanOrEqual(controls.y + controls.height + 8);
    expect(view.y + (11 * STEP + H) * view.zoom).toBeLessThanOrEqual(canvas.height - 16);
  });
});

describe("the opening view's first level", () => {
  const desktop = { width: 1088, height: 700 };
  const controls = { x: 578, y: 10, width: 500, height: 42 };
  const bottom = controls.y + controls.height;
  const card = (x: number, y: number) => ({ x, y, width: W, height: H });
  /** One card in each level, `step` apart. The fourth and fifth are the focus. */
  const open = (canvas: { width: number; height: number }, step: number) => {
    const tree = Array.from({ length: 9 }, (_, i) => card(0, i * step));
    const view = nextStepView([[tree[3], tree[4]]], canvas, "top-to-bottom", tree.map((b) => b.y), {
      covered: [withClearance(controls, canvas)],
      tree,
    });
    const cards = tree.map((b) => ({
      left: view.x + b.x * view.zoom,
      right: view.x + (b.x + b.width) * view.zoom,
      top: view.y + b.y * view.zoom,
      bottom: view.y + (b.y + b.height) * view.zoom,
    }));
    return { view, cards };
  };
  /** The distance between a card and the controls. */
  const distance = (c: { left: number; right: number; top: number; bottom: number }) =>
    Math.hypot(
      Math.max(controls.x - c.right, c.left - controls.x - controls.width, 0),
      Math.max(controls.y - c.bottom, c.top - bottom, 0),
    );

  it("keeps cards 12 px from a control on a desktop and 8 px on a phone", () => {
    expect(withClearance(controls, desktop)).toEqual({ x: 566, y: -2, width: 524, height: 66 });
    expect(withClearance(controls, { width: 640, height: 700 })).toEqual({
      x: 570,
      y: 2,
      width: 516,
      height: 58,
    });
  });

  it("shows with the focus, just below the controls, at the largest zoom that fits", () => {
    const { view, cards } = open(desktop, 110);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
    expect(cards[0].top - bottom).toBeGreaterThanOrEqual(8);
    expect(cards[0].top - bottom).toBeLessThanOrEqual(40);
    expect(cards[4].bottom).toBeLessThanOrEqual(desktop.height);
    // A zoom 0.01 larger would push the focus past the bottom edge.
    expect(cards[0].top + (4 * 110 + H) * (view.zoom + 0.01)).toBeGreaterThan(desktop.height);
    for (const c of cards) expect(distance(c)).toBeGreaterThanOrEqual(12);
  });

  it("otherwise shows the focus readably, clear of the controls, with nothing cut at the top", () => {
    const canvas = { width: 1088, height: 384 };
    const { view, cards } = open(canvas, 150);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
    expect(cards[0].bottom).toBeLessThanOrEqual(0);
    for (const c of [cards[3], cards[4]]) {
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(c.bottom).toBeLessThanOrEqual(canvas.height);
    }
    for (const c of cards.filter((c) => c.bottom > 0 && c.top < canvas.height)) {
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(distance(c)).toBeGreaterThanOrEqual(12);
    }
  });

  it("gives up the larger clearance, not the smaller, to keep the next step visible", () => {
    // Left of the control is the only room, and it is 12 px short at a readable zoom. The
    // canvas is as much shorter than it was for a 74 px card as the card is.
    const canvas = { width: 700, height: 106 };
    const control = { x: 258, y: 10, width: 432, height: 42 };
    const view = nextStepView([[card(0, 0)]], canvas, "top-to-bottom", [0], {
      covered: [withClearance(control, canvas)],
    });
    const gap = control.x - (view.x + 280 * view.zoom);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
    expect(view.x).toBeGreaterThanOrEqual(0);
    expect(view.y + H * view.zoom).toBeLessThanOrEqual(canvas.height);
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThan(12);
  });

  it("goes below readable names only when the next step can't be visible otherwise", () => {
    const view = nextStepView([[card(0, 0)]], { width: 700, height: 46 }, "top-to-bottom", [0]);
    expect(view.zoom).toBeLessThan(NEXT_STEP_MIN_ZOOM);
    expect(view.y + H * view.zoom).toBeLessThanOrEqual(46);
  });

  it("is not preferred on a phone, where the next step's own level starts the view", () => {
    const { cards } = open({ width: 375, height: 700 }, 110);
    expect(cards[0].bottom).toBeLessThanOrEqual(0);
    expect(cards[3].top).toBeCloseTo(12);
  });
});

describe("graph views", () => {
  const box = (x: number, y: number) => ({ x, y, width: W, height: H });
  const levels = Array.from({ length: 8 }, (_, i) => i * STEP);

  it("shows the whole tree centred with room around it", () => {
    const view = wholeTreeView([box(0, 0), box(0, 7 * STEP)], { width: 1000, height: 500 });
    expect(view.y).toBeCloseTo(18);
    expect((7 * STEP + H) * view.zoom).toBeCloseTo(500 - 36);
  });

  it("snaps a fit of 0.95 or more to zoom 1 on whole pixels when the tree keeps 8 px around it", () => {
    // The tree is 7 * STEP + H tall; this canvas fits it at 0.985 with 18 px margins, and at 1
    // with 11 px.
    const tree = [box(0, 0), box(0, 7 * STEP)];
    const height = 7 * STEP + H;
    const snapped = wholeTreeView(tree, { width: 1000, height: Math.round(height * 0.985) + 36 });
    expect(snapped.zoom).toBe(1);
    expect(Number.isInteger(snapped.x)).toBe(true);
    expect(Number.isInteger(snapped.y)).toBe(true);
    // The whole tree is inside the canvas, 8 px or more from its top and bottom.
    expect(snapped.y).toBeGreaterThanOrEqual(8);
    // Under 0.95 the fit stays fractional; the margins never go below 8 px.
    const tight = wholeTreeView(tree, { width: 1000, height: Math.round(height * 0.9) + 36 });
    expect(tight.zoom).toBeLessThan(0.95);
    expect(tight.zoom).toBeGreaterThan(0.85);
  });

  it.each([
    ["a desktop", { width: 1088, height: 554 }],
    ["a phone", { width: 343, height: 600 }],
  ])("never cuts a level at the top on %s, and shows the next step", (_name, canvas) => {
    for (const level of levels) {
      const view = nextStepView([[box(0, level)]], canvas, "top-to-bottom", levels);
      expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
      const top = view.y + level * view.zoom;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top + H * view.zoom).toBeLessThanOrEqual(canvas.height);
      for (const start of levels) {
        const y = view.y + start * view.zoom;
        expect(y >= 0 || y + H * view.zoom <= 0).toBe(true);
      }
    }
  });
});

describe("the 15-Skill tree", () => {
  // Python Basics grown by e2e/large-tree.ts: 5 extra Skills, each needing one of the
  // Skills at positions 1 to 5.
  const base = pythonBasics.outline.skills;
  const skills = [
    ...base.map((s) => sk(s.id, ...s.prerequisites)),
    ...base.slice(1, 6).map((s, i) => sk(`extra-${i}`, s.id)),
  ];
  // 1440×900 with the sidebar open (232 px): the canvas measured in the browser.
  const canvas = { width: 1440 - 232, height: 804 };

  it("opens fully fitted at the readable floor in the canvas 1440×900 gives", () => {
    const layout = layoutSkillTree(skills);
    const boxes = [...layout.nodes, layout.boss].map((n) => ({
      x: n.x - W / 2,
      y: n.y,
      width: W,
      height: n.height,
    }));
    expect(skills).toHaveLength(15);
    expect(wholeTreeView(boxes, canvas).zoom).toBeGreaterThanOrEqual(12 / 14);
  });

  it("draws no line outside the tree's box, and none to the Boss Quest", () => {
    const layout = layoutSkillTree(skills);
    const left = Math.min(...layout.nodes.map((n) => n.x)) - W / 2;
    const right = Math.max(...layout.nodes.map((n) => n.x)) + W / 2;
    const top = Math.min(...layout.nodes.map((n) => n.y));
    const bottom = Math.max(...layout.nodes.map((n) => n.y + n.height));
    for (const e of layout.prerequisiteEdges) {
      expect(e.to).not.toBe(BOSS_ID);
      for (const curve of routeCurves(e, "top-to-bottom")) {
        for (const p of curve) {
          expect(p.x).toBeGreaterThanOrEqual(left);
          expect(p.x).toBeLessThanOrEqual(right);
          expect(p.y).toBeGreaterThanOrEqual(top);
          expect(p.y).toBeLessThanOrEqual(bottom);
        }
      }
    }
  });
});

describe("wholeTreeView with a cover in the lower half", () => {
  const canvas = { width: 500, height: 600 };
  const tree = Array.from({ length: 8 }, (_, i) => ({ x: 0, y: i * STEP, width: W, height: H }));
  const cover = { x: 10, y: 540, width: 300, height: 44 };
  const edges = (b: (typeof tree)[number], v: { y: number; zoom: number }) => ({
    top: v.y + b.y * v.zoom,
    bottom: v.y + (b.y + b.height) * v.zoom,
  });

  it("fits the boxes clear of a bottom-left cover", () => {
    const view = wholeTreeView(tree, canvas, [cover]);
    for (const b of tree) expect(edges(b, view).bottom).toBeLessThanOrEqual(cover.y);
  });

  it("ignores a cover in the lower half for the top inset", () => {
    const view = wholeTreeView(tree, canvas, [cover]);
    expect(edges(tree[0], view).top).toBeCloseTo(18, 5);
  });
});

describe("clampToTree", () => {
  const canvas = { width: 1000, height: 600 };
  const tree = Array.from({ length: 12 }, (_, i) => ({ x: 0, y: i * STEP, width: W, height: H }));

  it("leaves no empty band beyond a tree taller than the canvas, and centres across", () => {
    const view = clampToTree({ x: 0, y: 320, zoom: 1 }, tree, canvas);
    expect(view.y).toBeLessThanOrEqual(40);
    expect(canvas.height - (view.y + (11 * STEP + H))).toBeLessThanOrEqual(40);
    expect(view.x).toBeCloseTo((canvas.width - W) / 2, 5);
  });
});
