import { eq } from "drizzle-orm";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  makeBody,
  makeBossContent,
  makeOutline,
  makeSkillContent,
} from "@/domain/content/fixtures";
import type {
  BossQuestContent,
  Question,
  SkillContent,
  SkillTreeOutline,
} from "@/domain/content/schemas";
import { LESSON_LIMIT_WORDS } from "@/domain/content/validation";
import { ENV, type AiLogger } from "../ai/config";
import type { AiLanguageModel } from "../ai/fixture-model";
import { generateContent, type GenerationRequest } from "../ai/pipeline";
import { createAiRuntime, defaultFactories } from "../ai/runtime";
import { adventure, bossQuest, bossQuestVersion, lesson, questVersion, skill } from "../db/schema";
import {
  createTestDatabase,
  localContext,
  resetAiUsage,
  TEST_AI_PRICES,
  type TestDatabase,
} from "../test-support";
import { generateBossContent, generateSkillContent } from "./content-generation";
import { generateAdventure } from "./generate-adventure";
import type { UseCaseContext } from "./result";

// Malformed AI answers are repaired once or rejected, and never saved.

const logger: AiLogger = { warn: () => undefined };
const GOAL = "Learn chess";

type Target = "outline" | "knowledge" | "practical" | "boss";

interface MalformedCase {
  target: Target;
  name: string;
  code: string;
  answer: unknown;
}

function outline(name: string, code: string, change: (o: SkillTreeOutline) => void): MalformedCase {
  const answer = makeOutline();
  change(answer);
  return { target: "outline", name, code, answer };
}

function knowledge(
  name: string,
  code: string,
  change: (questions: Question[], content: SkillContent) => void,
): MalformedCase {
  const answer = makeSkillContent("knowledge");
  if (answer.quest.type !== "knowledge") throw new Error("unreachable");
  change(answer.quest.questions, answer);
  return { target: "knowledge", name, code, answer };
}

function boss(name: string, code: string, change: (c: BossQuestContent) => void): MalformedCase {
  const answer = makeBossContent();
  change(answer);
  return { target: "boss", name, code, answer };
}

const CASES: MalformedCase[] = [
  outline("a duplicate Skill id", "duplicate_skill_id", (o) => {
    o.skills.push({ ...o.skills[0], name: "Another Skill" });
  }),
  outline("a duplicate Skill name", "duplicate_skill_name", (o) => {
    o.skills[1].name = o.skills[0].name;
  }),
  outline("a self-Prerequisite", "self_prerequisite", (o) => {
    o.skills[1].prerequisites.push(o.skills[1].id);
  }),
  outline("an unknown Prerequisite", "unknown_prerequisite", (o) => {
    o.skills[2].prerequisites.push("no-such-skill");
  }),
  outline("a cycle", "cycle", (o) => {
    o.skills[1].prerequisites.push(o.skills[2].id);
  }),
  outline("an unreachable Skill", "unreachable_skill", (o) => {
    o.skills[8].prerequisites = [o.skills[9].id];
  }),
  outline("no root Skill", "no_root_skill", (o) => {
    o.skills[0].prerequisites = [o.skills[9].id];
  }),
  outline("Tier 0", "invalid_tier", (o) => {
    o.skills[0].tier = 0;
  }),
  outline("Tier 4", "invalid_tier", (o) => {
    o.skills[9].tier = 4;
  }),
  outline("9 Skills", "skill_count", (o) => {
    o.skills.splice(9);
  }),
  outline("16 Skills", "skill_count", (o) => {
    for (let n = 11; n <= 16; n++) {
      o.skills.push({
        ...o.skills[9],
        id: `s${n}`,
        name: `Skill ${n}`,
        prerequisites: [`s${n - 1}`],
      });
    }
  }),
  outline("zero Boss Quests", "boss_quest_count", (o) => {
    o.bossQuests = [];
  }),
  outline("two Boss Quests", "boss_quest_count", (o) => {
    o.bossQuests.push({ name: "Second Boss", description: "Another challenge" });
  }),
  knowledge("a question with zero correct options", "correct_option_count", (q) => {
    q[0].options[0].correct = false;
  }),
  knowledge("a question with two correct options", "correct_option_count", (q) => {
    q[0].options[1].correct = true;
  }),
  knowledge("a question with 3 options", "option_count", (q) => {
    q[0].options.pop();
  }),
  knowledge("duplicate option texts", "duplicate_option", (q) => {
    q[0].options[2].text = q[0].options[1].text;
  }),
  knowledge("an empty Rationale", "missing_rationale", (q) => {
    q[0].options[1].rationale = "";
  }),
  knowledge("a leaking Rationale", "rationale_leaks_answer", (q) => {
    q[0].options[1].rationale = `Not so; the answer is ${q[0].options[0].text}.`;
  }),
  knowledge("4 questions in a Knowledge Quest", "question_count", (q) => {
    q.pop();
  }),
  knowledge("a Lesson below the word limit", "lesson_length", (_q, content) => {
    content.lesson.body = makeBody(LESSON_LIMIT_WORDS.min - 1);
  }),
  knowledge("too few search phrases", "search_phrase_count", (_q, content) => {
    content.lesson.searchPhrases = ["only one phrase"];
  }),
  knowledge("a URL in a Lesson", "url_in_content", (_q, content) => {
    content.lesson.body += " See https://example.com/lesson for more.";
  }),
  {
    target: "practical",
    name: "an empty Practical task",
    code: "empty_task",
    answer: { ...makeSkillContent("practical"), quest: { type: "practical", task: "  " } },
  },
  boss("9 Boss Quest questions", "question_count", (c) => {
    c.questions.pop();
  }),
  boss("an empty capstone task", "empty_task", (c) => {
    c.capstoneTask = "";
  }),
];

const VALID: Record<Target, () => unknown> = {
  outline: makeOutline,
  knowledge: () => makeSkillContent("knowledge"),
  practical: () => makeSkillContent("practical"),
  boss: makeBossContent,
};

function requestFor(target: Target): GenerationRequest {
  if (target === "outline") return { kind: "outline", goal: GOAL };
  if (target === "boss") {
    return {
      kind: "bossQuest",
      goal: GOAL,
      skills: [{ name: "Openings", learningObjectives: ["Control the centre"] }],
    };
  }
  return {
    kind: "skillContent",
    goal: GOAL,
    skill: {
      name: "Openings",
      description: "Opening principles",
      learningObjectives: ["Control the centre"],
      tier: 1,
      questType: target,
    },
  };
}

let t: TestDatabase;
let ctx: UseCaseContext;
let adventureId: string;

/** A runtime whose model gives these answers in order. No provider is reached. */
function answering(...answers: unknown[]) {
  const model: MockLanguageModelV4 = new MockLanguageModelV4({
    doGenerate: async () => {
      const answer = answers[model.doGenerateCalls.length - 1];
      if (answer === undefined) throw new Error("No scripted answer left.");
      return {
        content: [{ type: "text" as const, text: JSON.stringify(answer) }],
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
      [ENV.dailyCap]: "1000",
      [ENV.prices]: TEST_AI_PRICES,
    },
    logger,
    factories: { ...defaultFactories, gemini: () => model as AiLanguageModel },
  });
  return { runtime, model };
}

const makeAdventure = (runtime: ReturnType<typeof answering>["runtime"]) =>
  generateAdventure(ctx, { goal: GOAL, startingDifficulty: "Beginner" }, { runtime, logger });

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
  // One Adventure with no Skill or Boss Quest content yet.
  const made = await makeAdventure(answering(makeOutline()).runtime);
  if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
  adventureId = made.value.adventureId;
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await resetAiUsage(t.db);
});

async function skillOfType(type: "knowledge" | "practical") {
  const rows = await t.db.select().from(skill).where(eq(skill.adventureId, adventureId));
  return rows.find((row) => row.questType === type)!;
}

describe.each(CASES)("$name", ({ target, code, answer }) => {
  it("is repaired once, naming the violation", async () => {
    const { runtime, model } = answering(answer, VALID[target]());

    const outcome = await generateContent(runtime, requestFor(target), { logger });

    expect(outcome.status).toBe("ok");
    expect(outcome.calls).toBe(2);
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(JSON.stringify(model.doGenerateCalls[1].prompt.at(-1))).toContain(`[${code}]`);
  });

  it("twice is invalid output, and nothing is saved", async () => {
    const { runtime, model } = answering(answer, answer);
    const failure = { failureType: "invalid_output" };

    if (target === "outline") {
      const before = await t.db.select().from(adventure);
      expect(await makeAdventure(runtime)).toMatchObject({
        ok: true,
        value: { status: "failure", ...failure },
      });
      expect(await t.db.select().from(adventure)).toEqual(before);
    } else if (target === "boss") {
      expect(await generateBossContent(ctx, adventureId, { runtime, logger })).toMatchObject(
        failure,
      );
      expect(await t.db.select().from(bossQuestVersion)).toHaveLength(0);
      expect(await t.db.select().from(bossQuest)).toMatchObject([{ capstoneTask: "" }]);
    } else {
      const row = await skillOfType(target);
      expect(await generateSkillContent(ctx, row, { runtime, logger })).toMatchObject(failure);
      expect((await skillOfType(target)).contentState).toBe("not_generated");
      expect(await t.db.select().from(lesson).where(eq(lesson.skillId, row.id))).toHaveLength(0);
      expect(
        await t.db.select().from(questVersion).where(eq(questVersion.skillId, row.id)),
      ).toHaveLength(0);
    }
    expect(model.doGenerateCalls).toHaveLength(2);
  });
});
