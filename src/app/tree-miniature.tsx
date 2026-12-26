import { BOSS_ID, LAYOUT_NODE_WIDTH, layoutSkillTree, routedPath } from "@/domain/graph-layout";

const HALF = LAYOUT_NODE_WIDTH / 2;
const PAD = 8;

/**
 * A small read-only picture of a Skill Tree, from the same layout the map uses. Without
 * `states` it shows the final state: every Skill Completed and the Boss Quest Conquered.
 * With `states` each Skill is drawn in its own state (Completed, Available or Locked).
 * When `animate` is set the lines fill once (CSS, skipped under reduced motion).
 */
export function TreeMiniature({
  skills,
  animate = false,
  states,
  bossState,
  label,
}: {
  skills: { id: string; prerequisites: string[] }[];
  animate?: boolean;
  states?: Record<string, "locked" | "available" | "completed">;
  bossState?: "locked" | "available" | "conquered";
  /** The picture's description; the default describes the final state. */
  label?: string;
}) {
  const layout = layoutSkillTree(skills, "top-to-bottom");
  const nodes = [...layout.nodes, { id: BOSS_ID, ...layout.boss }];
  const minX = Math.min(...nodes.map((n) => n.x)) - HALF - PAD;
  const maxX = Math.max(...nodes.map((n) => n.x)) + HALF + PAD;
  const minY = Math.min(...nodes.map((n) => n.y)) - PAD;
  const maxY = Math.max(...nodes.map((n) => n.y + n.height)) + PAD;
  const levelSizes = new Map<number, number>();
  for (const n of layout.nodes) levelSizes.set(n.y, (levelSizes.get(n.y) ?? 0) + 1);
  // A level wider than three Skills makes the lines noise: draw state-coloured blocks only.
  const blocks = Math.max(0, ...levelSizes.values()) > 3;
  const edges = blocks ? [] : layout.prerequisiteEdges;
  return (
    <svg
      role="img"
      aria-label={
        label ?? `Skill Tree: all ${skills.length} Skills Completed and the Boss Quest Conquered`
      }
      data-testid="tree-miniature"
      className="tree-mini"
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      preserveAspectRatio="xMidYMid meet"
      data-animate={animate ? "true" : undefined}
    >
      {edges.map((e) => (
        <path
          key={`${e.from}:${e.to}`}
          d={routedPath(e, "top-to-bottom")}
          pathLength={1}
          className={
            states && states[e.from] !== "completed"
              ? "tree-mini-line tree-mini-idle"
              : "tree-mini-line"
          }
        />
      ))}
      {nodes.map((n) => {
        const isBoss = n.id === BOSS_ID;
        const x = n.x - HALF;
        const state = !states ? "completed" : isBoss ? (bossState ?? "locked") : states[n.id];
        const done = state === "completed" || state === "conquered";
        return (
          <g
            key={n.id}
            className={`tree-mini-node${isBoss ? " tree-mini-boss" : ""}${
              states ? ` tree-mini-${state}` : ""
            }`}
          >
            <rect x={x} y={n.y} width={LAYOUT_NODE_WIDTH} height={n.height} rx={isBoss ? 14 : 8} />
            {done && !blocks && (
              <path
                d={`M ${x + 28} ${n.y + n.height / 2} l 10 10 l 20 -22`}
                className="tree-mini-check"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
