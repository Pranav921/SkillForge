import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import type { Question } from "@/domain/content/schemas";
import { CONQUERED_XP, skillXp } from "@/domain/progression";
import { seededRandom, type QuizPresentation } from "@/domain/quiz";
import { ENV } from "../ai/config";
import { createAiRuntime } from "../ai/runtime";
import {
  bossAttempt,
  bossPartCompletion,
  bossQuestVersion,
  completion,
  learner,
} from "../db/schema";
import { createTestDatabase, localContext, withLearner, type TestDatabase } from "../test-support";
import { getAdventure, getDashboard, type AdventureView } from "./adventures";
import {
  completeCapstone,
  getBossAttemptHistory,
  getBossCompletedResults,
  openBossQuest,
  startBossAttempt,
  submitBossAttempt,
} from "./boss-quest";
import { generateAdventure } from "./generate-adventure";
import { startAttempt, submitAttempt } from "./knowledge-quest";
import { completePracticalQuest } from "./practical-quest";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = { ...(await localContext(t.db)), random: seededRandom(11) };
  const now = new Date();
  await t.db.insert(learner).values({ id: "learner-2", createdAt: now });
  other = withLearner(t.db, { id: "learner-2", createdAt: now });
});
afterAll(async () => {
  await t.cleanup();
});

const BOSS_QUESTIONS = sampleGitBasics.bossQuest.questions;
const SKILL_COUNT = sampleGitBasics.outline.skills.length;

async function start(c: UseCaseContext = ctx): Promise<AdventureView> {
  const r = await startAdventure(c, { starterTreeId: "sample-git-basics" });
  if (!r.ok) throw new Error(r.error.message);
  const v = await getAdventure(c, { adventureId: r.value.adventureId });
  if (!v.ok) throw new Error(v.error.message);
  return v.value;
}

async function view(adventureId: string, c: UseCaseContext = ctx) {
  const v = await getAdventure(c, { adventureId });
  if (!v.ok) throw new Error(v.error.message);
  return v.value;
}

/** Completes every Skill but the named ones (verified rows, no XP rules bypassed). */
async function completeSkillsDirectly(v: AdventureView, except: string[] = []) {
  for (const s of v.skills) {
    if (except.includes(s.name)) continue;
    await t.db.insert(completion).values({
      id: `c-${s.id}`,
      skillId: s.id,
      kind: "verified",
      completedAt: new Date(),
    });
  }
}

/** Answers for the questions: the first `correct` are right, the rest are wrong. */
function answersFor(questions: readonly Question[], correct: number) {
  return questions.map((q, i) => ({
    questionId: q.id,
    optionId: q.options.find((o) => o.correct === i < correct)!.id,
  }));
}

function shownOrderOf(p: QuizPresentation) {
  return p.questions.map((q) => ({
    questionId: q.id,
    optionIds: q.options.map((o) => o.id),
  }));
}

async function attemptBoss(adventureId: string, correct: number, c = ctx) {
  const started = await startBossAttempt(c, { adventureId });
  if (!started.ok) return started;
  return submitBossAttempt(c, {
    adventureId,
    questVersionId: started.value.questVersionId,
    shownOrder: shownOrderOf(started.value.presentation),
    answers: answersFor(BOSS_QUESTIONS, correct),
  });
}

const capstone = (adventureId: string, extra: object = {}) =>
  completeCapstone(ctx, { adventureId, confirmed: true, ...extra });

async function parts(adventureId: string) {
  return t.db
    .select()
    .from(bossPartCompletion)
    .where(eq(bossPartCompletion.adventureId, adventureId));
}

async function xpOf(c: UseCaseContext = ctx) {
  const d = await getDashboard(c);
  if (!d.ok) throw new Error(d.error.message);
  return d.value.totalXp;
}

describe("Boss Quest while Locked", () => {
  it("reports Locked with the remaining Skills and rejects every part", async () => {
    const v = await start();
    await completeSkillsDirectly(v, ["Staging and Committing"]);
    const id = v.adventure.id;

    const opened = await openBossQuest(ctx, { adventureId: id });
    expect(opened.ok && opened.value.state).toBe("locked");
    expect(
      opened.ok && opened.value.state === "locked" && opened.value.remainingSkills.map((s) => s.name),
    ).toEqual(["Staging and Committing"]);

    const started = await startBossAttempt(ctx, { adventureId: id });
    expect(started.ok === false && started.error.code).toBe("boss_quest_locked");
    const attempted = await submitBossAttempt(ctx, {
      adventureId: id,
      questVersionId: "whatever",
      shownOrder: [],
      answers: [],
    });
    expect(attempted.ok === false && attempted.error.code).toBe("boss_quest_locked");
    const done = await capstone(id);
    expect(done.ok === false && done.error.code).toBe("boss_quest_locked");

    expect(await parts(id)).toHaveLength(0);
    expect(await t.db.select().from(bossAttempt).where(eq(bossAttempt.adventureId, id))).toHaveLength(0);
  });

  it("hides another Learner's Boss Quest", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    for (const r of [
      await openBossQuest(other, { adventureId: id }),
      await startBossAttempt(other, { adventureId: id }),
      await completeCapstone(other, { adventureId: id, confirmed: true }),
      await getBossAttemptHistory(other, { adventureId: id }),
    ]) {
      expect(r.ok === false && r.error.code).toBe("not_found");
    }
  });
});

describe("knowledge part", () => {
  it("has 10 questions, the 80% pass mark, retries and Attempt history", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    expect(BOSS_QUESTIONS).toHaveLength(10);

    const opened = await openBossQuest(ctx, { adventureId: id });
    expect(opened.ok && opened.value.state === "available" && opened.value.knowledge.questionCount).toBe(10);

    // Shuffled presentation without answer data.
    const a = await startBossAttempt(ctx, { adventureId: id });
    const b = await startBossAttempt(ctx, { adventureId: id });
    if (!a.ok || !b.ok) throw new Error("Expected a started Attempt.");
    expect(JSON.stringify(a.value.presentation)).not.toBe(JSON.stringify(b.value.presentation));
    expect(JSON.stringify(a.value.presentation)).not.toContain("rationale");
    expect(JSON.stringify(a.value.presentation)).not.toContain("correct");

    const seven = await attemptBoss(id, 7);
    expect(seven.ok && seven.value.passed).toBe(false);
    expect(seven.ok && seven.value.progression).toBeNull();
    expect(await parts(id)).toHaveLength(0);

    const eight = await attemptBoss(id, 8);
    expect(eight.ok && eight.value.passed).toBe(true);
    expect(eight.ok && eight.value.progression?.conquered).toBe(false);
    expect(eight.ok && eight.value.progression?.xpGained).toBe(0);
    const recorded = await parts(id);
    expect(recorded.map((p) => p.part)).toEqual(["knowledge"]);

    const history = await getBossAttemptHistory(ctx, { adventureId: id });
    expect(history.ok && history.value.map((h) => [h.score.correct, h.score.total, h.passed]).sort()).toEqual(
      [
        [7, 10, false],
        [8, 10, true],
      ],
    );

    // Done exactly once: further Attempts are rejected.
    const again = await attemptBoss(id, 10);
    expect(again.ok === false && again.error.code).toBe("boss_part_completed");
    expect(await parts(id)).toHaveLength(1);
  });

  it("earns no XP on its own", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const before = await xpOf();
    const r = await attemptBoss(v.adventure.id, 10);
    expect(r.ok && r.value.passed).toBe(true);
    expect(await xpOf()).toBe(before);
  });

  it("produces one part row for simultaneous passing Attempts", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    const results = await Promise.all([attemptBoss(id, 10), attemptBoss(id, 10)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const failed = results.find((r) => !r.ok);
    expect(failed && !failed.ok && failed.error.code).toBe("boss_part_completed");
    expect(await parts(id)).toHaveLength(1);
    const history = await getBossAttemptHistory(ctx, { adventureId: id });
    expect(history.ok && history.value).toHaveLength(1);
  });
});

describe("getBossCompletedResults", () => {
  it("returns nothing before a pass, then the passing Attempt's full review", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    const none = { ok: true, value: null };
    expect(await getBossCompletedResults(ctx, { adventureId: id })).toEqual(none);

    const failed = await attemptBoss(id, 7);
    expect(failed.ok && failed.value.passed).toBe(false);
    expect(await getBossCompletedResults(ctx, { adventureId: id })).toEqual(none);

    const passed = await attemptBoss(id, 8);
    expect(passed.ok && passed.value.passed).toBe(true);

    const r = await getBossCompletedResults(ctx, { adventureId: id });
    if (!r.ok || !r.value) throw new Error("expected results");
    expect(r.value.score).toEqual({ correct: 8, total: BOSS_QUESTIONS.length });
    expect(r.value.questions).toHaveLength(BOSS_QUESTIONS.length);
    // The passing Attempt's own answers: the first 8 right, the other 2 wrong.
    const answers = answersFor(BOSS_QUESTIONS, 8);
    for (const [i, q] of BOSS_QUESTIONS.entries()) {
      const reviewed = r.value.questions.find((x) => x.id === q.id)!;
      expect(reviewed.options).toHaveLength(q.options.length);
      for (const o of q.options) {
        expect(reviewed.options.find((x) => x.id === o.id)).toEqual({
          id: o.id,
          text: o.text,
          correct: o.correct,
          chosen: o.id === answers[i].optionId,
          rationale: o.rationale,
        });
      }
    }
  });

  it("hides another Learner's passing Attempt", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    const passed = await attemptBoss(id, 10);
    expect(passed.ok && passed.value.passed).toBe(true);

    const r = await getBossCompletedResults(other, { adventureId: id });
    expect(r.ok === false && r.error.code).toBe("not_found");
  });
});

describe("capstone part", () => {
  it("records nothing while the Boss Quest content was never generated", async () => {
    const env = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
    const logger = { warn: () => undefined };
    const made = await generateAdventure(
      ctx,
      { goal: "Learn chess fixture:valid-tree", startingDifficulty: "Beginner" },
      { runtime: createAiRuntime({ db: t.db, env, logger }), logger },
    );
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const id = made.value.adventureId;
    await completeSkillsDirectly(await view(id));
    const none = createAiRuntime({ db: t.db, env: { [ENV.provider]: "none" }, logger });
    const opened = await openBossQuest(ctx, { adventureId: id }, { runtime: none, logger });
    expect(opened.ok && opened.value.state).toBe("not_generated");
    const before = await xpOf();

    const rejected = async () => {
      const r = await capstone(id);
      expect(r.ok === false && r.error.code).toBe("not_found");
      expect(await parts(id)).toHaveLength(0);
      expect(await xpOf()).toBe(before);
    };
    await rejected(); // no current version

    // A current version, but still no capstone task.
    await t.db.insert(bossQuestVersion).values({
      id: `v-${id}`,
      adventureId: id,
      version: 1,
      content: { questions: [...BOSS_QUESTIONS] },
      isCurrent: true,
      createdAt: new Date(),
    });
    await rejected();
  });

  it("needs the confirmation, caps the reflection and records once", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;

    for (const input of [
      { adventureId: id },
      { adventureId: id, confirmed: false },
      { adventureId: id, confirmed: "true" },
      { adventureId: id, confirmed: true, reflection: "x".repeat(1001) },
    ]) {
      const r = await completeCapstone(ctx, input);
      expect(r.ok === false && r.error.code).toBe("invalid_input");
    }
    expect(await parts(id)).toHaveLength(0);

    const before = await xpOf();
    const r = await capstone(id, { reflection: "x".repeat(1000) });
    expect(r.ok && r.value.progression.conquered).toBe(false);
    expect(await xpOf()).toBe(before);
    const [row] = await parts(id);
    expect(row.part).toBe("capstone");
    expect(row.reflection).toBe("x".repeat(1000));

    const opened = await openBossQuest(ctx, { adventureId: id });
    expect(opened.ok && opened.value.state === "available" && opened.value.capstone).toEqual({
      done: true,
      reflection: "x".repeat(1000),
    });
    const again = await capstone(id);
    expect(again.ok === false && again.error.code).toBe("boss_part_completed");
    expect(await parts(id)).toHaveLength(1);
  });

  it("accepts a missing reflection and stores none", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    expect((await capstone(v.adventure.id)).ok).toBe(true);
    expect((await parts(v.adventure.id))[0].reflection).toBeNull();
  });

  it("produces one part row for simultaneous requests", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    const results = await Promise.all([capstone(id), capstone(id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await parts(id)).toHaveLength(1);
  });
});

describe("Conquered", () => {
  for (const order of [
    ["knowledge", "capstone"],
    ["capstone", "knowledge"],
  ] as const) {
    it(`is reported by the second part (${order.join(" then ")}) and adds ${CONQUERED_XP} XP`, async () => {
      const v = await start();
      await completeSkillsDirectly(v);
      const id = v.adventure.id;
      const before = await xpOf();
      const run = async (part: "knowledge" | "capstone") => {
        if (part === "capstone") {
          const r = await capstone(id);
          return r.ok ? r.value.progression : null;
        }
        const r = await attemptBoss(id, 9);
        return r.ok ? r.value.progression : null;
      };
      const first = await run(order[0]);
      expect(first?.conquered).toBe(false);
      expect(await xpOf()).toBe(before);
      const second = await run(order[1]);
      expect(second?.conquered).toBe(true);
      expect(second?.xpGained).toBe(CONQUERED_XP);
      expect(await xpOf()).toBe(before + CONQUERED_XP);

      const after = await view(id);
      expect(after.adventure.conquered).toBe(true);
      expect(after.adventure.completionPercentage).toBe(100);
      const dash = await getDashboard(ctx);
      expect(dash.ok && dash.value.adventures.find((a) => a.id === id)?.conquered).toBe(true);
      const opened = await openBossQuest(ctx, { adventureId: id });
      expect(opened.ok && opened.value.state).toBe("conquered");
    });
  }

  it("counts the Boss Quest as a unit in the completion percentage", async () => {
    const v = await start();
    await completeSkillsDirectly(v);
    const id = v.adventure.id;
    expect((await view(id)).adventure.completionPercentage).toBe(
      Math.floor((SKILL_COUNT * 100) / (SKILL_COUNT + 1)),
    );
    await attemptBoss(id, 10);
    await capstone(id);
    expect((await view(id)).adventure.completionPercentage).toBe(100);
  });

  it("awards the bonus once when both final submissions arrive together", async () => {
    for (let i = 0; i < 5; i++) {
      const v = await start();
      await completeSkillsDirectly(v);
      const id = v.adventure.id;
      const before = await xpOf();
      const [knowledge, cap] = await Promise.all([attemptBoss(id, 10), capstone(id)]);
      if (!knowledge.ok || !cap.ok) throw new Error("Both parts should be recorded.");
      const reports = [knowledge.value.progression?.conquered, cap.value.progression.conquered];
      expect(reports.filter(Boolean)).toHaveLength(1);
      expect(
        [knowledge.value.progression?.xpGained ?? 0, cap.value.progression.xpGained].sort((a, b) => a - b),
      ).toEqual([0, CONQUERED_XP]);
      expect(await parts(id)).toHaveLength(2);
      expect(await xpOf()).toBe(before + CONQUERED_XP);
    }
  });
});

describe("full play-through of the sample Starter Tree", () => {
  it("ends Conquered with total XP = Skills' Tier XP + the bonus", async () => {
    const v = await start();
    const id = v.adventure.id;
    const contentByName = new Map(
      sampleGitBasics.outline.skills.map((s) => [s.name, sampleGitBasics.skills[s.id]]),
    );
    const base = await xpOf();

    // Play every Skill as soon as it is Available.
    for (let round = 0; round < SKILL_COUNT; round++) {
      const available = (await view(id)).skills.filter((s) => s.state === "available");
      if (available.length === 0) break;
      for (const s of available) {
        if (s.questType === "practical") {
          const r = await completePracticalQuest(ctx, { skillId: s.id, confirmed: true });
          expect(r.ok).toBe(true);
          continue;
        }
        const quest = contentByName.get(s.name)!.quest;
        if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
        const started = await startAttempt(ctx, { skillId: s.id });
        if (!started.ok) throw new Error(started.error.message);
        const r = await submitAttempt(ctx, {
          skillId: s.id,
          questVersionId: started.value.questVersionId,
          shownOrder: shownOrderOf(started.value.presentation),
          answers: answersFor(quest.questions, quest.questions.length),
        });
        expect(r.ok && r.value.passed).toBe(true);
      }
    }
    const skillsDone = await view(id);
    expect(skillsDone.skills.every((s) => s.state === "completed")).toBe(true);
    expect(skillsDone.bossQuest.state).toBe("available");
    expect(skillsDone.adventure.conquered).toBe(false);

    const knowledge = await attemptBoss(id, 10);
    expect(knowledge.ok && knowledge.value.passed).toBe(true);
    const cap = await capstone(id, { reflection: "Built a small project." });
    expect(cap.ok && cap.value.progression.conquered).toBe(true);

    const tierXp = sampleGitBasics.outline.skills.reduce((sum, s) => sum + skillXp(s.tier), 0);
    expect(await xpOf()).toBe(base + tierXp + CONQUERED_XP);
    const final = await view(id);
    expect(final.adventure.xp).toBe(tierXp + CONQUERED_XP);
    expect(final.adventure.conquered).toBe(true);
  });
});
