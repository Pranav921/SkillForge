import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bindLearner,
  createPgTestDatabase,
  seedLearnerWithAdventure,
  type PgTestDatabase,
  type Sql,
  type TransactionSql,
} from "../test-support-pg";

// The constraints of the PostgreSQL baseline, ported from constraints.test.ts.
// They hold for every role, so setup and assertions use the owner connection.

let t: PgTestDatabase;

beforeAll(async () => {
  t = await createPgTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
});

const UNIQUE = { code: "23505" };
const CHECK = { code: "23514" };
const FOREIGN_KEY = { code: "23503" };

const count = async (table: string, where: string, ...params: string[]) =>
  Number((await t.admin.unsafe(`SELECT count(*)::int AS n FROM skillforge.${table} WHERE ${where}`, params))[0].n);

function insertSkill(sql: Sql, adventureId: string, position: number, overrides: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(),
    adventure_id: adventureId,
    position,
    name: "Skill",
    description: "Description",
    tier: 1,
    quest_type: "knowledge",
    content_state: "not_generated",
    ...overrides,
  };
  return sql`INSERT INTO skillforge.skill
    (id, adventure_id, position, name, description, objectives, tier, quest_type, content_state)
    VALUES (${row.id as string}, ${row.adventure_id as string}, ${row.position as number},
      ${row.name as string}, ${row.description as string}, ${sql.json(["Objective"])},
      ${row.tier as number}, ${row.quest_type as string}, ${row.content_state as string})`;
}

describe("PostgreSQL constraints", () => {
  it("enforces foreign keys", async () => {
    await expect(
      t.admin`INSERT INTO skillforge.adventure
        (id, learner_id, name, goal, starting_difficulty, source, created_at, last_played_at)
        VALUES (${randomUUID()}, 'no-such-learner', 'x', 'x', 'Beginner', 'generated', now(), now())`,
    ).rejects.toMatchObject(FOREIGN_KEY);
  });

  it("allows at most one Completion per Skill", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    // The seed already completed Skill 1; a second Completion is rejected.
    await expect(
      t.admin`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
        VALUES (${randomUUID()}, ${s.skillIds[0]}, 'self_reported', now())`,
    ).rejects.toMatchObject(UNIQUE);
    await t.admin`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
      VALUES (${randomUUID()}, ${s.skillIds[1]}, 'self_reported', now())`;
  });

  it("allows at most one current Quest version per Skill, and (skill, version) is unique", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    const insert = (version: number, current: boolean) =>
      t.admin`INSERT INTO skillforge.quest_version (id, skill_id, version, content, is_current, created_at)
        VALUES (${randomUUID()}, ${s.skillIds[0]}, ${version}, ${t.admin.json({})}, ${current}, now())`;
    await expect(insert(2, true)).rejects.toMatchObject(UNIQUE);
    await insert(2, false);
    await insert(3, false);
    await expect(insert(2, false)).rejects.toMatchObject(UNIQUE);
    // Replacing the current version: clear the old flag, then set the new one.
    await t.admin.begin(async (tx) => {
      await tx`UPDATE skillforge.quest_version SET is_current = false WHERE skill_id = ${s.skillIds[0]}`;
      await tx`UPDATE skillforge.quest_version SET is_current = true
        WHERE skill_id = ${s.skillIds[0]} AND version = 3`;
    });
    expect(await count("quest_version", "skill_id = $1 AND is_current", s.skillIds[0])).toBe(1);
  });

  it("allows at most one current Boss Quest version per Adventure, and (adventure, version) is unique", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    const insert = (version: number, current: boolean) =>
      t.admin`INSERT INTO skillforge.boss_quest_version (id, adventure_id, version, content, is_current, created_at)
        VALUES (${randomUUID()}, ${s.adventureId}, ${version}, ${t.admin.json({})}, ${current}, now())`;
    await expect(insert(2, true)).rejects.toMatchObject(UNIQUE);
    await insert(2, false);
    await expect(insert(2, false)).rejects.toMatchObject(UNIQUE);
  });

  it("allows at most one completion per Boss Quest part, ordered by an identity column", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    await expect(
      t.admin`INSERT INTO skillforge.boss_part_completion (id, adventure_id, part, completed_at)
        VALUES (${randomUUID()}, ${s.adventureId}, 'knowledge', now())`,
    ).rejects.toMatchObject(UNIQUE);
    await t.admin`INSERT INTO skillforge.boss_part_completion (id, adventure_id, part, completed_at, reflection)
      VALUES (${randomUUID()}, ${s.adventureId}, 'capstone', now(), 'Reflection')`;
    const rows = await t.admin`SELECT part, seq FROM skillforge.boss_part_completion
      WHERE adventure_id = ${s.adventureId} ORDER BY seq`;
    expect(rows.map((r) => r.part)).toEqual(["knowledge", "capstone"]);
    expect(Number(rows[1].seq)).toBeGreaterThan(Number(rows[0].seq));
    await expect(
      t.admin`INSERT INTO skillforge.boss_part_completion (id, seq, adventure_id, part, completed_at)
        VALUES (${randomUUID()}, 1, ${s.adventureId}, 'capstone', now())`,
    ).rejects.toMatchObject({ code: "428C9" }); // GENERATED ALWAYS: cannot be overridden
  });

  it("enforces unique Skill positions, no self Prerequisite and no duplicate Prerequisite", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    await expect(insertSkill(t.admin, s.adventureId, 1)).rejects.toMatchObject(UNIQUE);
    await expect(
      t.admin`INSERT INTO skillforge.prerequisite (skill_id, prerequisite_skill_id)
        VALUES (${s.skillIds[0]}, ${s.skillIds[0]})`,
    ).rejects.toMatchObject(CHECK);
    await expect(
      t.admin`INSERT INTO skillforge.prerequisite (skill_id, prerequisite_skill_id)
        VALUES (${s.skillIds[1]}, ${s.skillIds[0]})`,
    ).rejects.toMatchObject(UNIQUE);
  });

  it("enforces CHECK constraints", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    await expect(
      t.admin`INSERT INTO skillforge.adventure
        (id, learner_id, name, goal, starting_difficulty, source, created_at, last_played_at)
        VALUES (${randomUUID()}, ${s.learnerId}, 'x', 'x', 'Expert', 'generated', now(), now())`,
    ).rejects.toMatchObject(CHECK);
    await expect(insertSkill(t.admin, s.adventureId, 10, { tier: 0 })).rejects.toMatchObject(CHECK);
    await expect(insertSkill(t.admin, s.adventureId, 11, { tier: 4 })).rejects.toMatchObject(CHECK);
    await expect(insertSkill(t.admin, s.adventureId, 12, { quest_type: "essay" })).rejects.toMatchObject(CHECK);
    await expect(insertSkill(t.admin, s.adventureId, 13, { content_state: "pending" })).rejects.toMatchObject(CHECK);
    await insertSkill(t.admin, s.adventureId, 14, { tier: 3, quest_type: "practical", content_state: "generated" });
    await expect(
      t.admin`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
        VALUES (${randomUUID()}, ${s.skillIds[1]}, 'cheated', now())`,
    ).rejects.toMatchObject(CHECK);
    await expect(
      t.admin`INSERT INTO skillforge.boss_part_completion (id, adventure_id, part, completed_at)
        VALUES (${randomUUID()}, ${s.adventureId}, 'final', now())`,
    ).rejects.toMatchObject(CHECK);
    await expect(
      t.admin`INSERT INTO skillforge.ai_usage (id, created_at, provider, model, call_kind)
        VALUES (${randomUUID()}, now(), 'fixture', 'm', 'chat')`,
    ).rejects.toMatchObject(CHECK);
  });

  it("deleting an Adventure removes everything below it", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    const other = await seedLearnerWithAdventure(t.admin);
    await t.admin`DELETE FROM skillforge.adventure WHERE id = ${s.adventureId}`;

    for (const id of s.skillIds) {
      for (const table of ["skill", "lesson", "quest_version", "attempt", "completion"]) {
        const column = table === "skill" ? "id" : "skill_id";
        expect(await count(table, `${column} = $1`, id), table).toBe(0);
      }
      expect(await count("prerequisite", "skill_id = $1 OR prerequisite_skill_id = $1", id)).toBe(0);
    }
    for (const table of ["boss_quest", "boss_quest_version", "boss_attempt", "boss_part_completion"]) {
      expect(await count(table, "adventure_id = $1", s.adventureId), table).toBe(0);
    }
    // The Learner stays, and so does everything of the other Learner.
    expect(await count("learner", "id = $1", s.learnerId)).toBe(1);
    expect(await count("skill", "adventure_id = $1", other.adventureId)).toBe(2);
    expect(await count("attempt", "id = $1", other.attemptId)).toBe(1);
  });

  it("deleting a Learner removes their Adventures and clears ai_usage.learner_id", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    const usageId = randomUUID();
    await t.admin`INSERT INTO skillforge.ai_usage (id, created_at, provider, model, call_kind, learner_id)
      VALUES (${usageId}, now(), 'fixture', 'm', 'outline', ${s.learnerId})`;

    await t.admin`DELETE FROM skillforge.learner WHERE id = ${s.learnerId}`;

    expect(await count("adventure", "learner_id = $1", s.learnerId)).toBe(0);
    expect(await count("skill", "adventure_id = $1", s.adventureId)).toBe(0);
    expect(await count("boss_attempt", "adventure_id = $1", s.adventureId)).toBe(0);
    const [usage] = await t.admin`SELECT learner_id FROM skillforge.ai_usage WHERE id = ${usageId}`;
    expect(usage).toEqual({ learner_id: null });
  });

  it("two connections inserting a Completion for the same Skill: exactly one succeeds", async () => {
    const s = await seedLearnerWithAdventure(t.admin);
    const skillId = s.skillIds[1]; // Skill 2 has no Completion yet
    const one = t.connectApp(1);
    const two = t.connectApp(1);
    const insert = (tx: TransactionSql) =>
      tx`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
        VALUES (${randomUUID()}, ${skillId}, 'verified', now())`;

    let firstInserted!: () => void;
    const inserted = new Promise<void>((resolve) => (firstInserted = resolve));
    let mayCommit!: () => void;
    const gate = new Promise<void>((resolve) => (mayCommit = resolve));

    const first = one.begin(async (tx) => {
      await bindLearner(tx, s.learnerId);
      await insert(tx);
      firstInserted();
      await gate; // hold the uncommitted row so the second insert must wait for it
    });
    await inserted;
    const second = two.begin(async (tx) => {
      await bindLearner(tx, s.learnerId);
      await insert(tx);
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    mayCommit();

    const results = await Promise.allSettled([first, second]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(1);
    expect((failed[0] as PromiseRejectedResult).reason).toMatchObject(UNIQUE);
    expect(await count("completion", "skill_id = $1", skillId)).toBe(1);
  });
});
