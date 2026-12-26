import { describe, expect, it } from "vitest";
import { BOSS_ID } from "./graph-layout";
import { directUnlocks, groupSkills, prerequisiteChain } from "./skill-path";
import type { SkillState } from "./progression";

const s = (id: string, prerequisites: string[], state: SkillState = "locked") => ({
  id,
  prerequisites,
  state,
});
// a -> b, a -> c, b -> d, c -> d (a diamond), e alone.
const tree = [
  s("d", ["b", "c"]),
  s("c", ["a"]),
  s("b", ["a"]),
  s("a", [], "completed"),
  s("e", [], "available"),
];
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("prerequisiteChain", () => {
  it("is empty for a Skill with no Prerequisites", () => {
    expect(prerequisiteChain(tree, "a")).toEqual([]);
  });
  it("lists every ancestor once, in Prerequisite order, across a diamond", () => {
    expect(ids(prerequisiteChain(tree, "d"))).toEqual(["a", "c", "b"]);
  });
  it("is every Skill for the Boss Quest", () => {
    expect(ids(prerequisiteChain(tree, BOSS_ID))).toEqual(["a", "e", "c", "b", "d"]);
  });
  it("is empty for an unknown id", () => {
    expect(prerequisiteChain(tree, "nope")).toEqual([]);
  });
});

describe("directUnlocks", () => {
  it("lists the Skills that need this one directly", () => {
    expect(ids(directUnlocks(tree, "a"))).toEqual(["c", "b"]);
    expect(ids(directUnlocks(tree, "b"))).toEqual(["d"]);
  });
  it("is empty for a last Skill, the Boss Quest and an unknown id", () => {
    expect(directUnlocks(tree, "d")).toEqual([]);
    expect(directUnlocks(tree, BOSS_ID)).toEqual([]);
    expect(directUnlocks(tree, "nope")).toEqual([]);
  });
});

describe("groupSkills", () => {
  const more = [s("f", [], "available"), ...tree];
  it("puts the Recommended next Skill first, then the other Available Skills", () => {
    const g = groupSkills(more, "e");
    expect(ids(g.upNext)).toEqual(["e", "f"]);
    expect(ids(g.locked)).toEqual(["c", "b", "d"]);
    expect(ids(g.completed)).toEqual(["a"]);
  });
  it("keeps Prerequisite order when there is no Recommended next Skill", () => {
    expect(ids(groupSkills(more, undefined).upNext)).toEqual(["f", "e"]);
  });
  it("ignores an unknown Recommended next id", () => {
    expect(ids(groupSkills(more, "nope").upNext)).toEqual(["f", "e"]);
  });
});
