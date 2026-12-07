import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  ENV,
  estimateCostUsd,
  loadAiConfig,
  publicAiStatus,
  type AiLogger,
} from "./config";

const PRICE = { inputPerMTok: 1, outputPerMTok: 2 };
const PRICES = JSON.stringify({
  [DEFAULTS.geminiModel]: PRICE,
  "my-model": PRICE,
  "some-model": PRICE,
});

function load(env: Record<string, string>, extra: { productionBuild?: boolean } = {}) {
  const logs: string[] = [];
  const logger: AiLogger = { warn: (m) => logs.push(m) };
  const config = loadAiConfig(env, { logger, ...extra });
  return { config, logs };
}

describe("provider selection", () => {
  it("is none when unset, without a log", () => {
    const { config, logs } = load({});
    expect(config.provider).toBe("none");
    expect(config.available).toBe(false);
    expect(logs).toEqual([]);
  });

  it("treats an unknown value as unavailable and logs it for the owner", () => {
    const { config, logs } = load({ [ENV.provider]: "openai" });
    expect(config.available).toBe(false);
    expect(config.provider).toBe("none");
    expect(logs.join("\n")).toContain(ENV.provider);
  });

  it("reads only server environment names, never client-exposed ones", () => {
    const names = [
      ...Object.values(ENV).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v))),
    ];
    for (const name of names) expect(name.startsWith("NEXT_PUBLIC_")).toBe(false);
    // A client-exposed variable of the same purpose is ignored.
    const { config } = load({ NEXT_PUBLIC_SKILLFORGE_AI_PROVIDER: "gemini" });
    expect(config.provider).toBe("none");
  });
});

describe("anthropic", () => {
  const base = { [ENV.provider]: "anthropic" };
  it("needs both an API key and an explicit model", () => {
    const noModel = load({ ...base, [ENV.anthropicApiKey]: "k-123456" });
    expect(noModel.config.available).toBe(false);
    expect(noModel.config.model).toBeUndefined();
    expect(noModel.logs.join()).toContain(ENV.anthropicModel);

    const noKey = load({ ...base, [ENV.anthropicModel]: "some-model" });
    expect(noKey.config.available).toBe(false);
    expect(noKey.logs.join()).toContain(ENV.anthropicApiKey);

    const both = load({
      ...base,
      [ENV.anthropicApiKey]: "k-123456",
      [ENV.anthropicModel]: "some-model",
      [ENV.prices]: PRICES,
    });
    expect(both.config).toMatchObject({ available: true, model: "some-model" });
  });

  const ready = {
    ...base,
    [ENV.anthropicApiKey]: "k-123456",
    [ENV.anthropicModel]: "some-model",
    [ENV.prices]: PRICES,
  };

  it("defaults to medium effort, also for a blank value", () => {
    expect(load(ready).config.effort).toBe("medium");
    expect(load({ ...ready, [ENV.anthropicEffort]: "  " }).config.effort).toBe("medium");
  });

  it.each(["low", "medium", "high", "xhigh", "max"])("accepts the effort %s", (effort) => {
    const { config } = load({ ...ready, [ENV.anthropicEffort]: effort });
    expect(config).toMatchObject({ available: true, effort });
  });

  it("sets no effort for the value default", () => {
    const { config } = load({ ...ready, [ENV.anthropicEffort]: "default" });
    expect(config.available).toBe(true);
    expect(config.effort).toBeUndefined();
  });

  it.each(["minimal", "MEDIUM", "none", "5"])(
    "is unavailable, with a log message, for the effort %s",
    (effort) => {
      const { config, logs } = load({ ...ready, [ENV.anthropicEffort]: effort });
      expect(config.available).toBe(false);
      expect(logs.join()).toContain(ENV.anthropicEffort);
      expect(logs.join()).toContain("low, medium, high, xhigh, max, default");
      expect(logs.join()).not.toContain("k-123456");
    },
  );

  it("leaves other providers unaffected by the effort setting", () => {
    const { config } = load({
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "g-123456",
      [ENV.anthropicEffort]: "nonsense",
      [ENV.prices]: PRICES,
    });
    expect(config.available).toBe(true);
    expect(config.effort).toBeUndefined();
  });

  it("does not use a Gemini model or key", () => {
    const { config } = load({
      ...base,
      [ENV.geminiApiKey]: "g-123456",
      [ENV.geminiModel]: "gem",
    });
    expect(config.available).toBe(false);
  });
});

describe("gemini", () => {
  it("requires its key; the model is configurable with a default", () => {
    expect(load({ [ENV.provider]: "gemini" }).config.available).toBe(false);
    const withKey = load({
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "g-123456",
      [ENV.prices]: PRICES,
    });
    expect(withKey.config).toMatchObject({ available: true, model: DEFAULTS.geminiModel });
    const custom = load({
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "g-123456",
      [ENV.geminiModel]: "my-model",
      [ENV.prices]: PRICES,
    });
    expect(custom.config.model).toBe("my-model");
  });

  const gemini = {
    [ENV.provider]: "gemini",
    [ENV.geminiApiKey]: "g-123456",
    [ENV.prices]: PRICES,
  };

  it("defaults to a supported Flash model and low thinking", () => {
    const { config } = load(gemini);
    expect(config.model).toBe("gemini-3.8-flash");
    expect(config.thinkingLevel).toBe("low");
  });

  it.each(["low", "medium", "high"])("accepts the thinking level %s", (level) => {
    const { config } = load({ ...gemini, [ENV.geminiThinkingLevel]: level });
    expect(config).toMatchObject({ available: true, thinkingLevel: level });
  });

  it("sets no thinking level for the value default", () => {
    const { config } = load({ ...gemini, [ENV.geminiThinkingLevel]: "default" });
    expect(config.available).toBe(true);
    expect(config.thinkingLevel).toBeUndefined();
  });

  it.each(["minimal", "LOW", "none", "2048"])(
    "is unavailable, with a log message, for the thinking level %s",
    (level) => {
      const { config, logs } = load({ ...gemini, [ENV.geminiThinkingLevel]: level });
      expect(config.available).toBe(false);
      expect(logs.join()).toContain(ENV.geminiThinkingLevel);
      expect(logs.join()).toContain("low, medium, high, default");
      expect(logs.join()).not.toContain("g-123456");
    },
  );
});

describe("fixture guard", () => {
  const fixture = { [ENV.provider]: "fixture" };
  it("needs the test flag", () => {
    const { config, logs } = load(fixture);
    expect(config.available).toBe(false);
    expect(logs.join()).toContain(ENV.fixtureFlag);
    expect(load({ ...fixture, [ENV.fixtureFlag]: "1" }).config.available).toBe(true);
  });

  it("is refused in a production build even with the flag", () => {
    const env = { ...fixture, [ENV.fixtureFlag]: "1" };
    const viaNodeEnv = load({ ...env, NODE_ENV: "production" });
    expect(viaNodeEnv.config.available).toBe(false);
    expect(viaNodeEnv.logs.join()).toContain("production");
    expect(load(env, { productionBuild: true }).config.available).toBe(false);
  });

  it("is refused in a hosted deployment even with the flag", () => {
    for (const marker of ["VERCEL", "NETLIFY", "AWS_LAMBDA_FUNCTION_NAME", "K_SERVICE"]) {
      const { config, logs } = load({ ...fixture, [ENV.fixtureFlag]: "1", [marker]: "1" });
      expect(config.available).toBe(false);
      expect(logs.join()).toContain("hosted");
    }
  });
});

describe("limits, timeout and prices", () => {
  it("has defaults, including a site cap of 150 and 25 per Learner", () => {
    const { config } = load({});
    expect(config.settings.dailyCap).toBe(150);
    expect(config.settings.dailyCapPerLearner).toBe(25);
    expect(config.settings.dailyBudgetUsd).toBe(3);
    expect(config.settings.maxConcurrentPerLearner).toBe(1);
    expect(config.settings.maxConcurrent).toBe(3);
    expect(config.settings.disabled).toBe(false);
    expect(config.settings.timeoutMs).toBe(DEFAULTS.timeoutMs);
    expect(config.settings.maxOutputTokens).toEqual(DEFAULTS.maxOutputTokens);
    expect(config.settings.prices).toEqual({});
  });

  it("leaves room for thinking tokens in the default output limits", () => {
    expect(load({}).config.settings.maxOutputTokens).toEqual({
      outline: 8_000,
      skillContent: 12_000,
      bossQuest: 16_000,
    });
  });

  it("is configurable from the server environment", () => {
    const { config } = load({
      [ENV.dailyCap]: "7",
      [ENV.timeoutMs]: "1234",
      [ENV.maxOutputTokens.outline]: "111",
      [ENV.maxOutputTokens.skillContent]: "222",
      [ENV.maxOutputTokens.bossQuest]: "333",
      [ENV.prices]: JSON.stringify({ m: { inputPerMTok: 1, outputPerMTok: 2 } }),
    });
    expect(config.settings.dailyCap).toBe(7);
    expect(config.settings.timeoutMs).toBe(1234);
    expect(config.settings.maxOutputTokens).toEqual({
      outline: 111,
      skillContent: 222,
      bossQuest: 333,
    });
    expect(
      estimateCostUsd(config.settings, "m", { inputTokens: 1_000_000, outputTokens: 500_000 }),
    ).toBe(2);
    expect(
      estimateCostUsd(config.settings, "other", { inputTokens: 1, outputTokens: 1 }),
    ).toBeUndefined();
  });

  it("falls back to defaults and logs on invalid values", () => {
    const { config, logs } = load({
      [ENV.dailyCap]: "many",
      [ENV.timeoutMs]: "0",
      [ENV.prices]: "{not json",
    });
    expect(config.settings.dailyCap).toBe(150);
    expect(config.settings.timeoutMs).toBe(DEFAULTS.timeoutMs);
    expect(config.settings.prices).toEqual({});
    expect(logs).toHaveLength(3);
  });

  it("allows a cap of 0", () => {
    expect(load({ [ENV.dailyCap]: "0" }).config.settings.dailyCap).toBe(0);
  });
});

describe("usage controls", () => {
  it("reads the per-Learner cap, the budget and the concurrency limits", () => {
    const { config, logs } = load({
      [ENV.dailyCapPerLearner]: "4",
      [ENV.dailyBudgetUsd]: "1.50",
      [ENV.maxConcurrentPerLearner]: "2",
      [ENV.maxConcurrent]: "5",
    });
    expect(config.settings).toMatchObject({
      dailyCapPerLearner: 4,
      dailyBudgetUsd: 1.5,
      maxConcurrentPerLearner: 2,
      maxConcurrent: 5,
    });
    expect(logs).toEqual([]);
  });

  it("logs and falls back to the default for an invalid value", () => {
    const { config, logs } = load({
      [ENV.dailyCapPerLearner]: "-1",
      [ENV.dailyBudgetUsd]: "lots",
      [ENV.maxConcurrentPerLearner]: "1.5",
      [ENV.maxConcurrent]: "x",
    });
    expect(config.settings).toMatchObject({
      dailyCapPerLearner: 25,
      dailyBudgetUsd: 3,
      maxConcurrentPerLearner: 1,
      maxConcurrent: 3,
    });
    expect(logs).toHaveLength(4);
  });

  it("makes AI unavailable everywhere with SKILLFORGE_AI_DISABLED=1", () => {
    const { config } = load({
      [ENV.provider]: "fixture",
      [ENV.fixtureFlag]: "1",
      [ENV.disabled]: "1",
    });
    expect(config.available).toBe(false);
    expect(config.settings.disabled).toBe(true);
  });

  it("fails closed, with a logged message, when a budget is set but the model has no price", () => {
    const env = {
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "g-key-123456",
      [ENV.dailyBudgetUsd]: "2",
    };
    const closed = load(env);
    expect(closed.config.available).toBe(false);
    expect(closed.logs.join("\n")).toContain(ENV.prices);

    const priced = load({
      ...env,
      [ENV.prices]: JSON.stringify({
        [DEFAULTS.geminiModel]: { inputPerMTok: 1, outputPerMTok: 2 },
      }),
    });
    expect(priced.config.available).toBe(true);
  });

  it("keeps a budget of 0 available to configure, so every call is refused at reservation", () => {
    const { config } = load({
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "g-key-123456",
      [ENV.dailyBudgetUsd]: "0",
    });
    expect(config.settings.dailyBudgetUsd).toBe(0);
    expect(config.available).toBe(true);
  });

  const anthropic = {
    [ENV.provider]: "anthropic",
    [ENV.anthropicApiKey]: "k-123456",
    [ENV.anthropicModel]: "some-model",
  };

  it("fails closed under the default budget when a paid model has no price", () => {
    const closed = load(anthropic);
    expect(closed.config.settings.dailyBudgetUsd).toBe(DEFAULTS.dailyBudgetUsd);
    expect(closed.config.available).toBe(false);
    expect(closed.logs).toHaveLength(1);
    expect(closed.logs[0]).toContain(ENV.prices);

    const priced = load({ ...anthropic, [ENV.prices]: PRICES });
    expect(priced.config.available).toBe(true);
    expect(priced.logs).toEqual([]);

    expect(load({ ...anthropic, [ENV.dailyBudgetUsd]: "0" }).config.available).toBe(true);
  });

  it("needs no price for the fixture provider under the default budget", () => {
    const fixture = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
    expect(load(fixture).config.available).toBe(true);
    expect(load({ ...fixture, [ENV.dailyBudgetUsd]: "2" }).config.available).toBe(false);
  });

  it.each([
    ["1", true, 0],
    ["0", false, 0],
    [undefined, false, 0],
    ["true", true, 1],
  ] as const)("reads SKILLFORGE_AI_DISABLED=%s", (value, paused, warnings) => {
    const { config, logs } = load({
      [ENV.provider]: "fixture",
      [ENV.fixtureFlag]: "1",
      ...(value === undefined ? {} : { [ENV.disabled]: value }),
    });
    expect(config.settings.disabled).toBe(paused);
    expect(config.available).toBe(!paused);
    expect(logs).toHaveLength(warnings);
    for (const line of logs) {
      expect(line).toContain(ENV.disabled);
      expect(line).not.toContain("true");
    }
  });
});

describe("public status", () => {
  it("carries no settings and no secrets", () => {
    const { config } = load({
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "SENTINEL-KEY-VALUE",
    });
    const json = JSON.stringify(publicAiStatus(config));
    expect(json).not.toContain("SENTINEL-KEY-VALUE");
    expect(JSON.stringify(config)).not.toContain("SENTINEL-KEY-VALUE");
  });
});
