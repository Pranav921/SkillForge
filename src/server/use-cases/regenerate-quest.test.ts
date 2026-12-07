import { randomUUID } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeSkillContent } from "@/domain/content/fixtures";
import { knowledgeQuestSchema } from "@/domain/content/schemas";
import { seededRandom } from "@/domain/quiz";
import { ENV, type AiLogger } from "../ai/config";
import { createFixtureModel, type AiLanguageModel } from "../ai/fixture-model";
import { createAiRuntime, defaultFactories, type AiRuntime } from "../ai/runtime";
import {
  adventure,
  aiCallCounter,
  attempt,
  completion,
  learner,
  lesson,
  questVersion,
  skill,
} from "../db/schema";
import {
  createTestDatabase,
  localContext,
  resetAiUsage,
  TEST_AI_PRICES,
  withLearner,
  type TestDatabase,
} from "../test-support";
import { getAdventure, getDashboard } from "./adventures";
import { deleteAdventure } from "./editing";
import { generateAdventure } from "./generate-adventure";
import { getAttemptHistory, openSkill, startAttempt, submitAttempt } from "./knowledge-quest";
import { regenerateQuest } from "./regenerate-quest";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const GOAL = "Learn chess fixture:valid-tree";
const logger: AiLogger = { warn: () => undefined };

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;
beforeAll(async () => {
  t = await createTestDatabase();
  ctx = { ...(await localContext(t.db)), random: seededRandom(3) };
  const now = new Date();
  await t.db.insert(learner).values({ id: "learner-2", createdAt: now });
  other = withLearner(t.db, { id: "learner-2", createdAt: now });
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM adventure`);
  await resetAiUsage(t.db);
});

function runtimeFor(env: Record<string, string> = FIXTURE_ENV): AiRuntime {
  return createAiRuntime({ db: t.db, env, logger });
}

/** A generated Adventure whose first Skill (a Knowledge Quest) has been opened. */
async function openedFirstSkill(runtime: AiRuntime, startingDifficulty = "Beginner") {
  const made = await generateAdventure(
    ctx,
    { goal: GOAL, startingDifficulty },
    { runtime, logger },
  );
  if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
  const adventureId = made.value.adventureId;
  const [first] = await t.db
    .select()
    .from(skill)
    .where(eq(skill.adventureId, adventureId))
    .orderBy(skill.position);
  const opened = await openSkill(ctx, { skillId: first.id, adventureId }, { runtime, logger });
  if (!opened.ok || opened.value.state !== "available") throw new Error("Expected available.");
  return { adventureId, skillId: first.id };
}

const regenerate = (
  c: UseCaseContext,
  skillId: string,
  adventureId: string,
  runtime?: AiRuntime,
) => regenerateQuest(c, { skillId, adventureId }, { runtime, logger });

async function versions(skillId: string) {
  return t.db
    .select()
    .from(questVersion)
    .where(eq(questVersion.skillId, skillId))
    .orderBy(questVersion.version);
}

async function failedAttempt(skillId: string, adventureId: string) {
  const started = await startAttempt(ctx, { skillId, adventureId });
  if (!started.ok) throw new Error(started.error.message);
  const { questVersionId, presentation } = started.value;
  const result = await submitAttempt(ctx, {
    skillId,
    questVersionId,
    shownOrder: presentation.questions.map((q) => ({
      questionId: q.id,
      optionIds: q.options.map((o) => o.id),
    })),
    // The fixture's correct option is always `<question>o0`; pick another one.
    answers: presentation.questions.map((q) => ({
      questionId: q.id,
      optionId: q.options.find((o) => !o.id.endsWith("o0"))!.id,
    })),
  });
  if (!result.ok || result.value.passed) throw new Error("Expected a failed Attempt.");
  return { questVersionId, presentation };
}

async function passedAttempt(skillId: string, adventureId: string) {
  const started = await startAttempt(ctx, { skillId, adventureId });
  if (!started.ok) throw new Error(started.error.message);
  const { questVersionId, presentation } = started.value;
  const result = await submitAttempt(ctx, {
    skillId,
    questVersionId,
    shownOrder: presentation.questions.map((q) => ({
      questionId: q.id,
      optionIds: q.options.map((o) => o.id),
    })),
    // The fixture's correct option is always `<question>o0`.
    answers: presentation.questions.map((q) => ({
      questionId: q.id,
      optionId: q.options.find((o) => o.id.endsWith("o0"))!.id,
    })),
  });
  if (!result.ok || !result.value.passed) throw new Error("Expected a passed Attempt.");
}

describe("Regeneration", () => {
  it("creates a new current Quest version, keeps the Lesson and supersedes the old version", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    const [lessonBefore] = await t.db.select().from(lesson).where(eq(lesson.skillId, skillId));
    const calls = runtime.fixture!.callCount;

    const result = await regenerate(ctx, skillId, adventureId, runtime);

    expect(result).toMatchObject({ ok: true, value: { status: "regenerated", version: 2 } });
    expect(runtime.fixture!.callCount).toBe(calls + 1);
    // The stored Lesson is the context of the request.
    expect(runtime.fixture!.calls.at(-1)!.prompt).toContain(lessonBefore.body);
    const saved = await versions(skillId);
    expect(saved.map((v) => [v.version, v.isCurrent])).toEqual([
      [1, false],
      [2, true],
    ]);
    const questions = knowledgeQuestSchema.parse(saved[1].content).questions;
    expect(questions).toHaveLength(5);
    expect(questions[0].text).not.toBe(knowledgeQuestSchema.parse(saved[0].content).questions[0].text);
    const [lessonAfter] = await t.db.select().from(lesson).where(eq(lesson.skillId, skillId));
    expect(lessonAfter).toEqual(lessonBefore);

    const opened = await openSkill(ctx, { skillId, adventureId });
    expect(opened.ok && opened.value.state === "available" && opened.value.quest).toMatchObject({
      version: 2,
      questVersionId: saved[1].id,
    });
  });

  it("asks the AI for the new Quest at the Adventure's stored Starting Difficulty", async () => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor(), "Advanced");
    // A fresh runtime: the difficulty can only come from the saved Adventure.
    const runtime = runtimeFor();
    await regenerate(ctx, skillId, adventureId, runtime);

    expect(runtime.fixture!.calls).toHaveLength(1);
    expect(runtime.fixture!.calls[0].prompt).toContain("replacing an earlier one");
    expect(runtime.fixture!.calls[0].prompt).toContain(
      "<starting_difficulty>\nAdvanced\n</starting_difficulty>",
    );
  });

  it("regenerates the Practical Quest of an uncompleted Skill, keeping the Lesson, XP and progression", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId: firstId } = await openedFirstSkill(runtime);
    // The second Skill is practical; it unlocks once the first is Completed.
    await t.db.insert(completion).values({
      id: randomUUID(),
      skillId: firstId,
      kind: "verified",
      reflection: null,
      completedAt: new Date(),
    });
    const [, practical] = await t.db
      .select()
      .from(skill)
      .where(eq(skill.adventureId, adventureId))
      .orderBy(skill.position);
    expect(practical.questType).toBe("practical");
    const opened = await openSkill(ctx, { skillId: practical.id, adventureId }, { runtime, logger });
    expect(opened.ok && opened.value.state === "available" && opened.value.quest.type).toBe(
      "practical",
    );
    const [lessonBefore] = await t.db.select().from(lesson).where(eq(lesson.skillId, practical.id));
    const before = await getAdventure(ctx, { adventureId });
    const completions = await t.db.select().from(completion);
    const calls = runtime.fixture!.callCount;

    const result = await regenerate(ctx, practical.id, adventureId, runtime);

    expect(result).toMatchObject({ ok: true, value: { status: "regenerated", version: 2 } });
    expect(runtime.fixture!.callCount).toBe(calls + 1);
    const saved = await versions(practical.id);
    expect(saved.map((v) => [v.version, v.isCurrent])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect((saved[1].content as { type: string }).type).toBe("practical");
    const [lessonAfter] = await t.db.select().from(lesson).where(eq(lesson.skillId, practical.id));
    expect(lessonAfter).toEqual(lessonBefore);
    expect(await getAdventure(ctx, { adventureId })).toEqual(before);
    expect(await t.db.select().from(completion)).toEqual(completions);
  });

  it("keeps earlier Attempts listed and tagged,and rejects Attempts on the superseded version", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    const before = await failedAttempt(skillId, adventureId);

    const result = await regenerate(ctx, skillId, adventureId, runtime);
    expect(result.ok).toBe(true);

    const history = await getAttemptHistory(ctx, { skillId, adventureId });
    expect(history.ok && history.value).toHaveLength(1);
    expect(history.ok && history.value[0]).toMatchObject({ earlierVersion: true, questVersion: 1 });

    // An Attempt that still refers to the superseded version is rejected.
    const stale = await submitAttempt(ctx, {
      skillId,
      questVersionId: before.questVersionId,
      shownOrder: before.presentation.questions.map((q) => ({
        questionId: q.id,
        optionIds: q.options.map((o) => o.id),
      })),
      answers: before.presentation.questions.map((q) => ({
        questionId: q.id,
        optionId: q.options[0].id,
      })),
    });
    expect(stale).toMatchObject({ ok: false, error: { code: "quest_superseded" } });
    expect(await t.db.select().from(completion)).toHaveLength(0);

    // A new Attempt uses the new version and is not tagged.
    const next = await failedAttempt(skillId, adventureId);
    expect(next.questVersionId).not.toBe(before.questVersionId);
    const after = await getAttemptHistory(ctx, { skillId, adventureId });
    expect(after.ok && after.value.map((a) => a.earlierVersion).sort()).toEqual([false, true]);
  });

  it("leaves XP, Completions and every Skill's state unchanged", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    const view = () => getAdventure(ctx, { adventureId });
    const before = await view();

    await regenerate(ctx, skillId, adventureId, runtime);
    await regenerate(ctx, skillId, adventureId, runtime);

    expect(await view()).toEqual(before);
    expect(await t.db.select().from(completion)).toHaveLength(0);
    expect((await versions(skillId)).map((v) => v.version)).toEqual([1, 2, 3]);
  });

  it("is rejected on a Completed Skill, with nothing changed and no AI call", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    await t.db.insert(completion).values({
      id: randomUUID(),
      skillId,
      kind: "verified",
      reflection: null,
      completedAt: new Date(),
    });
    const calls = runtime.fixture!.callCount;

    const result = await regenerate(ctx, skillId, adventureId, runtime);

    expect(result).toMatchObject({ ok: false, error: { code: "skill_completed" } });
    expect(runtime.fixture!.callCount).toBe(calls);
    expect(await versions(skillId)).toHaveLength(1);
  });

  it("saves nothing when the Skill is Completed during the AI call", async () => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor());
    const before = await versions(skillId);
    let completedView: Awaited<ReturnType<typeof getAdventure>> | undefined;
    // While the AI "works", the Learner passes the current Quest.
    const model = createFixtureModel();
    const answer = model.doGenerate;
    model.doGenerate = async (callOptions) => {
      await passedAttempt(skillId, adventureId);
      completedView = await getAdventure(ctx, { adventureId });
      return answer(callOptions);
    };
    const runtime = createAiRuntime({
      db: t.db,
      env: FIXTURE_ENV,
      logger,
      factories: { ...defaultFactories, fixture: () => model },
    });

    const result = await regenerate(ctx, skillId, adventureId, runtime);

    expect(model.callCount).toBe(1);
    expect(result).toMatchObject({ ok: false, error: { code: "skill_completed" } });
    // The previous version is still current and no new version row exists.
    expect(await versions(skillId)).toEqual(before);
    expect(completedView?.ok).toBe(true);
    expect(await getAdventure(ctx, { adventureId })).toEqual(completedView);
    expect(await t.db.select().from(completion)).toHaveLength(1);
  });

  it.each([
    ["no runtime", undefined],
    ["provider none", { [ENV.provider]: "none" }],
  ])("is rejected when AI is unavailable (%s)", async (_name, env) => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor());

    const result = await regenerate(ctx, skillId, adventureId, env && runtimeFor(env));

    expect(result).toMatchObject({ ok: false, error: { code: "ai_unavailable" } });
    expect(await versions(skillId)).toHaveLength(1);
  });

  it("is rejected on a Locked Skill", async () => {
    const runtime = runtimeFor();
    const { adventureId } = await openedFirstSkill(runtime);
    const [third] = await t.db
      .select()
      .from(skill)
      .where(and(eq(skill.adventureId, adventureId), eq(skill.position, 2)));
    const result = await regenerate(ctx, third.id, adventureId, runtime);
    expect(result).toMatchObject({ ok: false, error: { code: "skill_locked" } });
  });

  it("is not found for another Learner's Skill, and for a Skill outside the named Adventure", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    const calls = runtime.fixture!.callCount;

    expect(await regenerate(other, skillId, adventureId, runtime)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await regenerate(ctx, skillId, "no-such-adventure", runtime)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(runtime.fixture!.callCount).toBe(calls);
    expect(await versions(skillId)).toHaveLength(1);
  });

  it("rejects malformed input", async () => {
    const result = await regenerateQuest(ctx, { skillId: "", learnerId: "x" }, { runtime: runtimeFor() });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it.each([
    ["a timeout", "timeout", "timeout"],
    ["invalid output", "wrong-option-count", "invalid_output"],
    ["a rate limit", "rate-limit", "rate_limited"],
    ["a provider refusal", "provider-refusal", "provider_refusal"],
  ])(
    "%s reports the failure and leaves the current Quest version untouched",
    async (_name, scenario, failureType) => {
      const runtime = runtimeFor();
      const { adventureId, skillId } = await openedFirstSkill(runtime);
      const before = await versions(skillId);
      await t.db
        .update(adventure)
        .set({ goal: `Learn chess fixture:${scenario}` })
        .where(eq(adventure.id, adventureId));

      const result = await regenerate(ctx, skillId, adventureId, runtime);

      expect(result).toMatchObject({ ok: true, value: { status: "failed", failureType } });
      expect(result.ok && result.value.status === "failed" && result.value.message).toBeTruthy();
      expect(await versions(skillId)).toEqual(before);
    },
  );

  it("reports a used-up daily cap as a failure and keeps the current Quest", async () => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor());
    const before = await versions(skillId);

    const result = await regenerate(
      ctx,
      skillId,
      adventureId,
      runtimeFor({ ...FIXTURE_ENV, [ENV.dailyCap]: "0" }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: { status: "failed", failureType: "daily_cap_reached" },
    });
    expect(await versions(skillId)).toEqual(before);
  });

  it.each([
    ["the call is interrupted", true],
    ["the answer still arrives", false],
  ])(
    "returns cancelled and changes nothing when cancelled mid-call and %s",
    async (_name, interrupted) => {
      const { adventureId, skillId: firstId } = await openedFirstSkill(runtimeFor());
      // Two Completions give XP; the third Skill (a Knowledge Quest) then has an Attempt.
      await passedAttempt(firstId, adventureId);
      const [, second, third] = await t.db
        .select()
        .from(skill)
        .where(eq(skill.adventureId, adventureId))
        .orderBy(skill.position);
      await t.db.insert(completion).values({
        id: randomUUID(),
        skillId: second.id,
        kind: "self_reported",
        reflection: null,
        completedAt: new Date(),
      });
      const opened = await openSkill(
        ctx,
        { skillId: third.id, adventureId },
        { runtime: runtimeFor(), logger },
      );
      expect(opened.ok && opened.value.state).toBe("available");
      await failedAttempt(third.id, adventureId);

      const snapshot = async () => ({
        versions: await t.db.select().from(questVersion),
        lessons: await t.db.select().from(lesson),
        completions: await t.db.select().from(completion),
        attempts: await t.db.select().from(attempt),
        view: await getAdventure(ctx, { adventureId }),
        dashboard: await getDashboard(ctx),
      });
      const before = await snapshot();
      expect(before.attempts).toHaveLength(2);
      expect(before.dashboard.ok && before.dashboard.value.totalXp).toBeGreaterThan(0);

      const controller = new AbortController();
      const model = createFixtureModel();
      const answer = model.doGenerate;
      model.doGenerate = async (callOptions) => {
        controller.abort();
        if (interrupted) callOptions.abortSignal!.throwIfAborted();
        return answer(callOptions);
      };
      const runtime = createAiRuntime({
        db: t.db,
        env: FIXTURE_ENV,
        logger,
        factories: { ...defaultFactories, fixture: () => model },
      });

      const result = await regenerateQuest(
        ctx,
        { skillId: third.id, adventureId },
        { runtime, logger, abortSignal: controller.signal },
      );

      expect(controller.signal.aborted).toBe(true);
      expect(result).toMatchObject({
        ok: true,
        value: { status: "failed", failureType: "cancelled" },
      });
      expect(await snapshot()).toEqual(before);
    },
  );

  it("rejects a Quest of another type than the outline's, saving nothing", async () => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor());
    const before = await versions(skillId);
    // Valid content, but practical, for a Skill whose Quest type is knowledge.
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [
          { type: "text" as const, text: JSON.stringify(makeSkillContent("practical")) },
        ],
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

    const result = await regenerate(ctx, skillId, adventureId, runtime);

    // One call: the content passed validation, so the type guard rejected it.
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(result).toMatchObject({
      ok: true,
      value: { status: "failed", failureType: "invalid_output" },
    });
    expect(await versions(skillId)).toEqual(before);
  });

  it("saves one new version when two Regenerations run at once", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);

    const results = await Promise.all([
      regenerate(ctx, skillId, adventureId, runtime),
      regenerate(ctx, skillId, adventureId, runtime),
    ]);

    expect(results.filter((r) => r.ok && r.value.status === "regenerated")).toHaveLength(1);
    const saved = await versions(skillId);
    expect(saved.map((v) => v.version)).toEqual([1, 2]);
    expect(saved.filter((v) => v.isCurrent)).toHaveLength(1);
  });
});

describe("deleting the Adventure during a Regeneration", () => {
  const remove = async (adventureId: string) => {
    const deleted = await deleteAdventure(ctx, { adventureId, confirmed: true });
    if (!deleted.ok) throw new Error("Expected the Adventure to be deleted.");
  };

  /** A model whose first call deletes the Adventure; every call answers `text`. */
  function deletingRuntime(adventureId: string, text: string) {
    let deleted = false;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        if (!deleted) {
          deleted = true;
          await remove(adventureId);
        }
        return {
          content: [{ type: "text" as const, text }],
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

  const callsCounted = async () =>
    (await t.db.select().from(aiCallCounter)).reduce((n, row) => n + row.calls, 0);

  it.each([
    ["a valid answer", JSON.stringify(makeSkillContent("knowledge")), 1],
    // The first answer and its one repair call.
    ["answers that are invalid twice", "not json", 2],
  ])("is not found after %s, saving nothing, and each call is counted", async (_name, text, calls) => {
    const { adventureId, skillId } = await openedFirstSkill(runtimeFor());
    const { runtime, model } = deletingRuntime(adventureId, text);
    const counted = await callsCounted();

    const result = await regenerate(ctx, skillId, adventureId, runtime);

    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(model.doGenerateCalls).toHaveLength(calls);
    expect(await callsCounted()).toBe(counted + calls);
    expect(await t.db.select().from(questVersion)).toHaveLength(0);
    expect(await t.db.select().from(lesson)).toHaveLength(0);
  });

  it("is not found when the deletion lands just before the save", async () => {
    const runtime = runtimeFor();
    const { adventureId, skillId } = await openedFirstSkill(runtime);
    // PostgreSQL equivalent of intercepting the SQLite batch: after the provider
    // call, the first transaction is the existence check; the deletion lands
    // right before the second one, the save.
    const callsBefore = runtime.fixture!.callCount;
    let afterCall = 0;
    const racing: UseCaseContext = {
      ...ctx,
      tx: async (fn) => {
        if (runtime.fixture!.callCount > callsBefore && ++afterCall === 2) {
          await remove(adventureId);
        }
        return ctx.tx(fn);
      },
    };

    const result = await regenerate(racing, skillId, adventureId, runtime);

    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await t.db.select().from(questVersion)).toHaveLength(0);
  });
});

describe("Regeneration on an Adventure started from a Starter Tree", () => {
  it("works the same way, keeping the stored Lesson and links", async () => {
    const runtime = runtimeFor();
    const started = await startAdventure(ctx, { starterTreeId: "sample-git-basics" });
    if (!started.ok) throw new Error(started.error.message);
    const { adventureId } = started.value;
    const view = await getAdventure(ctx, { adventureId });
    if (!view.ok) throw new Error(view.error.message);
    const first = view.value.skills.find(
      (s) => s.state === "available" && s.questType === "knowledge",
    )!;
    const [lessonBefore] = await t.db.select().from(lesson).where(eq(lesson.skillId, first.id));

    const result = await regenerate(ctx, first.id, adventureId, runtime);

    expect(result).toMatchObject({ ok: true, value: { status: "regenerated", version: 2 } });
    expect((await versions(first.id)).map((v) => [v.version, v.isCurrent])).toEqual([
      [1, false],
      [2, true],
    ]);
    const [lessonAfter] = await t.db.select().from(lesson).where(eq(lesson.skillId, first.id));
    expect(lessonAfter).toEqual(lessonBefore);

    expect(await regenerate(ctx, first.id, adventureId)).toMatchObject({
      ok: false,
      error: { code: "ai_unavailable" },
    });
  });
});
