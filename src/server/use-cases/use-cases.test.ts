import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadStarterTreeById } from "../starter-trees";
import { adventure, bossPartCompletion, completion, learner, skill } from "../db/schema";
import { createTestDatabase, localContext, withLearner, type TestDatabase } from "../test-support";
import { ENV, type AiLogger } from "../ai/config";
import { createAiRuntime } from "../ai/runtime";
import { getAdventure, getDashboard, type AdventureView } from "./adventures";
import { generateAdventure } from "./generate-adventure";
import { openSkill, startAttempt, submitAttempt } from "./knowledge-quest";
import type { UseCaseContext } from "./result";
import { listStarterTrees, startAdventure } from "./starter-trees";

const TREE_ID = "sample-git-basics";

let t: TestDatabase;
let ctx: UseCaseContext;
let other: UseCaseContext;
let otherAdventureId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
  // A second Learner and their Adventure, created directly (not through the resolver).
  const now = new Date();
  await t.db.insert(learner).values({ id: "learner-2", createdAt: now });
  otherAdventureId = "adventure-of-learner-2";
  await t.db.insert(adventure).values({
    id: otherAdventureId,
    learnerId: "learner-2",
    name: "Someone else's",
    goal: "x",
    startingDifficulty: "Beginner",
    source: "generated",
    createdAt: now,
    lastPlayedAt: now,
  });
  other = withLearner(t.db, { id: "learner-2", createdAt: now });
});
afterAll(async () => {
  await t.cleanup();
});

async function start(c: UseCaseContext = ctx): Promise<string> {
  const r = await startAdventure(c, { starterTreeId: TREE_ID });
  if (!r.ok) throw new Error(r.error.message);
  return r.value.adventureId;
}

async function view(id: string, c: UseCaseContext = ctx): Promise<AdventureView> {
  const r = await getAdventure(c, { adventureId: id });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

async function complete(
  v: AdventureView,
  names: string[],
  kind: "verified" | "self_reported" = "verified",
) {
  for (const s of v.skills.filter((x) => names.includes(x.name))) {
    await t.db.insert(completion).values({
      id: `completion-${s.id}`,
      skillId: s.id,
      kind,
      completedAt: new Date(),
    });
  }
}

describe("listStarterTrees", () => {
  it("offers exactly Python, Chess and Guitar, not the sample", async () => {
    const r = await listStarterTrees(ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map((t) => t.id)).toEqual([
      "python-basics",
      "chess-basics",
      "guitar-basics",
    ]);
    for (const t of r.value) {
      expect(t.skillCount).toBeGreaterThan(0);
    }
  });

  it("describes each tree and names the Adventure already started from it", async () => {
    const fresh = await createTestDatabase();
    try {
      const c = await localContext(fresh.db);
      const python = async (who: UseCaseContext = c) => {
        const r = await listStarterTrees(who);
        if (!r.ok) throw new Error(r.error.message);
        return r.value.find((x) => x.id === "python-basics")!;
      };
      expect((await python()).description).toMatch(/Python/);
      expect((await python()).existingAdventure).toBeNull();

      const older = await startAdventure(
        { ...c, now: () => new Date("2026-01-01T00:00:00.000Z") },
        { starterTreeId: "python-basics" },
      );
      const newer = await startAdventure(c, { starterTreeId: "python-basics" });
      if (!older.ok || !newer.ok) throw new Error("start failed");
      // The most recently played copy.
      expect((await python()).existingAdventure).toEqual({
        id: newer.value.adventureId,
        name: "Python Basics (2)",
      });

      // Another Learner's Adventures don't count.
      const stranger = withLearner(fresh.db, { id: "learner-2", createdAt: new Date() });
      expect((await python(stranger)).existingAdventure).toBeNull();
    } finally {
      await fresh.cleanup();
    }
  });

  it("rejects unexpected input as a result", async () => {
    const r = await listStarterTrees(ctx, { learnerId: "learner-2" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
  });
});

describe("startAdventure", () => {
  it("copies the Starter Tree into a new Adventure owned by the resolved Learner", async () => {
    const id = await start();
    const [row] = await t.db.select().from(adventure).where(eq(adventure.id, id));
    expect(row.learnerId).toBe(ctx.learner.id);
    expect(row.source).toBe(TREE_ID);

    const v = await view(id);
    expect(v.skills).toHaveLength(10);
    const merging = v.skills.find((s) => s.name === "Merging Branches")!;
    expect(merging.prerequisites).toHaveLength(2);
    expect(merging.questType).toBe("practical");
    expect(v.bossQuest.name).toBe("The Repository Keeper");
  });

  it("gives two independent Adventures when started twice", async () => {
    const a = await start();
    const b = await start();
    expect(a).not.toBe(b);
    const va = await view(a);
    const vb = await view(b);
    expect(va.skills.map((s) => s.id)).not.toEqual(vb.skills.map((s) => s.id));
    // The second copy is told apart by a number in its name.
    expect(vb.adventure.name).not.toBe(va.adventure.name);
    expect(vb.adventure.name).toMatch(/^Sample: Git Basics \(\d+\)$/);
    const idsA = new Set(va.skills.map((s) => s.id));
    expect(vb.skills.some((s) => idsA.has(s.id))).toBe(false);

    // Change copy A: its name, a Skill and a Completion.
    await t.db.update(adventure).set({ name: "Renamed" }).where(eq(adventure.id, a));
    await t.db
      .update(skill)
      .set({ name: "Edited skill" })
      .where(eq(skill.id, va.skills[0].id));
    await complete(va, ["Repository Basics"]);

    const after = await view(b);
    expect(after.adventure.name).toBe(vb.adventure.name);
    expect(after.skills.map((s) => s.name)).toEqual(vb.skills.map((s) => s.name));
    expect(after.skills.every((s) => s.state !== "completed")).toBe(true);

    const starter = loadStarterTreeById(TREE_ID);
    expect(starter?.ok && starter.value.tree.outline.skills[0].name).toBe(
      "Repository Basics",
    );

    // Deleting A leaves B intact.
    await t.db.delete(adventure).where(eq(adventure.id, a));
    expect((await view(b)).skills).toHaveLength(10);
  });

  it("returns not_found for an unknown Starter Tree", async () => {
    const r = await startAdventure(ctx, { starterTreeId: "nope" });
    expect(r).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("validates input and refuses a client-supplied Learner", async () => {
    for (const bad of [undefined, {}, { starterTreeId: "" }, { starterTreeId: 5 }]) {
      expect(await startAdventure(ctx, bad)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    }
    const r = await startAdventure(ctx, {
      starterTreeId: TREE_ID,
      learnerId: "learner-2",
    });
    expect(r).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("creates the Adventure for the context's Learner only", async () => {
    const id = await start(other);
    const [row] = await t.db.select().from(adventure).where(eq(adventure.id, id));
    expect(row.learnerId).toBe("learner-2");
  });
});

describe("getAdventure: the opened flag", () => {
  const logger: AiLogger = { warn: () => undefined };
  const openedNames = (v: AdventureView) => v.skills.filter((s) => s.opened).map((s) => s.name);

  it("starts false on a Starter Tree, although its Lessons exist; one Attempt opens only its Skill", async () => {
    const id = await start();
    const v = await view(id);
    expect(v.skills.every((s) => s.opened === false)).toBe(true);

    const target = v.skills.find((s) => s.name === "Repository Basics")!;
    const started = await startAttempt(ctx, { skillId: target.id });
    if (!started.ok) throw new Error(started.error.message);
    const submitted = await submitAttempt(ctx, {
      skillId: target.id,
      questVersionId: started.value.questVersionId,
      shownOrder: started.value.presentation.questions.map((q) => ({
        questionId: q.id,
        optionIds: q.options.map((o) => o.id),
      })),
      answers: started.value.presentation.questions.map((q) => ({
        questionId: q.id,
        optionId: q.options[0].id,
      })),
    });
    expect(submitted.ok).toBe(true);

    expect(openedNames(await view(id))).toEqual(["Repository Basics"]);
    // Another Learner's Attempts never change this Learner's flags.
    expect((await view(otherAdventureId, other)).skills.every((s) => !s.opened)).toBe(true);
  });

  it("in a generated Adventure turns true once the first open writes the Lesson", async () => {
    const runtime = createAiRuntime({
      db: t.db,
      env: { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" },
      logger,
    });
    const created = await generateAdventure(
      ctx,
      { goal: "Learn chess fixture:valid-tree", startingDifficulty: "Beginner" },
      { runtime, logger },
    );
    if (!created.ok || created.value.status !== "created") throw new Error("Expected created.");
    const id = created.value.adventureId;
    const before = await view(id);
    expect(before.skills.every((s) => s.opened === false)).toBe(true);

    const first = before.skills.find((s) => s.state === "available")!;
    const opened = await openSkill(ctx, { skillId: first.id, adventureId: id }, { runtime, logger });
    expect(opened.ok).toBe(true);

    const after = await view(id);
    expect(after.skills.filter((s) => s.opened).map((s) => s.id)).toEqual([first.id]);
  });
});

describe("getAdventure", () => {
  it("returns every Skill with state, Tier, XP, Quest type, Prerequisites and Completion kind", async () => {
    const id = await start();
    const v = await view(id);
    const byName = Object.fromEntries(v.skills.map((s) => [s.name, s]));

    expect(byName["Repository Basics"]).toMatchObject({
      tier: 1,
      xp: 100,
      questType: "knowledge",
      state: "available",
      prerequisites: [],
      completionKind: null,
    });
    expect(byName["Merging Branches"]).toMatchObject({
      tier: 3,
      xp: 200,
      state: "locked",
    });
    expect(v.bossQuest.state).toBe("locked");

    await complete(v, ["Repository Basics"], "verified");
    await complete(v, ["Configuring Git"], "self_reported");
    const v2 = await view(id);
    const by2 = Object.fromEntries(v2.skills.map((s) => [s.name, s]));
    expect(by2["Repository Basics"]).toMatchObject({
      state: "completed",
      completionKind: "verified",
    });
    expect(by2["Configuring Git"]).toMatchObject({
      state: "completed",
      completionKind: "self_reported",
    });
    // Staging and Committing needs only Repository Basics.
    expect(by2["Staging and Committing"].state).toBe("available");
    // Working with Remotes needs Branching as well as Configuring Git.
    expect(by2["Working with Remotes"].state).toBe("locked");
    expect(by2["Staging and Committing"].prerequisites).toEqual([
      by2["Repository Basics"].id,
    ]);
  });

  it("unlocks the Boss Quest when every Skill is Completed, then reports Conquered", async () => {
    const id = await start();
    const v = await view(id);
    await complete(v, v.skills.map((s) => s.name));
    const done = await view(id);
    expect(done.bossQuest.state).toBe("available");
    expect(done.adventure.conquered).toBe(false);

    for (const part of ["knowledge", "capstone"] as const) {
      await t.db.insert(bossPartCompletion).values({
        id: `${id}-${part}`,
        adventureId: id,
        part,
        completedAt: new Date(),
      });
    }
    const conquered = await view(id);
    expect(conquered.adventure.conquered).toBe(true);
    expect(conquered.adventure.completionPercentage).toBe(100);
    expect(conquered.adventure.xp).toBe(
      conquered.skills.reduce((sum, s) => sum + s.xp, 0) + 500,
    );
  });

  it("validates input", async () => {
    for (const bad of [undefined, {}, { adventureId: "" }, { adventureId: "a".repeat(101) }]) {
      expect(await getAdventure(ctx, bad)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    }
  });
});

describe("getDashboard", () => {
  it("returns Adventures with percentage, Conquered flag and last-played time, plus XP and Level", async () => {
    const fresh = await createTestDatabase();
    try {
      const c = await localContext(fresh.db);
      const empty = await getDashboard(c);
      expect(empty).toEqual({
        ok: true,
        value: { adventures: [], totalXp: 0, level: 1 },
      });

      const at = new Date("2026-01-02T03:04:05.000Z");
      const first = await startAdventure({ ...c, now: () => at }, { starterTreeId: TREE_ID });
      const second = await startAdventure(c, { starterTreeId: TREE_ID });
      if (!first.ok || !second.ok) throw new Error("start failed");

      const getView = async (id: string) => {
        const r = await getAdventure(c, { adventureId: id });
        if (!r.ok) throw new Error(r.error.message);
        return r.value;
      };
      const v = await getView(first.value.adventureId);
      for (const s of v.skills.filter((x) =>
        ["Repository Basics", "Configuring Git"].includes(x.name),
      )) {
        await fresh.db.insert(completion).values({
          id: `c-${s.id}`,
          skillId: s.id,
          kind: "verified",
          completedAt: new Date(),
        });
      }

      const r = await getDashboard(c, {});
      if (!r.ok) throw new Error(r.error.message);
      // 2 Tier 1 Skills = 200 XP, which is Level 2 (100 x 2 x 1 <= 200).
      expect(r.value.totalXp).toBe(200);
      expect(r.value.level).toBe(2);
      expect(r.value.adventures).toHaveLength(2);
      const a = r.value.adventures.find((x) => x.id === first.value.adventureId)!;
      expect(a).toEqual({
        id: first.value.adventureId,
        name: "Sample: Git Basics",
        goal: expect.any(String),
        completionPercentage: 18,
        completedSkills: 2,
        skillCount: 10,
        conquered: false,
        next: { kind: "skill", skillName: expect.any(String) },
        startedAt: "2026-01-02T03:04:05.000Z",
        lastPlayedAt: at.toISOString(),
      });
      const b = r.value.adventures.find((x) => x.id === second.value.adventureId)!;
      expect(b.completionPercentage).toBe(0);
      // An untouched Adventure starts at its first Skill.
      expect(b.next).toEqual({ kind: "skill", skillName: "Repository Basics" });

      // Every Skill done: the Boss Quest is next, and then the Adventure is Conquered.
      const done = new Set(["Repository Basics", "Configuring Git"]);
      for (const s of v.skills.filter((x) => !done.has(x.name))) {
        await fresh.db.insert(completion).values({
          id: `c-${s.id}`,
          skillId: s.id,
          kind: "verified",
          completedAt: new Date(),
        });
      }
      const nextOfFirst = async () => {
        const d = await getDashboard(c);
        if (!d.ok) throw new Error(d.error.message);
        return d.value.adventures.find((x) => x.id === first.value.adventureId)!.next;
      };
      expect(await nextOfFirst()).toEqual({ kind: "boss" });
      for (const part of ["knowledge", "capstone"] as const) {
        await fresh.db.insert(bossPartCompletion).values({
          id: `boss-${part}`,
          adventureId: first.value.adventureId,
          part,
          completedAt: new Date(),
        });
      }
      expect(await nextOfFirst()).toEqual({ kind: "conquered" });
    } finally {
      await fresh.cleanup();
    }
  });

  it("validates input", async () => {
    expect(await getDashboard(ctx, { learnerId: "learner-2" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });
});

describe("ownership", () => {
  it("reports another Learner's Adventure as not found", async () => {
    expect(await getAdventure(ctx, { adventureId: otherAdventureId })).toEqual({
      ok: false,
      error: { code: "not_found", message: "Adventure not found." },
    });
    // The owner can read it, so the failure above is about ownership.
    expect((await getAdventure(other, { adventureId: otherAdventureId })).ok).toBe(true);
  });

  it("keeps another Learner's Adventure out of the dashboard", async () => {
    const mine = await getDashboard(ctx);
    if (!mine.ok) throw new Error(mine.error.message);
    expect(mine.value.adventures.map((a) => a.id)).not.toContain(otherAdventureId);
    const theirs = await getDashboard(other);
    if (!theirs.ok) throw new Error(theirs.error.message);
    expect(theirs.value.adventures.map((a) => a.id)).toContain(otherAdventureId);
    expect(theirs.value.adventures.map((a) => a.id)).not.toContain(
      mine.value.adventures[0]?.id ?? "none",
    );
  });

  it("never lets starting or listing touch another Learner's data", async () => {
    const before = await t.db.select().from(adventure).where(eq(adventure.learnerId, "learner-2"));
    await start(ctx);
    await listStarterTrees(ctx);
    const after = await t.db.select().from(adventure).where(eq(adventure.learnerId, "learner-2"));
    expect(after).toEqual(before);
  });
});
