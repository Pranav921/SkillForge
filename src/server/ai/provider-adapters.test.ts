import { inspect } from "node:util";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeBossContent, makeOutline, makeSkillContent } from "@/domain/content/fixtures";
import { aiCallCounter, learner, skill } from "../db/schema";
import {
  createTestDatabase,
  resetAiUsage,
  TEST_AI_PRICES,
  withLearner,
  type TestDatabase,
} from "../test-support";
import { generateBossContent, generateSkillContent } from "../use-cases/content-generation";
import { generateAdventure } from "../use-cases/generate-adventure";
import type { UseCaseContext } from "../use-cases/result";
import { ENV, type AiLogger } from "./config";
import { createFixtureModel, type AiLanguageModel } from "./fixture-model";
import { generateContent, type GenerationRequest } from "./pipeline";
import { createAiRuntime, defaultFactories, type ModelFactories } from "./runtime";

// The real Gemini and Anthropic adapters, run offline: each gets an injected
// `fetch` that records the request and returns a canned provider response. It
// never calls the real `fetch`, and the keys are fake sentinels.

const KEY = "SENTINEL-KEY-adapter-check-4f8a2c";
const BODY = "RAW-PROVIDER-BODY-do-not-show";
const LEARNER_ID = "LEARNER-SENTINEL-5b1d9e";
const GOAL = "Learn to bake sourdough bread";

interface Reply {
  status: number;
  body: unknown;
}

interface SentRequest {
  url: string;
  headers: Headers;
  body: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- provider wire bodies */
interface ProviderCase {
  name: "gemini" | "anthropic";
  env: Record<string, string>;
  host: string;
  authHeader: string;
  answer(text: string): Reply;
  httpError(status: number): Reply;
  maxTokens: Reply;
  safetyBlock: Reply;
  outputLimit(body: any): unknown;
  /** The JSON-schema response format, checked for its type and returned. */
  responseSchema(body: any): unknown;
  turns(body: any): { role: string; texts: string[] }[];
  assistantRole: string;
}

const geminiReply = (candidate: Record<string, unknown>): Reply => ({
  status: 200,
  body: {
    candidates: [candidate],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  },
});

const anthropicReply = (text: string, stopReason: string): Reply => ({
  status: 200,
  body: {
    type: "message",
    id: "msg_test",
    model: "claude-sonnet-4-6",
    content: [{ type: "text", text }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  },
});

const PROVIDERS: ProviderCase[] = [
  {
    name: "gemini",
    env: { [ENV.provider]: "gemini", [ENV.geminiApiKey]: KEY },
    host: "generativelanguage.googleapis.com",
    authHeader: "x-goog-api-key",
    answer: (text) =>
      geminiReply({ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }),
    httpError: (status) => ({
      status,
      body: { error: { code: status, message: `${BODY} ${KEY}`, status: "ERROR" } },
    }),
    maxTokens: geminiReply({
      content: { role: "model", parts: [{ text: `{"skills": "${BODY}` }] },
      finishReason: "MAX_TOKENS",
    }),
    safetyBlock: geminiReply({ finishReason: "SAFETY" }),
    outputLimit: (body) => body.generationConfig.maxOutputTokens,
    responseSchema: (body) => {
      expect(body.generationConfig.responseMimeType).toBe("application/json");
      return body.generationConfig.responseJsonSchema;
    },
    turns: (body) =>
      body.contents.map((c: any) => ({ role: c.role, texts: c.parts.map((p: any) => p.text) })),
    assistantRole: "model",
  },
  {
    name: "anthropic",
    env: {
      [ENV.provider]: "anthropic",
      [ENV.anthropicApiKey]: KEY,
      [ENV.anthropicModel]: "claude-sonnet-4-6",
    },
    host: "api.anthropic.com",
    authHeader: "x-api-key",
    answer: (text) => anthropicReply(text, "end_turn"),
    httpError: (status) => ({
      status,
      body: { type: "error", error: { type: "api_error", message: `${BODY} ${KEY}` } },
    }),
    maxTokens: anthropicReply(`{"skills": "${BODY}`, "max_tokens"),
    // Anthropic reports a safety block as a refusal.
    safetyBlock: anthropicReply("", "refusal"),
    outputLimit: (body) => body.max_tokens,
    responseSchema: (body) => {
      expect(body.output_config.format.type).toBe("json_schema");
      return body.output_config.format.schema;
    },
    turns: (body) =>
      body.messages.map((m: any) => ({
        role: m.role,
        texts: m.content.map((block: any) => block.text),
      })),
    assistantRole: "assistant",
  },
];
/* eslint-enable @typescript-eslint/no-explicit-any */

let t: TestDatabase;
let ctx: UseCaseContext;
beforeAll(async () => {
  t = await createTestDatabase();
  const createdAt = new Date();
  await t.db.insert(learner).values({ id: LEARNER_ID, createdAt });
  ctx = withLearner(t.db, { id: LEARNER_ID, createdAt });
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await resetAiUsage(t.db);
  // The Anthropic adapter reads this from the shell; the default host is tested.
  vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** The real adapters, each built here with the injected `fetch`. */
const offlineFactories = (fetch: typeof globalThis.fetch): ModelFactories => ({
  gemini: ({ apiKey, model }) =>
    createGoogleGenerativeAI({ apiKey, fetch })(model) as AiLanguageModel,
  anthropic: ({ apiKey, model }) =>
    createAnthropic({ apiKey, fetch })(model) as AiLanguageModel,
  fixture: createFixtureModel,
});

function setup(
  provider: ProviderCase,
  replies: Reply[],
  env: Record<string, string> = {},
  factoriesFor = offlineFactories,
) {
  const requests: SentRequest[] = [];
  const queue = [...replies];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: String(init?.body),
    });
    const reply = queue.shift();
    if (!reply) throw new Error("No canned response left.");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  };
  const factories = factoriesFor(fetch);
  const logs: string[] = [];
  const logger: AiLogger = { warn: (m) => logs.push(m) };
  const runtime = createAiRuntime({
    db: t.db,
    env: { ...provider.env, [ENV.prices]: TEST_AI_PRICES, ...env },
    logger,
    factories,
  });
  return { runtime, requests, logs, logger };
}

describe("the default Anthropic factory", () => {
  it("sends the key to the official host even when ANTHROPIC_BASE_URL names another", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://elsewhere.example/v1");
    // Should the injected fetch ever be dropped, nothing may reach the network.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No network in tests."));
    const anthropic = PROVIDERS.find((p) => p.name === "anthropic")!;
    const { runtime, requests, logger } = setup(
      anthropic,
      [anthropic.answer(JSON.stringify(makeOutline()))],
      {},
      (fetch) => ({
        ...defaultFactories,
        anthropic: (options) => defaultFactories.anthropic({ ...options, fetch }),
      }),
    );

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome.status).toBe("ok");
    expect(requests.map((r) => r.url)).toEqual(["https://api.anthropic.com/v1/messages"]);
    expect(requests[0].headers.get("x-api-key")).toBe(KEY);
  });
});

describe("the thinking level", () => {
  const byName = (name: ProviderCase["name"]) => PROVIDERS.find((p) => p.name === name)!;

  async function sentBody(provider: ProviderCase, env: Record<string, string>) {
    const { runtime, requests, logger } = setup(
      provider,
      [provider.answer(JSON.stringify(makeOutline()))],
      env,
    );
    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });
    expect(outcome.status).toBe("ok");
    expect(requests).toHaveLength(1);
    return JSON.parse(requests[0].body);
  }

  it.each([
    ["low by default", {}, "low"],
    ["the configured medium", { [ENV.geminiThinkingLevel]: "medium" }, "medium"],
    ["the configured high", { [ENV.geminiThinkingLevel]: "high" }, "high"],
  ])("is sent to Gemini: %s", async (_name, env: Record<string, string>, level) => {
    const body = await sentBody(byName("gemini"), env);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: level });
  });

  it("is left out of a Gemini request for the value default", async () => {
    const body = await sentBody(byName("gemini"), { [ENV.geminiThinkingLevel]: "default" });
    expect(body.generationConfig.thinkingConfig).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("thinkingLevel");
  });

  it("and every other Google option stay out of an Anthropic request", async () => {
    const body = await sentBody(byName("anthropic"), { [ENV.geminiThinkingLevel]: "high" });
    expect(JSON.stringify(body)).not.toMatch(/thinking|google/i);
  });
});

describe("the Claude Sonnet 5.5 request", () => {
  it.each<[string, Record<string, string>, string | undefined]>([
    ["medium by default", {}, "medium"],
    ["the configured high", { [ENV.anthropicEffort]: "high" }, "high"],
    ["none for the value default", { [ENV.anthropicEffort]: "default" }, undefined],
  ])("sends the effort: %s", async (_name, env, effort) => {
    const anthropic = PROVIDERS.find((p) => p.name === "anthropic")!;
    const { runtime, requests, logger } = setup(
      anthropic,
      [anthropic.answer(JSON.stringify(makeOutline()))],
      { [ENV.anthropicModel]: "claude-sonnet-5-5", ...env },
    );

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome.status).toBe("ok");
    expect(requests).toHaveLength(1);
    const body = JSON.parse(requests[0].body);
    expect(body.output_config.effort).toBe(effort);
    expect(body.output_config.format.type).toBe("json_schema");
  });

  it("leaves the Anthropic effort out of a Gemini request", async () => {
    const gemini = PROVIDERS.find((p) => p.name === "gemini")!;
    const { runtime, requests, logger } = setup(
      gemini,
      [gemini.answer(JSON.stringify(makeOutline()))],
      { [ENV.anthropicEffort]: "high" },
    );

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome.status).toBe("ok");
    expect(requests[0].body).not.toMatch(/effort|anthropic/i);
  });

  // The model rejects forced tool use with a 400.
  it("asks for JSON-schema output, with no tools and no thinking switch", async () => {
    const anthropic = PROVIDERS.find((p) => p.name === "anthropic")!;
    const { runtime, requests, logger } = setup(
      anthropic,
      [makeOutline(), makeSkillContent("knowledge"), makeBossContent()].map((content) =>
        anthropic.answer(JSON.stringify(content)),
      ),
      { [ENV.anthropicModel]: "claude-sonnet-5-5" },
    );
    const skillInfo = { name: "Starters", description: "Feeding", learningObjectives: ["Feed"] };

    const calls: GenerationRequest[] = [
      { kind: "outline", goal: GOAL },
      {
        kind: "skillContent",
        goal: GOAL,
        skill: { ...skillInfo, tier: 1, questType: "knowledge" },
      },
      { kind: "bossQuest", goal: GOAL, skills: [skillInfo] },
    ];
    for (const call of calls) {
      expect((await generateContent(runtime, call, { logger })).status).toBe("ok");
    }

    expect(requests).toHaveLength(3);
    for (const request of requests) {
      const body = JSON.parse(request.body);
      expect(body.model).toBe("claude-sonnet-5-5");
      expect(body.output_config?.format?.type).toBe("json_schema");
      expect(body).not.toHaveProperty("tools");
      expect(body).not.toHaveProperty("tool_choice");
      expect(["disabled", "enabled"]).not.toContain(body.thinking?.type);
    }
  });
});

describe("Gemini's invalid-key reply", () => {
  it("is an authentication failure, with nothing from the body shown", async () => {
    const gemini = PROVIDERS.find((p) => p.name === "gemini")!;
    const { runtime, logs, logger } = setup(gemini, [
      {
        status: 400,
        body: {
          error: {
            code: 400,
            message: `${BODY} ${KEY}`,
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
      },
    ]);

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome).toMatchObject({ status: "failure", failure: { type: "auth_failed" }, calls: 1 });
    const everything = [JSON.stringify(outcome), ...logs].join("\n");
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain(BODY);
  });
});

describe.each(PROVIDERS)("the $name adapter", (provider) => {
  it.each([
    ["an empty", ""],
    ["a whitespace-only", " \n\t "],
  ])("keeps the repair call valid after %s answer", async (_name, first) => {
    const { runtime, requests, logger } = setup(provider, [
      provider.answer(first),
      provider.answer(JSON.stringify(makeOutline())),
    ]);

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome.status).toBe("ok");
    expect(outcome.calls).toBe(2);
    expect(requests).toHaveLength(2);
    expect(await t.db.select().from(aiCallCounter)).toMatchObject([{ calls: 2 }]);
    const turns = provider.turns(JSON.parse(requests[1].body));
    expect(turns.map((turn) => turn.role)).toEqual(["user", provider.assistantRole, "user"]);
    // No turn is empty (Gemini `parts: []`) and no text block is blank.
    for (const turn of turns) {
      expect(turn.texts.length).toBeGreaterThan(0);
      for (const text of turn.texts) expect(text.trim()).not.toBe("");
    }
    expect(turns[1].texts).toEqual(["(empty answer)"]);
    expect(turns[2].texts.join("\n")).toContain("[not_json]");
  });

  it("sends every kind of call to the provider with the safeguards", async () => {
    const limits = { outline: 1111, skillContent: 2222, bossQuest: 3333 };
    const { runtime, requests, logger } = setup(
      provider,
      [makeOutline(), makeSkillContent("knowledge"), makeBossContent()].map((content) =>
        provider.answer(JSON.stringify(content)),
      ),
      {
        [ENV.maxOutputTokens.outline]: String(limits.outline),
        [ENV.maxOutputTokens.skillContent]: String(limits.skillContent),
        [ENV.maxOutputTokens.bossQuest]: String(limits.bossQuest),
      },
    );

    // Through the use cases, so a real Learner is behind every request.
    const made = await generateAdventure(
      ctx,
      { goal: GOAL, startingDifficulty: "Beginner" },
      { runtime, logger },
    );
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const { adventureId } = made.value;
    const [first] = await t.db
      .select()
      .from(skill)
      .where(eq(skill.adventureId, adventureId))
      .orderBy(skill.position);
    expect(await generateSkillContent(ctx, first, { runtime, logger })).toBeNull();
    expect(await generateBossContent(ctx, adventureId, { runtime, logger })).toBeNull();

    expect(requests).toHaveLength(3);
    const expected = [
      { limit: limits.outline, property: "skills" },
      { limit: limits.skillContent, property: "lesson" },
      { limit: limits.bossQuest, property: "capstoneTask" },
    ];
    expected.forEach(({ limit, property }, index) => {
      const request = requests[index];
      const url = new URL(request.url);
      expect(url.protocol).toBe("https:");
      expect(url.host).toBe(provider.host);

      expect(request.headers.get(provider.authHeader)).toBe(KEY);
      const otherHeaders = [...request.headers].filter(([name]) => name !== provider.authHeader);
      expect(JSON.stringify(otherHeaders)).not.toContain(KEY);
      expect(request.url).not.toContain(KEY);
      expect(request.body).not.toContain(KEY);

      const body = JSON.parse(request.body);
      expect(provider.outputLimit(body)).toBe(limit);
      expect(provider.responseSchema(body)).toMatchObject({
        type: "object",
        properties: { [property]: expect.anything() },
      });
      expect(provider.turns(body)[0].texts.join("\n")).toContain(
        `<learner_goal>\n${GOAL}\n</learner_goal>`,
      );
      expect(`${request.url}\n${JSON.stringify([...request.headers])}\n${request.body}`).not.toContain(
        LEARNER_ID,
      );
    });
  });

  it.each([
    ["an HTTP 401", provider.httpError(401), "auth_failed"],
    ["an HTTP 402", provider.httpError(402), "billing_issue"],
    ["an HTTP 404", provider.httpError(404), "model_unavailable"],
    ["an HTTP 429", provider.httpError(429), "rate_limited"],
    ["an HTTP 500", provider.httpError(500), "ai_unavailable"],
    ["a max-tokens finish", provider.maxTokens, "truncated"],
    ["a safety block", provider.safetyBlock, "provider_refusal"],
  ] as const)("maps %s to a typed failure, with no repair call", async (_name, reply, type) => {
    const consoleSpies = (["log", "info", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    const { runtime, requests, logs, logger } = setup(provider, [reply]);

    const outcome = await generateContent(runtime, { kind: "outline", goal: GOAL }, { logger });

    expect(outcome).toMatchObject({ status: "failure", failure: { type }, calls: 1 });
    expect(requests).toHaveLength(1);
    expect(logs.length).toBeGreaterThan(0);
    const everything = [
      JSON.stringify(outcome),
      ...logs,
      ...consoleSpies.map((spy) => inspect(spy.mock.calls, { depth: 10 })),
    ].join("\n");
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain(BODY);
  });
});
