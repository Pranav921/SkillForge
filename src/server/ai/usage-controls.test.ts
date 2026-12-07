import { MockLanguageModelV4 } from "ai/test";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeSkillContent } from "@/domain/content/fixtures";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import { openDatabase } from "../db/client";
import { skill } from "../db/schema";
import { contextFor } from "../learner";
import {
  createTestDatabase,
  learnerContext,
  localContext,
  resetAiUsage,
  TEST_AI_PRICES,
  type TestDatabase,
} from "../test-support";
import { getAdventure } from "../use-cases/adventures";
import { generateAdventure } from "../use-cases/generate-adventure";
import { openSkill, startAttempt, submitAttempt } from "../use-cases/knowledge-quest";
import { startAdventure } from "../use-cases/starter-trees";
import { ENV, type AiLogger } from "./config";
import { reserveAiCall, txRunner, type CallLimits } from "./daily-cap";
import type { AiLanguageModel } from "./fixture-model";
import { FAILURE_MESSAGES, generateContent } from "./pipeline";
import { createAiRuntime, defaultFactories, type AiRuntime } from "./runtime";

// Ticket 03 on real PostgreSQL, connected as the least-privileged app role:
// atomic reservations, concurrency slots, distributed single-flight, estimated
// spend, the emergency disable, and Starter Trees staying available.

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const NOW = new Date("2026-03-01T12:00:00Z");
const DAY = "2026-03-01";
const logger: AiLogger = { warn: () => undefined };

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM adventure`);
  await resetAiUsage(t.db);
  await t.db.execute(sql`DELETE FROM ai_usage`);
});

const LIMITS: CallLimits = { globalCap: 150, learnerCap: 25, budgetUsd: 3 };

/** Reserves one call as `learnerId` (a Learner-bound transaction), on its own connection. */
function reserve(learnerId: string, limits: Partial<CallLimits> = {}) {
  return reserveAiCall(txRunner(t.appDb, learnerId), { ...LIMITS, ...limits }, NOW);
}

async function learners(...ids: string[]) {
  for (const id of ids) await learnerContext(t, id);
}

async function globalRow() {
  const rows = await t.pg.admin`
    SELECT calls, spend_usd::float8 AS spend FROM skillforge.ai_call_counter WHERE day = ${DAY}`;
  return rows[0] as { calls: number; spend: number } | undefined;
}

async function learnerCalls(id: string) {
  const rows = await t.pg.admin`
    SELECT calls FROM skillforge.ai_learner_counter WHERE day = ${DAY} AND learner_id = ${id}`;
  return rows[0]?.calls as number | undefined;
}

async function slotCount() {
  const rows = await t.pg.admin`SELECT count(*)::int AS n FROM skillforge.ai_lease WHERE kind = 'slot'`;
  return rows[0].n as number;
}

describe("reservations", () => {
  it("defaults to 25 calls per Learner a day, and refuses the 26th", async () => {
    const config = createAiRuntime({ db: t.appDb, env: FIXTURE_ENV, logger }).config.settings;
    expect(config.dailyCapPerLearner).toBe(25);
    await learners("learner-a");
    const results = [];
    for (let i = 0; i < 26; i++) {
      results.push(await reserve("learner-a", { learnerCap: config.dailyCapPerLearner }));
    }
    expect(results.filter((r) => r.ok)).toHaveLength(25);
    expect(results[25]).toEqual({ ok: false, reason: "learner_cap" });
  });

  it("lets exactly K of more than K simultaneous reservations proceed, per Learner", async () => {
    await learners("learner-a");
    const results = await Promise.all(
      Array.from({ length: 14 }, () => reserve("learner-a", { learnerCap: 4 })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(4);
    expect(await learnerCalls("learner-a")).toBe(4);
    expect(await globalRow()).toMatchObject({ calls: 4 });
  });

  it("lets exactly K of more than K simultaneous reservations proceed, globally", async () => {
    await learners("learner-a", "learner-b");
    const results = await Promise.all(
      Array.from({ length: 16 }, (_, i) =>
        reserve(i % 2 === 0 ? "learner-a" : "learner-b", { globalCap: 5 }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "global_cap")).toBe(true);
    expect(await globalRow()).toMatchObject({ calls: 5 });
  });

  it("keeps two Learners' counters independent while the global one counts both", async () => {
    await learners("learner-a", "learner-b");
    for (let i = 0; i < 2; i++) {
      expect(await reserve("learner-a", { learnerCap: 2 })).toEqual({ ok: true });
    }
    expect(await reserve("learner-a", { learnerCap: 2 })).toEqual({
      ok: false,
      reason: "learner_cap",
    });
    expect(await reserve("learner-b", { learnerCap: 2 })).toEqual({ ok: true });
    expect(await learnerCalls("learner-a")).toBe(2);
    expect(await learnerCalls("learner-b")).toBe(1);
    expect(await globalRow()).toMatchObject({ calls: 3 });
  });

  it("reserves nothing when a check fails", async () => {
    await learners("learner-a");
    expect(await reserve("learner-a", { learnerCap: 0 })).toEqual({
      ok: false,
      reason: "learner_cap",
    });
    expect(await learnerCalls("learner-a")).toBe(0);
    expect((await globalRow())?.calls ?? 0).toBe(0);
  });

  it("refuses every call when the budget is 0", async () => {
    await learners("learner-a");
    expect(await reserve("learner-a", { budgetUsd: 0 })).toEqual({ ok: false, reason: "budget" });
  });

  it("adds each call's estimated cost to the day's total and its usage row", async () => {
    await learners("learner-a");
    const ctx = await learnerContext(t, "learner-a");
    const runtime = createAiRuntime({
      db: t.appDb,
      env: {
        ...FIXTURE_ENV,
        [ENV.prices]: JSON.stringify({ fixture: { inputPerMTok: 1_000_000, outputPerMTok: 1_000_000 } }),
      },
      logger,
      now: () => NOW,
    }).forLearner(ctx.learner.id);
    await runtime.recordUsage("outline", { inputTokens: 1, outputTokens: 1 });
    expect(await globalRow()).toMatchObject({ spend: 2 });
    const rows = await t.pg.admin`SELECT learner_id, estimated_cost_usd::float8 AS cost FROM skillforge.ai_usage`;
    expect(rows.map((r) => [r.learner_id, r.cost])).toEqual([["learner-a", 2]]);
  });

  it("refuses once the day's estimated spend reaches the budget", async () => {
    await learners("learner-a");
    await t.pg.admin`
      INSERT INTO skillforge.ai_call_counter (day, calls, spend_usd) VALUES (${DAY}, 1, 3.5)`;
    expect(await reserve("learner-a", { budgetUsd: 3 })).toEqual({ ok: false, reason: "budget" });
    expect(await reserve("learner-a", { budgetUsd: 4 })).toEqual({ ok: true });
  });

  it("refuses while the database pause flag is set, and resumes when it is cleared", async () => {
    await learners("learner-a");
    await t.pg.admin`UPDATE skillforge.ai_control SET disabled = true`;
    expect(await reserve("learner-a")).toEqual({ ok: false, reason: "paused" });
    expect((await globalRow())?.calls ?? 0).toBe(0);
    await t.pg.admin`UPDATE skillforge.ai_control SET disabled = false`;
    expect(await reserve("learner-a")).toEqual({ ok: true });
  });
});

describe("concurrency slots", () => {
  function slotsFor(learnerId: string, env: Record<string, string> = {}): AiRuntime {
    return createAiRuntime({
      db: t.appDb,
      env: { ...FIXTURE_ENV, ...env },
      logger,
    }).forLearner(learnerId);
  }

  it("allows one generation per Learner at a time by default, under simultaneous requests", async () => {
    await learners("learner-a");
    const runtime = slotsFor("learner-a");
    const held = await Promise.all(Array.from({ length: 6 }, () => runtime.acquireSlot()));
    expect(held.filter((s) => s !== null)).toHaveLength(1);
    expect(await slotCount()).toBe(1);
  });

  it("allows 3 in total across Learners by default", async () => {
    const ids = ["l1", "l2", "l3", "l4", "l5"];
    await learners(...ids);
    const held = await Promise.all(ids.map((id) => slotsFor(id).acquireSlot()));
    expect(held.filter((s) => s !== null)).toHaveLength(3);
  });

  it("frees the slot on release, and recovers after expiry", async () => {
    await learners("learner-a");
    const runtime = slotsFor("learner-a");
    const first = await runtime.acquireSlot();
    expect(first).not.toBeNull();
    expect(await runtime.acquireSlot()).toBeNull();
    await first!.release();
    const second = await runtime.acquireSlot();
    expect(second).not.toBeNull();
    // The holder's function was cut off: it never releases, and the lease lapses.
    expect(await runtime.acquireSlot()).toBeNull();
    await t.pg.admin`UPDATE skillforge.ai_lease SET valid_until = now() - interval '1 second'`;
    expect(await runtime.acquireSlot()).not.toBeNull();
  });

  it("answers busy without a provider call, and releases on success, failure and abort", async () => {
    await learners("learner-a");
    const runtime = slotsFor("learner-a");
    const outline = (scenario: string) =>
      ({ kind: "outline", goal: `Learn chess fixture:${scenario}` }) as const;

    const held = await runtime.acquireSlot();
    const busy = await generateContent(runtime, outline("valid-tree"), { logger });
    expect(busy).toMatchObject({ status: "failure", failure: { type: "busy" }, calls: 0 });
    expect(runtime.fixture!.callCount).toBe(0);
    await held!.release();

    const ok = await generateContent(runtime, outline("valid-tree"), { logger });
    expect(ok.status).toBe("ok");
    expect(await slotCount()).toBe(0);

    const failed = await generateContent(runtime, outline("rate-limit"), { logger });
    expect(failed).toMatchObject({ status: "failure", failure: { type: "rate_limited" } });
    expect(await slotCount()).toBe(0);

    const controller = new AbortController();
    const slow = generateContent(runtime, outline("slow"), {
      logger,
      abortSignal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await slotCount()).toBe(1);
    controller.abort();
    expect(await slow).toMatchObject({ status: "failure", failure: { type: "cancelled" } });
    expect(await slotCount()).toBe(0);
  });
});

describe("a runtime with no Learner", () => {
  it("takes a global slot, answers busy when they are full, and releases it", async () => {
    await learners("learner-a");
    const env = { ...FIXTURE_ENV, [ENV.maxConcurrent]: "1" };
    const unbound = createAiRuntime({ db: t.appDb, env, logger });
    const request = { kind: "outline", goal: "Learn chess fixture:valid-tree" } as const;

    const held = await unbound.forLearner("learner-a").acquireSlot();
    const busy = await generateContent(unbound, request, { logger });
    expect(busy).toMatchObject({ status: "failure", failure: { type: "busy" }, calls: 0 });
    expect(unbound.fixture!.callCount).toBe(0);
    await held!.release();

    expect((await generateContent(unbound, request, { logger })).status).toBe("ok");
    expect(await slotCount()).toBe(0);
  });
});

describe("limits reach the pipeline as fixed messages, with nothing sent", () => {
  async function outcome(env: Record<string, string>, pause = false) {
    await learners("learner-a");
    if (pause) await t.pg.admin`UPDATE skillforge.ai_control SET disabled = true`;
    const runtime = createAiRuntime({
      db: t.appDb,
      env: { ...FIXTURE_ENV, ...env },
      logger,
    }).forLearner("learner-a");
    const result = await generateContent(
      runtime,
      { kind: "outline", goal: "Learn chess fixture:valid-tree" },
      { logger },
    );
    return { result, runtime };
  }

  it.each([
    ["the Learner's daily limit", { [ENV.dailyCapPerLearner]: "0" }, false, "learner_cap_reached"],
    ["the site's daily limit", { [ENV.dailyCap]: "0" }, false, "daily_cap_reached"],
    ["the site's budget", { [ENV.dailyBudgetUsd]: "0" }, false, "daily_cap_reached"],
    ["the database pause flag", {}, true, "ai_paused"],
    ["SKILLFORGE_AI_DISABLED", { [ENV.disabled]: "1" }, false, "ai_paused"],
  ] as const)("%s", async (_name, env, pause, type) => {
    const { result, runtime } = await outcome(env, pause);
    expect(result).toMatchObject({ status: "failure", failure: { type } });
    expect(FAILURE_MESSAGES[type]).toContain("Starter Trees still work");
    expect(runtime.fixture?.callCount ?? 0).toBe(0);
  });

  it("names the UTC reset for the Learner's limit, and reveals no number", () => {
    const message = FAILURE_MESSAGES.learner_cap_reached;
    expect(message).toContain("midnight UTC");
    expect(message).not.toMatch(/\d/);
    expect(FAILURE_MESSAGES.daily_cap_reached).not.toMatch(/\d/);
    expect(FAILURE_MESSAGES.ai_paused).not.toMatch(/\d/);
  });
});

describe("distributed single-flight", () => {
  /** Two separate database pools, as two serverless instances would have. */
  function twoInstances(model: MockLanguageModelV4) {
    const pools = [openDatabase(t.pg.appUrl, { max: 4 }), openDatabase(t.pg.appUrl, { max: 4 })];
    const runtimes = pools.map((pool) =>
      createAiRuntime({
        db: pool.db,
        env: {
          [ENV.provider]: "gemini",
          [ENV.geminiApiKey]: "fake-key",
          [ENV.prices]: TEST_AI_PRICES,
        },
        logger,
        factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
      }),
    );
    return { pools, runtimes };
  }

  function gatedModel() {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        await gate;
        return {
          content: [{ type: "text" as const, text: JSON.stringify(makeSkillContent("knowledge")) }],
          finishReason: { unified: "stop" as const, raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 1, text: 1, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });
    return { model, release: () => release() };
  }

  async function newAdventure() {
    const ctx = await localContext(t.db);
    const runtime = createAiRuntime({ db: t.appDb, env: FIXTURE_ENV, logger });
    const made = await generateAdventure(
      ctx,
      { goal: "Learn chess fixture:valid-tree", startingDifficulty: "Beginner" },
      { runtime, logger },
    );
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const [first] = await t.db
      .select()
      .from(skill)
      .where(eq(skill.adventureId, made.value.adventureId))
      .orderBy(skill.position);
    await resetAiUsage(t.db);
    return { ctx, adventureId: made.value.adventureId, skillId: first.id };
  }

  it("makes one provider call for two first opens through two separate pools", async () => {
    const { ctx, adventureId, skillId } = await newAdventure();
    const { model, release } = gatedModel();
    const { pools, runtimes } = twoInstances(model);
    try {
      const wait = { maxMs: 15_000, pollMs: 50 };
      const opens = pools.map((pool, i) =>
        openSkill(
          contextFor(pool.db, ctx.learner),
          { skillId, adventureId },
          { runtime: runtimes[i], logger, wait },
        ),
      );
      await expect.poll(() => model.doGenerateCalls.length).toBe(1);
      // The second instance is now polling the database, not calling the provider.
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(model.doGenerateCalls).toHaveLength(1);
      release();
      const results = await Promise.all(opens);
      expect(model.doGenerateCalls).toHaveLength(1);
      for (const r of results) {
        expect(r.ok && r.value.state).toBe("available");
      }
    } finally {
      await Promise.all(pools.map((p) => p.close()));
    }
  });

  it("says it is still being written when the wait ends first, with no provider call", async () => {
    const { ctx, adventureId, skillId } = await newAdventure();
    await t.pg.admin`
      INSERT INTO skillforge.ai_lease (key, kind, learner_id, token, valid_until)
      VALUES (${`skill:${skillId}`}, 'content', ${ctx.learner.id}, 'other-instance', now() + interval '1 minute')`;
    const { model } = gatedModel();
    const { pools, runtimes } = twoInstances(model);
    try {
      const result = await openSkill(
        contextFor(pools[0].db, ctx.learner),
        { skillId, adventureId },
        { runtime: runtimes[0], logger, wait: { maxMs: 250, pollMs: 50 } },
      );
      expect(result.ok && result.value).toMatchObject({
        state: "not_generated",
        failureType: "still_writing",
      });
      expect(model.doGenerateCalls).toHaveLength(0);
    } finally {
      await Promise.all(pools.map((p) => p.close()));
    }
  });

  it("takes over a content lease that has expired", async () => {
    const { ctx, adventureId, skillId } = await newAdventure();
    await t.pg.admin`
      INSERT INTO skillforge.ai_lease (key, kind, learner_id, token, valid_until)
      VALUES (${`skill:${skillId}`}, 'content', ${ctx.learner.id}, 'dead-instance', now() - interval '1 second')`;
    const { model, release } = gatedModel();
    release();
    const { pools, runtimes } = twoInstances(model);
    try {
      const result = await openSkill(
        contextFor(pools[0].db, ctx.learner),
        { skillId, adventureId },
        { runtime: runtimes[0], logger, wait: { maxMs: 250, pollMs: 50 } },
      );
      expect(result.ok && result.value.state).toBe("available");
      expect(model.doGenerateCalls).toHaveLength(1);
    } finally {
      await Promise.all(pools.map((p) => p.close()));
    }
  });
});

describe("Starter Trees are unaffected by AI limits", () => {
  it("start and complete a Quest with AI paused, the budget at 0 and every cap reached", async () => {
    const ctx = await localContext(t.db);
    const today = new Date().toISOString().slice(0, 10);
    await t.pg.admin`UPDATE skillforge.ai_control SET disabled = true`;
    await t.pg.admin`
      INSERT INTO skillforge.ai_call_counter (day, calls, spend_usd) VALUES (${today}, 9999, 9999)`;
    await t.pg.admin`
      INSERT INTO skillforge.ai_learner_counter (day, learner_id, calls)
      VALUES (${today}, ${ctx.learner.id}, 9999)`;
    const runtime = createAiRuntime({
      db: t.appDb,
      env: {
        ...FIXTURE_ENV,
        [ENV.disabled]: "1",
        [ENV.dailyBudgetUsd]: "0",
        [ENV.dailyCap]: "0",
        [ENV.dailyCapPerLearner]: "0",
      },
      logger,
    });
    const started = await startAdventure(ctx, { starterTreeId: "sample-git-basics" });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const { adventureId } = started.value;

    const content = sampleGitBasics.outline.skills.find(
      (s) => s.prerequisites.length === 0 && s.questType === "knowledge",
    )!;
    const quest = sampleGitBasics.skills[content.id].quest;
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    const rows = await t.db.select().from(skill).where(eq(skill.adventureId, adventureId));
    const input = { skillId: rows.find((r) => r.name === content.name)!.id, adventureId };

    const opened = await openSkill(ctx, input, { runtime, logger });
    expect(opened.ok && opened.value.state).toBe("available");
    const attempted = await startAttempt(ctx, input);
    if (!attempted.ok) throw new Error(attempted.error.message);
    const submitted = await submitAttempt(ctx, {
      skillId: input.skillId,
      questVersionId: attempted.value.questVersionId,
      shownOrder: attempted.value.presentation.questions.map((q) => ({
        questionId: q.id,
        optionIds: q.options.map((o) => o.id),
      })),
      answers: quest.questions.map((q) => ({
        questionId: q.id,
        optionId: q.options.find((o) => o.correct)!.id,
      })),
    });
    if (!submitted.ok) throw new Error(submitted.error.message);
    expect(submitted.value.passed).toBe(true);

    const tree = await getAdventure(ctx, { adventureId });
    expect(tree.ok && tree.value.skills.find((s) => s.id === input.skillId)?.state).toBe(
      "completed",
    );
    expect(runtime.fixture?.callCount ?? 0).toBe(0);
  });
});
