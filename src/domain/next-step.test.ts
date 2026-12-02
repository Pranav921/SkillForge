import { describe, expect, it } from "vitest";
import {
  nextStep,
  nextStepAfterCompleting,
  type FinishingSkill,
  type NextStepSkill,
} from "./next-step";

const skill = (
  id: string,
  state: NextStepSkill["state"],
  prerequisites: string[] = [],
): NextStepSkill => ({ id, state, prerequisites });

describe("nextStep", () => {
  it("is the first Available Skill in Prerequisite order, not input order", () => {
    const skills = [
      skill("deep", "available", ["root"]),
      skill("root", "completed"),
      skill("other-root", "available"),
    ];
    expect(nextStep({ skills, bossState: "locked", conquered: false })).toEqual({
      kind: "skill",
      skillId: "other-root",
    });
  });

  it("keeps input order between Skills at the same depth", () => {
    const skills = [skill("b", "available"), skill("a", "available")];
    expect(nextStep({ skills, bossState: "locked", conquered: false })).toEqual({
      kind: "skill",
      skillId: "b",
    });
  });

  it("prefers an Available Skill over an Available Boss Quest", () => {
    const skills = [skill("a", "available")];
    expect(nextStep({ skills, bossState: "available", conquered: false })).toEqual({
      kind: "skill",
      skillId: "a",
    });
  });

  it("is the Boss Quest when every Skill is Completed and it is Available", () => {
    const skills = [skill("a", "completed"), skill("b", "completed", ["a"])];
    expect(nextStep({ skills, bossState: "available", conquered: false })).toEqual({
      kind: "boss",
    });
  });

  it("is nothing when no Skill is Available and the Boss Quest is Locked", () => {
    const skills = [skill("a", "locked", ["missing"])];
    expect(nextStep({ skills, bossState: "locked", conquered: false })).toEqual({
      kind: "none",
    });
  });

  it("is Conquered when the Adventure is Conquered", () => {
    const skills = [skill("a", "completed")];
    expect(nextStep({ skills, bossState: "available", conquered: true })).toEqual({
      kind: "conquered",
    });
  });
});

describe("nextStepAfterCompleting", () => {
  const fs = (
    id: string,
    state: FinishingSkill["state"],
    prerequisites: string[] = [],
  ): FinishingSkill => ({ id, state, prerequisites, tier: 1 });

  it("is the Skill that finishing this one unlocks", () => {
    const skills = [fs("a", "available"), fs("b", "locked", ["a"])];
    expect(
      nextStepAfterCompleting({ skills, completingSkillId: "a", conquered: false }),
    ).toEqual({ kind: "skill", skillId: "b" });
  });

  it("is the Boss Quest after the last Skill", () => {
    const skills = [fs("a", "completed"), fs("b", "available", ["a"])];
    expect(
      nextStepAfterCompleting({ skills, completingSkillId: "b", conquered: false }),
    ).toEqual({ kind: "boss" });
  });

  it("is the same when the last Skill is already Completed", () => {
    const skills = [fs("a", "completed"), fs("b", "completed", ["a"])];
    expect(
      nextStepAfterCompleting({ skills, completingSkillId: "b", conquered: false }),
    ).toEqual({ kind: "boss" });
  });

  it("is nothing for a Conquered Adventure", () => {
    const skills = [fs("a", "completed")];
    expect(
      nextStepAfterCompleting({ skills, completingSkillId: "a", conquered: true }),
    ).toEqual({ kind: "conquered" });
  });

  it("is nothing when no Skill is Available and the Boss Quest is Locked", () => {
    const skills = [fs("a", "locked", ["missing"])];
    expect(
      nextStepAfterCompleting({ skills, completingSkillId: undefined, conquered: false }),
    ).toEqual({ kind: "none" });
  });
});
