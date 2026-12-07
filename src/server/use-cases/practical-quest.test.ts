import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENV } from "../ai/config";
import { createAiRuntime } from "../ai/runtime";
import { completion, learner } from "../db/schema";
import { createTestDatabase, localContext, withLearner, type TestDatabase } from "../test-support";
import { getAdventure, getDashboard, type AdventureView } from "./adventures";
import { generateAdventure } from "./generate-adventure";
import { openSkill } from "./knowledge-quest";
import { completePracticalQuest } from "./practical-quest";
import type { UseCaseContext } from "./result";
import { startAdventure } from "./starter-trees";

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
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

async function markVerified(v: AdventureView, name: string) {
  await t.db.insert(completion).values({
    id: `c-${skillId(v, name)}`,
    skillId: skillId(v, name),
    kind: "verified",
    completedAt: new Date(),
  });
}

const PRACTICAL = "Staging and Committing";

async function totalXp() {
  const d = await getDashboard(ctx);
  if (!d.ok) throw new Error(d.error.message);
  return d.value.totalXp;
}

describe("completePracticalQuest", () => {
  it("records a Self-reported Completion with the reflection and full XP", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    const r = await completePracticalQuest(ctx, {
      skillId: id,
      confirmed: true,
      reflection: "I ran git add and git commit.",
    });
    if (!r.ok) throw new Error(r.error.message);
    const xp = v.skills.find((s) => s.id === id)!.xp;
    expect(r.value.progression.xpGained).toBe(xp);
    expect(r.value.progression.newlyAvailableSkills.length).toBeGreaterThan(0);

    const rows = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("self_reported");
    expect(rows[0].reflection).toBe("I ran git add and git commit.");

    const opened = await openSkill(ctx, { skillId: id });
    expect(opened.ok && opened.value.state === "completed" && opened.value.completion).toEqual({
      kind: "self_reported",
      reflection: "I ran git add and git commit.",
    });
  });

  it("accepts a missing reflection and stores none", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    const r = await completePracticalQuest(ctx, { skillId: id, confirmed: true });
    expect(r.ok).toBe(true);
    const [row] = await t.db.select().from(completion).where(eq(completion.skillId, id));
    expect(row.reflection).toBeNull();
  });

  it("rejects requests without the confirmation and records nothing", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    for (const input of [
      { skillId: id },
      { skillId: id, confirmed: false },
      { skillId: id, confirmed: "true" },
    ]) {
      const r = await completePracticalQuest(ctx, input);
      expect(r.ok === false && r.error.code).toBe("invalid_input");
    }
    expect(await t.db.select().from(completion).where(eq(completion.skillId, id))).toHaveLength(0);
  });

  it("enforces the 1,000-character reflection limit", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    const tooLong = await completePracticalQuest(ctx, {
      skillId: id,
      confirmed: true,
      reflection: "x".repeat(1001),
    });
    expect(tooLong.ok === false && tooLong.error.code).toBe("invalid_input");
    const exact = await completePracticalQuest(ctx, {
      skillId: id,
      confirmed: true,
      reflection: "x".repeat(1000),
    });
    expect(exact.ok).toBe(true);
  });

  it("produces one Completion for simultaneous requests", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    const results = await Promise.all([
      completePracticalQuest(ctx, { skillId: id, confirmed: true }),
      completePracticalQuest(ctx, { skillId: id, confirmed: true }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const failed = results.find((r) => !r.ok);
    expect(failed && !failed.ok && failed.error.code).toBe("skill_completed");
    expect(await t.db.select().from(completion).where(eq(completion.skillId, id))).toHaveLength(1);
  });

  it("rejects Locked and already Completed Skills", async () => {
    const v = await start();
    const id = skillId(v, PRACTICAL);
    const locked = await completePracticalQuest(ctx, { skillId: id, confirmed: true });
    expect(locked.ok === false && locked.error.code).toBe("skill_locked");

    await markVerified(v, "Repository Basics");
    expect((await completePracticalQuest(ctx, { skillId: id, confirmed: true })).ok).toBe(true);
    const again = await completePracticalQuest(ctx, { skillId: id, confirmed: true });
    expect(again.ok === false && again.error.code).toBe("skill_completed");
  });

  it("rejects a Skill with a Knowledge Quest", async () => {
    const v = await start();
    const r = await completePracticalQuest(ctx, {
      skillId: skillId(v, "Repository Basics"),
      confirmed: true,
    });
    expect(r.ok === false && r.error.code).toBe("invalid_input");
  });

  it("records nothing when the Quest content was never generated", async () => {
    const env = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
    const logger = { warn: () => undefined };
    const made = await generateAdventure(
      ctx,
      { goal: "Learn chess fixture:valid-tree", startingDifficulty: "Beginner" },
      { runtime: createAiRuntime({ db: t.db, env, logger }), logger },
    );
    if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
    const view = await getAdventure(ctx, { adventureId: made.value.adventureId });
    if (!view.ok) throw new Error(view.error.message);
    await markVerified(view.value, "Skill 1");
    const id = skillId(view.value, "Skill 2"); // Practical, now Available
    const none = createAiRuntime({ db: t.db, env: { [ENV.provider]: "none" }, logger });
    const opened = await openSkill(ctx, { skillId: id }, { runtime: none, logger });
    expect(opened.ok && opened.value.state).toBe("not_generated");
    const xpBefore = await totalXp();

    const r = await completePracticalQuest(ctx, { skillId: id, confirmed: true });

    expect(r).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "Quest not found." },
    });
    expect(await t.db.select().from(completion).where(eq(completion.skillId, id))).toHaveLength(0);
    expect(await totalXp()).toBe(xpBefore);
  });

  it("treats another Learner's Skill as not found", async () => {
    const v = await start();
    await markVerified(v, "Repository Basics");
    const id = skillId(v, PRACTICAL);
    const r = await completePracticalQuest(other, { skillId: id, confirmed: true });
    expect(r.ok === false && r.error.code).toBe("not_found");
    expect(await t.db.select().from(completion).where(eq(completion.skillId, id))).toHaveLength(0);
  });
});
