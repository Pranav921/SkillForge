import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aiUsage } from "../db/schema";
import { createTestDatabase, localContext, resetAiUsage, type TestDatabase } from "../test-support";
import { generateAdventure } from "../use-cases/generate-adventure";
import type { UseCaseContext } from "../use-cases/result";
import { ENV, type AiLogger } from "./config";
import { createFixtureModel, type AiLanguageModel } from "./fixture-model";
import { generateContent, type GenerationRequest } from "./pipeline";
import { createAiRuntime, defaultFactories } from "./runtime";
import { USAGE_NOT_RECORDED } from "./usage";

type GenerateResult = Awaited<ReturnType<AiLanguageModel["doGenerate"]>>;

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const PRICES = { [ENV.prices]: '{"fixture":{"inputPerMTok":3,"outputPerMTok":15}}' };
const NOW = new Date("2026-11-30T12:00:00Z");

let t: TestDatabase;
let ctx: UseCaseContext;
beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM ai_usage`);
  await resetAiUsage(t.db);
});

/** A runtime whose fixture model's results can be changed before they return. */
function setup(
  env: Record<string, string> = {},
  change: (result: GenerateResult) => GenerateResult = (r) => r,
) {
  const logs: string[] = [];
  const logger: AiLogger = { warn: (m) => logs.push(m) };
  const runtime = createAiRuntime({
    // The app-role connection: the runtime never uses the owner.
    db: t.appDb,
    env: { ...FIXTURE_ENV, ...env },
    logger,
    now: () => NOW,
    factories: {
      ...defaultFactories,
      fixture: () => {
        const model = createFixtureModel();
        const generate = model.doGenerate.bind(model);
        model.doGenerate = async (options) => change(await generate(options));
        return model;
      },
    },
  });
  return { runtime, logs, logger };
}

const reporting =
  (input: number | undefined, output: number | undefined) =>
  (result: GenerateResult): GenerateResult => ({
    ...result,
    usage: {
      inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: output, text: output, reasoning: undefined },
    },
  });

async function create(
  runtime: ReturnType<typeof setup>["runtime"],
  scenario: string,
  abortSignal?: AbortSignal,
) {
  const result = await generateAdventure(
    ctx,
    { goal: `Learn chess fixture:${scenario}`, startingDifficulty: "Beginner" },
    { runtime, abortSignal, logger: { warn: () => undefined } },
  );
  if (!result.ok) throw new Error(`Expected an outcome, got ${result.error.code}.`);
  return result.value;
}

const rows = () => t.db.select().from(aiUsage);

const outline: GenerationRequest = { kind: "outline", goal: "Learn chess fixture:valid-tree" };

describe("recording AI usage", () => {
  it("stores a successful call's reported tokens and estimated cost", async () => {
    const { runtime, logs } = setup(PRICES, reporting(1000, 2000));
    expect((await create(runtime, "valid-tree")).status).toBe("created");
    expect(await rows()).toEqual([
      {
        id: expect.any(String),
        createdAt: NOW,
        provider: "fixture",
        model: "fixture",
        callKind: "outline",
        inputTokens: 1000,
        outputTokens: 2000,
        estimatedCostUsd: expect.closeTo(0.033, 10),
        // The call is attributed to the Learner who made it (an id only).
        learnerId: ctx.learner.id,
      },
    ]);
    expect(logs).toEqual([]);
  });

  it("leaves the cost null without a configured price", async () => {
    const { runtime } = setup();
    await create(runtime, "valid-tree");
    expect(await rows()).toMatchObject([
      { inputTokens: 10, outputTokens: 20, estimatedCostUsd: null },
    ]);
  });

  it.each([
    ["no tokens", undefined, undefined],
    ["no output tokens", 1000, undefined],
  ])("stores null for %s, and no cost", async (_name, input, output) => {
    const { runtime } = setup(PRICES, reporting(input, output));
    await create(runtime, "valid-tree");
    expect(await rows()).toMatchObject([
      { inputTokens: input ?? null, outputTokens: null, estimatedCostUsd: null },
    ]);
  });

  it("stores two rows for a repaired generation", async () => {
    const { runtime } = setup(PRICES);
    expect((await create(runtime, "valid-after-repair")).status).toBe("created");
    expect((await rows()).map((r) => r.callKind)).toEqual(["outline", "outline"]);
  });

  it("stores each call whose answer the SDK could not read", async () => {
    const { runtime } = setup(PRICES, (r) => ({
      ...r,
      content: [{ type: "text", text: "not json" }],
    }));
    expect((await create(runtime, "valid-tree")).status).toBe("failure");
    expect(await rows()).toMatchObject([
      { inputTokens: 10, outputTokens: 20 },
      { inputTokens: 10, outputTokens: 20 },
    ]);
  });

  it.each(["truncated-json", "provider-refusal", "refusal-unsafe"])(
    "stores a call that returned a response without content (%s)",
    async (scenario) => {
      const { runtime } = setup();
      await create(runtime, scenario);
      expect(await rows()).toHaveLength(1);
    },
  );

  it("names the kind of each call", async () => {
    const { runtime } = setup();
    await generateContent(runtime, {
      kind: "skillContent",
      goal: "Learn chess",
      skill: {
        name: "Openings",
        description: "Opening principles",
        learningObjectives: ["Control the centre"],
        tier: 1,
        questType: "knowledge",
      },
    });
    await generateContent(runtime, {
      kind: "bossQuest",
      goal: "Learn chess",
      skills: [{ name: "Openings", learningObjectives: ["Control the centre"] }],
    });
    expect((await rows()).map((r) => r.callKind).sort()).toEqual(["bossQuest", "skillContent"]);
  });

  it.each([
    ["a timeout", "timeout", {}],
    ["a provider error", "rate-limit", {}],
    ["the daily cap", "valid-tree", { [ENV.dailyCap]: "0" }],
  ])("stores nothing for %s", async (_name, scenario, env) => {
    const { runtime } = setup(env);
    expect((await create(runtime, scenario)).status).toBe("failure");
    expect(await rows()).toEqual([]);
  });

  it("stores nothing for a cancelled call, which still counts toward the daily cap", async () => {
    const { runtime } = setup();
    const controller = new AbortController();
    const pending = create(runtime, "slow", controller.signal);
    await expect.poll(() => runtime.fixture!.callCount).toBe(1);
    controller.abort();
    expect(await pending).toMatchObject({ status: "failure", failureType: "cancelled" });
    expect(await rows()).toEqual([]);
    const counted = await t.db.execute(sql`SELECT SUM(calls) AS n FROM ai_call_counter`);
    expect(Number(counted[0].n)).toBe(1);
  });

  it("never changes the result when the row cannot be written", async () => {
    const working = setup(PRICES);
    const expected = await generateContent(working.runtime, outline, { logger: working.logger });
    await t.db.execute(sql`DELETE FROM ai_usage`);

    // PostgreSQL equivalent of the SQLite trigger that aborted every insert.
    await t.db.execute(sql`CREATE FUNCTION skillforge.ai_usage_refuse() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private detail'; END $$`);
    await t.db.execute(sql`CREATE TRIGGER ai_usage_refused BEFORE INSERT ON skillforge.ai_usage
      FOR EACH ROW EXECUTE FUNCTION skillforge.ai_usage_refuse()`);
    try {
      const { runtime, logs, logger } = setup(PRICES);
      const outcome = await generateContent(runtime, outline, { logger });
      expect(outcome.status).toBe("ok");
      expect(outcome).toEqual(expected);
      expect(logs).toEqual([USAGE_NOT_RECORDED]);
      expect(await rows()).toEqual([]);
      expect((await create(runtime, "valid-tree")).status).toBe("created");
    } finally {
      await t.db.execute(sql`DROP TRIGGER ai_usage_refused ON skillforge.ai_usage`);
      await t.db.execute(sql`DROP FUNCTION skillforge.ai_usage_refuse()`);
    }
  });

  it("stores no Goal or background, and the Learner only as an id", async () => {
    const { runtime } = setup(PRICES);
    const result = await generateAdventure(
      ctx,
      {
        goal: "Learn zebra-goal-sentinel fixture:valid-after-repair",
        background: "zebra-background-sentinel",
        startingDifficulty: "Beginner",
      },
      { runtime, logger: { warn: () => undefined } },
    );
    expect(result.ok && result.value.status).toBe("created");
    const stored = await t.db.execute(sql`SELECT * FROM ai_usage`);
    expect(stored).toHaveLength(2);
    expect(stored.map((r) => r.learner_id)).toEqual([ctx.learner.id, ctx.learner.id]);
    // Everything except the Learner id column carries nothing about the Learner.
    const everything = JSON.stringify(
      stored.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "learner_id"))),
    );
    expect(everything).not.toContain("zebra");
    expect(everything).not.toContain(ctx.learner.id);
  });
});
