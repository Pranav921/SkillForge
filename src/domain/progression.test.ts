import { describe, expect, it } from "vitest";
import {
  adventureXp,
  bossQuestState,
  completionPercentage,
  isConquered,
  levelForXp,
  reachedNewLevel,
  skillStates,
  totalXp,
  type BossProgress,
  type ProgressionInput,
  type ProgressionSkill,
} from "./progression";

const diamond: ProgressionSkill[] = [
  { id: "a", tier: 1, prerequisites: [] },
  { id: "b", tier: 2, prerequisites: ["a"] },
  { id: "c", tier: 2, prerequisites: ["a"] },
  { id: "d", tier: 3, prerequisites: ["b", "c"] },
];
const multiRoot: ProgressionSkill[] = [
  { id: "r1", tier: 1, prerequisites: [] },
  { id: "r2", tier: 1, prerequisites: [] },
  { id: "r3", tier: 1, prerequisites: [] },
  { id: "x", tier: 2, prerequisites: ["r1", "r2"] },
];
const noBoss: BossProgress = { knowledgeDone: false, capstoneDone: false };
const bothBoss: BossProgress = { knowledgeDone: true, capstoneDone: true };
const make = (
  skills: ProgressionSkill[],
  done: string[],
  boss: BossProgress = noBoss,
): ProgressionInput => ({ skills, completedSkillIds: done, boss });

describe("skillStates", () => {
  it.each([
    [diamond, [], { a: "available", b: "locked", c: "locked", d: "locked" }],
    [
      diamond,
      ["a"],
      { a: "completed", b: "available", c: "available", d: "locked" },
    ],
    [
      diamond,
      ["a", "b"],
      { a: "completed", b: "completed", c: "available", d: "locked" },
    ],
    [
      diamond,
      ["a", "b", "c"],
      { a: "completed", b: "completed", c: "completed", d: "available" },
    ],
    [
      multiRoot,
      [],
      { r1: "available", r2: "available", r3: "available", x: "locked" },
    ],
    [
      multiRoot,
      ["r1"],
      { r1: "completed", r2: "available", r3: "available", x: "locked" },
    ],
    [
      multiRoot,
      ["r1", "r2"],
      { r1: "completed", r2: "completed", r3: "available", x: "available" },
    ],
  ])("tree %# with %j", (skills, done, expected) => {
    expect(skillStates(make(skills, done))).toEqual(expected);
  });
});

describe("boss quest and conquered", () => {
  const all = ["a", "b", "c", "d"];
  it.each([
    [[], noBoss, "locked", false],
    [["a", "b", "c"], noBoss, "locked", false],
    [all, noBoss, "available", false],
    [all, { knowledgeDone: true, capstoneDone: false }, "available", false],
    [all, { knowledgeDone: false, capstoneDone: true }, "available", false],
    [all, bothBoss, "available", true],
  ] as [string[], BossProgress, string, boolean][])(
    "%j %j",
    (done, boss, state, conquered) => {
      const input = make(diamond, done, boss);
      expect(bossQuestState(input)).toBe(state);
      expect(isConquered(input)).toBe(conquered);
    },
  );
});

describe("xp", () => {
  it("awards tier XP and the conquered bonus once", () => {
    const all = ["a", "b", "c", "d"];
    expect(adventureXp(make(diamond, []))).toBe(0);
    expect(adventureXp(make(diamond, ["a"]))).toBe(100);
    expect(adventureXp(make(diamond, ["a", "b", "c"]))).toBe(400);
    expect(adventureXp(make(diamond, all))).toBe(600);
    expect(
      adventureXp(
        make(diamond, all, { knowledgeDone: true, capstoneDone: false }),
      ),
    ).toBe(600);
    expect(adventureXp(make(diamond, all, bothBoss))).toBe(1100);
  });
  it("sums across adventures", () => {
    expect(
      totalXp([make(diamond, ["a"]), make(multiRoot, ["r1", "r2"])]),
    ).toBe(300);
  });
});

describe("level", () => {
  it.each([
    [0, 1],
    [99, 1],
    [199, 1],
    [200, 2],
    [599, 2],
    [600, 3],
    [1999, 4],
    [2000, 5],
  ])("%i XP is level %i", (xp, level) => {
    expect(levelForXp(xp)).toBe(level);
  });
  it.each([
    [0, 199, false],
    [199, 200, true],
    [1999, 2000, true],
    [200, 250, false],
  ])("reachedNewLevel %i -> %i = %s", (a, b, expected) => {
    expect(reachedNewLevel(a, b)).toBe(expected);
  });
});

describe("completionPercentage", () => {
  it("counts skills plus the boss as one unit", () => {
    const all = ["a", "b", "c", "d"];
    expect(completionPercentage(make(diamond, []))).toBe(0);
    expect(completionPercentage(make(diamond, ["a", "b"]))).toBe(40);
    expect(completionPercentage(make(diamond, all))).toBe(80);
    expect(completionPercentage(make(diamond, all, bothBoss))).toBe(100);
  });
});
