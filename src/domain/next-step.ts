// The next step of an Adventure. Pure: computed from the Skill Tree's states,
// never stored (no framework, database or AI imports).
import { prerequisiteOrder, type LayoutSkill } from "./graph-layout";
import { bossQuestState, skillStates, type BossQuestState, type SkillState } from "./progression";

export interface NextStepSkill extends LayoutSkill {
  state: SkillState;
}

export type NextStep =
  | { kind: "skill"; skillId: string }
  | { kind: "boss" }
  | { kind: "conquered" }
  | { kind: "none" };

/**
 * The first Available Skill in Prerequisite order; otherwise the Boss Quest when
 * it is Available; otherwise nothing. A Conquered Adventure has no next step.
 */
export function nextStep(input: {
  skills: NextStepSkill[];
  bossState: BossQuestState;
  conquered: boolean;
}): NextStep {
  if (input.conquered) return { kind: "conquered" };
  const first = prerequisiteOrder(input.skills).find((s) => s.state === "available");
  if (first) return { kind: "skill", skillId: first.id };
  if (input.bossState === "available") return { kind: "boss" };
  return { kind: "none" };
}

export interface FinishingSkill extends NextStepSkill {
  tier: number;
}

/**
 * The next step once `completingSkillId` counts as Completed, so the answer is
 * the same whether it is asked just before or just after the Completion. The
 * Boss Quest's availability comes from `bossQuestState`, the single rule.
 */
export function nextStepAfterCompleting<S extends FinishingSkill>(input: {
  skills: S[];
  completingSkillId?: string;
  conquered: boolean;
}): NextStep {
  const completedSkillIds = input.skills
    .filter((s) => s.state === "completed" || s.id === input.completingSkillId)
    .map((s) => s.id);
  // Only Skill states and the Boss Quest's availability are needed, so `boss`
  // (used for Conquered) is left empty.
  const progression = {
    skills: input.skills,
    completedSkillIds,
    boss: { knowledgeDone: false, capstoneDone: false },
  };
  const states = skillStates(progression);
  const skills = input.skills.map((s) => ({ ...s, state: states[s.id] }));
  return nextStep({
    skills,
    bossState: bossQuestState(progression),
    conquered: input.conquered,
  });
}
