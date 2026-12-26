// Skill Tree graph layout. Pure: positions come only from this function, never
// from Skill Tree content (no framework, database or AI imports).

export interface LayoutSkill {
  id: string;
  prerequisites: string[];
}

export interface LayoutNode {
  id: string;
  /** Length of the longest Prerequisite path to this Skill (roots are 0). */
  layer: number;
  x: number;
  y: number;
  height: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Direction = "top-to-bottom" | "left-to-right";

export interface RoutedEdge extends LayoutEdge {
  /** The line's own start, on the far edge of the node it leaves. */
  source: Point;
  /** The line's own end, on the near edge of the node it enters. */
  target: Point;
  /**
   * The reserved place in each level the line crosses, as pairs of points (where it
   * enters the level and where it leaves it). Empty between neighbouring levels.
   */
  waypoints: Point[];
  /**
   * Where the line runs sideways in each gap it crosses, from the first: a `y` top to
   * bottom, an `x` left to right.
   */
  tracks: number[];
}

/** A node's `x` is its horizontal centre and `y` its top edge, in both arrangements. */
export interface GraphLayout {
  nodes: LayoutNode[];
  /** One edge per Prerequisite, from the Prerequisite to the dependent Skill. */
  prerequisiteEdges: RoutedEdge[];
  /**
   * The Boss Quest sits one layer after the last Skill layer, centred. It is the tree's
   * end: no line leads to it (it needs every Skill Completed, which its text says).
   */
  boss: { layer: number; x: number; y: number; height: number };
}

export const LAYOUT_NODE_WIDTH = 280;
/**
 * A node's height before it has been measured: room for a two-line title, a small gap
 * and the state line, centred. Left to right, a node with many lines is taller, so their
 * ends stay apart.
 */
export const LAYOUT_NODE_HEIGHT = 60;
export const BOSS_ID = "boss-quest";
/**
 * The smallest gap between levels. Left to right it is wider, so lines can fan out. Top
 * to bottom it is the space a shorter node gives back, so a level plus its gap stays
 * 98 px and lines have room to turn.
 */
const LEVEL_GAP = { "top-to-bottom": 38, "left-to-right": 60 } as const;
/** The least distance between two lines' ends on one node, and from an end to a corner. */
const LINE_END_SPACING = 12;
const LINE_END_INSET = 8;
/** The preferred distance between two lines' ends on one node. */
const END_STEP = { "top-to-bottom": 24, "left-to-right": 14 } as const;
/** Extra height, left to right, so the ends entering a node have room to move. */
const END_ROOM = 40;
/** The distance between the sideways runs of two lines in one gap. */
export const LINE_TRACK_SPACING = 8;
/** The room kept after a gap starts, and before it ends (more than an arrowhead). */
const LINE_STUB = { "top-to-bottom": 7, "left-to-right": 12 } as const;
const LINE_FINAL = { "top-to-bottom": 12, "left-to-right": 20 } as const;
/** How far apart one line's start and another's end stay across a gap. */
const LINE_CLEARANCE = 5;
/** How far a line's reserved place may move to keep that clearance. */
const PLACE_NUDGE = 8;
const CORNER_RADIUS = 4;
/** The space between neighbours in one level. */
const SIBLING_GAP = { "top-to-bottom": 20, "left-to-right": 12 } as const;
/** The room a line passing through a level reserves between its neighbours. */
const LINE_SLOT = 8;

/** How many other starting orders the ordering tries while crossings remain. */
const RESTARTS = 5;

/** A fixed, seeded generator (mulberry32), so the same tree always gets the same layout. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function prerequisitesWithin(skills: LayoutSkill[]): Map<string, string[]> {
  const ids = new Set(skills.map((s) => s.id));
  return new Map<string, string[]>(
    skills.map((s) => [
      s.id,
      [...new Set(s.prerequisites)].filter((p) => ids.has(p) && p !== s.id),
    ]),
  );
}

/** Longest Prerequisite path to each Skill. A cycle (rejected by validation) is cut instead of looping. */
function layersOf(skills: LayoutSkill[], prereqs: Map<string, string[]>): Map<string, number> {
  const layerOf = new Map<string, number>();
  const visiting = new Set<string>();
  const layerFor = (id: string): number => {
    const known = layerOf.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let layer = 0;
    for (const p of prereqs.get(id)!) layer = Math.max(layer, layerFor(p) + 1);
    visiting.delete(id);
    layerOf.set(id, layer);
    return layer;
  };
  for (const s of skills) layerFor(s.id);
  return layerOf;
}

/**
 * The Skills in Prerequisite order: every Skill comes after all of its
 * Prerequisites. Ordered by Prerequisite depth, then by position in the input.
 */
export function prerequisiteOrder<T extends LayoutSkill>(skills: T[]): T[] {
  const layerOf = layersOf(skills, prerequisitesWithin(skills));
  return skills
    .map((s, position) => ({ s, position }))
    .sort((a, b) => layerOf.get(a.s.id)! - layerOf.get(b.s.id)! || a.position - b.position)
    .map(({ s }) => s);
}

export function layoutSkillTree(
  skills: LayoutSkill[],
  direction: Direction = "top-to-bottom",
  /** Each node's measured content height, by id (the Boss Quest's is `BOSS_ID`). */
  measured?: ReadonlyMap<string, number>,
): GraphLayout {
  const down = direction === "top-to-bottom";
  const prereqs = prerequisitesWithin(skills);
  const layerOf = layersOf(skills, prereqs);

  const bossLayer = skills.reduce((m, s) => Math.max(m, layerOf.get(s.id)!), -1) + 1;
  const layers: string[][] = Array.from({ length: bossLayer + 1 }, () => []);
  for (const s of skills) layers[layerOf.get(s.id)!].push(s.id);
  layers[bossLayer].push(BOSS_ID);
  layerOf.set(BOSS_ID, bossLayer);
  const isNode = new Set([...skills.map((s) => s.id), BOSS_ID]);

  const edges: LayoutEdge[] = [];
  for (const s of skills)
    for (const p of prereqs.get(s.id)!) edges.push({ from: p, to: s.id });

  // A line spanning several levels gets a placeholder in each level it crosses. The
  // placeholders are ordered with the Skills, and the line runs through their places.
  const segments: LayoutEdge[] = [];
  const placeholders = new Map<LayoutEdge, string[]>();
  for (const e of edges) {
    const chain: string[] = [];
    for (let li = layerOf.get(e.from)! + 1; li < layerOf.get(e.to)!; li++) {
      const id = `line ${e.from} ${e.to} ${li}`;
      layerOf.set(id, li);
      layers[li].push(id);
      chain.push(id);
    }
    placeholders.set(e, chain);
    const path = [e.from, ...chain, e.to];
    for (let i = 1; i < path.length; i++) segments.push({ from: path[i - 1], to: path[i] });
  }
  const before = new Map<string, string[]>();
  const after = new Map<string, string[]>();
  for (const { from, to } of segments) {
    before.set(to, [...(before.get(to) ?? []), from]);
    after.set(from, [...(after.get(from) ?? []), to]);
  }

  /**
   * Each node's height. Top to bottom, every node in a level gets that level's tallest.
   * Left to right, each keeps its own, with enough for the lines on its busier side.
   */
  const heights = new Map<string, number>(
    [...isNode].map((id) => {
      const into = edges.filter((e) => e.to === id).length;
      const outOf = edges.filter((e) => e.from === id).length;
      const span = (lines: number) => 2 * LINE_END_INSET + LINE_END_SPACING * (lines - 1);
      const needed = Math.max(span(outOf), into > 1 ? span(into) + END_ROOM : 0);
      const own = measured?.get(id) ?? LAYOUT_NODE_HEIGHT;
      return [id, down ? own : Math.max(own, needed)];
    }),
  );
  if (down) {
    for (const layer of layers) {
      const ids = layer.filter((id) => isNode.has(id));
      const tallest = Math.max(...ids.map((id) => heights.get(id)!));
      for (const id of ids) heights.set(id, tallest);
    }
  }

  /** Each item's centre across its level, with every level centred on 0. */
  const across = (): Map<string, number> => {
    const out = new Map<string, number>();
    const gap = SIBLING_GAP[direction];
    for (const layer of layers) {
      const sizes = layer.map((id) => {
        if (!isNode.has(id)) return LINE_SLOT;
        return down ? LAYOUT_NODE_WIDTH : heights.get(id)!;
      });
      let start = -(sizes.reduce((a, b) => a + b, 0) + gap * (layer.length - 1)) / 2;
      layer.forEach((id, i) => {
        out.set(id, start + sizes[i] / 2);
        start += sizes[i] + gap;
      });
    }
    return out;
  };

  /**
   * Fewer crossings first, then fewer reserved places outside the Skills of their level
   * (a line there runs outside the tree), then shorter sideways runs.
   */
  const outside = () =>
    layers.reduce((sum, layer) => {
      const first = layer.findIndex((id) => isNode.has(id));
      const last = layer.length - 1 - [...layer].reverse().findIndex((id) => isNode.has(id));
      return sum + layer.filter((id, i) => !isNode.has(id) && (i < first || i > last)).length;
    }, 0);
  const score = () => {
    const x = across();
    return {
      order: layers.map((l) => [...l]),
      crossings: countCrossings(layerOf, segments, x),
      outside: outside(),
      sideways: segments.reduce((sum, s) => sum + Math.abs(x.get(s.from)! - x.get(s.to)!), 0),
    };
  };
  const better = (a: ReturnType<typeof score>, b: ReturnType<typeof score>) =>
    a.crossings - b.crossings || a.outside - b.outside || a.sideways - b.sideways;
  /** What the swaps and moves reduce: crossings outrank any number of places outside. */
  const cost = () => countCrossings(layerOf, segments, across()) * 1000 + outside();
  const swap = (layer: string[], i: number) => {
    [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
  };
  /**
   * Orders every level from a starting order: barycentre sweeps down and up (the current
   * order wins ties), then, for as long as one strictly reduces the crossings, neighbours
   * swap and an item moves to another place in its level.
   */
  const optimise = (start: string[][]) => {
    start.forEach((layer, li) => (layers[li] = [...layer]));
    let best = score();
    for (let pass = 0; pass < 8; pass++) {
      const forward = pass % 2 === 0;
      const order = forward ? layers.keys() : [...layers.keys()].reverse();
      for (const li of order) {
        const x = across();
        const index = new Map(layers[li].map((id, i) => [id, i]));
        const key = (id: string) => {
          const neighbours = (forward ? before : after).get(id) ?? [];
          if (neighbours.length === 0) return x.get(id)!;
          return neighbours.reduce((sum, n) => sum + x.get(n)!, 0) / neighbours.length;
        };
        layers[li] = [...layers[li]].sort(
          (a, b) => key(a) - key(b) || index.get(a)! - index.get(b)!,
        );
      }
      const next = score();
      if (better(next, best) < 0) best = next;
    }
    best.order.forEach((layer, li) => (layers[li] = layer));

    let lowest = cost();
    for (let improved = true; improved; ) {
      improved = false;
      for (const layer of layers) {
        for (let i = 0; i + 1 < layer.length; i++) {
          swap(layer, i);
          const now = cost();
          if (now < lowest) {
            lowest = now;
            improved = true;
          } else swap(layer, i);
        }
        for (let from = 0; from < layer.length; from++) {
          for (let to = 0; to < layer.length; to++) {
            if (to === from) continue;
            const saved = [...layer];
            const [item] = layer.splice(from, 1);
            layer.splice(to, 0, item);
            const now = cost();
            if (now < lowest) {
              lowest = now;
              improved = true;
            } else layer.splice(0, layer.length, ...saved);
          }
        }
      }
    }
    return score();
  };

  // From the input order first; while crossings remain, from a few other starting orders
  // (each level reversed, then shuffled by a fixed generator), keeping the first best.
  const inputOrder = layers.map((l) => [...l]);
  let result = optimise(inputOrder);
  const random = seededRandom(1);
  const restarts = [
    inputOrder.map((l) => [...l].reverse()),
    ...Array.from({ length: RESTARTS - 1 }, () => inputOrder.map((l) => shuffled(l, random))),
  ];
  for (const start of restarts) {
    if (result.crossings === 0 && result.outside === 0) break;
    const next = optimise(start);
    if (better(next, result) < 0) result = next;
  }
  result.order.forEach((layer, li) => (layers[li] = layer));

  const x = across();
  const lines: Line[] = edges.map((edge) => ({
    edge,
    first: layerOf.get(edge.from)!,
    items: [edge.from, ...placeholders.get(edge)!, edge.to],
    starts: [],
    ends: [],
    tracks: [],
  }));
  const edgeLength = (id: string) => {
    if (!isNode.has(id)) return undefined;
    return down ? LAYOUT_NODE_WIDTH : heights.get(id)!;
  };
  placeLineEnds(lines, layers, x, edgeLength, direction);

  // Each gap is long enough for a separate track for every line that turns in it.
  /** How far each level extends along the tree. */
  const levelSize = layers.map((layer) =>
    down ? heights.get(layer.find((id) => isNode.has(id))!)! : LAYOUT_NODE_WIDTH,
  );
  const levelStart = [0];
  for (let gap = 0; gap < bossLayer; gap++) {
    const crossing = orderTracks(
      lines.flatMap((line) => {
        const i = gap - line.first;
        if (i < 0 || i >= line.items.length - 1) return [];
        return [{ line, i, start: line.starts[i], end: line.ends[i] }];
      }),
    );
    const turning = crossing.filter((c) => Math.abs(c.start - c.end) > 0.01);
    const runs = Math.max(0, turning.length - 1) * LINE_TRACK_SPACING;
    const size = Math.max(LEVEL_GAP[direction], LINE_STUB[direction] + runs + LINE_FINAL[direction]);
    const from = levelStart[gap] + levelSize[gap];
    const middle = from + (size + LINE_STUB[direction] - LINE_FINAL[direction]) / 2;
    for (const c of crossing) c.line.tracks[c.i] = middle;
    turning.forEach((c, n) => {
      c.line.tracks[c.i] = middle - runs / 2 + n * LINE_TRACK_SPACING;
    });
    levelStart.push(from + size);
  }

  const point = (acrossAt: number, along: number): Point =>
    down ? { x: acrossAt, y: along } : { x: along, y: acrossAt };
  const place = (id: string) => {
    const start = levelStart[layerOf.get(id)!];
    const height = heights.get(id)!;
    return down
      ? { x: x.get(id)!, y: start, height }
      : { x: start + LAYOUT_NODE_WIDTH / 2, y: x.get(id)! - height / 2, height };
  };
  const routed = new Map<LayoutEdge, RoutedEdge>(
    lines.map((line) => {
      const last = line.items.length - 2;
      return [
        line.edge,
        {
          ...line.edge,
          source: point(line.starts[0], levelStart[line.first] + levelSize[line.first]),
          target: point(line.ends[last], levelStart[line.first + last + 1]),
          waypoints: line.starts.slice(1).flatMap((at, i) => {
            const start = levelStart[line.first + i + 1];
            return [point(at, start), point(at, start + levelSize[line.first + i + 1])];
          }),
          tracks: line.tracks,
        },
      ];
    }),
  );

  return {
    nodes: layers.flatMap((layer, li) =>
      layer
        .filter((id) => isNode.has(id) && id !== BOSS_ID)
        .map((id) => ({ id, layer: li, ...place(id) })),
    ),
    prerequisiteEdges: edges.map((e) => routed.get(e)!),
    boss: { layer: bossLayer, ...place(BOSS_ID) },
  };
}

/** A line while it is being routed. Positions are across the levels. */
interface Line {
  edge: LayoutEdge;
  /** The layer the line leaves. */
  first: number;
  /** The node it leaves, its reserved places and the node it enters. */
  items: string[];
  /** Where it starts and ends in each gap it crosses, and its track there. */
  starts: number[];
  ends: number[];
  tracks: number[];
}

/**
 * Gives every line its own start on the node it leaves and its own end on the node it
 * enters, in the order that avoids crossings next to the node. An end (or a reserved
 * place) moves aside when it would continue an unrelated line's start, so that the
 * two never run along each other. `edgeLength` is undefined for a reserved place.
 */
function placeLineEnds(
  lines: Line[],
  layers: string[][],
  x: Map<string, number>,
  edgeLength: (id: string) => number | undefined,
  direction: Direction,
) {
  const step = (length: number, count: number) =>
    count < 2 ? 0 : Math.min(END_STEP[direction], (length - 2 * LINE_END_INSET) / (count - 1));

  for (const id of layers.flat()) {
    const length = edgeLength(id);
    if (length === undefined) continue;
    const leaving = lines
      .filter((l) => l.items[0] === id)
      .sort(
        (a, b) =>
          x.get(a.items[1])! - x.get(b.items[1])! || x.get(a.edge.to)! - x.get(b.edge.to)!,
      );
    const apart = step(length, leaving.length);
    const centre = x.get(id)!;
    const reach = length / 2 - LINE_END_INSET;
    // A line to a node it overlaps leaves where it can come straight down onto it; the
    // others are spread evenly across the node's edge.
    const wanted = leaving.map((line, i) => {
      const even = centre + (i - (leaving.length - 1) / 2) * apart;
      const next = line.items[1];
      const nextLength = edgeLength(next);
      if (nextLength === undefined) return even;
      const nextReach = nextLength / 2 - LINE_END_INSET;
      const low = Math.max(centre - reach, x.get(next)! - nextReach);
      const high = Math.min(centre + reach, x.get(next)! + nextReach);
      return low <= high ? Math.min(Math.max(even, low), high) : even;
    });
    const starts =
      leaving.length < 2 ? wanted : spaced(wanted, LINE_END_SPACING, centre - reach, centre + reach);
    leaving.forEach((line, i) => {
      line.starts[0] = starts[i];
    });
  }

  for (let level = 1; level < layers.length; level++) {
    const entering = lines.flatMap((line) => {
      const i = level - line.first - 1;
      return i >= 0 && i < line.items.length - 1 ? [{ line, i }] : [];
    });
    const taken: number[] = [];
    for (const id of layers[level]) {
      const group = entering
        .filter(({ line, i }) => line.items[i + 1] === id)
        .sort((a, b) => a.line.starts[a.i] - b.line.starts[b.i]);
      if (group.length === 0) continue;
      const length = edgeLength(id);
      const centre = x.get(id)!;
      const reach = length === undefined ? PLACE_NUDGE : length / 2 - LINE_END_INSET;
      const apart = step(length ?? 0, group.length);
      const even = group.map((_, i) => centre + (i - (group.length - 1) / 2) * apart);
      // A line whose start lies over this node's edge comes straight down onto it (no
      // sideways run, so no track); the others are spread evenly.
      const ideal =
        length === undefined
          ? even
          : spaced(
              group.map(({ line, i }, n) => {
                const start = line.starts[i];
                return start >= centre - reach && start <= centre + reach ? start : even[n];
              }),
              LINE_END_SPACING,
              centre - reach,
              centre + reach,
            );
      const blocked = (at: number, { edge }: Line) =>
        taken.some((t) => Math.abs(t - at) < LINE_CLEARANCE) ||
        entering.some(
          (other) =>
            other.line.edge.from !== edge.from &&
            other.line.edge.to !== edge.to &&
            Math.abs(other.line.starts[other.i] - at) < LINE_CLEARANCE,
        );
      // The smallest shift of the whole group that leaves every end clear.
      let ends = ideal;
      for (let n = 0; n <= 4 * reach; n++) {
        const shift = n % 2 === 0 ? n / 2 : -(n + 1) / 2;
        let previous = -Infinity;
        const tried = group.map(({ line }, i) => {
          let at = Math.max(ideal[i] + shift, centre - reach, previous + LINE_END_SPACING);
          while (at <= centre + reach && blocked(at, line)) at++;
          previous = at;
          return at;
        });
        if (tried.every((at) => at <= centre + reach)) {
          ends = tried;
          break;
        }
      }
      group.forEach(({ line, i }, n) => {
        line.ends[i] = ends[n];
        // A reserved place is also where the line starts in the next gap.
        if (length === undefined) line.starts[i + 1] = ends[n];
      });
      taken.push(...ends);
    }
  }
}

/**
 * The whole-pixel positions nearest to `want` (least squares) that keep their order, are at
 * least `gap` apart and stay inside `low` to `high`.
 */
function spaced(want: number[], gap: number, low: number, high: number): number[] {
  // Without the spacing the positions would have to rise; pool the ones that do not.
  const blocks: { sum: number; count: number }[] = [];
  want.forEach((w, i) => {
    blocks.push({ sum: w - i * gap, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.count <= b.sum / b.count) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, count: a.count + b.count });
    }
  });
  const last = Math.max(low, high - (want.length - 1) * gap);
  return blocks
    .flatMap((b) => Array.from({ length: b.count }, () => Math.round(b.sum / b.count)))
    .map((q, i) => Math.min(Math.max(q, low), last) + i * gap);
}

/** The order of the sideways runs in one gap, nearest its start first, with few crossings. */
function orderTracks<T extends { start: number; end: number }>(runs: T[]): T[] {
  const inside = (at: number, r: T) =>
    at > Math.min(r.start, r.end) && at < Math.max(r.start, r.end);
  /** Crossings between two lines when `a` turns before `b`. */
  const crossings = (a: T, b: T) => Number(inside(b.start, a)) + Number(inside(a.end, b));
  const left = [...runs];
  const out: T[] = [];
  while (left.length > 0) {
    const costs = left.map((a) =>
      left.reduce((sum, b) => (a === b ? sum : sum + crossings(a, b) - crossings(b, a)), 0),
    );
    out.push(...left.splice(costs.indexOf(Math.min(...costs)), 1));
  }
  return out;
}

/** One cubic Bézier curve: start, two control points, end. */
export type Curve = [Point, Point, Point, Point];

/**
 * A line's curves from its source to its target: in each gap between levels, straight
 * to its track, sideways along it and straight on, with rounded corners; and a
 * straight run through each reserved place. A line only runs sideways inside a gap, so
 * it cannot pass behind a node.
 */
export function routeCurves(
  { source, waypoints, target, tracks }: Omit<RoutedEdge, "from" | "to">,
  direction: Direction,
): Curve[] {
  const down = direction === "top-to-bottom";
  const point = (across: number, along: number): Point =>
    down ? { x: across, y: along } : { x: along, y: across };
  const toward = (a: Point, b: Point, t: number): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const straight = (a: Point, b: Point): Curve => [a, toward(a, b, 1 / 3), toward(a, b, 2 / 3), b];
  const corner = (a: Point, bend: Point, b: Point): Curve => [
    a,
    toward(a, bend, 2 / 3),
    toward(b, bend, 2 / 3),
    b,
  ];
  const points = [source, ...waypoints, target];
  return points.slice(1).flatMap((end, i): Curve[] => {
    const start = points[i];
    const [from, to] = down ? [start.x, end.x] : [start.y, end.y];
    // Odd steps run through a reserved place.
    if (i % 2 === 1 || Math.abs(to - from) <= 0.01) return [straight(start, end)];
    const track = tracks[i / 2];
    const [near, far] = down ? [start.y, end.y] : [start.x, end.x];
    const r = Math.min(CORNER_RADIUS, Math.abs(to - from) / 2, track - near, far - track);
    const side = Math.sign(to - from) * r;
    const a = point(from, track - r);
    const b = point(from + side, track);
    const c = point(to - side, track);
    const d = point(to, track + r);
    return [
      straight(start, a),
      corner(a, point(from, track), b),
      straight(b, c),
      corner(c, point(to, track), d),
      straight(d, end),
    ];
  });
}

/**
 * The SVG path of a routed line: the one shape the map and the Conquered miniature both
 * draw, from the same layout's route.
 */
export function routedPath(
  route: Omit<RoutedEdge, "from" | "to">,
  direction: Direction,
): string {
  return [
    `M ${route.source.x},${route.source.y}`,
    ...routeCurves(route, direction).map(
      ([, a, b, end]) => `C ${a.x},${a.y} ${b.x},${b.y} ${end.x},${end.y}`,
    ),
  ].join(" ");
}

/** The size of the box around every node of a layout. */
export function layoutExtent(layout: GraphLayout): Size {
  const all = [...layout.nodes, layout.boss];
  const xs = all.map((n) => n.x);
  return {
    width: Math.max(...xs) - Math.min(...xs) + LAYOUT_NODE_WIDTH,
    height: Math.max(...all.map((n) => n.y + n.height)) - Math.min(...all.map((n) => n.y)),
  };
}

/** A window or canvas at most this wide (a phone) gets the compact behaviour. */
export const PHONE_WIDTH = 640;

/**
 * The arrangement that fits the whole tree at the larger zoom in a canvas the size
 * of the window. A tie, or a phone, gives top to bottom.
 */
export function chooseDirection(extents: Record<Direction, Size>, window: Size): Direction {
  if (window.width <= PHONE_WIDTH) return "top-to-bottom";
  const zoom = (e: Size) => Math.min(window.width / e.width, window.height / e.height);
  return zoom(extents["left-to-right"]) > zoom(extents["top-to-bottom"])
    ? "left-to-right"
    : "top-to-bottom";
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A canvas position of (x, y) plus the layout position times `zoom`. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** Skill names are 16 px at zoom 1, so this keeps them at least 14 px. */
export const NEXT_STEP_MIN_ZOOM = 0.88;
export const NEXT_STEP_MAX_ZOOM = 1.3;
/** Space kept between the next step and the canvas edges. Smaller than a level gap. */
const NEXT_STEP_MARGIN = 12;
/** Space kept around the whole tree. */
const WHOLE_TREE_MARGIN = 18;
/** A fitted zoom from this up snaps to 1 (whole pixels), if the tree keeps `SNAP_MARGIN`. */
const SNAP_ZOOM = 0.95;
const SNAP_MARGIN = 8;
/** Extra space between the controls and a whole tree moved below them. */
const COVERED_GAP = 8;
/** The most empty canvas before the first level, or after the last. */
const MAX_EMPTY = 40;

function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

function intersects(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  );
}

/** The space cards keep from a control floating over the canvas. */
const CONTROL_CLEARANCE = { desktop: 12, phone: 8 };

/** A box with `by` added on every side (taken off when negative). */
function grow({ x, y, width, height }: Box, by: number): Box {
  return { x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by };
}

/** A control's box, grown by the space cards keep from it. */
export function withClearance(box: Box, canvas: Size): Box {
  return grow(box, CONTROL_CLEARANCE[canvas.width <= PHONE_WIDTH ? "phone" : "desktop"]);
}

/** Where a layout box is on the canvas in a view. */
function onCanvas(b: Box, { x, y, zoom }: View): Box {
  return { x: x + b.x * zoom, y: y + b.y * zoom, width: b.width * zoom, height: b.height * zoom };
}

/** The canvas height taken from the top by the boxes covering it. */
function coveredHeight(covered: Box[]): number {
  return Math.max(0, ...covered.map((c) => c.y + c.height));
}

/**
 * Every box, centred, as large as fits (never above zoom 1). `covered` are the parts of
 * the canvas hidden by controls, in canvas pixels. The tree moves below them only when
 * a box would otherwise be under one.
 */
export function wholeTreeView(boxes: Box[], canvas: Size, covered: Box[] = []): View {
  const all = around(boxes);
  // Controls in the lower half (the map controls) take space from the bottom, not the top.
  const upper = covered.filter((c) => c.y < canvas.height / 2);
  const lower = covered.filter((c) => c.y >= canvas.height / 2);
  const bottomInset = Math.max(
    WHOLE_TREE_MARGIN,
    ...lower.map((c) => canvas.height - c.y + COVERED_GAP),
  );
  const below = (top: number, inset = WHOLE_TREE_MARGIN): View => {
    const height = canvas.height - top - inset;
    const zoom = Math.min(
      1,
      (canvas.width - 2 * WHOLE_TREE_MARGIN) / all.width,
      height / all.height,
    );
    // A zoom just under 1 puts lines between pixels, which blurs them below 3:1. Snap to 1
    // when the tree still fits there with at least `SNAP_MARGIN` left on each free side.
    if (zoom >= SNAP_ZOOM && zoom < 1) {
      const give = WHOLE_TREE_MARGIN - SNAP_MARGIN;
      const top1 = top === WHOLE_TREE_MARGIN ? give : 0;
      const bottom1 = inset === WHOLE_TREE_MARGIN ? give : 0;
      const room = height + top1 + bottom1;
      if (all.width <= canvas.width - 2 * SNAP_MARGIN && all.height <= room) {
        return {
          x: Math.round((canvas.width - all.width) / 2 - all.x),
          y: Math.round(top - top1 + (room - all.height) / 2 - all.y),
          zoom: 1,
        };
      }
    }
    return {
      x: (canvas.width - all.width * zoom) / 2 - all.x * zoom,
      y: top + (height - all.height * zoom) / 2 - all.y * zoom,
      zoom,
    };
  };
  const open = below(WHOLE_TREE_MARGIN);
  const hidden = boxes.some((b) => covered.some((c) => intersects(onCanvas(b, open), c)));
  if (!hidden) return open;
  const top = Math.max(WHOLE_TREE_MARGIN, coveredHeight(upper) + COVERED_GAP);
  const moved = below(top, bottomInset);
  const stillHidden = boxes.some((b) => covered.some((c) => intersects(onCanvas(b, moved), c)));
  return stillHidden ? below(top) : moved;
}

/** The most empty canvas a clamped view leaves beyond the tree's edge (under 48 px). */
const CLAMP_EMPTY = 40;

/**
 * A view kept inside the tree's bounds: in each dimension where the tree is larger than
 * the canvas, no empty band wider than `CLAMP_EMPTY` shows beyond its edges; where it is
 * smaller, it is centred.
 */
export function clampToTree(view: View, tree: Box[], canvas: Size): View {
  const all = around(tree);
  const axis = (at: number, start: number, size: number, room: number) => {
    const length = size * view.zoom;
    if (length <= room) return (room - length) / 2 - start * view.zoom;
    const first = at + start * view.zoom;
    const clamped = Math.min(CLAMP_EMPTY, Math.max(room - CLAMP_EMPTY - length, first));
    return at + clamped - first;
  };
  return {
    zoom: view.zoom,
    x: axis(view.x, all.x, all.width, canvas.width),
    y: axis(view.y, all.y, all.height, canvas.height),
  };
}

/**
 * The opening view when there is no next step: the whole tree, or on a phone, where
 * that isn't readable, the tree from its first level.
 */
export function noNextStepView(
  tree: Box[],
  canvas: Size,
  direction: Direction,
  levelStarts: number[],
  covered: Box[] = [],
): View {
  const whole = wholeTreeView(tree, canvas, covered);
  if (canvas.width > PHONE_WIDTH || whole.zoom >= NEXT_STEP_MIN_ZOOM) return whole;
  const start = (b: Box) => (direction === "top-to-bottom" ? b.y : b.x);
  const first = Math.min(...tree.map(start));
  const firstLevel = tree.filter((b) => start(b) === first);
  return nextStepView([firstLevel], canvas, direction, levelStarts, { covered, tree });
}

/** Space kept between a revealed card and the canvas edges. */
const REVEAL_MARGIN = 8;

/**
 * The view that shows a selected card and the cards `related` to it, or null when the
 * current view can stay. It zooms out only as far as names stay readable. When the cards
 * can't all be shown, the selected card is. `controls` are the boxes floating over the
 * canvas, without clearance.
 */
export function revealView(
  selected: Box,
  related: Box[],
  canvas: Size,
  current: View,
  controls: Box[] = [],
): View | null {
  const margin = REVEAL_MARGIN;
  const covered = controls.map((c) => withClearance(c, canvas));
  // With the controls' clearance, so a focus ring (5 px around the box) is never under one.
  const shown = (boxes: Box[]) =>
    boxes.every((b) => {
      const r = onCanvas(b, current);
      return (
        r.x >= margin &&
        r.y >= margin &&
        r.x + r.width <= canvas.width - margin &&
        r.y + r.height <= canvas.height - margin &&
        !covered.some((c) => intersects(r, c))
      );
    });

  /** The position at a zoom nearest to centred that shows every box clear of the controls. */
  const placed = (boxes: Box[], zoom: number): View | undefined => {
    const group = around(boxes);
    const positions = (axis: "x" | "y") => {
      const size = axis === "x" ? "width" : "height";
      const min = margin - group[axis] * zoom;
      const max = canvas[size] - margin - (group[axis] + group[size]) * zoom;
      const centred = canvas[size] / 2 - (group[axis] + group[size] / 2) * zoom;
      // Centred, at either edge, or with a box just before or after a control.
      const beside = covered.flatMap((c) =>
        boxes.flatMap((b) => [
          c[axis] - 1 - (b[axis] + b[size]) * zoom,
          c[axis] + c[size] + 1 - b[axis] * zoom,
        ]),
      );
      return [Math.min(Math.max(centred, min), max), min, max, ...beside]
        .filter((at) => min <= max && at >= min && at <= max)
        .map((at) => ({ at, off: Math.abs(at - centred) }));
    };
    return positions("x")
      .flatMap((x) => positions("y").map((y) => ({ x: x.at, y: y.at, off: x.off + y.off })))
      .sort((a, b) => a.off - b.off)
      .map(({ x, y }) => ({ x, y, zoom }))
      .find((view) =>
        boxes.every((b) => !covered.some((c) => intersects(onCanvas(b, view), c))),
      );
  };

  const all = [selected, ...related];
  if (shown(all)) return null;
  if (related.length > 0) {
    const floor = Math.min(current.zoom, NEXT_STEP_MIN_ZOOM);
    for (let zoom = current.zoom; ; zoom = Math.max(floor, zoom - 0.01)) {
      const view = placed(all, zoom);
      if (view) return view;
      if (zoom <= floor) break;
    }
    if (shown([selected])) return null;
  }
  const { zoom } = current;
  return (
    placed([selected], zoom) ?? {
      x: canvas.width / 2 - (selected.x + selected.width / 2) * zoom,
      y: canvas.height / 2 - (selected.y + selected.height / 2) * zoom,
      zoom,
    }
  );
}

/**
 * A readable view of the next step. `candidates` are sets of nodes to show, best first,
 * and the last is the next step itself; the first set that fits below the `covered`
 * parts of the canvas at a readable zoom is the focus. The view starts at a level
 * (`levelStarts` are where the levels begin along the arrangement's direction), clear of
 * the covered parts, with no large empty band before the first level or after the last
 * node of the `tree`. On a desktop it takes the largest zoom that cuts no node at a
 * side; on a phone the next step is centred across.
 *
 * On a desktop, a view that also shows the tree's whole first level, just below the
 * covered parts, comes first, at the largest readable zoom that meets every requirement.
 * Without one, the view meets as many of these as it can, highest first:
 * 1. The next step's nodes are fully visible.
 * 2. No node is within the smaller (phone) clearance of a control.
 * 3. Names are readable (zoom at least `NEXT_STEP_MIN_ZOOM`).
 * 4. Every node keeps the whole clearance, that is, stays out of the `covered` parts.
 * 5. No node is cut at the top edge. A later level may start at the canvas top beside
 *    the controls, with the levels above out of view.
 * The `covered` boxes include their clearance (`withClearance`).
 */
export function nextStepView(
  candidates: Box[][],
  canvas: Size,
  direction: Direction,
  levelStarts: number[],
  { covered = [], tree = candidates.flat() }: { covered?: Box[]; tree?: Box[] } = {},
): View {
  const down = direction === "top-to-bottom";
  const phone = canvas.width <= PHONE_WIDTH;
  const margin = NEXT_STEP_MARGIN;
  const top = coveredHeight(covered);
  const room = { width: canvas.width - 2 * margin, height: canvas.height - top - 2 * margin };
  const fits = (boxes: Box[]) => {
    const b = around(boxes);
    return b.width * NEXT_STEP_MIN_ZOOM <= room.width && b.height * NEXT_STEP_MIN_ZOOM <= room.height;
  };
  const next = candidates[candidates.length - 1];
  const chosen = candidates.find(fits) ?? next;
  const focus = around(chosen);
  const maxZoom = Math.max(
    NEXT_STEP_MIN_ZOOM,
    Math.min(NEXT_STEP_MAX_ZOOM, room.width / focus.width, room.height / focus.height),
  );
  const zooms: number[] = [];
  for (let z = maxZoom; z > NEXT_STEP_MIN_ZOOM; z -= 0.01) zooms.push(z);
  zooms.push(NEXT_STEP_MIN_ZOOM);

  /** A box's extent along the tree, and across it. */
  const along = (b: Box) => (down ? [b.y, b.y + b.height] : [b.x, b.x + b.width]);
  const across = (b: Box) => (down ? [b.x, b.x + b.width] : [b.y, b.y + b.height]);
  const length = down ? canvas.height : canvas.width;
  /** Where the uncovered canvas begins, along the tree and across it. */
  const nearFree = down ? top : 0;
  const acrossFrom = down ? 0 : top;
  const acrossTo = down ? canvas.width : canvas.height;
  const treeStart = Math.min(...tree.map((b) => along(b)[0]));
  const treeEnd = Math.max(...tree.map((b) => along(b)[1]));
  const levels = [...new Set(levelStarts)]
    .sort((a, b) => a - b)
    .map((start, index) => ({ start, index }))
    .filter((l) => l.start <= along(focus)[0]);
  const [low, high] = across(phone ? around(next) : focus);

  /** True when any of a box on the canvas is past an edge. */
  const outside = (r: Box) =>
    r.x < 0 || r.y < 0 || r.x + r.width > canvas.width || r.y + r.height > canvas.height;
  /** The covered parts with only the smaller clearance, which a desktop may fall back to. */
  const tight = phone
    ? []
    : covered.map((c) => grow(c, CONTROL_CLEARANCE.phone - CONTROL_CLEARANCE.desktop));
  // On a desktop each weight outranks all the lower ones added up over a tree.
  const weight = phone
    ? { next: 1_000_000, chosen: 100_000, covered: 10_000 }
    : { next: 1e14, chosen: 1e4, covered: 1e8 };
  const TIGHT = 1e12;
  const UNREADABLE = 1e10;
  const TOP_CUT = 1e6;

  /** How far a view is from the requirements, worst first: 0 meets them all. */
  const penalty = (view: View) => {
    const window = { x: 0, y: 0, ...canvas };
    let total = view.zoom < NEXT_STEP_MIN_ZOOM ? UNREADABLE : 0;
    for (const b of [...chosen, ...next]) {
      if (outside(onCanvas(b, view))) total += next.includes(b) ? weight.next : weight.chosen;
    }
    for (const b of tree) {
      const r = onCanvas(b, view);
      if (!intersects(r, window)) continue;
      if (tight.some((c) => intersects(r, c))) total += TIGHT;
      if (covered.some((c) => intersects(r, c))) total += weight.covered;
      const [near] = along(r);
      const [from, to] = across(r);
      if (!phone && r.y < 0) total += TOP_CUT;
      // Left to right on a desktop, `near` is the left edge and the top counts above.
      if (near < 0 && (phone || !down)) total += 100;
      if (from < 0 || to > acrossTo) total += 10;
    }
    const offset = down ? view.y : view.x;
    const first = offset + treeStart * view.zoom;
    const last = offset + treeEnd * view.zoom;
    const long = (treeEnd - treeStart) * view.zoom > length - nearFree - 2 * margin;
    if (first >= 0 && first - nearFree > MAX_EMPTY) total += 1_000;
    if (long && length - last > MAX_EMPTY) total += 1_000;
    return total;
  };

  /** The positions across the tree to try at a zoom, the focus centred first. */
  const sides = (zoom: number) => {
    const centred = (acrossFrom + acrossTo) / 2 - ((low + high) / 2) * zoom;
    // Off centre only on a desktop: where a node's edge meets the canvas or a control.
    const shifted = phone
      ? []
      : tree.flatMap((b) => {
          const [from, to] = across(b);
          return [
            acrossFrom + margin - from * zoom,
            acrossTo - margin - to * zoom,
            // Left or right of a control, with either clearance.
            ...(down
              ? [...covered, ...tight].flatMap((c) => [
                  c.x - 1 - to * zoom,
                  c.x + c.width + 1 - from * zoom,
                ])
              : []),
          ];
        });
    shifted.sort((a, b) => Math.abs(a - centred) - Math.abs(b - centred));
    return [centred, ...shifted];
  };
  const viewAt = (side: number, offset: number, zoom: number): View =>
    down ? { x: side, y: offset, zoom } : { x: offset, y: side, zoom };

  // First choice on a desktop: the whole first level too, just below the controls.
  if (!phone) {
    const firstLevel = tree.filter((b) => along(b)[0] === treeStart);
    // Top to bottom, closer under the controls when that allows a larger zoom.
    const gaps = down ? [margin, 0] : [margin];
    for (const zoom of zooms) {
      const positions = sides(zoom);
      for (const gap of gaps) {
        for (const side of positions) {
          const view = viewAt(side, nearFree + gap - treeStart * zoom, zoom);
          const shown = firstLevel.every((b) => !outside(onCanvas(b, view)));
          if (shown && penalty(view) === 0) return view;
        }
      }
    }
    // Smaller than readable: only for what ranks above readable names.
    for (let z = NEXT_STEP_MIN_ZOOM - 0.01; z > 0.3; z -= 0.01) zooms.push(z);
  }

  let best: { view: View; penalty: number } | undefined;
  for (const zoom of zooms) {
    if (zoom < NEXT_STEP_MIN_ZOOM && best!.penalty < UNREADABLE) break;
    const middle = (nearFree + length) / 2 - ((along(focus)[0] + along(focus)[1]) / 2) * zoom;
    const offsets = levels
      .flatMap(({ start, index }) => {
        // The first level starts below the controls. A later one may also start at the
        // canvas edge, which leaves the level before it out of view.
        const from = index === 0 ? [nearFree] : [...new Set([0, nearFree])];
        return from.map((at) => ({ index, offset: at + margin - start * zoom }));
      })
      // The level nearest to a centred focus first; on a phone, the focus's own level.
      .sort((a, b) =>
        phone ? b.index - a.index : Math.abs(a.offset - middle) - Math.abs(b.offset - middle),
      )
      .map((o) => o.offset);
    // Last, the end of the tree at the far edge.
    offsets.push(length - margin - treeEnd * zoom);
    const positions = sides(zoom);
    for (const offset of offsets) {
      for (const side of positions) {
        const view = viewAt(side, offset, zoom);
        const score = penalty(view);
        if (score === 0) return view;
        if (!best || score < best.penalty) best = { view, penalty: score };
      }
    }
  }
  return best!.view;
}

/**
 * Number of pairs of edges that cross, with straight lines between node centres.
 * `x` is each node's centred slot within its layer.
 */
export function countCrossings(
  layerOf: Map<string, number>,
  edges: LayoutEdge[],
  x: Map<string, number>,
): number {
  let count = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i];
      const b = edges[j];
      if (a.from === b.from || a.to === b.to) continue;
      const lo = Math.max(layerOf.get(a.from)!, layerOf.get(b.from)!);
      const hi = Math.min(layerOf.get(a.to)!, layerOf.get(b.to)!);
      if (hi <= lo) continue;
      const at = (e: LayoutEdge, layer: number) => {
        const l0 = layerOf.get(e.from)!;
        const l1 = layerOf.get(e.to)!;
        const x0 = x.get(e.from)!;
        const x1 = x.get(e.to)!;
        return x0 + ((x1 - x0) * (layer - l0)) / (l1 - l0);
      };
      const d0 = at(a, lo) - at(b, lo);
      const d1 = at(a, hi) - at(b, hi);
      if (d0 * d1 < 0) count++;
    }
  }
  return count;
}
