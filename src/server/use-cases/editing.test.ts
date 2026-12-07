import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adventure,
  bossQuest,
  completion,
  learner,
  lesson,
  prerequisite,
  questVersion,
  skill,
} from "../db/schema";
import { createTestDatabase, localContext, withLearner, type TestDatabase } from "../test-support";
import { getAdventure, getDashboard, type AdventureView } from "./adventures";
import {
  deleteAdventure,
  editSkill,
  previewAdventureDeletion,
  renameAdventure,
} from "./editing";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
  const now = new Date();
  await t.db.insert(learner).values({ id: "learner-2", createdAt: now });
  other = withLearner(t.db, { id: "learner-2", createdAt: now });
});
afterAll(async () => {
  await t.cleanup();
});

async function start(c: UseCaseContext = ctx): Promise<AdventureView> {
  const r = await startAdventure(c, { starterTreeId: "sample-git-basics" });
  if (!r.ok) throw new Error(r.error.message);
  const v = await getAdventure(c, { adventureId: r.value.adventureId });
  if (!v.ok) throw new Error(v.error.message);
  return v.value;
}

function skillId(v: AdventureView, name: string): string {
  return v.skills.find((s) => s.name === name)!.id;
}

async function complete(v: AdventureView, name: string) {
  await t.db.insert(completion).values({
    id: `c-${skillId(v, name)}`,
    skillId: skillId(v, name),
    kind: "verified",
    completedAt: new Date(),
  });
}

async function skillRow(id: string) {
  const [row] = await t.db.select().from(skill).where(eq(skill.id, id));
  return row;
}

describe("renameAdventure", () => {
  it("saves a trimmed name of 1 to 80 characters", async () => {
    const v = await start();
    const r = await renameAdventure(ctx, {
      adventureId: v.adventure.id,
      name: "  My Git Journey  ",
    });
    expect(r).toEqual({ ok: true, value: { name: "My Git Journey" } });
    const [row] = await t.db
      .select()
      .from(adventure)
      .where(eq(adventure.id, v.adventure.id));
    expect(row.name).toBe("My Git Journey");

    const longest = await renameAdventure(ctx, {
      adventureId: v.adventure.id,
      name: "x".repeat(80),
    });
    expect(longest.ok).toBe(true);
  });

  it("rejects an empty, blank or over-long name and changes nothing", async () => {
    const v = await start();
    for (const name of ["", "   ", "x".repeat(81)]) {
      const r = await renameAdventure(ctx, { adventureId: v.adventure.id, name });
      expect(r.ok === false && r.error.code).toBe("invalid_input");
    }
    const [row] = await t.db
      .select()
      .from(adventure)
      .where(eq(adventure.id, v.adventure.id));
    expect(row.name).toBe(v.adventure.name);
  });

  it("says what is wrong with a name in plain words", async () => {
    const v = await start();
    for (const [name, message] of [
      ["   ", "Enter a name."],
      ["x".repeat(81), "Use a name of 80 characters or fewer."],
    ]) {
      const r = await renameAdventure(ctx, { adventureId: v.adventure.id, name });
      expect(r).toEqual({ ok: false, error: { code: "invalid_input", message } });
    }
  });

  it("rejects a name another of the Learner's Adventures has, ignoring case", async () => {
    const taken = await start();
    const v = await start();
    await renameAdventure(ctx, { adventureId: taken.adventure.id, name: "Taken Name" });
    for (const name of ["Taken Name", "  taken NAME  "]) {
      const r = await renameAdventure(ctx, { adventureId: v.adventure.id, name });
      expect(r).toEqual({
        ok: false,
        error: { code: "invalid_input", message: "Another Adventure already has this name." },
      });
    }
    const [row] = await t.db
      .select()
      .from(adventure)
      .where(eq(adventure.id, v.adventure.id));
    expect(row.name).toBe(v.adventure.name);
  });

  it("allows an Adventure's own name, also in another capitalisation", async () => {
    const v = await start();
    for (const name of [v.adventure.name, v.adventure.name.toUpperCase()]) {
      const r = await renameAdventure(ctx, { adventureId: v.adventure.id, name });
      expect(r).toEqual({ ok: true, value: { name } });
    }
  });

  it("allows a name only another Learner's Adventure has", async () => {
    const theirs = await start(other);
    await renameAdventure(other, { adventureId: theirs.adventure.id, name: "Their Name" });
    const v = await start();
    const r = await renameAdventure(ctx, { adventureId: v.adventure.id, name: "Their Name" });
    expect(r.ok).toBe(true);
  });

  it("treats another Learner's Adventure as not found", async () => {
    const v = await start();
    const r = await renameAdventure(other, {
      adventureId: v.adventure.id,
      name: "Hijacked",
    });
    expect(r.ok === false && r.error.code).toBe("not_found");
    const [row] = await t.db
      .select()
      .from(adventure)
      .where(eq(adventure.id, v.adventure.id));
    expect(row.name).toBe(v.adventure.name);
  });
});

describe("editSkill", () => {
  it("saves the name and description and nothing else about the Skill", async () => {
    const v = await start();
    const id = skillId(v, "Branching");
    const before = await skillRow(id);
    const prereqsBefore = await t.db
      .select()
      .from(prerequisite)
      .where(eq(prerequisite.skillId, id));

    const r = await editSkill(ctx, {
      skillId: id,
      adventureId: v.adventure.id,
      name: " Branching out ",
      description: "My own words.",
    });
    expect(r).toEqual({
      ok: true,
      value: { name: "Branching out", description: "My own words." },
    });
    const after = await skillRow(id);
    expect(after).toEqual({
      ...before,
      name: "Branching out",
      description: "My own words.",
    });
    expect(
      await t.db.select().from(prerequisite).where(eq(prerequisite.skillId, id)),
    ).toEqual(prereqsBefore);
  });

  it("allows an empty description and the limits of 80 and 500 characters", async () => {
    const v = await start();
    const id = skillId(v, "Branching");
    expect(
      (await editSkill(ctx, { skillId: id, name: "n", description: "" })).ok,
    ).toBe(true);
    expect(
      (
        await editSkill(ctx, {
          skillId: id,
          name: "x".repeat(80),
          description: "y".repeat(500),
        })
      ).ok,
    ).toBe(true);
  });

  it("rejects invalid values and fields that are not editable", async () => {
    const v = await start();
    const id = skillId(v, "Branching");
    const before = await skillRow(id);
    const bad: unknown[] = [
      { skillId: id, name: "", description: "" },
      { skillId: id, name: "   ", description: "" },
      { skillId: id, name: "x".repeat(81), description: "" },
      { skillId: id, name: "ok", description: "y".repeat(501) },
      { skillId: id, name: "ok", description: "fine", tier: 3 },
      { skillId: id, name: "ok", description: "fine", prerequisites: [] },
    ];
    for (const input of bad) {
      const r = await editSkill(ctx, input);
      expect(r.ok === false && r.error.code).toBe("invalid_input");
    }
    expect(await skillRow(id)).toEqual(before);
  });

  it("treats another Learner's Skill, or a mismatched Adventure, as not found", async () => {
    const v = await start();
    const id = skillId(v, "Branching");
    const before = await skillRow(id);
    const foreign = await editSkill(other, { skillId: id, name: "Hijacked", description: "" });
    expect(foreign.ok === false && foreign.error.code).toBe("not_found");

    const second = await start();
    const mismatch = await editSkill(ctx, {
      skillId: id,
      adventureId: second.adventure.id,
      name: "Wrong",
      description: "",
    });
    expect(mismatch.ok === false && mismatch.error.code).toBe("not_found");
    expect(await skillRow(id)).toEqual(before);
  });
});

describe("previewAdventureDeletion", () => {
  it("reports the Adventure's XP and the Level change without deleting", async () => {
    const v = await start();
    // Tier XP is fixed by the domain rules; the view carries each Skill's XP.
    const names = v.skills.map((s) => s.name);
    for (const name of names) await complete(v, name);
    const earned = v.skills.reduce((sum, s) => sum + s.xp, 0);
    expect(earned).toBeGreaterThan(0);

    const dashboard = await getDashboard(ctx);
    if (!dashboard.ok) throw new Error(dashboard.error.message);

    const r = await previewAdventureDeletion(ctx, { adventureId: v.adventure.id });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.xpLost).toBe(earned);
    expect(r.value.totalXpBefore).toBe(dashboard.value.totalXp);
    expect(r.value.totalXpAfter).toBe(dashboard.value.totalXp - earned);
    expect(r.value.levelBefore).toBe(dashboard.value.level);
    expect(r.value.levelAfter).toBeLessThanOrEqual(r.value.levelBefore);

    // Nothing was deleted.
    const still = await getAdventure(ctx, { adventureId: v.adventure.id });
    expect(still.ok).toBe(true);
  });

  it("treats another Learner's Adventure as not found", async () => {
    const v = await start();
    const r = await previewAdventureDeletion(other, { adventureId: v.adventure.id });
    expect(r.ok === false && r.error.code).toBe("not_found");
  });
});

describe("deleteAdventure", () => {
  it("deletes the Adventure and everything it owns, lowers XP, and leaves others alone", async () => {
    const doomed = await start();
    const keeper = await start();
    for (const s of doomed.skills) await complete(doomed, s.name);
    await complete(keeper, "Repository Basics");

    const before = await getDashboard(ctx);
    if (!before.ok) throw new Error(before.error.message);
    const doomedXp = doomed.skills.reduce((sum, s) => sum + s.xp, 0);
    const doomedSkillIds = doomed.skills.map((s) => s.id);
    const keeperSkillIds = keeper.skills.map((s) => s.id);

    const r = await deleteAdventure(ctx, {
      adventureId: doomed.adventure.id,
      confirmed: true,
    });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.xpLost).toBe(doomedXp);

    const after = await getDashboard(ctx);
    if (!after.ok) throw new Error(after.error.message);
    expect(after.value.totalXp).toBe(before.value.totalXp - doomedXp);
    expect(after.value.level).toBe(r.value.levelAfter);
    expect(after.value.adventures.map((a) => a.id)).not.toContain(doomed.adventure.id);
    expect(after.value.adventures.map((a) => a.id)).toContain(keeper.adventure.id);

    // Everything the Adventure owned is gone.
    const counts = async (ids: string[]) => ({
      skills: (await t.db.select().from(skill).where(inArray(skill.id, ids))).length,
      completions: (
        await t.db.select().from(completion).where(inArray(completion.skillId, ids))
      ).length,
      lessons: (await t.db.select().from(lesson).where(inArray(lesson.skillId, ids)))
        .length,
      quests: (
        await t.db
          .select()
          .from(questVersion)
          .where(inArray(questVersion.skillId, ids))
      ).length,
    });
    expect(await counts(doomedSkillIds)).toEqual({
      skills: 0,
      completions: 0,
      lessons: 0,
      quests: 0,
    });
    expect(
      await t.db
        .select()
        .from(bossQuest)
        .where(eq(bossQuest.adventureId, doomed.adventure.id)),
    ).toHaveLength(0);

    // The other Adventure keeps its Skills, content and Completion.
    const kept = await counts(keeperSkillIds);
    expect(kept.skills).toBe(keeperSkillIds.length);
    expect(kept.completions).toBe(1);
    expect(kept.lessons).toBeGreaterThan(0);
    expect(kept.quests).toBeGreaterThan(0);
  });

  it("requires confirmation", async () => {
    const v = await start();
    for (const input of [
      { adventureId: v.adventure.id },
      { adventureId: v.adventure.id, confirmed: false },
    ]) {
      const r = await deleteAdventure(ctx, input);
      expect(r.ok === false && r.error.code).toBe("invalid_input");
    }
    expect((await getAdventure(ctx, { adventureId: v.adventure.id })).ok).toBe(true);
  });

  it("treats another Learner's or a missing Adventure as not found and deletes nothing", async () => {
    const v = await start();
    const foreign = await deleteAdventure(other, {
      adventureId: v.adventure.id,
      confirmed: true,
    });
    expect(foreign.ok === false && foreign.error.code).toBe("not_found");
    const missing = await deleteAdventure(ctx, { adventureId: "nope", confirmed: true });
    expect(missing.ok === false && missing.error.code).toBe("not_found");
    expect((await getAdventure(ctx, { adventureId: v.adventure.id })).ok).toBe(true);
  });
});
