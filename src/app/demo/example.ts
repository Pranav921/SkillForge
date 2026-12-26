// The public example Adventure: one Starter Tree's in-code content as a new
// Learner would see it. No database, session or AI imports: everything under
// /demo (and the landing page's tree) comes from here.

import { prerequisiteOrder } from "@/domain/graph-layout";
import { progressText } from "@/domain/progress-text";
import {
  bossQuestState,
  completionPercentage,
  skillStates,
  skillXp,
} from "@/domain/progression";
import { loadStarterTreeById } from "@/server/starter-trees";

export const DEMO_SKILL_BASE = "/demo/skills";

export function exampleAdventure() {
  const loaded = loadStarterTreeById("python-basics");
  if (!loaded?.ok) throw new Error("The example Starter Tree could not be loaded.");
  const { title, startingDifficulty, tree } = loaded.value;
  const progression = {
    skills: tree.outline.skills,
    completedSkillIds: [],
    boss: { knowledgeDone: false, capstoneDone: false },
  };
  const states = skillStates(progression);
  const skills = tree.outline.skills.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    tier: s.tier,
    xp: skillXp(s.tier),
    questType: tree.skills[s.id].quest.type,
    prerequisites: s.prerequisites,
    state: states[s.id],
    completionKind: null,
    opened: false,
  }));
  const [boss] = tree.outline.bossQuests;
  return {
    name: title,
    startingDifficulty,
    skills,
    boss: { ...boss, state: bossQuestState(progression), conquered: false },
    progress: progressText({
      completionPercentage: completionPercentage(progression),
      completedSkills: 0,
      skillCount: skills.length,
      conquered: false,
    }),
    nextSkill: prerequisiteOrder(skills).find((s) => s.state === "available"),
  };
}

/** One Skill with its Lesson and Quest, or undefined for an unknown id. */
export function exampleSkill(skillId: string) {
  const adventure = exampleAdventure();
  const skill = adventure.skills.find((s) => s.id === skillId);
  const loaded = loadStarterTreeById("python-basics");
  if (!skill || !loaded?.ok) return undefined;
  const { lesson, quest } = loaded.value.tree.skills[skill.id];
  return {
    adventureName: adventure.name,
    skill,
    lesson: { ...lesson, links: loaded.value.tree.links?.[skill.id] ?? [] },
    quest,
  };
}
