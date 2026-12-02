import http from "node:http";
import https from "node:https";
import net from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";
import type { Question, StarterTreeFile } from "@/domain/content/schemas";
import { loadStarterTree } from "@/domain/content/starter-tree";
import { CONQUERED_XP, skillXp } from "@/domain/progression";
import { seededRandom, type QuizPresentation } from "@/domain/quiz";
import { loadAllStarterTrees } from "../starter-trees";
import { createTestDatabase, localContext, type TestDatabase } from "../test-support";
import { getAdventure, getDashboard } from "./adventures";
import { completeCapstone, startBossAttempt, submitBossAttempt } from "./boss-quest";
import { startAttempt, submitAttempt } from "./knowledge-quest";
import { completePracticalQuest } from "./practical-quest";
import type { UseCaseContext } from "./result";
import { listStarterTrees, startAdventure } from "./starter-trees";

const TREES: [string, StarterTreeFile][] = [
  ["python-basics", pythonBasics],
  ["chess-basics", chessBasics],
  ["guitar-basics", guitarBasics],
];

let t: TestDatabase;
let ctx: UseCaseContext;
const networkAttempts: string[] = [];
const originalProvider = process.env.SKILLFORGE_AI_PROVIDER;

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = { ...(await localContext(t.db)), random: seededRandom(5) };
});
afterAll(async () => {
  await t.cleanup();
});

beforeEach(() => {
  process.env.SKILLFORGE_AI_PROVIDER = "none";
  networkAttempts.length = 0;
  const block = (via: string) => () => {
    networkAttempts.push(via);
    throw new Error(`Outbound network request attempted via ${via}.`);
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(block("fetch"));
  vi.spyOn(http, "request").mockImplementation(block("http.request"));
  vi.spyOn(http, "get").mockImplementation(block("http.get"));
  vi.spyOn(https, "request").mockImplementation(block("https.request"));
  vi.spyOn(https, "get").mockImplementation(block("https.get"));
  vi.spyOn(net, "connect").mockImplementation(block("net.connect"));
});
afterEach(() => {
  vi.restoreAllMocks();
  if (originalProvider === undefined) delete process.env.SKILLFORGE_AI_PROVIDER;
  else process.env.SKILLFORGE_AI_PROVIDER = originalProvider;
});

function answersFor(questions: readonly Question[]) {
  return questions.map((q) => ({
    questionId: q.id,
    optionId: q.options.find((o) => o.correct)!.id,
  }));
}

function shownOrderOf(p: QuizPresentation) {
  return p.questions.map((q) => ({
    questionId: q.id,
    optionIds: q.options.map((o) => o.id),
  }));
}

describe("Starter Tree catalog", () => {
  it("lists exactly Python, Chess and Guitar", async () => {
    const r = await listStarterTrees(ctx);
    expect(r.ok && r.value.map((s) => s.id)).toEqual(TREES.map(([id]) => id));
  });

  it("leaves out a tree that fails validation and logs it", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const original = pythonBasics.bossQuest.questions;
    try {
      (pythonBasics.bossQuest as { questions: unknown }).questions = [];
      const results = loadAllStarterTrees();
      expect(results.find((r) => !r.ok)).toBeDefined();
    } finally {
      (pythonBasics.bossQuest as { questions: unknown }).questions = original;
    }
    log.mockRestore();
  });
});

describe("validation shared with AI output", () => {
  it.each([...TREES, ["sample-git-basics", sampleGitBasics] as [string, StarterTreeFile]])(
    "%s passes the production loader",
    (_id, tree) => {
      const r = loadStarterTree(structuredClone(tree));
      expect(r.ok ? [] : r.violations).toEqual([]);
    },
  );
});

describe("offline journey with AI provider none", () => {
  it.each(TREES)("plays %s from start to Conquered", async (treeId, tree) => {
    const started = await startAdventure(ctx, { starterTreeId: treeId });
    if (!started.ok) throw new Error(started.error.message);
    const id = started.value.adventureId;
    const view = async () => {
      const v = await getAdventure(ctx, { adventureId: id });
      if (!v.ok) throw new Error(v.error.message);
      return v.value;
    };
    const dash = await getDashboard(ctx);
    if (!dash.ok) throw new Error(dash.error.message);
    const base = dash.value.totalXp;

    const contentByName = new Map(
      tree.outline.skills.map((s) => [s.name, tree.skills[s.id]]),
    );
    for (let round = 0; round < tree.outline.skills.length; round++) {
      const available = (await view()).skills.filter((s) => s.state === "available");
      if (available.length === 0) break;
      for (const s of available) {
        if (s.questType === "practical") {
          const r = await completePracticalQuest(ctx, { skillId: s.id, confirmed: true });
          expect(r.ok).toBe(true);
          continue;
        }
        const quest = contentByName.get(s.name)!.quest;
        if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
        const a = await startAttempt(ctx, { skillId: s.id });
        if (!a.ok) throw new Error(a.error.message);
        const r = await submitAttempt(ctx, {
          skillId: s.id,
          questVersionId: a.value.questVersionId,
          shownOrder: shownOrderOf(a.value.presentation),
          answers: answersFor(quest.questions),
        });
        expect(r.ok && r.value.passed).toBe(true);
      }
    }
    const done = await view();
    expect(done.skills.every((s) => s.state === "completed")).toBe(true);
    expect(done.bossQuest.state).toBe("available");

    const b = await startBossAttempt(ctx, { adventureId: id });
    if (!b.ok) throw new Error(b.error.message);
    const knowledge = await submitBossAttempt(ctx, {
      adventureId: id,
      questVersionId: b.value.questVersionId,
      shownOrder: shownOrderOf(b.value.presentation),
      answers: answersFor(tree.bossQuest.questions),
    });
    expect(knowledge.ok && knowledge.value.passed).toBe(true);
    const cap = await completeCapstone(ctx, { adventureId: id, confirmed: true });
    expect(cap.ok && cap.value.progression.conquered).toBe(true);

    const tierXp = tree.outline.skills.reduce((sum, s) => sum + skillXp(s.tier), 0);
    const end = await getDashboard(ctx);
    expect(end.ok && end.value.totalXp).toBe(base + tierXp + CONQUERED_XP);
    expect((await view()).adventure.conquered).toBe(true);

    // No outbound request was attempted, and no AI provider was configured.
    expect(networkAttempts).toEqual([]);
    expect(process.env.SKILLFORGE_AI_PROVIDER).toBe("none");
  });
});
