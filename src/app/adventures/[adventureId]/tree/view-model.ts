// The map's view model: what each node and line shows, derived from the Skills, the
// layout and the next step. No React here, so it is easy to test and to reason about.
import type { Edge, Node } from "@xyflow/react";
import {
  BOSS_ID,
  LAYOUT_NODE_HEIGHT,
  LAYOUT_NODE_WIDTH,
  layoutSkillTree,
  prerequisiteOrder,
  type Box,
  type Direction,
  type RoutedEdge,
} from "@/domain/graph-layout";
import type { BossQuestState, SkillState } from "@/domain/progression";

export interface GraphSkill {
  id: string;
  name: string;
  state: SkillState;
  tier: number;
  xp: number;
  prerequisites: string[];
  completionKind: "verified" | "self_reported" | null;
  description: string;
  /** True once the Learner has opened the Skill (an Attempt, or a written Lesson). */
  opened: boolean;
}

export interface GraphBoss {
  name: string;
  description: string;
  state: BossQuestState;
  conquered: boolean;
  knowledgeDone: boolean;
  capstoneDone: boolean;
  /** Set once the Boss Quest is not Locked. */
  href?: string;
}

/** What the Boss Quest node shows as its reward. */
export const BOSS_REWARD = "+500 XP";

export type SkillNodeData = {
  skill: GraphSkill;
  href: string | null;
  recommended: boolean;
  stateLine: string;
  rewardLine: string;
  box: Box;
  prerequisiteBoxes: Box[];
  /** Replaces the `skill-node-<id>` test id: only the decorative copy beside a figure sets it. */
  testId?: string;
};

export type BossNodeData = {
  boss: GraphBoss;
  recommended: boolean;
  stateLine: string;
  rewardLine: string;
  box: Box;
  prerequisiteBoxes: Box[];
};

export type LineData = { route: RoutedEdge; direction: Direction };

/** The words under a Skill's title. */
export function skillStateLine(skill: GraphSkill, recommended: boolean): string {
  if (skill.state === "locked") return "Locked";
  if (skill.state === "completed") {
    return skill.completionKind === "self_reported" ? "Completed · self-reported" : "Completed";
  }
  return recommended ? "Recommended next" : "Available";
}

/**
 * The inspector's one action for a Skill, or null when there is none. The read-only
 * example lets every Skill be read.
 */
export function skillActionLabel(skill: GraphSkill, readOnly: boolean): string | null {
  if (readOnly) return "Read the Lesson";
  if (skill.state === "locked") return null;
  if (skill.state === "completed") return "Review Lesson and Quest";
  return skill.opened ? "Continue Lesson and Quest" : "Start Lesson";
}

/** The words under the Boss Quest's title. */
export function bossStateLine(boss: GraphBoss, recommended: boolean): string {
  if (boss.conquered) return "Conquered";
  if (boss.state === "locked") return "Boss Quest · Locked";
  return recommended ? "Boss Quest · Recommended next" : "Boss Quest · Available";
}

/** The Skills no other Skill needs: the Boss Quest comes after them, with no line. */
export function finalSkillIds(skills: GraphSkill[]): string[] {
  const needed = new Set(skills.flatMap((s) => s.prerequisites));
  return skills.filter((s) => !needed.has(s.id)).map((s) => s.id);
}

export interface TreeModelInput {
  adventureId: string;
  /** The read-only example: every Skill, Locked too, opens under this path. */
  readOnlyBase?: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  /** False when nothing is left to do: the Adventure is conquered. */
  hasNextStep: boolean;
  direction: Direction;
}

export interface TreeModel {
  /** In Prerequisite order, then the Boss Quest: the keyboard's Tab order. */
  nodes: Node[];
  edges: Edge[];
  boxes: Map<string, Box>;
  /** True when the Boss Quest, not a Skill, is the next step. */
  bossRecommended: boolean;
}

export function buildTreeModel(input: TreeModelInput): TreeModel {
  const { adventureId, readOnlyBase, skills, boss, nextSkillId, hasNextStep, direction } = input;
  const layout = layoutSkillTree(skills, direction);
  const byId = new Map(skills.map((s) => [s.id, s]));
  const boxes = new Map<string, Box>(
    [...layout.nodes, { id: BOSS_ID, ...layout.boss }].map((n) => [
      n.id,
      {
        x: n.x - LAYOUT_NODE_WIDTH / 2,
        y: n.y,
        width: LAYOUT_NODE_WIDTH,
        height: n.height || LAYOUT_NODE_HEIGHT,
      },
    ]),
  );
  const boxesOf = (ids: string[]) => ids.flatMap((id) => boxes.get(id) ?? []);
  const bossRecommended = hasNextStep && nextSkillId === undefined;

  const layoutById = new Map(layout.nodes.map((n) => [n.id, n]));
  const nodes: Node[] = prerequisiteOrder(skills).map((skill) => {
    const box = boxes.get(skill.id)!;
    const recommended = skill.id === nextSkillId;
    return {
      id: skill.id,
      type: "skill",
      position: { x: box.x, y: box.y },
      width: box.width,
      height: layoutById.get(skill.id)?.height ?? box.height,
      data: {
        skill,
        href: readOnlyBase
          ? `${readOnlyBase}/${skill.id}`
          : skill.state === "locked"
            ? null
            : `/adventures/${adventureId}/skills/${skill.id}`,
        recommended,
        stateLine: skillStateLine(skill, recommended),
        rewardLine: `T${skill.tier} · ${skill.xp} XP`,
        box,
        prerequisiteBoxes: boxesOf(skill.prerequisites),
      } satisfies SkillNodeData,
    };
  });
  const bossBox = boxes.get(BOSS_ID)!;
  nodes.push({
    id: BOSS_ID,
    type: "boss",
    position: { x: bossBox.x, y: bossBox.y },
    width: bossBox.width,
    height: bossBox.height,
    data: {
      boss,
      recommended: bossRecommended,
      stateLine: bossStateLine(boss, bossRecommended),
      rewardLine: BOSS_REWARD,
      box: bossBox,
      // The Boss Quest has no lines: its keyboard reveal shows the Skills nothing depends on.
      prerequisiteBoxes: boxesOf(finalSkillIds(skills)),
    } satisfies BossNodeData,
  });

  const edges: Edge[] = layout.prerequisiteEdges.map((e) => ({
    id: `prereq:${e.from}:${e.to}`,
    type: "routed",
    source: e.from,
    target: e.to,
    // Otherwise the library names a line with its Skills' ids.
    ariaLabel: `${byId.get(e.from)!.name} to ${byId.get(e.to)!.name}`,
    className:
      byId.get(e.from)?.state === "completed" && byId.get(e.to)?.state === "completed"
        ? "edge-lit"
        : undefined,
    data: { route: e, direction } satisfies LineData,
  }));
  return { nodes, edges, boxes, bossRecommended };
}
