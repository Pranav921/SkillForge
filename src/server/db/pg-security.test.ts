import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bindLearner,
  createPgTestDatabase,
  seedLearnerWithAdventure,
  type PgTestDatabase,
  type SeededAdventure,
  type TransactionSql,
} from "../test-support";

type Sql = TransactionSql;

// SQL-level proof of the security model on real PostgreSQL: two Learners each
// own a full Adventure, and the app-role connection (RLS applies) is bound to
// one of them inside a transaction with set_config(..., true).

let t: PgTestDatabase;
let a: SeededAdventure;
let b: SeededAdventure;

beforeAll(async () => {
  t = await createPgTestDatabase();
  a = await seedLearnerWithAdventure(t.admin);
  b = await seedLearnerWithAdventure(t.admin);
});
afterAll(async () => {
  await t.cleanup();
});

/** Runs `fn` in a transaction on the app-role connection bound to `learnerId`. */
function asLearner<T>(learnerId: string, fn: (tx: Sql) => Promise<T>): Promise<T> {
  return t.app.begin(async (tx) => {
    await bindLearner(tx, learnerId);
    return fn(tx);
  }) as unknown as Promise<T>;
}

interface Target {
  table: string;
  /** Row selector over Learner B's row, with positional params. */
  where: string;
  params: (s: SeededAdventure) => string[];
  /** A SET clause that changes nothing harmful but is a real UPDATE. */
  set: string;
}

const TARGETS: Target[] = [
  { table: "learner", where: "id = $1", params: (s) => [s.learnerId], set: "" },
  { table: "adventure", where: "id = $1", params: (s) => [s.adventureId], set: "name = 'hijacked'" },
  { table: "skill", where: "id = $1", params: (s) => [s.skillIds[0]], set: "name = 'hijacked'" },
  {
    table: "prerequisite",
    where: "skill_id = $1 AND prerequisite_skill_id = $2",
    params: (s) => [s.skillIds[1], s.skillIds[0]],
    set: "skill_id = skill_id",
  },
  { table: "lesson", where: "skill_id = $1", params: (s) => [s.skillIds[0]], set: "body = 'hijacked'" },
  { table: "quest_version", where: "id = $1", params: (s) => [s.questVersionIds[0]], set: "version = 99" },
  { table: "boss_quest", where: "adventure_id = $1", params: (s) => [s.adventureId], set: "name = 'hijacked'" },
  { table: "boss_quest_version", where: "id = $1", params: (s) => [s.bossQuestVersionId], set: "version = 99" },
  { table: "attempt", where: "id = $1", params: (s) => [s.attemptId], set: "score = 0" },
  { table: "boss_attempt", where: "id = $1", params: (s) => [s.bossAttemptId], set: "score = 0" },
  { table: "completion", where: "id = $1", params: (s) => [s.completionId], set: "kind = 'self_reported'" },
  {
    table: "boss_part_completion",
    where: "id = $1",
    params: (s) => [s.bossPartCompletionId],
    set: "part = 'capstone'",
  },
];

const LEARNER_TABLES = TARGETS.map((x) => x.table);

async function snapshot(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const table of LEARNER_TABLES) {
    const rows = await t.admin.unsafe(
      `SELECT to_jsonb(x)::text AS r FROM skillforge.${table} x ORDER BY 1`,
    );
    out[table] = rows.map((r) => String(r.r));
  }
  return out;
}

describe("two Learners (RLS enforced for the app role)", () => {
  it("the admin connection sees both Learners' rows (the owner bypasses RLS)", async () => {
    for (const target of TARGETS) {
      for (const s of [a, b]) {
        const rows = await t.admin.unsafe(
          `SELECT 1 FROM skillforge.${target.table} WHERE ${target.where}`,
          target.params(s),
        );
        expect(rows.length, `${target.table} of ${s.learnerId}`).toBe(1);
      }
    }
  });

  it("bound as A, selecting B's rows by id returns nothing in every table", async () => {
    for (const target of TARGETS) {
      const own = await asLearner(a.learnerId, (tx) =>
        tx.unsafe(`SELECT 1 FROM skillforge.${target.table} WHERE ${target.where}`, target.params(a)),
      );
      expect(own.length, `own ${target.table}`).toBe(1);
      const foreign = await asLearner(a.learnerId, (tx) =>
        tx.unsafe(`SELECT 1 FROM skillforge.${target.table} WHERE ${target.where}`, target.params(b)),
      );
      expect(foreign.length, `B's ${target.table}`).toBe(0);
    }
  });

  it("bound as A, UPDATE and DELETE of B's rows affect 0 rows and B's data is unchanged", async () => {
    const before = await snapshot();
    for (const target of TARGETS) {
      if (target.set) {
        const updated = await asLearner(a.learnerId, (tx) =>
          tx.unsafe(
            `UPDATE skillforge.${target.table} SET ${target.set} WHERE ${target.where}`,
            target.params(b),
          ),
        );
        expect(updated.count, `update ${target.table}`).toBe(0);
      }
      const deleted = await asLearner(a.learnerId, (tx) =>
        tx.unsafe(`DELETE FROM skillforge.${target.table} WHERE ${target.where}`, target.params(b)),
      );
      expect(deleted.count, `delete ${target.table}`).toBe(0);
    }
    expect(await snapshot()).toEqual(before);
  });

  it("the Learner row has no UPDATE privilege for the app role", async () => {
    await expect(
      asLearner(a.learnerId, (tx) =>
        tx`UPDATE skillforge.learner SET created_at = now() WHERE id = ${a.learnerId}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  describe("bound as A, writes into B's data are rejected", () => {
    const rejected: [string, (tx: Sql) => Promise<unknown>][] = [
      [
        "an Adventure with learner_id = B",
        (tx) => tx`INSERT INTO skillforge.adventure
          (id, learner_id, name, goal, starting_difficulty, source, created_at, last_played_at)
          VALUES (${randomUUID()}, ${b.learnerId}, 'x', 'x', 'Beginner', 'generated', now(), now())`,
      ],
      [
        "a Learner row with another id",
        (tx) => tx`INSERT INTO skillforge.learner (id, created_at) VALUES (${randomUUID()}, now())`,
      ],
      [
        "a Skill into B's Adventure",
        (tx) => tx`INSERT INTO skillforge.skill
          (id, adventure_id, position, name, description, objectives, tier, quest_type, content_state)
          VALUES (${randomUUID()}, ${b.adventureId}, 50, 'x', 'x', ${tx.json([])}, 1, 'knowledge', 'generated')`,
      ],
      [
        "a Quest version into B's Skill",
        (tx) => tx`INSERT INTO skillforge.quest_version (id, skill_id, version, content, is_current, created_at)
          VALUES (${randomUUID()}, ${b.skillIds[0]}, 50, ${tx.json({})}, false, now())`,
      ],
      [
        "a Lesson into B's Skill",
        (tx) => tx`INSERT INTO skillforge.lesson (skill_id, body, search_phrases)
          VALUES (${b.skillIds[1]}, 'x', ${tx.json([])})`,
      ],
      [
        "a Completion into B's Skill",
        (tx) => tx`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
          VALUES (${randomUUID()}, ${b.skillIds[1]}, 'verified', now())`,
      ],
      [
        "an Attempt into B's Skill",
        (tx) => tx`INSERT INTO skillforge.attempt
          (id, skill_id, quest_version_id, shown_order, chosen_options, score, passed, created_at)
          VALUES (${randomUUID()}, ${b.skillIds[1]}, ${b.questVersionIds[1]}, ${tx.json([])}, ${tx.json([])}, 1, false, now())`,
      ],
      [
        "an Attempt on A's Skill that points at B's Quest version",
        (tx) => tx`INSERT INTO skillforge.attempt
          (id, skill_id, quest_version_id, shown_order, chosen_options, score, passed, created_at)
          VALUES (${randomUUID()}, ${a.skillIds[1]}, ${b.questVersionIds[1]}, ${tx.json([])}, ${tx.json([])}, 1, false, now())`,
      ],
      [
        "a Prerequisite linking A's Skill to B's Skill",
        (tx) => tx`INSERT INTO skillforge.prerequisite (skill_id, prerequisite_skill_id)
          VALUES (${a.skillIds[0]}, ${b.skillIds[0]})`,
      ],
      [
        "a Boss Quest version into B's Boss Quest",
        (tx) => tx`INSERT INTO skillforge.boss_quest_version (id, adventure_id, version, content, is_current, created_at)
          VALUES (${randomUUID()}, ${b.adventureId}, 50, ${tx.json({})}, false, now())`,
      ],
      [
        "a Boss Attempt into B's Boss Quest",
        (tx) => tx`INSERT INTO skillforge.boss_attempt
          (id, adventure_id, boss_quest_version_id, shown_order, chosen_options, score, passed, created_at)
          VALUES (${randomUUID()}, ${b.adventureId}, ${b.bossQuestVersionId}, ${tx.json([])}, ${tx.json([])}, 1, false, now())`,
      ],
      [
        "a Boss Attempt on A's Boss Quest that points at B's Boss version",
        (tx) => tx`INSERT INTO skillforge.boss_attempt
          (id, adventure_id, boss_quest_version_id, shown_order, chosen_options, score, passed, created_at)
          VALUES (${randomUUID()}, ${a.adventureId}, ${b.bossQuestVersionId}, ${tx.json([])}, ${tx.json([])}, 1, false, now())`,
      ],
      [
        "a Boss part completion into B's Boss Quest",
        (tx) => tx`INSERT INTO skillforge.boss_part_completion (id, adventure_id, part, completed_at)
          VALUES (${randomUUID()}, ${b.adventureId}, 'capstone', now())`,
      ],
      [
        "a usage row attributed to B",
        (tx) => tx`INSERT INTO skillforge.ai_usage (id, created_at, provider, model, call_kind, learner_id)
          VALUES (${randomUUID()}, now(), 'fixture', 'm', 'outline', ${b.learnerId})`,
      ],
    ];

    for (const [name, run] of rejected) {
      it(`rejects ${name}`, async () => {
        await expect(asLearner(a.learnerId, run)).rejects.toMatchObject({ code: "42501" });
      });
    }
  });

  it("bound as A, A can write into A's own Adventure (the policies are not just deny-all)", async () => {
    const extraSkill = randomUUID();
    await asLearner(a.learnerId, async (tx) => {
      await tx`INSERT INTO skillforge.skill
        (id, adventure_id, position, name, description, objectives, tier, quest_type, content_state)
        VALUES (${extraSkill}, ${a.adventureId}, 50, 'x', 'x', ${tx.json([])}, 1, 'knowledge', 'generated')`;
      await tx`INSERT INTO skillforge.attempt
        (id, skill_id, quest_version_id, shown_order, chosen_options, score, passed, created_at)
        VALUES (${randomUUID()}, ${extraSkill}, ${a.questVersionIds[0]}, ${tx.json([])}, ${tx.json([])}, 1, false, now())`;
      await tx`INSERT INTO skillforge.ai_usage (id, created_at, provider, model, call_kind, learner_id)
        VALUES (${randomUUID()}, now(), 'fixture', 'm', 'outline', ${a.learnerId})`;
    });
    const rows = await t.admin`SELECT 1 FROM skillforge.skill WHERE id = ${extraSkill}`;
    expect(rows.length).toBe(1);
    await t.admin`DELETE FROM skillforge.skill WHERE id = ${extraSkill}`;
  });

  it("with no Learner bound (or an empty one), every Learner table returns 0 rows", async () => {
    for (const table of LEARNER_TABLES) {
      const unbound = await t.app.begin((tx) =>
        tx.unsafe(`SELECT count(*)::int AS n FROM skillforge.${table}`),
      );
      expect(unbound[0].n, `unbound ${table}`).toBe(0);
      const empty = await asLearner("", (tx) =>
        tx.unsafe(`SELECT count(*)::int AS n FROM skillforge.${table}`),
      );
      expect(empty[0].n, `empty ${table}`).toBe(0);
    }
  });

  it("with no Learner bound, inserts are rejected (fails closed)", async () => {
    await expect(
      t.app`INSERT INTO skillforge.learner (id, created_at) VALUES (${randomUUID()}, now())`,
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      t.app`INSERT INTO skillforge.adventure
        (id, learner_id, name, goal, starting_difficulty, source, created_at, last_played_at)
        VALUES (${randomUUID()}, ${a.learnerId}, 'x', 'x', 'Beginner', 'generated', now(), now())`,
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("current_learner_id() is NULL when unset or empty and the binding ends at COMMIT", async () => {
    const [unset] = await t.app`SELECT skillforge.current_learner_id() AS id`;
    expect(unset.id).toBeNull();

    const [first] = await t.app.begin(async (tx) => {
      await bindLearner(tx, a.learnerId);
      return tx`SELECT skillforge.current_learner_id() AS id, pg_backend_pid() AS pid`;
    });
    expect(first.id).toBe(a.learnerId);

    // The single app connection is reused: same backend, no Learner bound.
    const [second] = await t.app.begin(async (tx) =>
      tx`SELECT skillforge.current_learner_id() AS id, pg_backend_pid() AS pid,
        (SELECT count(*)::int FROM skillforge.adventure) AS adventures`,
    );
    expect(second.pid).toBe(first.pid);
    expect(second.id).toBeNull();
    expect(second.adventures).toBe(0);

    const [empty] = await asLearner("", (tx) => tx`SELECT skillforge.current_learner_id() AS id`);
    expect(empty.id).toBeNull();
  });

  it("a rolled-back transaction does not leave the Learner bound", async () => {
    await expect(
      t.app.begin(async (tx) => {
        await bindLearner(tx, a.learnerId);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    const [row] = await t.app`SELECT skillforge.current_learner_id() AS id`;
    expect(row.id).toBeNull();
  });

  it("the global accounting tables allow only what the code does", async () => {
    const day = `test-${randomUUID()}`;
    // The global counters, the spend total, the disable flag, the per-Learner
    // counters and the leases are reachable only through the functions.
    for (const table of ["ai_call_counter", "ai_learner_counter", "ai_control", "ai_lease"]) {
      await expect(
        t.app.unsafe(`SELECT * FROM skillforge.${table}`),
      ).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      t.app`INSERT INTO skillforge.ai_call_counter (day, calls) VALUES (${day}, 1)`,
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      t.app`UPDATE skillforge.ai_call_counter SET spend_usd = 0`,
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      t.app`UPDATE skillforge.ai_control SET disabled = true`,
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      t.app`UPDATE skillforge.ai_lease SET valid_until = now()`,
    ).rejects.toMatchObject({ code: "42501" });
    // The reservation function works and is the way in.
    const [reserved] = await t.app`SELECT skillforge.ai_reserve_call(${day}, 5, 5, 3.0) AS r`;
    expect(reserved.r).toBe("ok");
    const rows = await t.admin`SELECT calls FROM skillforge.ai_call_counter WHERE day = ${day}`;
    expect(rows[0].calls).toBe(1);
    await t.admin`DELETE FROM skillforge.ai_call_counter WHERE day = ${day}`;

    await t.app`INSERT INTO skillforge.ai_usage (id, created_at, provider, model, call_kind)
      VALUES (${randomUUID()}, now(), 'fixture', 'm', 'outline')`;
    await expect(t.app`SELECT * FROM skillforge.ai_usage`).rejects.toMatchObject({ code: "42501" });
    await expect(t.app`DELETE FROM skillforge.ai_usage`).rejects.toMatchObject({ code: "42501" });
    await expect(t.app`DELETE FROM skillforge.ai_call_counter`).rejects.toMatchObject({ code: "42501" });
  });

  it("the app role is least-privileged and PUBLIC holds nothing", async () => {
    const [role] = await t.admin`
      SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
      FROM pg_roles WHERE rolname = 'skillforge_app'`;
    expect(role).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
    });

    const owned = await t.admin`
      SELECT c.relname AS name FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'skillforge' AND c.relowner = 'skillforge_app'::regrole
      UNION ALL SELECT p.proname FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'skillforge' AND p.proowner = 'skillforge_app'::regrole
      UNION ALL SELECT nspname FROM pg_namespace
      WHERE nspname = 'skillforge' AND nspowner = 'skillforge_app'::regrole`;
    expect(owned).toEqual([]);

    const schemaPublic = await t.admin`
      SELECT 1 FROM pg_namespace n, aclexplode(n.nspacl) a
      WHERE n.nspname = 'skillforge' AND a.grantee = 0`;
    expect(schemaPublic).toEqual([]);
    const relationPublic = await t.admin`
      SELECT c.relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) a
      WHERE n.nspname = 'skillforge' AND a.grantee = 0`;
    expect(relationPublic).toEqual([]);
    // A function with no explicit ACL is executable by PUBLIC, so none may be NULL.
    const functionPublic = await t.admin`
      SELECT p.proname FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'skillforge'
        AND (p.proacl IS NULL
          OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))`;
    expect(functionPublic).toEqual([]);

    // Only SELECT/INSERT/UPDATE/DELETE on tables, and nothing on the migration record.
    const privileges = await t.admin`
      SELECT c.relname, a.privilege_type
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) a
      WHERE n.nspname = 'skillforge' AND a.grantee = 'skillforge_app'::regrole`;
    expect(privileges.every((p) => ["SELECT", "INSERT", "UPDATE", "DELETE"].includes(p.privilege_type))).toBe(true);
    expect(privileges.some((p) => p.relname === "_migration")).toBe(false);
    await expect(t.app`SELECT * FROM skillforge._migration`).rejects.toMatchObject({ code: "42501" });

    // RLS is enabled on every table in the schema.
    const noRls = await t.admin`
      SELECT c.relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'skillforge' AND c.relkind = 'r'
        AND NOT c.relrowsecurity`;
    expect(noRls).toEqual([]);
  });

  it("the app role cannot create objects or change the schema", async () => {
    await expect(t.app`CREATE TABLE skillforge.evil (x int)`).rejects.toMatchObject({ code: "42501" });
    await expect(t.app`ALTER TABLE skillforge.adventure DISABLE ROW LEVEL SECURITY`).rejects.toThrow();
  });
});
