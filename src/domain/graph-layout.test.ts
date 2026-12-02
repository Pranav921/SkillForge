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
  countCrossings,
  layoutExtent,
  layoutSkillTree,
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
        expect(gap).toBeGreaterThanOrEqual(24);
        expect(gap).toBeLessThanOrEqual(35);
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

  it("places the Boss Quest after the last layer", () => {
    const layout = layoutSkillTree([sk("a"), sk("b", "a"), sk("c", "a")]);
    expect(layout.boss.layer).toBe(2);
    expect(layout.boss.y).toBeGreaterThan(Math.max(...layout.nodes.map((n) => n.y)));
    expect(layout.bossEdges.map((e) => e.from).sort()).toEqual(["b", "c"]);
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
  it.each(DIRECTIONS)("removes Guitar Basics' one avoidable crossing, %s", (direction) => {
    const layout = layoutSkillTree(guitarBasics.outline.skills, direction);
    expect(crossingsOf(layout, direction)).toBe(1);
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
      "board-and-setup 0,0; piece-movement 0,98; check-checkmate -450,215; algebraic-notation -150,215; piece-values 150,215; special-moves 450,215; basic-tactics -314,380; basic-checkmates -14,380; opening-principles 286,380; king-pawn-endgames 0,497; boss-quest 0,598",
      "board-and-setup 140,-37; piece-movement 480,-37; check-checkmate 820,-166; algebraic-notation 820,-80; piece-values 820,6; special-moves 820,92; basic-tactics 1204,-142; basic-checkmates 1204,-50; opening-principles 1204,42; king-pawn-endgames 1544,-37; boss-quest 1884,-40",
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
  for (const e of [...layout.prerequisiteEdges, ...layout.bossEdges]) {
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
      const lines = [...layout.prerequisiteEdges, ...layout.bossEdges];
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
      const lines = [...layout.prerequisiteEdges, ...layout.bossEdges].map((e) => ({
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
        if (i > 0) expect(t - tracks[i - 1]).toBeCloseTo(8);
      });
      // Room before the arrowhead for a straight end.
      expect(tracks[0]).toBeGreaterThanOrEqual(H + 7);
      expect(tracks.at(-1)!).toBeLessThanOrEqual(bottom - 12);
      expect(bottom - H).toBe(Math.max(24, 19 + 8 * (turning.length - 1)));
      return bottom - H;
    });
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
  });

  it("come with taller nodes left to right where many lines need the room", () => {
    const layout = layoutSkillTree(wide, "left-to-right");
    expect(layout.boss.height).toBeGreaterThanOrEqual(16 + 12 * 8);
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
    expect(node("c").y).toBe(120 + 24);
    // Two lines turn in the last gap, so it is a little longer than the smallest.
    expect(layout.boss).toMatchObject({ y: 144 + 90 + 27, height: 100 });
    for (const e of layout.prerequisiteEdges) {
      expect(e.source.y).toBe(120);
      expect(e.target.y).toBe(144);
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
        for (const e of [...layout.prerequisiteEdges, ...layout.bossEdges]) {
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
  const card = (x: number, y: number) => ({ x, y, width: 280, height: 74 });
  const canvas = { width: 1088, height: 800 };
  const controls = { x: 578, y: 10, width: 500, height: 50 };
  const tree = Array.from({ length: 12 }, (_, i) => card(0, i * 98));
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
    const end = view.y + (11 * 98 + 74) * view.zoom;
    expect(end).toBeLessThanOrEqual(canvas.height);
    expect(canvas.height - end).toBeLessThanOrEqual(40);
  });

  it("moves a whole tree below the controls only when a node would be under them", () => {
    const beside = [card(0, 0), card(0, 600)];
    const narrow = { x: 900, y: 10, width: 180, height: 50 };
    expect(wholeTreeView(beside, canvas, [narrow])).toEqual(wholeTreeView(beside, canvas));
    const view = wholeTreeView(tree, canvas, [{ ...controls, x: 500 }]);
    expect(view.y).toBeGreaterThanOrEqual(controls.y + controls.height + 8);
    expect(view.y + (11 * 98 + 74) * view.zoom).toBeLessThanOrEqual(canvas.height - 16);
  });
});

describe("the opening view's first level", () => {
  const desktop = { width: 1088, height: 700 };
  const controls = { x: 578, y: 10, width: 500, height: 42 };
  const bottom = controls.y + controls.height;
  const card = (x: number, y: number) => ({ x, y, width: 280, height: 74 });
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
    expect(cards[0].top + (4 * 110 + 74) * (view.zoom + 0.01)).toBeGreaterThan(desktop.height);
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
    // Left of the control is the only room, and it is 12 px short at a readable zoom.
    const canvas = { width: 700, height: 120 };
    const control = { x: 258, y: 10, width: 432, height: 42 };
    const view = nextStepView([[card(0, 0)]], canvas, "top-to-bottom", [0], {
      covered: [withClearance(control, canvas)],
    });
    const gap = control.x - (view.x + 280 * view.zoom);
    expect(view.zoom).toBeGreaterThanOrEqual(NEXT_STEP_MIN_ZOOM);
    expect(view.x).toBeGreaterThanOrEqual(0);
    expect(view.y + 74 * view.zoom).toBeLessThanOrEqual(canvas.height);
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThan(12);
  });

  it("goes below readable names only when the next step can't be visible otherwise", () => {
    const view = nextStepView([[card(0, 0)]], { width: 700, height: 60 }, "top-to-bottom", [0]);
    expect(view.zoom).toBeLessThan(NEXT_STEP_MIN_ZOOM);
    expect(view.y + 74 * view.zoom).toBeLessThanOrEqual(60);
  });

  it("is not preferred on a phone, where the next step's own level starts the view", () => {
    const { cards } = open({ width: 375, height: 700 }, 110);
    expect(cards[0].bottom).toBeLessThanOrEqual(0);
    expect(cards[3].top).toBeCloseTo(12);
  });
});

describe("graph views", () => {
  const box = (x: number, y: number) => ({ x, y, width: 280, height: 74 });
  const levels = [0, 98, 196, 294, 392, 490, 588, 686];

  it("shows the whole tree centred with room around it", () => {
    const view = wholeTreeView([box(0, 0), box(0, 686)], { width: 1000, height: 500 });
    expect(view.y).toBeCloseTo(18);
    expect(760 * view.zoom).toBeCloseTo(500 - 36);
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
      expect(top + 74 * view.zoom).toBeLessThanOrEqual(canvas.height);
      for (const start of levels) {
        const y = view.y + start * view.zoom;
        expect(y >= 0 || y + 74 * view.zoom <= 0).toBe(true);
      }
    }
  });
});
