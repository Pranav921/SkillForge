import { describe, expect, it } from "vitest";
import { BOSS_ID } from "@/domain/graph-layout";
import {
  buildTreeModel,
  finalSkillIds,
  skillActionLabel,
  type GraphBoss,
  type GraphSkill,
} from "./view-model";

const skill = (id: string, ...prerequisites: string[]): GraphSkill => ({
  id,
  name: `Skill ${id}`,
  state: "locked",
  tier: 1,
  xp: 100,
  prerequisites,
  completionKind: null,
  description: "",
  opened: false,
});

const boss: GraphBoss = {
  name: "The Trial",
  description: "",
  state: "locked",
  conquered: false,
  knowledgeDone: false,
  capstoneDone: false,
};

describe("skillActionLabel", () => {
  const withState = (state: GraphSkill["state"], opened: boolean): GraphSkill => ({
    ...skill("x"),
    state,
    opened,
  });

  it("starts an Available Skill that is not opened", () => {
    expect(skillActionLabel(withState("available", false), false)).toBe("Start Lesson");
  });
  it("continues an Available Skill that is opened", () => {
    expect(skillActionLabel(withState("available", true), false)).toBe(
      "Continue Lesson and Quest",
    );
  });
  it("reviews a Completed Skill, opened or not", () => {
    expect(skillActionLabel(withState("completed", true), false)).toBe("Review Lesson and Quest");
    expect(skillActionLabel(withState("completed", false), false)).toBe("Review Lesson and Quest");
  });
  it("has no action for a Locked Skill", () => {
    expect(skillActionLabel(withState("locked", false), false)).toBeNull();
  });
  it("reads the Lesson in the read-only example, whatever the state", () => {
    for (const state of ["locked", "available", "completed"] as const) {
      expect(skillActionLabel(withState(state, false), true)).toBe("Read the Lesson");
    }
  });
});

describe("the map's view model", () => {
  const skills = [skill("a"), skill("b", "a"), skill("c", "a"), skill("d", "b")];
  const model = buildTreeModel({
    adventureId: "adv",
    skills,
    boss,
    nextSkillId: "a",
    hasNextStep: true,
    direction: "top-to-bottom",
  });

  it("finds the Skills nothing else needs", () => {
    expect(finalSkillIds(skills)).toEqual(["c", "d"]);
  });

  it("draws one line per Prerequisite and none to the Boss Quest", () => {
    expect(model.edges.map((e) => `${e.source}>${e.target}`).sort()).toEqual([
      "a>b",
      "a>c",
      "b>d",
    ]);
    expect(model.edges.some((e) => e.target === BOSS_ID)).toBe(false);
  });

  it("names the Boss Quest once on its node: the title is its name, the state line says Boss Quest", () => {
    const node = model.nodes.find((n) => n.id === BOSS_ID)!;
    expect(node.data.stateLine).toBe("Boss Quest · Locked");
    expect((node.data as { boss: GraphBoss }).boss.name).toBe("The Trial");
  });

  it("keeps the keyboard's reveal of the Boss Quest on the Skills before it", () => {
    const node = model.nodes.find((n) => n.id === BOSS_ID)!;
    const shown = (node.data as { prerequisiteBoxes: unknown[] }).prerequisiteBoxes;
    expect(shown).toHaveLength(2);
  });
});
