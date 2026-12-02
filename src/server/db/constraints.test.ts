import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, localContext, type TestDatabase } from "../test-support";
import { startAdventure } from "../use-cases/starter-trees";
import type { UseCaseContext } from "../use-cases/result";
import {
  adventure,
  attempt,
  bossPartCompletion,
  bossQuest,
  bossQuestVersion,
  completion,
  learner,
  lesson,
  prerequisite,
  questVersion,
  skill,
} from "./schema";

let t: TestDatabase;
let ctx: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
});
afterAll(async () => {
  await t.cleanup();
});

async function newAdventure() {
  const r = await startAdventure(ctx, { starterTreeId: "sample-git-basics" });
  if (!r.ok) throw new Error(r.error.message);
  const skills = await t.db
    .select()
    .from(skill)
    .where(eq(skill.adventureId, r.value.adventureId))
    .orderBy(skill.position);
  return { adventureId: r.value.adventureId, skills };
}

describe("database constraints", () => {
  it("enforces foreign keys", async () => {
    const pragma = await t.client.execute("PRAGMA foreign_keys");
    expect(Number(pragma.rows[0].foreign_keys)).toBe(1);
    await expect(
      t.db.insert(adventure).values({
        id: "orphan",
        learnerId: "no-such-learner",
        name: "x",
        goal: "x",
        startingDifficulty: "Beginner",
        source: "generated",
        createdAt: new Date(),
        lastPlayedAt: new Date(),
      }),
    ).rejects.toThrow();
  });

  it("keeps foreign keys on after many concurrent statements", async () => {
    await Promise.all(
      Array.from({ length: 20 }, () =>
        t.db.select().from(learner).where(eq(learner.id, "local")),
      ),
    );
    const pragma = await t.client.execute("PRAGMA foreign_keys");
    expect(Number(pragma.rows[0].foreign_keys)).toBe(1);
  });

  it("allows at most one Completion per Skill", async () => {
    const { skills } = await newAdventure();
    const row = (id: string) => ({
      id,
      skillId: skills[0].id,
      kind: "verified" as const,
      completedAt: new Date(),
    });
    await t.db.insert(completion).values(row("c1"));
    await expect(t.db.insert(completion).values(row("c2"))).rejects.toThrow();
  });

  it("allows at most one completion per Boss Quest part", async () => {
    const { adventureId } = await newAdventure();
    const row = (id: string, part: "knowledge" | "capstone") => ({
      id,
      adventureId,
      part,
      completedAt: new Date(),
    });
    await t.db.insert(bossPartCompletion).values(row("b1", "knowledge"));
    await expect(
      t.db.insert(bossPartCompletion).values(row("b2", "knowledge")),
    ).rejects.toThrow();
    await t.db.insert(bossPartCompletion).values(row("b3", "capstone"));
  });

  it("deleting an Adventure removes everything it owns", async () => {
    const { adventureId, skills } = await newAdventure();
    const [version] = await t.db
      .select()
      .from(questVersion)
      .where(eq(questVersion.skillId, skills[0].id));
    await t.db.insert(attempt).values({
      id: `attempt-${adventureId}`,
      skillId: skills[0].id,
      questVersionId: version.id,
      shownOrder: [],
      chosenOptions: [],
      score: 5,
      passed: true,
      createdAt: new Date(),
    });
    await t.db.insert(completion).values({
      id: `completion-${adventureId}`,
      skillId: skills[0].id,
      kind: "verified",
      completedAt: new Date(),
    });
    await t.db.insert(bossPartCompletion).values({
      id: `boss-${adventureId}`,
      adventureId,
      part: "knowledge",
      completedAt: new Date(),
    });
    const skillIds = skills.map((s) => s.id);

    await t.db.delete(adventure).where(eq(adventure.id, adventureId));

    // Other Adventures created by earlier tests still exist; check by this one's ids.
    expect(
      (await t.db.select().from(skill)).filter((s) => skillIds.includes(s.id)),
    ).toEqual([]);
    for (const table of [lesson, completion, attempt, questVersion]) {
      const rows = (await t.db.select().from(table)) as { skillId: string }[];
      expect(rows.filter((r) => skillIds.includes(r.skillId))).toEqual([]);
    }
    const prereqs = await t.db.select().from(prerequisite);
    expect(prereqs.filter((p) => skillIds.includes(p.skillId))).toEqual([]);
    for (const table of [bossQuest, bossQuestVersion, bossPartCompletion]) {
      const rows = (await t.db.select().from(table)) as {
        adventureId: string;
      }[];
      expect(rows.filter((r) => r.adventureId === adventureId)).toEqual([]);
    }
  });
});
