import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ENV, type AiLogger } from "../ai/config";
import { createFixtureModel } from "../ai/fixture-model";
import { createAiRuntime, defaultFactories, type AiRuntime } from "../ai/runtime";
import {
  adventure,
  attempt,
  completion,
  lesson,
  prerequisite,
  questVersion,
  skill,
} from "../db/schema";
import { createTestDatabase, learnerContext, resetAiUsage, type TestDatabase } from "../test-support";
import { getAdventure, getDashboard } from "./adventures";
import {
  completeCapstone,
  getBossAttemptHistory,
  getBossCompletedResults,
  openBossQuest,
  startBossAttempt,
  submitBossAttempt,
} from "./boss-quest";
import { deleteAdventure, editSkill, previewAdventureDeletion, renameAdventure } from "./editing";
import { generateAdventure } from "./generate-adventure";
import {
  getAttemptHistory,
  getCompletedResults,
  openSkill,
  startAttempt,
  submitAttempt,
} from "./knowledge-quest";
import { completePracticalQuest } from "./practical-quest";
import { prefetchNextSkill } from "./prefetch-next-skill";
import { regenerateQuest } from "./regenerate-quest";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

// What ticket 02 adds on real PostgreSQL: Learner binding, no transaction open
// during an AI call, all-or-nothing writes, Regeneration races, and two Learners.

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const GOAL = "Learn chess fixture:valid-tree";
const logger: AiLogger = { warn: () => undefined };

let t: TestDatabase;
let a: UseCaseContext;
let b: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  a = await learnerContext(t, "learner-a");
  b = await learnerContext(t, "learner-b");
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM adventure`);
  await resetAiUsage(t.db);
});

async function start(ctx: UseCaseContext) {
  const r = await startAdventure(ctx, { starterTreeId: "sample-git-basics" });
  if (!r.ok) throw new Error(r.error.message);
  return r.value.adventureId;
}

async function skillsOf(adventureId: string) {
  return t.db.select().from(skill).where(eq(skill.adventureId, adventureId)).orderBy(skill.position);
}

/** Sessions of the app role that are inside a transaction right now. */
async function openAppTransactions(): Promise<number> {
  const [row] = await t.pg.admin`
    SELECT count(*)::int AS n FROM pg_stat_activity
    WHERE datname = current_database() AND usename = 'skillforge_app'
      AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`;
  return Number(row.n);
}

describe("Learner-bound transactions", () => {
  it("a query outside a Learner-bound transaction sees no Learner data", async () => {
    await start(a);
    // The same app-role pool, but no transaction and no bound Learner.
    expect(await t.appDb.select().from(adventure)).toEqual([]);
    expect(await t.appDb.select().from(skill)).toEqual([]);
    // Bound to the Learner, the data is there.
    expect(await a.tx((tx) => tx.select().from(adventure))).toHaveLength(1);
    // Bound to another Learner, it is not.
    expect(await b.tx((tx) => tx.select().from(adventure))).toEqual([]);
  });

  it("does not leak the binding to the next user of a pooled connection", async () => {
    await start(a);
    for (let i = 0; i < 20; i++) await a.tx((tx) => tx.select().from(adventure));
    const unbound = await Promise.all(
      Array.from({ length: 10 }, () => t.appDb.select().from(adventure)),
    );
    for (const rows of unbound) expect(rows).toEqual([]);
  });
});

describe("no AI provider call while a transaction is open", () => {
  it("holds for Adventure generation, first-open Skill and Boss content, and Regeneration", async () => {
    const observed: { call: number; open: number }[] = [];
    const runtime: AiRuntime = createAiRuntime({
      db: t.appDb,
      env: FIXTURE_ENV,
      logger,
      factories: {
        ...defaultFactories,
        fixture: () => {
          const model = createFixtureModel();
          const generate = model.doGenerate.bind(model);
          model.doGenerate = async (options) => {
            // Asserted inside the provider call, from the owner connection.
            observed.push({ call: observed.length + 1, open: await openAppTransactions() });
            return generate(options);
          };
          return model;
        },
      },
    });

    const made = await generateAdventure(a, { goal: GOAL, startingDifficulty: "Beginner" }, { runtime, logger });
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const { adventureId } = made.value;
    const skills = await skillsOf(adventureId);
    const afterOutline = observed.length;

    const opened = await openSkill(a, { skillId: skills[0].id, adventureId }, { runtime, logger });
    expect(opened.ok && opened.value.state).toBe("available");
    const afterSkill = observed.length;
    expect(afterSkill).toBeGreaterThan(afterOutline);

    const regenerated = await regenerateQuest(a, { skillId: skills[0].id, adventureId }, { runtime, logger });
    expect(regenerated).toMatchObject({ ok: true, value: { status: "regenerated" } });
    const afterRegeneration = observed.length;
    expect(afterRegeneration).toBeGreaterThan(afterSkill);

    // Complete every Skill (owner connection) so the Boss Quest opens and generates.
    await t.db.insert(completion).values(
      skills.map((s) => ({ id: randomUUID(), skillId: s.id, kind: "verified" as const, completedAt: new Date() })),
    );
    const boss = await openBossQuest(a, { adventureId }, { runtime, logger });
    expect(boss.ok && boss.value.state).toBe("available");
    expect(observed.length).toBeGreaterThan(afterRegeneration);

    expect(observed.every((o) => o.open === 0), JSON.stringify(observed)).toBe(true);
  });
});

describe("every former batch is one transaction", () => {
  async function withFailingInsert(table: string, run: () => Promise<void>) {
    await t.db.execute(sql.raw(`CREATE FUNCTION skillforge.refuse() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$`));
    await t.db.execute(
      sql.raw(`CREATE TRIGGER refuse BEFORE INSERT ON skillforge.${table}
        FOR EACH ROW EXECUTE FUNCTION skillforge.refuse()`),
    );
    try {
      await run();
    } finally {
      await t.db.execute(sql.raw(`DROP TRIGGER refuse ON skillforge.${table}`));
      await t.db.execute(sql.raw("DROP FUNCTION skillforge.refuse()"));
    }
  }

  it("starting a Starter Tree writes all of its rows or none", async () => {
    await withFailingInsert("boss_quest_version", async () => {
      await expect(startAdventure(a, { starterTreeId: "sample-git-basics" })).rejects.toThrow();
    });
    for (const table of [adventure, skill, prerequisite, lesson, questVersion]) {
      expect(await t.db.select().from(table)).toEqual([]);
    }
  });

  it("a Practical Completion writes the Completion and the last-played time, or neither", async () => {
    const adventureId = await start(a);
    const skills = await skillsOf(adventureId);
    const target = skills.find((s) => s.questType === "practical")!;
    // Complete every other Skill (owner connection) so the target is Available.
    await t.db.insert(completion).values(
      skills
        .filter((s) => s.id !== target.id)
        .map((s) => ({ id: randomUUID(), skillId: s.id, kind: "verified" as const, completedAt: new Date() })),
    );
    const [before] = await t.db.select().from(adventure).where(eq(adventure.id, adventureId));
    await t.db.execute(sql.raw(`CREATE FUNCTION skillforge.refuse() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$`));
    await t.db.execute(
      sql.raw(`CREATE TRIGGER refuse BEFORE UPDATE ON skillforge.adventure
        FOR EACH ROW EXECUTE FUNCTION skillforge.refuse()`),
    );
    try {
      await expect(
        completePracticalQuest(a, { skillId: target.id, adventureId, confirmed: true }),
      ).rejects.toThrow();
    } finally {
      await t.db.execute(sql.raw("DROP TRIGGER refuse ON skillforge.adventure"));
      await t.db.execute(sql.raw("DROP FUNCTION skillforge.refuse()"));
    }
    const done = await t.db.select().from(completion).where(eq(completion.skillId, target.id));
    expect(done).toEqual([]);
    const [after] = await t.db.select().from(adventure).where(eq(adventure.id, adventureId));
    expect(after.lastPlayedAt).toEqual(before.lastPlayedAt);
    expect(await t.db.select().from(attempt)).toEqual([]);
    // Without the failure, both land.
    const ok = await completePracticalQuest(a, { skillId: target.id, adventureId, confirmed: true });
    expect(ok.ok).toBe(true);
  });
});

describe("Regeneration under contention", () => {
  const runtime = () => createAiRuntime({ db: t.appDb, env: FIXTURE_ENV, logger });

  async function openedFirstSkill() {
    const rt = runtime();
    const made = await generateAdventure(a, { goal: GOAL, startingDifficulty: "Beginner" }, { runtime: rt, logger });
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const { adventureId } = made.value;
    const [first] = await skillsOf(adventureId);
    const opened = await openSkill(a, { skillId: first.id, adventureId }, { runtime: rt, logger });
    if (!opened.ok || opened.value.state !== "available") throw new Error("Expected available.");
    return { adventureId, skillId: first.id };
  }

  const versions = (skillId: string) =>
    t.db.select().from(questVersion).where(eq(questVersion.skillId, skillId)).orderBy(questVersion.version);

  it("racing a Completion: the Completed Skill keeps its one current Quest version", async () => {
    const { adventureId, skillId } = await openedFirstSkill();
    const [previous] = await versions(skillId);
    const holder = t.pg.connectAdmin(1);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let inserted!: () => void;
    const insertedRow = new Promise<void>((resolve) => (inserted = resolve));
    // The Completion is written but not committed: it holds the Skill row.
    const completing = holder.begin(async (tx) => {
      await tx`INSERT INTO skillforge.completion (id, skill_id, kind, completed_at)
        VALUES (${randomUUID()}, ${skillId}, 'verified', now())`;
      inserted();
      await held;
    });
    await insertedRow;

    const regenerating = regenerateQuest(a, { skillId, adventureId }, { runtime: runtime(), logger });
    // Wait until the Regeneration is blocked on the Skill's row lock (not a timer).
    await expect
      .poll(async () => {
        const [row] = await t.pg.admin`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND usename = 'skillforge_app'
            AND wait_event_type = 'Lock'`;
        return Number(row.n);
      })
      .toBeGreaterThan(0);
    release();
    await completing;

    expect(await regenerating).toMatchObject({ ok: false, error: { code: "skill_completed" } });
    const rows = await versions(skillId);
    expect(rows.map((v) => [v.version, v.isCurrent])).toEqual([[1, true]]);
    expect(rows[0].id).toBe(previous.id);
  });

  it("two simultaneous Regenerations: exactly one new version, never zero current", async () => {
    const { adventureId, skillId } = await openedFirstSkill();
    const results = await Promise.all([
      regenerateQuest(a, { skillId, adventureId }, { runtime: runtime(), logger }),
      regenerateQuest(a, { skillId, adventureId }, { runtime: runtime(), logger }),
    ]);
    expect(results.filter((r) => r.ok && r.value.status === "regenerated")).toHaveLength(1);
    // The other is refused: busy (one generation per Learner at a time) or, if
    // it got a slot after the first finished, a stale-version conflict.
    const loser = results.find((r) => !(r.ok && r.value.status === "regenerated"));
    expect(loser).toBeDefined();
    if (loser?.ok) {
      expect(loser.value).toMatchObject({ status: "failed", failureType: "busy" });
    } else {
      expect(loser).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
    const rows = await versions(skillId);
    expect(rows.map((v) => [v.version, v.isCurrent])).toEqual([
      [1, false],
      [2, true],
    ]);
  });
});

describe("two Learners", () => {
  it("start the same Starter Tree independently, and Completions change only their own XP", async () => {
    const idA = await start(a);
    const idB = await start(b);
    expect(idA).not.toBe(idB);
    const skillsA = await skillsOf(idA);
    const skillsB = await skillsOf(idB);
    expect(skillsA.map((s) => s.id).filter((id) => skillsB.some((s) => s.id === id))).toEqual([]);

    const xp = async (ctx: UseCaseContext) => {
      const d = await getDashboard(ctx);
      if (!d.ok) throw new Error(d.error.message);
      return d.value;
    };
    const beforeB = await xp(b);
    const first = skillsA[0];
    await t.db.insert(completion).values({
      id: randomUUID(),
      skillId: first.id,
      kind: "verified",
      completedAt: new Date(),
    });
    const afterA = await xp(a);
    expect(afterA.totalXp).toBeGreaterThan(0);
    expect(await xp(b)).toEqual(beforeB);
    expect(afterA.adventures.map((x) => x.id)).toEqual([idA]);
  });

  it("every use case called with A's context and B's ids is not found and changes nothing", async () => {
    await start(a);
    const idB = await start(b);
    const [skillB] = await skillsOf(idB);
    const snapshot = async () => ({
      adventures: await t.db.select().from(adventure).where(eq(adventure.id, idB)),
      skills: await skillsOf(idB),
      completions: await t.db.select().from(completion),
      attempts: await t.db.select().from(attempt),
    });
    const before = await snapshot();
    const ids = { skillId: skillB.id, adventureId: idB };

    const results = await Promise.all([
      getAdventure(a, { adventureId: idB }),
      openSkill(a, ids),
      startAttempt(a, ids),
      submitAttempt(a, { skillId: skillB.id, questVersionId: "x", shownOrder: [], answers: [] }),
      getAttemptHistory(a, ids),
      getCompletedResults(a, ids),
      completePracticalQuest(a, { ...ids, confirmed: true }),
      regenerateQuest(a, ids),
      renameAdventure(a, { adventureId: idB, name: "Hijacked" }),
      editSkill(a, { ...ids, name: "Hijacked", description: "Hijacked" }),
      previewAdventureDeletion(a, { adventureId: idB }),
      deleteAdventure(a, { adventureId: idB, confirmed: true }),
      openBossQuest(a, { adventureId: idB }),
      startBossAttempt(a, { adventureId: idB }),
      submitBossAttempt(a, { adventureId: idB, questVersionId: "x", shownOrder: [], answers: [] }),
      completeCapstone(a, { adventureId: idB, confirmed: true }),
      getBossCompletedResults(a, { adventureId: idB }),
      getBossAttemptHistory(a, { adventureId: idB }),
    ]);
    for (const [i, r] of results.entries()) {
      expect(r, `use case #${i}`).toMatchObject({ ok: false, error: { code: "not_found" } });
    }
    expect(await snapshot()).toEqual(before);
  });

  it("prefetch with A's context and B's ids does nothing, and writes for B's own", async () => {
    let calls = 0;
    const runtime = createAiRuntime({
      db: t.appDb,
      env: { ...FIXTURE_ENV, [ENV.prefetch]: "next-skill" },
      logger,
      factories: {
        ...defaultFactories,
        fixture: () => {
          const model = createFixtureModel();
          const generate = model.doGenerate.bind(model);
          model.doGenerate = async (options) => {
            calls += 1;
            return generate(options);
          };
          return model;
        },
      },
    });
    const made = await generateAdventure(
      b,
      { goal: GOAL, startingDifficulty: "Beginner" },
      { runtime, logger },
    );
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const idB = made.value.adventureId;
    const [first] = await skillsOf(idB);
    const ids = { skillId: first.id, adventureId: idB };
    expect((await openSkill(b, ids, { runtime, logger })).ok).toBe(true);
    const snapshot = async () => ({
      skills: await skillsOf(idB),
      lessons: await t.db.select().from(lesson),
      quests: await t.db.select().from(questVersion),
    });
    const before = await snapshot();
    const callsBefore = calls;

    await prefetchNextSkill(a, ids, { runtime, logger });

    expect(calls).toBe(callsBefore);
    expect(await snapshot()).toEqual(before);
    // The same call by B does prefetch, so the silence above was the ownership check.
    await prefetchNextSkill(b, ids, { runtime, logger });
    expect(calls).toBe(callsBefore + 1);
  });
});
