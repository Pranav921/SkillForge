import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { knowledgeQuestSchema, type Question } from "@/domain/content/schemas";
import { seededRandom } from "@/domain/quiz";
import {
  adventure,
  attempt,
  completion,
  learner,
  questVersion,
} from "../db/schema";
import { createTestDatabase, localContext, withLearner, type TestDatabase } from "../test-support";
import { getAdventure, type AdventureView } from "./adventures";
import {
  getAttemptHistory,
  getCompletedResults,
  openSkill,
  startAttempt,
  submitAttempt,
} from "./knowledge-quest";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = { ...(await localContext(t.db)), random: seededRandom(7) };
  const now = new Date();
  await t.db.insert(learner).values({ id: "learner-2", createdAt: now });
  other = withLearner(t.db, { id: "learner-2", createdAt: now });
});
afterAll(async () => {
  await t.cleanup();
});

async function start(c: UseCaseContext = ctx): Promise<AdventureView> {
  const r = await startAdventure(c, { starterTreeId: "sample-git-basics" });
  if (!r.ok) throw new Error(r.error.message);
  const v = await getAdventure(c, { adventureId: r.value.adventureId });
  if (!v.ok) throw new Error(v.error.message);
  return v.value;
}

function skillId(v: AdventureView, name: string): string {
  return v.skills.find((s) => s.name === name)!.id;
}

async function markCompleted(v: AdventureView, names: string[]) {
  for (const n of names) {
    await t.db.insert(completion).values({
      id: `c-${skillId(v, n)}`,
      skillId: skillId(v, n),
      kind: "verified",
      completedAt: new Date(),
    });
  }
}

async function currentQuest(id: string) {
  const [row] = await t.db
    .select()
    .from(questVersion)
    .where(and(eq(questVersion.skillId, id), eq(questVersion.isCurrent, true)));
  return { row, questions: knowledgeQuestSchema.parse(row.content).questions };
}

/** A full submission built from the server's own presentation. */
async function startAndAnswer(
  c: UseCaseContext,
  id: string,
  correct: boolean,
) {
  const s = await startAttempt(c, { skillId: id });
  if (!s.ok) throw new Error(s.error.message);
  const { questions } = await currentQuest(id);
  const byId = new Map<string, Question>(questions.map((q) => [q.id, q]));
  return {
    skillId: id,
    questVersionId: s.value.questVersionId,
    shownOrder: s.value.presentation.questions.map((q) => ({
      questionId: q.id,
      optionIds: q.options.map((o) => o.id),
    })),
    answers: questions.map((q) => {
      const opts = byId.get(q.id)!.options;
      const pick = opts.find((o) => o.correct === correct)!;
      return { questionId: q.id, optionId: pick.id };
    }),
  };
}

describe("openSkill", () => {
  it("returns only unmet Prerequisites for a Locked Skill", async () => {
    const v = await start();
    const r = await openSkill(ctx, { skillId: skillId(v, "Branching") });
    expect(r).toEqual({
      ok: true,
      value: {
        state: "locked",
        skillId: skillId(v, "Branching"),
        prerequisites: [
          { id: skillId(v, "Staging and Committing"), name: "Staging and Committing" },
        ],
      },
    });
    await markCompleted(v, ["Repository Basics", "Staging and Committing"]);
    const done = await openSkill(ctx, { skillId: skillId(v, "Branching") });
    expect(done.ok && done.value.state).toBe("available");
  });

  it("returns the Lesson and current Quest for Available and Completed Skills, without answers", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const open = await openSkill(ctx, { skillId: id });
    expect(open.ok).toBe(true);
    if (!open.ok || open.value.state === "locked" || open.value.state === "not_generated") {
      throw new Error("unexpected");
    }
    expect(open.value.state).toBe("available");
    expect(open.value.lesson.body.length).toBeGreaterThan(0);
    expect(open.value.quest.type).toBe("knowledge");
    expect(JSON.stringify(open.value)).not.toMatch(/correct|rationale/i);

    await markCompleted(v, ["Repository Basics"]);
    const again = await openSkill(ctx, { skillId: id });
    expect(again.ok && again.value.state).toBe("completed");
    if (again.ok && again.value.state !== "locked" && again.value.state !== "not_generated") {
      expect(again.value.lesson.body).toBe(open.value.lesson.body);
    }
  });
});

describe("startAttempt", () => {
  it("presents the current version with no answer data", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const r = await startAttempt(ctx, { skillId: id });
    if (!r.ok) throw new Error(r.error.message);
    const { row, questions } = await currentQuest(id);
    expect(r.value.questVersionId).toBe(row.id);
    expect(r.value.presentation.questions).toHaveLength(questions.length);
    const json = JSON.stringify(r.value);
    expect(json).not.toMatch(/correct|rationale/i);
    for (const q of r.value.presentation.questions) {
      expect(Object.keys(q).sort()).toEqual(["id", "options", "text"]);
      for (const o of q.options) expect(Object.keys(o).sort()).toEqual(["id", "text"]);
    }
  });

  it("rejects Locked and Completed Skills", async () => {
    const v = await start();
    const locked = await startAttempt(ctx, { skillId: skillId(v, "Branching") });
    expect(!locked.ok && locked.error.code).toBe("skill_locked");
    await markCompleted(v, ["Repository Basics"]);
    const done = await startAttempt(ctx, { skillId: skillId(v, "Repository Basics") });
    expect(!done.ok && done.error.code).toBe("skill_completed");
  });
});

describe("submitAttempt", () => {
  it("stores a failed Attempt, returns feedback without the key and updates last-played", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const old = new Date("2020-01-01T00:00:00Z");
    await t.db.update(adventure).set({ lastPlayedAt: old }).where(eq(adventure.id, v.adventure.id));
    const body = await startAndAnswer(ctx, id, false);
    const at = new Date("2030-05-05T10:00:00Z");
    const r = await submitAttempt({ ...ctx, now: () => at }, body);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.passed).toBe(false);
    expect(r.value.progression).toBeNull();
    expect(r.value.feedback.passed).toBe(false);
    expect(JSON.stringify(r.value.feedback)).not.toContain("correctOptionId");

    const [row] = await t.db.select().from(attempt).where(eq(attempt.id, r.value.attemptId));
    expect(row).toMatchObject({ skillId: id, passed: false, score: 0 });
    expect(row.questVersionId).toBe(body.questVersionId);
    expect(row.shownOrder).toEqual(body.shownOrder);
    expect(row.chosenOptions).toEqual(body.answers);
    expect(row.createdAt).toEqual(at);

    const [adv] = await t.db.select().from(adventure).where(eq(adventure.id, v.adventure.id));
    expect(adv.lastPlayedAt).toEqual(at);
    const completions = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(completions).toHaveLength(0);
  });

  it("records one Verified Completion on a pass, with XP, newly Available Skills and Level-up", async () => {
    // A fresh Learner, because Level comes from XP across all of a Learner's Adventures.
    const now = new Date();
    await t.db.insert(learner).values({ id: "learner-3", createdAt: now });
    const fresh: UseCaseContext = {
      ...withLearner(t.db, { id: "learner-3", createdAt: now }),
      random: seededRandom(3),
    };
    const v = await start(fresh);
    const id = skillId(v, "Repository Basics");
    await markCompleted(v, ["Configuring Git"]); // 100 XP already: Level 1
    const body = await startAndAnswer(fresh, id, true);
    const r = await submitAttempt(fresh, body);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.passed).toBe(true);
    expect(r.value.feedback.passed).toBe(true);
    expect(r.value.progression).toMatchObject({
      xpGained: 100,
      leveledUp: true,
      level: 2,
      conquered: false,
    });
    expect(r.value.progression!.newlyAvailableSkills.map((s) => s.name).sort()).toEqual([
      "Ignoring Files",
      "Staging and Committing",
    ]);
    const [c] = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(c.kind).toBe("verified");

    // Read-only afterwards.
    const again = await submitAttempt(fresh, body);
    expect(!again.ok && again.error.code).toBe("skill_completed");
  });

  it("rejects Locked Skills, superseded versions and mismatched orders or answers", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const body = await startAndAnswer(ctx, id, true);

    const lockedId = skillId(v, "Branching");
    const locked = await submitAttempt(ctx, { ...body, skillId: lockedId });
    expect(!locked.ok && locked.error.code).toBe("skill_locked");

    const badOrder = await submitAttempt(ctx, {
      ...body,
      shownOrder: body.shownOrder.slice(1),
    });
    expect(!badOrder.ok && badOrder.error.code).toBe("invalid_input");
    const badOptions = await submitAttempt(ctx, {
      ...body,
      shownOrder: body.shownOrder.map((s, i) =>
        i === 0 ? { ...s, optionIds: [...s.optionIds.slice(1), "nope"] } : s,
      ),
    });
    expect(!badOptions.ok && badOptions.error.code).toBe("invalid_input");
    const badAnswers = await submitAttempt(ctx, {
      ...body,
      answers: body.answers.slice(1),
    });
    expect(!badAnswers.ok && badAnswers.error.code).toBe("invalid_input");
    const unknownVersion = await submitAttempt(ctx, { ...body, questVersionId: "nope" });
    expect(!unknownVersion.ok && unknownVersion.error.code).toBe("invalid_input");

    // A newer version is added directly.
    const { row, questions } = await currentQuest(id);
    await t.db.update(questVersion).set({ isCurrent: false }).where(eq(questVersion.id, row.id));
    await t.db.insert(questVersion).values({
      id: "quest-v2",
      skillId: id,
      version: 2,
      content: { type: "knowledge", questions },
      isCurrent: true,
      createdAt: new Date(),
    });
    const stale = await submitAttempt(ctx, body);
    expect(!stale.ok && stale.error.code).toBe("quest_superseded");
    const completions = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(completions).toHaveLength(0);
  });

  it("produces one Completion and awards XP once for simultaneous passing submissions", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const body = await startAndAnswer(ctx, id, true);
    const results = await Promise.all([submitAttempt(ctx, body), submitAttempt(ctx, body)]);
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    const loss = losses[0];
    expect(!loss.ok && loss.error.code).toBe("skill_completed");
    const win = wins[0];
    expect(win.ok && win.value.progression?.xpGained).toBe(100);

    const completions = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(completions).toHaveLength(1);
    const attempts = await t.db.select().from(attempt).where(eq(attempt.skillId, id));
    expect(attempts).toHaveLength(1);
  });
});

describe("getAttemptHistory", () => {
  it("lists Attempts with date, score and result, and tags earlier versions", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const first = await submitAttempt(
      { ...ctx, now: () => new Date("2030-01-01T00:00:00Z") },
      await startAndAnswer(ctx, id, false),
    );
    expect(first.ok).toBe(true);

    const { row, questions } = await currentQuest(id);
    await t.db.update(questVersion).set({ isCurrent: false }).where(eq(questVersion.id, row.id));
    await t.db.insert(questVersion).values({
      id: `quest-v2-${id}`,
      skillId: id,
      version: 2,
      content: { type: "knowledge", questions },
      isCurrent: true,
      createdAt: new Date(),
    });
    const second = await submitAttempt(
      { ...ctx, now: () => new Date("2030-02-01T00:00:00Z") },
      await startAndAnswer(ctx, id, true),
    );
    expect(second.ok).toBe(true);

    const h = await getAttemptHistory(ctx, { skillId: id });
    if (!h.ok) throw new Error(h.error.message);
    expect(h.value).toHaveLength(2);
    expect(h.value[0]).toMatchObject({
      date: "2030-02-01T00:00:00.000Z",
      score: { correct: questions.length, total: questions.length },
      passed: true,
      questVersion: 2,
      earlierVersion: false,
    });
    expect(h.value[1]).toMatchObject({
      date: "2030-01-01T00:00:00.000Z",
      score: { correct: 0, total: questions.length },
      passed: false,
      questVersion: 1,
      earlierVersion: true,
    });
  });
});

describe("getCompletedResults", () => {
  it("returns nothing before Completion, then the passing Attempt's full review", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const before = await getCompletedResults(ctx, { skillId: id });
    expect(before).toEqual({ ok: true, value: null });

    const failed = await submitAttempt(ctx, await startAndAnswer(ctx, id, false));
    expect(failed.ok && failed.value.passed).toBe(false);
    const stillNone = await getCompletedResults(ctx, { skillId: id });
    expect(stillNone).toEqual({ ok: true, value: null });

    const passed = await submitAttempt(ctx, await startAndAnswer(ctx, id, true));
    expect(passed.ok && passed.value.passed).toBe(true);

    const r = await getCompletedResults(ctx, { skillId: id });
    if (!r.ok || !r.value) throw new Error("expected results");
    const { questions } = await currentQuest(id);
    expect(r.value.score).toEqual({ correct: questions.length, total: questions.length });
    expect(r.value.questions).toHaveLength(questions.length);
    for (const q of r.value.questions) {
      expect(q.options.filter((o) => o.correct)).toHaveLength(1);
      for (const o of q.options) {
        expect(o.rationale.length).toBeGreaterThan(0);
        expect(o.chosen).toBe(o.correct);
      }
    }
  });
});

describe("ownership", () => {
  it("treats another Learner's Skills as not found in every operation", async () => {
    const v = await start();
    const id = skillId(v, "Repository Basics");
    const body = await startAndAnswer(ctx, id, true);

    const results = [
      await openSkill(other, { skillId: id }),
      await startAttempt(other, { skillId: id }),
      await submitAttempt(other, body),
      await getAttemptHistory(other, { skillId: id }),
    ];
    for (const r of results) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("not_found");
    }
    const completions = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(completions).toHaveLength(0);
  });

  it("treats a Skill that is not in the Adventure named in the URL as not found", async () => {
    const a = await start();
    const b = await start();
    const id = skillId(a, "Repository Basics");

    const results = [
      await openSkill(ctx, { skillId: id, adventureId: b.adventure.id }),
      await startAttempt(ctx, { skillId: id, adventureId: b.adventure.id }),
      await getAttemptHistory(ctx, { skillId: id, adventureId: b.adventure.id }),
      await getCompletedResults(ctx, { skillId: id, adventureId: b.adventure.id }),
    ];
    for (const r of results) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("not_found");
    }
    const right = await openSkill(ctx, { skillId: id, adventureId: a.adventure.id });
    expect(right.ok).toBe(true);
  });

  it("rejects client-supplied Learner, XP or state fields", async () => {
    const v = await start();
    const body = await startAndAnswer(ctx, skillId(v, "Repository Basics"), true);
    const r = await submitAttempt(ctx, { ...body, learnerId: "learner-2", xp: 9999 });
    expect(!r.ok && r.error.code).toBe("invalid_input");
  });
});
