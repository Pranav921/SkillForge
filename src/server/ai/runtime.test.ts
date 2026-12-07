import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { generateText } from "ai";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createTestDatabase,
  resetAiUsage,
  TEST_AI_PRICES,
  type TestDatabase,
} from "../test-support";
import { ENV, type AiLogger } from "./config";
import { reserveAiCall, txRunner, utcDay, type CallLimits } from "./daily-cap";
import { createFixtureModel, type AiLanguageModel } from "./fixture-model";
import {
  createAiRuntime,
  isDailyCapReached,
  sanitizeError,
  type ModelFactories,
} from "./runtime";

const SENTINEL = "SENTINEL-KEY-9f3a7c1e-do-not-leak";
const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
});

function capture() {
  const logs: string[] = [];
  const logger: AiLogger = { warn: (m) => logs.push(m) };
  return { logs, logger };
}

/** Factories that record every creation; used to prove nothing else is built. */
function spyFactories(overrides: Partial<ModelFactories> = {}) {
  const created: string[] = [];
  const failing = (name: string): AiLanguageModel => {
    const model = createFixtureModel();
    model.doGenerate = async () => {
      throw new Error(`${name} failed`);
    };
    return model;
  };
  const factories: ModelFactories = {
    gemini: () => {
      created.push("gemini");
      return failing("gemini");
    },
    anthropic: () => {
      created.push("anthropic");
      return failing("anthropic");
    },
    fixture: () => {
      created.push("fixture");
      return createFixtureModel();
    },
    ...overrides,
  };
  return { factories, created };
}

async function resetCounter() {
  await resetAiUsage(t.db);
}

/** Reserves through the app-role connection, with no Learner bound (global checks only). */
function reserveGlobal(limits: Partial<CallLimits>, now: Date) {
  return reserveAiCall(
    txRunner(t.appDb),
    { globalCap: 150, learnerCap: 25, budgetUsd: 3, ...limits },
    now,
  );
}

describe("no fallback between providers", () => {
  it("creates and calls only the configured provider when it fails", async () => {
    const { logger } = capture();
    const { factories, created } = spyFactories();
    const runtime = createAiRuntime({
      db: t.db,
      env: {
        [ENV.provider]: "gemini",
        [ENV.geminiApiKey]: "g-key-123456",
        [ENV.prices]: TEST_AI_PRICES,
      },
      logger,
      factories,
    });
    expect(runtime.model).not.toBeNull();
    await expect(
      generateText({ model: runtime.model!, prompt: "hi", maxRetries: 0 }),
    ).rejects.toThrow("gemini failed");
    expect(created).toEqual(["gemini"]);
  });

  it("makes AI unavailable, without creating anything, when a setting is missing", () => {
    const { logger } = capture();
    const { factories, created } = spyFactories();
    const runtime = createAiRuntime({
      db: t.db,
      env: { [ENV.provider]: "anthropic", [ENV.anthropicApiKey]: "k-123456" },
      logger,
      factories,
    });
    expect(runtime.model).toBeNull();
    expect(runtime.status.available).toBe(false);
    expect(created).toEqual([]);
  });

  it("is unavailable when the provider cannot be created, not replaced", () => {
    const { logger, logs } = capture();
    const { factories, created } = spyFactories({
      gemini: () => {
        created.push("gemini");
        throw new Error(`bad key ${SENTINEL}`);
      },
    });
    const runtime = createAiRuntime({
      db: t.db,
      env: { [ENV.provider]: "gemini", [ENV.geminiApiKey]: SENTINEL, [ENV.prices]: TEST_AI_PRICES },
      logger,
      factories,
    });
    expect(runtime.model).toBeNull();
    expect(created).toEqual(["gemini"]);
    expect(logs.join("\n")).not.toContain(SENTINEL);
  });
});

describe("fixture provider through the runtime", () => {
  it("works with the flag and exposes its call count", async () => {
    const runtime = createAiRuntime({ db: t.db, env: FIXTURE_ENV, logger: capture().logger });
    expect(runtime.fixture).not.toBeNull();
    await generateText({ model: runtime.model!, prompt: "Learn chess" });
    expect(runtime.fixture!.callCount).toBe(1);
  });

  it("is refused in production with the flag set, and the refusal is logged", () => {
    const { logger, logs } = capture();
    const runtime = createAiRuntime({
      db: t.db,
      env: { ...FIXTURE_ENV, NODE_ENV: "production" },
      logger,
    });
    expect(runtime.model).toBeNull();
    expect(runtime.fixture).toBeNull();
    expect(logs.join()).toContain("production");
  });
});

describe("daily call cap", () => {
  it("lets exactly K of more than K simultaneous calls proceed", async () => {
    await resetCounter();
    const now = new Date("2026-03-01T12:00:00Z");
    const results = await Promise.all(
      Array.from({ length: 12 }, () => reserveGlobal({ globalCap: 5 }, now)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  });

  it("sends nothing once the cap is reached", async () => {
    await resetCounter();
    const runtime = createAiRuntime({
      db: t.db,
      env: { ...FIXTURE_ENV, [ENV.dailyCap]: "3" },
      logger: capture().logger,
      now: () => new Date("2026-03-01T12:00:00Z"),
    });
    const outcomes = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        generateText({ model: runtime.model!, prompt: "Learn chess", maxRetries: 0 }),
      ),
    );
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(3);
    const refused = outcomes.filter((o) => o.status === "rejected");
    expect(refused).toHaveLength(7);
    for (const o of refused) {
      expect(isDailyCapReached((o as PromiseRejectedResult).reason)).toBe(true);
      expect((o as PromiseRejectedResult).reason.message).toBe("daily cap reached");
    }
    expect(runtime.fixture!.callCount).toBe(3);
  });

  it("counts every call, including a second (repair) call, before it is made", async () => {
    await resetCounter();
    const now = new Date("2026-03-01T12:00:00Z");
    const runtime = createAiRuntime({
      db: t.db,
      env: { ...FIXTURE_ENV, [ENV.dailyCap]: "2" },
      logger: capture().logger,
      now: () => now,
    });
    const goal = "fixture:valid-after-repair";
    await generateText({ model: runtime.model!, prompt: goal });
    await generateText({ model: runtime.model!, prompt: goal });
    await expect(
      generateText({ model: runtime.model!, prompt: goal, maxRetries: 0 }),
    ).rejects.toMatchObject({ code: "daily_cap_reached" });
    const rows = await t.db.execute<{ calls: number }>(
      sql`SELECT calls FROM ai_call_counter WHERE day = ${utcDay(now)}`,
    );
    expect(rows.map((r) => r.calls)).toEqual([2]);
    expect(runtime.fixture!.callCount).toBe(2);
  });

  it("defaults to 150 for the site and 25 for each Learner", async () => {
    await resetCounter();
    const runtime = createAiRuntime({
      db: t.db,
      env: FIXTURE_ENV,
      logger: capture().logger,
    });
    expect(runtime.config.settings.dailyCap).toBe(150);
    expect(runtime.config.settings.dailyCapPerLearner).toBe(25);
  });

  it("refuses every call when the cap is 0", async () => {
    await resetCounter();
    expect(await reserveGlobal({ globalCap: 0 }, new Date())).toEqual({
      ok: false,
      reason: "global_cap",
    });
  });

  it("resets at UTC midnight (injected clock)", async () => {
    await resetCounter();
    let current = new Date("2026-03-01T23:59:59.000Z");
    const runtime = createAiRuntime({
      db: t.db,
      env: { ...FIXTURE_ENV, [ENV.dailyCap]: "1" },
      logger: capture().logger,
      now: () => current,
    });
    const call = () => generateText({ model: runtime.model!, prompt: "x", maxRetries: 0 });
    await call();
    await expect(call()).rejects.toMatchObject({ code: "daily_cap_reached" });
    current = new Date("2026-03-02T00:00:00.000Z");
    await call();
    await expect(call()).rejects.toMatchObject({ code: "daily_cap_reached" });
    expect(runtime.fixture!.callCount).toBe(2);
  });
});

describe("API key hygiene", () => {
  it("keeps a sentinel key out of logs, errors and client-facing results", async () => {
    const { logger, logs } = capture();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { factories } = spyFactories({
        gemini: () => {
          const model = createFixtureModel();
          model.doGenerate = async () => {
            throw Object.assign(new Error(`401 for key ${SENTINEL}`, { cause: new Error(SENTINEL) }), {
              url: `https://example.invalid/?key=${SENTINEL}`,
              requestBodyValues: { headers: { "x-goog-api-key": SENTINEL } },
              responseHeaders: { echo: SENTINEL },
            });
          };
          return model;
        },
      });
      const runtime = createAiRuntime({
        db: t.db,
        env: {
          [ENV.provider]: "gemini",
          [ENV.geminiApiKey]: SENTINEL,
          [ENV.dailyCap]: "abc",
          [ENV.prices]: TEST_AI_PRICES,
        },
        logger,
        factories,
      });
      const error = await generateText({
        model: runtime.model!,
        prompt: "hi",
        maxRetries: 0,
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);

      // Unknown provider and missing settings log through the same redaction.
      createAiRuntime({ db: t.db, env: { [ENV.provider]: SENTINEL }, logger: undefined });
      createAiRuntime({
        db: t.db,
        env: { [ENV.provider]: "anthropic", [ENV.anthropicApiKey]: SENTINEL },
        logger,
      });

      const everything = [
        inspect(error, { depth: null, showHidden: true }),
        JSON.stringify(error),
        JSON.stringify(runtime.status),
        JSON.stringify(runtime.config),
        inspect(runtime.config, { depth: null }),
        logs.join("\n"),
        warn.mock.calls.flat().join("\n"),
      ].join("\n");
      expect(everything).not.toContain(SENTINEL);
      expect(logs.length).toBeGreaterThan(0);
    } finally {
      warn.mockRestore();
    }
  });

  it("keeps the name of a timeout (DOMException) when a key is configured", async () => {
    for (const text of ["The operation timed out.", `timed out for ${SENTINEL}`]) {
      const { factories } = spyFactories({
        gemini: () => {
          const model = createFixtureModel();
          model.doGenerate = async () => {
            throw new DOMException(text, "TimeoutError");
          };
          return model;
        },
      });
      const runtime = createAiRuntime({
        db: t.db,
        env: { [ENV.provider]: "gemini", [ENV.geminiApiKey]: SENTINEL, [ENV.prices]: TEST_AI_PRICES },
        logger: capture().logger,
        factories,
      });
      const error = await Promise.resolve(
        runtime.model!.doGenerate({ prompt: [] }),
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).name).toBe("TimeoutError");
      expect((error as Error).message).not.toContain(SENTINEL);
      expect((error as Error).message).toContain("timed out");
    }
  });

  it("redacts secrets from error fields and causes", () => {
    const e = Object.assign(new Error(`x ${SENTINEL}`, { cause: new Error(SENTINEL) }), {
      body: { k: SENTINEL },
    });
    const clean = sanitizeError(e, [SENTINEL]) as Error & { body: unknown };
    expect(clean.message).not.toContain(SENTINEL);
    expect(JSON.stringify(clean.body)).not.toContain(SENTINEL);
    expect((clean.cause as Error).message).not.toContain(SENTINEL);
  });
});
