import { randomUUID } from "node:crypto";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeSkillContent } from "@/domain/content/fixtures";
import { ENV, loadAiConfig, type AiLogger } from "../ai/config";
import type { AiLanguageModel } from "../ai/fixture-model";
import { createAiRuntime, defaultFactories, type AiRuntime } from "../ai/runtime";
import { adventure, attempt, completion, lesson, questVersion, skill } from "../db/schema";
import {
  createTestDatabase,
  localContext,
  resetAiUsage,
  TEST_AI_PRICES,
  type TestDatabase,
} from "../test-support";
import { getAdventure } from "./adventures";
import { generateSkillContent, notGenerated } from "./content-generation";
import { deleteAdventure } from "./editing";
import { generateAdventure } from "./generate-adventure";
import { openSkill } from "./knowledge-quest";
import { prefetchNextSkill } from "./prefetch-next-skill";
import type { UseCaseContext } from "./result";

// Every export keeps its real behaviour unless a test overrides one call.
vi.mock("./content-generation", { spy: true });

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const PREFETCH_ENV = { ...FIXTURE_ENV, [ENV.prefetch]: "next-skill" };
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

const warnings: string[] = [];
const logger: AiLogger = { warn: (m) => void warnings.push(m) };
beforeEach(() => {
  warnings.length = 0;
});

function runtimeFor(env: Record<string, string> = PREFETCH_ENV): AiRuntime {
  return createAiRuntime({ db: t.db, env, logger });
}

/** An Adventure whose first Skill is opened (so its content exists). */
async function newAdventure() {
  const made = await generateAdventure(
    ctx,
    { goal: GOAL, startingDifficulty: "Beginner" },
    { runtime: runtimeFor(FIXTURE_ENV), logger },
  );
  if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
  const adventureId = made.value.adventureId;
  const skills = await t.db
    .select()
    .from(skill)
    .where(eq(skill.adventureId, adventureId))
    .orderBy(skill.position);
  await open(skills[0].id, adventureId, runtimeFor(FIXTURE_ENV));
  return { adventureId, skills };
}

async function open(skillId: string, adventureId: string, runtime?: AiRuntime) {
  const result = await openSkill(ctx, { skillId, adventureId }, { runtime, logger });
  if (!result.ok) throw new Error(`Expected an opened Skill, got ${result.error.code}.`);
  return result.value;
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

async function prefetch(skillId: string, adventureId: string, runtime: AiRuntime) {
  await prefetchNextSkill(ctx, { skillId, adventureId }, { runtime, logger });
}

async function savedContent(skillId: string) {
  return {
    lessons: (await t.db.select().from(lesson).where(eq(lesson.skillId, skillId))).length,
    quests: (await t.db.select().from(questVersion).where(eq(questVersion.skillId, skillId)))
      .length,
    state: (await t.db.select().from(skill).where(eq(skill.id, skillId)))[0].contentState,
  };
}

const NOTHING = { lessons: 0, quests: 0, state: "not_generated" };

/** A model whose answers wait until `release()`; `onCall` runs when a call starts. */
function controlledRuntime(options: { onCall?: () => Promise<void>; gate?: boolean } = {}) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      await options.onCall?.();
      if (options.gate) await gate;
      return {
        content: [{ type: "text" as const, text: JSON.stringify(makeSkillContent("practical")) }],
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
      ...PREFETCH_ENV,
      [ENV.provider]: "gemini",
      [ENV.geminiApiKey]: "fake-key",
      [ENV.prices]: TEST_AI_PRICES,
    },
    logger,
    factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
  });
  return { runtime, model, release: () => release() };
}

describe("the SKILLFORGE_AI_PREFETCH setting", () => {
  it.each([
    [undefined, false],
    ["", false],
    ["off", false],
    ["Next-Skill", false],
    [" next-skill", false],
    ["next-skill", true],
  ])("%j gives prefetching %s", (value, on) => {
    const env = { ...FIXTURE_ENV, ...(value === undefined ? {} : { [ENV.prefetch]: value }) };
    expect(loadAiConfig(env, { logger }).settings.prefetchNextSkill).toBe(on);
  });
});

describe("prefetchNextSkill", () => {
  it("does nothing by default", async () => {
    const { adventureId, skills } = await newAdventure();
    const runtime = runtimeFor(FIXTURE_ENV);

    await prefetch(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedContent(skills[1].id)).toEqual(NOTHING);
  });

  it("generates exactly the next Skill's content, leaving it Locked and XP unchanged", async () => {
    const { adventureId, skills } = await newAdventure();
    const before = await getAdventure(ctx, { adventureId });
    const runtime = runtimeFor();

    await prefetch(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(1);
    expect(await savedContent(skills[1].id)).toEqual({
      lessons: 1,
      quests: 1,
      state: "generated",
    });
    expect(await savedContent(skills[2].id)).toEqual(NOTHING);
    const after = await getAdventure(ctx, { adventureId });
    if (!before.ok || !after.ok) throw new Error("Expected the Adventure.");
    expect(after.value.skills.map((s) => s.state)).toEqual(
      before.value.skills.map((s) => s.state),
    );
    expect(after.value.skills[1].state).toBe("locked");
    expect(after.value.adventure.xp).toBe(before.value.adventure.xp);
    expect(await t.db.select().from(completion)).toHaveLength(0);
    expect(await t.db.select().from(attempt)).toHaveLength(0);
    // A Locked Skill with content still shows its Prerequisites.
    const opened = await open(skills[1].id, adventureId, runtime);
    expect(opened).toMatchObject({ state: "locked" });
    expect(runtime.fixture!.callCount).toBe(1);
  });

  it("does nothing when the next Skill is already generated", async () => {
    const { adventureId, skills } = await newAdventure();
    await complete(skills[0].id);
    await open(skills[1].id, adventureId, runtimeFor(FIXTURE_ENV));
    await t.db.delete(completion);
    const runtime = runtimeFor();

    await prefetch(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
  });

  it("does nothing when the current Skill's content is not generated", async () => {
    const { adventureId, skills } = await newAdventure();
    await complete(skills[0].id);
    const runtime = runtimeFor();

    // Skill 2 is Available, but has no content yet.
    await prefetch(skills[1].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
  });

  it("does nothing when the current Skill is Locked", async () => {
    const { adventureId, skills } = await newAdventure();
    const runtime = runtimeFor();

    await prefetch(skills[1].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedContent(skills[2].id)).toEqual(NOTHING);
  });

  it("does nothing when the current Skill is Completed", async () => {
    const { adventureId, skills } = await newAdventure();
    await complete(skills[0].id);
    const runtime = runtimeFor();

    await prefetch(skills[0].id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedContent(skills[1].id)).toEqual(NOTHING);
  });

  it("does nothing when the next step is the Boss Quest", async () => {
    const { adventureId, skills } = await newAdventure();
    for (const s of skills.slice(0, -1)) await complete(s.id);
    const last = skills[skills.length - 1];
    await open(last.id, adventureId, runtimeFor(FIXTURE_ENV));
    const runtime = runtimeFor();

    await prefetch(last.id, adventureId, runtime);

    expect(runtime.fixture!.callCount).toBe(0);
  });

  it("does nothing for a Skill of another Adventure", async () => {
    const { skills } = await newAdventure();
    const runtime = runtimeFor();

    await prefetch(skills[0].id, "another-adventure", runtime);

    expect(runtime.fixture!.callCount).toBe(0);
  });

  it("skips a prefetch requested while one is running", async () => {
    const { adventureId, skills } = await newAdventure();
    const { runtime, model, release } = controlledRuntime({ gate: true });

    const first = prefetch(skills[0].id, adventureId, runtime);
    // The background prefetch makes several database round trips before its
    // provider call, and Vitest's default waitFor deadline is 1 second.
    await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1), { timeout: 15_000 });
    await prefetch(skills[0].id, adventureId, runtime);
    release();
    await first;

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await savedContent(skills[1].id)).toMatchObject({ state: "generated" });
  });

  it("makes one call in all for a prefetch and a first open of the same Skill", async () => {
    const { adventureId, skills } = await newAdventure();
    const { runtime, model, release } = controlledRuntime({ gate: true });

    const running = prefetch(skills[0].id, adventureId, runtime);
    // The background prefetch makes several database round trips before its
    // provider call, and Vitest's default waitFor deadline is 1 second.
    await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1), { timeout: 15_000 });
    await complete(skills[0].id);
    const opening = open(skills[1].id, adventureId, runtime);
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    const [, opened] = await Promise.all([running, opening]);

    expect(opened.state).toBe("available");
    expect(model.doGenerateCalls).toHaveLength(1);

    // Later: the saved content is read, with no further call.
    await open(skills[1].id, adventureId, runtime);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("makes no further call for a first open after a finished prefetch", async () => {
    const { adventureId, skills } = await newAdventure();
    const runtime = runtimeFor();

    await prefetch(skills[0].id, adventureId, runtime);
    await complete(skills[0].id);
    const opened = await open(skills[1].id, adventureId, runtime);

    expect(opened.state).toBe("available");
    expect(runtime.fixture!.callCount).toBe(1);
  });

  it("does not throw or save anything when the provider fails, and a first open retries", async () => {
    const { adventureId, skills } = await newAdventure();
    await t.db
      .update(adventure)
      .set({ goal: "Learn chess fixture:rate-limit" })
      .where(eq(adventure.id, adventureId));
    const runtime = runtimeFor();

    await expect(prefetch(skills[0].id, adventureId, runtime)).resolves.toBeUndefined();

    expect(await savedContent(skills[1].id)).toEqual(NOTHING);
    expect(warnings).toEqual(["prefetch of the next Skill's content did not complete"]);

    await t.db
      .update(adventure)
      .set({ goal: GOAL })
      .where(eq(adventure.id, adventureId));
    await complete(skills[0].id);
    const opened = await open(skills[1].id, adventureId, runtime);
    expect(opened.state).toBe("available");
  });

  it("does not throw when the daily cap is reached, and says nothing", async () => {
    const { adventureId, skills } = await newAdventure();
    const runtime = runtimeFor({ ...PREFETCH_ENV, [ENV.dailyCap]: "0" });

    await expect(prefetch(skills[0].id, adventureId, runtime)).resolves.toBeUndefined();

    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedContent(skills[1].id)).toEqual(NOTHING);
    expect(warnings).toEqual([]);
  });

  it("says nothing when another request's generation was not written", async () => {
    const { adventureId, skills } = await newAdventure();
    const runtime = runtimeFor();
    vi.mocked(generateSkillContent).mockClear();
    vi.mocked(generateSkillContent).mockResolvedValueOnce(notGenerated("not_written"));

    await prefetch(skills[0].id, adventureId, runtime);

    expect(generateSkillContent).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
  });

  it("does not throw or save anything when the Adventure is deleted during the prefetch", async () => {
    const { adventureId, skills } = await newAdventure();
    const { runtime, model } = controlledRuntime({
      onCall: async () => {
        const deleted = await deleteAdventure(ctx, { adventureId, confirmed: true });
        if (!deleted.ok) throw new Error("Expected the Adventure to be deleted.");
      },
    });

    await expect(prefetch(skills[0].id, adventureId, runtime)).resolves.toBeUndefined();

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await t.db.select().from(lesson)).toHaveLength(0);
    expect(await t.db.select().from(questVersion)).toHaveLength(0);
  });

  it("does not throw when the provider throws outright", async () => {
    const { adventureId, skills } = await newAdventure();
    const { runtime } = controlledRuntime({
      onCall: async () => {
        throw new APICallError({
          message: "Boom",
          url: "test://provider",
          requestBodyValues: {},
          statusCode: 500,
          isRetryable: false,
        });
      },
    });

    await expect(prefetch(skills[0].id, adventureId, runtime)).resolves.toBeUndefined();
    expect(await savedContent(skills[1].id)).toEqual(NOTHING);
  });
});
