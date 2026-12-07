import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ENV, type AiLogger } from "../ai/config";
import { createAiRuntime, type AiRuntime } from "../ai/runtime";
import {
  adventure,
  bossQuest,
  bossQuestVersion,
  learner,
  lesson,
  prerequisite,
  questVersion,
  skill,
} from "../db/schema";
import {
  createTestDatabase,
  localContext,
  resetAiUsage,
  withLearner,
  type TestDatabase,
} from "../test-support";
import { getAdventure } from "./adventures";
import { generateAdventure, type GenerateAdventureOutcome } from "./generate-adventure";
import type { UseCaseContext } from "./result";

const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };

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
  // Adventures cascade to their Skills, prerequisites and Boss Quest.
  await t.db.execute(sql`DELETE FROM adventure`);
  await resetAiUsage(t.db);
});

const logger: AiLogger = { warn: () => undefined };

function runtimeFor(env: Record<string, string> = FIXTURE_ENV): AiRuntime {
  return createAiRuntime({ db: t.db, env, logger });
}

const input = (scenario: string, extra: Record<string, unknown> = {}) => ({
  goal: `Learn chess fixture:${scenario}`,
  startingDifficulty: "Beginner",
  ...extra,
});

async function run(
  runtime: AiRuntime,
  value: unknown,
  abortSignal?: AbortSignal,
  context: UseCaseContext = ctx,
) {
  return generateAdventure(context, value, { runtime, abortSignal, logger });
}

async function outcomeOf(
  runtime: AiRuntime,
  value: unknown,
  abortSignal?: AbortSignal,
): Promise<GenerateAdventureOutcome> {
  const result = await run(runtime, value, abortSignal);
  if (!result.ok) throw new Error(`Expected an outcome, got ${result.error.code}.`);
  return result.value;
}

async function savedCounts() {
  const count = async (table: string) =>
    Number((await t.db.execute(sql.raw(`SELECT COUNT(*) AS n FROM ${table}`)))[0].n);
  return {
    adventures: await count("adventure"),
    skills: await count("skill"),
    prerequisites: await count("prerequisite"),
    bossQuests: await count("boss_quest"),
  };
}

const NOTHING = { adventures: 0, skills: 0, prerequisites: 0, bossQuests: 0 };

describe("a valid outline", () => {
  it("is saved as an Adventure owned by the resolved Learner", async () => {
    const runtime = runtimeFor();
    const outcome = await outcomeOf(runtime, input("valid-tree"));
    if (outcome.status !== "created") throw new Error(`Got ${outcome.status}.`);
    expect(runtime.fixture!.callCount).toBe(1);

    const [row] = await t.db.select().from(adventure).where(eq(adventure.id, outcome.adventureId));
    expect(row.learnerId).toBe(ctx.learner.id);
    expect(row.source).toBe("generated");
    expect(row.goal).toBe("Learn chess fixture:valid-tree");
    expect(row.name).toBe(row.goal);
    expect(row.startingDifficulty).toBe("Beginner");
    expect(row.background).toBeNull();

    const view = await getAdventure(ctx, { adventureId: outcome.adventureId });
    expect(view.ok && view.value.skills).toHaveLength(10);
    expect(view.ok && view.value.skills.filter((s) => s.state === "available")).toHaveLength(1);
  });

  it("saves every Skill as not generated, with prerequisites and the Boss Quest outline", async () => {
    const outcome = await outcomeOf(runtimeFor(), input("valid-tree"));
    if (outcome.status !== "created") throw new Error(`Got ${outcome.status}.`);
    const id = outcome.adventureId;

    const skills = await t.db.select().from(skill).where(eq(skill.adventureId, id));
    expect(skills).toHaveLength(10);
    expect(skills.every((s) => s.contentState === "not_generated")).toBe(true);
    expect(skills.map((s) => s.position).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(await t.db.select().from(prerequisite)).toHaveLength(9);

    const [boss] = await t.db.select().from(bossQuest).where(eq(bossQuest.adventureId, id));
    expect(boss.name).toBeTruthy();
    expect(boss.description).toBeTruthy();
    // No Lesson or Quest content exists until it is generated on first open.
    expect(await t.db.select().from(lesson)).toHaveLength(0);
    expect(await t.db.select().from(questVersion)).toHaveLength(0);
    expect(await t.db.select().from(bossQuestVersion)).toHaveLength(0);
  });

  it("is saved after one repair call when the first answer was invalid", async () => {
    const runtime = runtimeFor();
    const outcome = await outcomeOf(runtime, input("valid-after-repair"));
    expect(outcome.status).toBe("created");
    expect(runtime.fixture!.callCount).toBe(2);
    expect((await savedCounts()).adventures).toBe(1);
  });

  it("keeps the trimmed background, and stores none when it is blank", async () => {
    const withBackground = await outcomeOf(
      runtimeFor(),
      input("valid-tree", { background: "  I play casually.  " }),
    );
    const blank = await outcomeOf(runtimeFor(), input("valid-tree", { background: "   " }));
    if (withBackground.status !== "created" || blank.status !== "created") {
      throw new Error("Expected both to be created.");
    }
    const rows = await t.db.select().from(adventure);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(withBackground.adventureId)!.background).toBe("I play casually.");
    expect(byId.get(blank.adventureId)!.background).toBeNull();
  });

  it("accepts the longest Goal and background and every Starting Difficulty", async () => {
    const goal = `${"g".repeat(120 - " fixture:valid-tree".length)} fixture:valid-tree`;
    expect(goal).toHaveLength(120);
    for (const startingDifficulty of ["Beginner", "Intermediate", "Advanced"]) {
      const outcome = await outcomeOf(runtimeFor(), {
        goal,
        startingDifficulty,
        background: "b".repeat(300),
      });
      expect(outcome.status).toBe("created");
    }
    expect((await savedCounts()).adventures).toBe(3);
  });

  it.each(["Beginner", "Intermediate", "Advanced"])(
    "asks the AI for an outline at the chosen Starting Difficulty (%s)",
    async (startingDifficulty) => {
      const runtime = runtimeFor();
      await outcomeOf(runtime, input("valid-tree", { startingDifficulty }));
      expect(runtime.fixture!.calls).toHaveLength(1);
      expect(runtime.fixture!.calls[0].prompt).toContain(
        `<starting_difficulty>\n${startingDifficulty}\n</starting_difficulty>`,
      );
    },
  );

  it("names the Adventure with the Goal cut to 80 characters and keeps the full Goal", async () => {
    // The 80th character is a space, so the cut name is also trimmed.
    const goal = `${"g".repeat(79)} more fixture:valid-tree`;
    const outcome = await outcomeOf(runtimeFor(), { goal, startingDifficulty: "Beginner" });
    if (outcome.status !== "created") throw new Error(`Got ${outcome.status}.`);
    const [row] = await t.db.select().from(adventure).where(eq(adventure.id, outcome.adventureId));
    expect(row.name).toBe("g".repeat(79));
    expect(row.goal).toBe(goal);
  });

  it("is owned by the Learner in the context, and invisible to another Learner", async () => {
    await t.db.insert(learner).values({ id: "other", createdAt: new Date() });
    const other: UseCaseContext = withLearner(t.db, { id: "other", createdAt: new Date() });
    const result = await run(runtimeFor(), input("valid-tree"), undefined, other);
    if (!result.ok || result.value.status !== "created") throw new Error("Expected created.");
    const { adventureId } = result.value;

    const [row] = await t.db.select().from(adventure).where(eq(adventure.id, adventureId));
    expect(row.learnerId).toBe("other");
    const asLocal = await getAdventure(ctx, { adventureId });
    expect(asLocal.ok).toBe(false);
    expect(asLocal.ok === false && asLocal.error.code).toBe("not_found");
    await t.db.delete(adventure).where(eq(adventure.id, adventureId));
    await t.db.delete(learner).where(eq(learner.id, "other"));
  });
});

describe("input limits are enforced on the server", () => {
  const BAD: [string, unknown][] = [
    ["no Goal", { startingDifficulty: "Beginner" }],
    ["an empty Goal", { goal: "", startingDifficulty: "Beginner" }],
    ["a blank Goal", { goal: "   ", startingDifficulty: "Beginner" }],
    ["a Goal over 120 characters", { goal: "g".repeat(121), startingDifficulty: "Beginner" }],
    ["no Starting Difficulty", { goal: "Learn chess" }],
    ["an unknown Starting Difficulty", { goal: "Learn chess", startingDifficulty: "Expert" }],
    ["a lower-case Starting Difficulty", { goal: "Learn chess", startingDifficulty: "beginner" }],
    [
      "a background over 300 characters",
      { goal: "Learn chess", startingDifficulty: "Beginner", background: "b".repeat(301) },
    ],
    ["a non-string Goal", { goal: 5, startingDifficulty: "Beginner" }],
    ["a provider field", { goal: "Learn chess", startingDifficulty: "Beginner", provider: "gemini" }],
    ["a Learner field", { goal: "Learn chess", startingDifficulty: "Beginner", learnerId: "x" }],
    ["no object at all", null],
  ];

  it.each(BAD)("rejects %s, makes no AI call and saves nothing", async (_name, value) => {
    const runtime = runtimeFor();
    const result = await run(runtime, value);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.code).toBe("invalid_input");
    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedCounts()).toEqual(NOTHING);
  });
});

describe("AI that is unavailable", () => {
  it.each([
    ["provider none", { [ENV.provider]: "none" }],
    ["no provider", {}],
    ["fixture without its test flag", { [ENV.provider]: "fixture" }],
    ["gemini without a key", { [ENV.provider]: "gemini" }],
  ])("with %s fails with ai_unavailable and saves nothing", async (_name, env) => {
    const runtime = runtimeFor(env);
    expect(runtime.status.available).toBe(false);
    const outcome = await outcomeOf(runtime, input("valid-tree"));
    expect(outcome).toMatchObject({ status: "failure", failureType: "ai_unavailable" });
    expect(runtime.model).toBeNull();
    expect(await savedCounts()).toEqual(NOTHING);
  });
});

describe("a Goal refusal", () => {
  it.each([
    ["refusal-too-vague", "too_vague"],
    ["refusal-not-learnable", "not_learnable"],
    ["refusal-unsafe", "unsafe"],
  ])("%s is returned and nothing is saved", async (scenario, reason) => {
    const outcome = await outcomeOf(runtimeFor(), input(scenario));
    expect(outcome).toMatchObject({ status: "refusal", reason });
    expect(outcome.status === "refusal" && outcome.message).toBeTruthy();
    expect(await savedCounts()).toEqual(NOTHING);
  });
});

describe("a failure", () => {
  it.each([
    ["cycle", "invalid_output"],
    ["unknown-prerequisite", "invalid_output"],
    ["truncated-json", "truncated"],
    ["timeout", "timeout"],
    ["rate-limit", "rate_limited"],
    ["provider-refusal", "provider_refusal"],
  ])("%s gives %s with a message, and nothing is saved", async (scenario, failureType) => {
    const outcome = await outcomeOf(runtimeFor(), input(scenario));
    expect(outcome).toMatchObject({ status: "failure", failureType });
    expect(outcome.status === "failure" && outcome.message).toBeTruthy();
    expect(await savedCounts()).toEqual(NOTHING);
  });

  it("is reported when the daily cap is used up, with no provider call", async () => {
    const runtime = runtimeFor({ ...FIXTURE_ENV, [ENV.dailyCap]: "0" });
    const outcome = await outcomeOf(runtime, input("valid-tree"));
    expect(outcome).toMatchObject({ status: "failure", failureType: "daily_cap_reached" });
    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedCounts()).toEqual(NOTHING);
  });
});

describe("cancelling", () => {
  it("passes the abort signal to the provider, which sees the abort; nothing is saved", async () => {
    const runtime = runtimeFor();
    const controller = new AbortController();
    const pending = outcomeOf(runtime, input("slow"), controller.signal);
    // Background work makes several database round trips before its provider
    // call, and Vitest's default waitFor deadline is 1 second.
    await vi.waitFor(() => expect(runtime.fixture!.callCount).toBe(1), { timeout: 15_000 });
    expect(runtime.fixture!.calls[0].scenario).toBe("slow");
    expect(runtime.fixture!.calls[0].abortSignal?.aborted).toBe(false);

    controller.abort();
    const outcome = await pending;

    expect(outcome).toMatchObject({ status: "failure", failureType: "cancelled" });
    expect(runtime.fixture!.calls[0].abortSignal?.aborted).toBe(true);
    expect(await savedCounts()).toEqual(NOTHING);
  });

  it("makes no provider call when the request was already cancelled", async () => {
    const runtime = runtimeFor();
    const outcome = await outcomeOf(runtime, input("valid-tree"), AbortSignal.abort());
    expect(outcome).toMatchObject({ status: "failure", failureType: "cancelled" });
    expect(runtime.fixture!.callCount).toBe(0);
    expect(await savedCounts()).toEqual(NOTHING);
  });
});
