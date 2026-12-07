import { randomUUID } from "node:crypto";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeBossContent, makeSkillContent } from "@/domain/content/fixtures";
import { ENV, type AiLogger } from "../ai/config";
import type { AiLanguageModel } from "../ai/fixture-model";
import { createAiRuntime, defaultFactories, type AiRuntime } from "../ai/runtime";
import {
  adventure,
  bossQuest,
  bossQuestVersion,
  completion,
  lesson,
  questVersion,
  skill,
} from "../db/schema";
import {
  createTestDatabase,
  localContext,
  resetAiUsage,
  TEST_AI_PRICES,
  type TestDatabase,
} from "../test-support";
import { openBossQuest } from "./boss-quest";
import { deleteAdventure } from "./editing";
import { generateAdventure } from "./generate-adventure";
import { openSkill } from "./knowledge-quest";
import type { UseCaseContext } from "./result";

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const GOAL = "Learn chess fixture:valid-tree";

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
  await t.db.execute(sql`DELETE FROM adventure`);
  await resetAiUsage(t.db);
});

const logger: AiLogger = { warn: () => undefined };

function runtimeFor(env: Record<string, string> = FIXTURE_ENV): AiRuntime {
  return createAiRuntime({ db: t.db, env, logger });
}

/** A generated Adventure whose Skills have no content yet; the outline call is on `runtime`. */
async function newAdventure(runtime: AiRuntime, startingDifficulty = "Beginner") {
  const result = await generateAdventure(
    ctx,
    { goal: GOAL, startingDifficulty },
    { runtime, logger },
  );
  if (!result.ok || result.value.status !== "created") throw new Error("Expected created.");
  const adventureId = result.value.adventureId;
  const skills = await t.db
    .select()
    .from(skill)
    .where(eq(skill.adventureId, adventureId))
    .orderBy(skill.position);
  return { adventureId, skills };
}

async function setGoal(adventureId: string, goal: string) {
  await t.db.update(adventure).set({ goal }).where(eq(adventure.id, adventureId));
}

async function complete(skillId: string) {
  await t.db.insert(completion).values({
    id: randomUUID(),
    skillId,
    kind: "self_reported",
    reflection: null,
    completedAt: new Date(),
  });
}

async function open(skillId: string, adventureId: string, runtime?: AiRuntime) {
  const result = await openSkill(ctx, { skillId, adventureId }, { runtime, logger });
  if (!result.ok) throw new Error(`Expected an opened Skill, got ${result.error.code}.`);
  return result.value;
}

async function openBoss(adventureId: string, runtime?: AiRuntime) {
  const result = await openBossQuest(ctx, { adventureId }, { runtime, logger });
  if (!result.ok) throw new Error(`Expected an opened Boss Quest, got ${result.error.code}.`);
  return result.value;
}

async function contentCounts(skillId: string) {
  return {
    lessons: (await t.db.select().from(lesson).where(eq(lesson.skillId, skillId))).length,
    quests: await t.db.select().from(questVersion).where(eq(questVersion.skillId, skillId)),
    state: (await t.db.select().from(skill).where(eq(skill.id, skillId)))[0].contentState,
  };
}

describe("first open of an Available Skill", () => {
  it("generates its Lesson and Quest together, saves Quest version 1 and marks it generated", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);
    expect(runtime.fixture!.callCount).toBe(1);

    const opened = await open(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(2);
    if (opened.state !== "available") throw new Error(`Got ${opened.state}.`);
    expect(opened.lesson.body).toBeTruthy();
    expect(opened.quest).toMatchObject({ type: "knowledge", version: 1, questionCount: 5 });

    const saved = await contentCounts(skills[0].id);
    expect(saved.lessons).toBe(1);
    expect(saved.quests).toHaveLength(1);
    expect(saved.quests[0]).toMatchObject({ version: 1, isCurrent: true });
    expect(saved.state).toBe("generated");
  });

  it("asks the AI for content at the Adventure's stored Starting Difficulty", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor(), "Advanced");
    // A fresh runtime: the difficulty can only come from the saved Adventure.
    const runtime = runtimeFor();
    await open(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.calls).toHaveLength(1);
    expect(runtime.fixture!.calls[0].prompt).toContain("Write the lesson and quest for one skill");
    expect(runtime.fixture!.calls[0].prompt).toContain(
      "<starting_difficulty>\nAdvanced\n</starting_difficulty>",
    );
  });

  it("generates a Practical Quest for a practical Skill", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);
    await complete(skills[0].id);

    const opened = await open(skills[1].id, adventureId, runtime);
    expect(opened.state).toBe("available");
    expect(opened.state === "available" && opened.quest.type).toBe("practical");
  });

  it("serves saved content with no AI call, even when AI is none or unavailable", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);
    const first = await open(skills[0].id, adventureId, runtime);
    const calls = runtime.fixture!.callCount;

    const again = await open(skills[0].id, adventureId, runtime);
    const withNone = await open(skills[0].id, adventureId, runtimeFor({ [ENV.provider]: "none" }));
    const withoutRuntime = await open(skills[0].id, adventureId);

    expect(runtime.fixture!.callCount).toBe(calls);
    for (const reopened of [again, withNone, withoutRuntime]) {
      expect(reopened).toEqual(first);
    }
    expect((await contentCounts(skills[0].id)).quests).toHaveLength(1);
  });

  it("makes the Skill's content available to a later Learner request with a fresh runtime", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    await open(skills[0].id, adventureId, runtimeFor());
    const fresh = runtimeFor();
    const opened = await open(skills[0].id, adventureId, fresh);
    expect(opened.state).toBe("available");
    expect(fresh.fixture!.callCount).toBe(0);
  });
});

describe("when generation cannot happen", () => {
  it.each([
    ["a timeout", "timeout", "timeout"],
    ["invalid output", "wrong-option-count", "invalid_output"],
    ["a rate limit", "rate-limit", "rate_limited"],
    ["a provider refusal", "provider-refusal", "provider_refusal"],
  ])(
    "%s shows a retryable not-generated state, saves nothing and leaves other Skills alone",
    async (_name, scenario, failureType) => {
      const runtime = runtimeFor();
      const { adventureId, skills } = await newAdventure(runtime);
      await setGoal(adventureId, `Learn chess fixture:${scenario}`);

      const opened = await open(skills[0].id, adventureId, runtime);
      expect(opened).toMatchObject({ state: "not_generated", failureType });
      expect(opened.state === "not_generated" && opened.message).toBeTruthy();

      const saved = await contentCounts(skills[0].id);
      expect(saved).toMatchObject({ lessons: 0, state: "not_generated" });
      expect(saved.quests).toHaveLength(0);
      expect((await contentCounts(skills[1].id)).state).toBe("not_generated");

      // Retrying once the AI works again generates and saves the content.
      await setGoal(adventureId, GOAL);
      const retried = await open(skills[0].id, adventureId, runtime);
      expect(retried.state).toBe("available");
      expect((await contentCounts(skills[0].id)).state).toBe("generated");
    },
  );

  it.each([
    ["provider none", { [ENV.provider]: "none" }],
    ["no provider", {}],
    ["the daily cap used up", { ...FIXTURE_ENV, [ENV.dailyCap]: "0" }],
  ])("%s leaves the Skill not generated, with nothing saved", async (_name, env) => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    const opened = await open(skills[0].id, adventureId, runtimeFor(env));
    expect(opened.state).toBe("not_generated");
    const saved = await contentCounts(skills[0].id);
    expect(saved).toMatchObject({ lessons: 0, state: "not_generated" });
    expect(saved.quests).toHaveLength(0);
  });

  it("reports AI as unavailable when no runtime is given", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    const opened = await open(skills[0].id, adventureId);
    expect(opened).toMatchObject({ state: "not_generated", failureType: "ai_unavailable" });
  });

  it("does not block a Skill that already has content", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);
    await open(skills[0].id, adventureId, runtime);
    await setGoal(adventureId, "Learn chess fixture:timeout");
    const opened = await open(skills[0].id, adventureId, runtime);
    expect(opened.state).toBe("available");
  });
});

describe("generated content whose Quest type differs from the outline's", () => {
  it.each([
    ["knowledge", "practical", 0],
    ["practical", "knowledge", 1],
  ] as const)(
    "is rejected on first open of a %s Skill, saving nothing",
    async (expected, answered, index) => {
      const { adventureId, skills } = await newAdventure(runtimeFor());
      if (index > 0) await complete(skills[0].id);
      expect(skills[index].questType).toBe(expected);
      const model = new MockLanguageModelV4({
        doGenerate: async () => ({
          content: [{ type: "text" as const, text: JSON.stringify(makeSkillContent(answered)) }],
          finishReason: { unified: "stop" as const, raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 1, text: 1, reasoning: undefined },
          },
          warnings: [],
        }),
      });
      const runtime = createAiRuntime({
        db: t.db,
        env: {
          [ENV.provider]: "gemini",
          [ENV.geminiApiKey]: "fake-key",
          [ENV.prices]: TEST_AI_PRICES,
        },
        logger,
        factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
      });

      const opened = await open(skills[index].id, adventureId, runtime);

      // One call: the content passed validation, so the type guard rejected it.
      expect(model.doGenerateCalls).toHaveLength(1);
      expect(opened).toMatchObject({ state: "not_generated", failureType: "invalid_output" });
      const saved = await contentCounts(skills[index].id);
      expect(saved).toMatchObject({ lessons: 0, state: "not_generated" });
      expect(saved.quests).toHaveLength(0);
    },
  );
});

describe("Locked Skills", () => {
  it("never trigger generation", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);
    const calls = runtime.fixture!.callCount;

    const opened = await open(skills[2].id, adventureId, runtime);

    expect(opened.state).toBe("locked");
    expect(runtime.fixture!.callCount).toBe(calls);
    const saved = await contentCounts(skills[2].id);
    expect(saved).toMatchObject({ lessons: 0, state: "not_generated" });
  });
});

describe("two simultaneous first opens of the same Skill", () => {
  it("save exactly one Lesson and one Quest version, and both get the content", async () => {
    const runtime = runtimeFor();
    const { adventureId, skills } = await newAdventure(runtime);

    const [a, b] = await Promise.all([
      open(skills[0].id, adventureId, runtime),
      open(skills[0].id, adventureId, runtime),
    ]);

    expect(a.state).toBe("available");
    expect(b.state).toBe("available");
    const saved = await contentCounts(skills[0].id);
    expect(saved.lessons).toBe(1);
    expect(saved.quests).toHaveLength(1);
    expect(saved.quests[0].isCurrent).toBe(true);
    expect(saved.state).toBe("generated");
    expect(a.state === "available" && b.state === "available" && a.quest).toEqual(
      b.state === "available" && b.quest,
    );
  });
});

describe("simultaneous first opens share one generation", () => {
  /**
   * A model whose answers wait until `release()`. The prompt picks the content,
   * and `fail` makes every call a rate limit instead.
   */
  function delayedRuntime(options: { fail?: boolean; perLearner?: number } = {}) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        await gate;
        if (options.fail) {
          throw new APICallError({
            message: "Rate limit reached.",
            url: "test://provider",
            requestBodyValues: {},
            statusCode: 429,
            isRetryable: false,
          });
        }
        const asked = JSON.stringify(prompt);
        const content = asked.includes("Write the final boss quest")
          ? makeBossContent()
          : // The Skill's data is JSON inside the prompt, so its quotes are escaped.
            makeSkillContent(
              asked.includes('\\"questType\\":\\"practical\\"') ? "practical" : "knowledge",
            );
        return {
          content: [{ type: "text" as const, text: JSON.stringify(content) }],
          finishReason: { unified: "stop" as const, raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 1, text: 1, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });
    const runtime = createAiRuntime({
      db: t.db,
      env: {
        [ENV.provider]: "gemini",
        [ENV.geminiApiKey]: "fake-key",
        [ENV.maxConcurrentPerLearner]: String(options.perLearner ?? 1),
        [ENV.prices]: TEST_AI_PRICES,
      },
      logger,
      factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
    });
    return { runtime, model, release: () => release() };
  }

  /** Gives every started request time to reach the model or to join a running one. */
  async function waitForCalls(model: MockLanguageModelV4, count: number) {
    // Background work makes several database round trips before its provider
    // call, and Vitest's default waitFor deadline is 1 second.
    await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(count), { timeout: 15_000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(model.doGenerateCalls).toHaveLength(count);
  }

  it("makes one provider call for two requests for the same Skill", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    const { runtime, model, release } = delayedRuntime();

    const both = Promise.all([
      open(skills[0].id, adventureId, runtime),
      open(skills[0].id, adventureId, runtime),
    ]);
    await waitForCalls(model, 1);
    release();
    const [a, b] = await both;

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(a.state).toBe("available");
    expect(b).toEqual(a);
    expect((await contentCounts(skills[0].id)).quests).toHaveLength(1);
  });

  it("never calls the provider from the waiting request when the first one fails, and a later open tries again", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    const { runtime, model, release } = delayedRuntime({ fail: true });

    const both = Promise.all([
      open(skills[0].id, adventureId, runtime),
      open(skills[0].id, adventureId, runtime),
    ]);
    // Only the lease holder calls the provider while it is running.
    await waitForCalls(model, 1);
    release();
    const [a, b] = await both;

    // The first failed and freed the lease; the waiting request sent nothing.
    expect(model.doGenerateCalls).toHaveLength(1);
    expect([a, b].map((r) => r.state === "not_generated" && r.failureType).sort()).toEqual([
      "not_written",
      "rate_limited",
    ]);

    const later = runtimeFor();
    expect((await open(skills[0].id, adventureId, later)).state).toBe("available");
    expect(later.fixture!.callCount).toBe(1);
  });

  it("makes one provider call for two requests for the Boss Quest", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    for (const s of skills) await complete(s.id);
    const { runtime, model, release } = delayedRuntime();

    const both = Promise.all([openBoss(adventureId, runtime), openBoss(adventureId, runtime)]);
    await waitForCalls(model, 1);
    release();
    const [a, b] = await both;

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(a.state).toBe("available");
    expect(b).toEqual(a);
  });

  it("generates different Skills independently", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    await complete(skills[0].id);
    const { runtime, model, release } = delayedRuntime({ perLearner: 2 });

    // Both calls are waiting at once: neither Skill waits for the other.
    const both = Promise.all([
      open(skills[0].id, adventureId, runtime),
      open(skills[1].id, adventureId, runtime),
    ]);
    await waitForCalls(model, 2);
    release();
    await both;

    expect((await contentCounts(skills[0].id)).state).toBe("generated");
    expect((await contentCounts(skills[1].id)).state).toBe("generated");
  });
});

describe("deleting the Adventure while its content is being generated", () => {
  /** A model that deletes the Adventure, then answers with valid content. */
  function deletingRuntime(adventureId: string, content: unknown) {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        const deleted = await deleteAdventure(ctx, { adventureId, confirmed: true });
        if (!deleted.ok) throw new Error("Expected the Adventure to be deleted.");
        return {
          content: [{ type: "text" as const, text: JSON.stringify(content) }],
          finishReason: { unified: "stop" as const, raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 1, text: 1, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });
    const runtime = createAiRuntime({
      db: t.db,
      env: {
          [ENV.provider]: "gemini",
          [ENV.geminiApiKey]: "fake-key",
          [ENV.prices]: TEST_AI_PRICES,
        },
      logger,
      factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
    });
    return { runtime, model };
  }

  it("leaves opening the Skill as not found, saving nothing", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    const { runtime, model } = deletingRuntime(adventureId, makeSkillContent("knowledge"));
    const input = { skillId: skills[0].id, adventureId };

    const during = await openSkill(ctx, input, { runtime, logger });

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(during).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await openSkill(ctx, input, { runtime, logger })).toEqual(during);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await t.db.select().from(lesson)).toHaveLength(0);
    expect(await t.db.select().from(questVersion)).toHaveLength(0);
  });

  it("leaves opening the Boss Quest as not found, saving nothing", async () => {
    const { adventureId, skills } = await newAdventure(runtimeFor());
    for (const s of skills) await complete(s.id);
    const { runtime, model } = deletingRuntime(adventureId, makeBossContent());

    const during = await openBossQuest(ctx, { adventureId }, { runtime, logger });

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(during).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await openBossQuest(ctx, { adventureId }, { runtime, logger })).toEqual(during);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await t.db.select().from(bossQuestVersion)).toHaveLength(0);
  });
});

describe("the Boss Quest", () => {
  async function unlockedBoss(runtime: AiRuntime, startingDifficulty?: string) {
    const made = await newAdventure(runtime, startingDifficulty);
    for (const s of made.skills) await complete(s.id);
    return made.adventureId;
  }

  async function bossVersions(adventureId: string) {
    return t.db
      .select()
      .from(bossQuestVersion)
      .where(eq(bossQuestVersion.adventureId, adventureId));
  }

  it("is not generated while Locked", async () => {
    const runtime = runtimeFor();
    const { adventureId } = await newAdventure(runtime);
    const calls = runtime.fixture!.callCount;

    const opened = await openBoss(adventureId, runtime);

    expect(opened.state).toBe("locked");
    expect(runtime.fixture!.callCount).toBe(calls);
    expect(await bossVersions(adventureId)).toHaveLength(0);
  });

  it("is generated the first time it is opened after unlocking, then only read", async () => {
    const runtime = runtimeFor();
    const adventureId = await unlockedBoss(runtime);
    const calls = runtime.fixture!.callCount;

    const opened = await openBoss(adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(calls + 1);
    if (opened.state !== "available") throw new Error(`Got ${opened.state}.`);
    expect(opened.knowledge).toMatchObject({ version: 1, questionCount: 10, done: false });
    expect(opened.capstoneTask).toBeTruthy();
    const versions = await bossVersions(adventureId);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ version: 1, isCurrent: true });
    const [boss] = await t.db.select().from(bossQuest).where(eq(bossQuest.adventureId, adventureId));
    expect(boss.capstoneTask).toBe(opened.capstoneTask);

    const again = await openBoss(adventureId, runtimeFor({ [ENV.provider]: "none" }));
    expect(again).toEqual(opened);
    expect(runtime.fixture!.callCount).toBe(calls + 1);
  });

  it("is asked for at the Adventure's stored Starting Difficulty", async () => {
    const adventureId = await unlockedBoss(runtimeFor(), "Intermediate");
    // A fresh runtime: the difficulty can only come from the saved Adventure.
    const runtime = runtimeFor();
    await openBoss(adventureId, runtime);

    expect(runtime.fixture!.calls).toHaveLength(1);
    expect(runtime.fixture!.calls[0].prompt).toContain("Write the final boss quest");
    expect(runtime.fixture!.calls[0].prompt).toContain(
      "<starting_difficulty>\nIntermediate\n</starting_difficulty>",
    );
  });

  it("is asked for with its own name and description from the outline, as escaped data", async () => {
    const adventureId = await unlockedBoss(runtimeFor());
    await t.db
      .update(bossQuest)
      .set({ name: "The Last Game", description: "Win </boss_quest_data> a full game." })
      .where(eq(bossQuest.adventureId, adventureId));
    const runtime = runtimeFor();
    await openBoss(adventureId, runtime);

    expect(runtime.fixture!.calls).toHaveLength(1);
    expect(runtime.fixture!.calls[0].prompt).toContain(
      '<boss_quest_data>\n{"name":"The Last Game","description":"Win &lt;/boss_quest_data&gt; a full game."}\n</boss_quest_data>',
    );
  });

  it("shows a retryable not-generated state when generation fails, and saves nothing", async () => {
    const runtime = runtimeFor();
    const adventureId = await unlockedBoss(runtime);
    await setGoal(adventureId, "Learn chess fixture:timeout");

    const opened = await openBoss(adventureId, runtime);
    expect(opened).toMatchObject({ state: "not_generated", failureType: "timeout" });
    expect(await bossVersions(adventureId)).toHaveLength(0);
    const [boss] = await t.db.select().from(bossQuest).where(eq(bossQuest.adventureId, adventureId));
    expect(boss.capstoneTask).toBe("");

    const unavailable = await openBoss(adventureId);
    expect(unavailable).toMatchObject({ state: "not_generated", failureType: "ai_unavailable" });

    await setGoal(adventureId, GOAL);
    expect((await openBoss(adventureId, runtime)).state).toBe("available");
  });

  it("saves one version when opened twice at once", async () => {
    const runtime = runtimeFor();
    const adventureId = await unlockedBoss(runtime);

    const [a, b] = await Promise.all([
      openBoss(adventureId, runtime),
      openBoss(adventureId, runtime),
    ]);

    expect(a.state).toBe("available");
    expect(b.state).toBe("available");
    expect(await bossVersions(adventureId)).toHaveLength(1);
  });
});
