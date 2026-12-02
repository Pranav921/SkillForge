import { describe, expect, it } from "vitest";
import { chessBasics, chessBasicsMeta } from "./chess-starter-tree";
import { loadStarterTree } from "./starter-tree";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("Chess Basics Starter Tree", () => {
  const skills = chessBasics.outline.skills;

  it("loads through the Starter Tree loader with no violations", () => {
    const result = loadStarterTree(chessBasics);
    expect(result.ok ? [] : result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("is a Beginner tree", () => {
    expect(chessBasicsMeta.level).toBe("Beginner");
    expect(chessBasicsMeta.title).toBe("Chess Basics");
  });

  it("has 10 Skills, one Boss Quest and all three Tiers", () => {
    expect(skills).toHaveLength(10);
    expect(chessBasics.outline.bossQuests).toHaveLength(1);
    expect(new Set(skills.map((s) => s.tier))).toEqual(new Set([1, 2, 3]));
  });

  it("orders Prerequisites sensibly: a Skill never needs a higher Tier", () => {
    const tierOf = new Map(skills.map((s) => [s.id, s.tier]));
    for (const s of skills) {
      for (const p of s.prerequisites) {
        expect(tierOf.get(p)!, `${s.id} <- ${p}`).toBeLessThanOrEqual(s.tier);
      }
    }
    const roots = skills.filter((s) => s.prerequisites.length === 0);
    expect(roots.map((s) => s.id)).toEqual(["board-and-setup"]);
  });

  it("makes every Tier 3 Skill depend on algebraic-notation, directly or through other Skills", () => {
    const byId = new Map(skills.map((s) => [s.id, s]));
    const reaches = (id: string, seen = new Set<string>()): boolean => {
      if (seen.has(id)) return false;
      seen.add(id);
      return byId
        .get(id)!
        .prerequisites.some((p) => p === "algebraic-notation" || reaches(p, seen));
    };
    for (const s of skills.filter((x) => x.tier === 3)) {
      expect(reaches(s.id), s.id).toBe(true);
    }
  });

  it("mixes Quest types: 4 to 6 Knowledge Quests, the rest Practical", () => {
    const types = skills.map((s) => s.questType);
    const knowledge = types.filter((t) => t === "knowledge").length;
    expect(knowledge).toBeGreaterThanOrEqual(4);
    expect(knowledge).toBeLessThanOrEqual(6);
    expect(types.filter((t) => t === "practical").length).toBe(10 - knowledge);
    for (const s of skills) {
      expect(chessBasics.skills[s.id].quest.type, s.id).toBe(s.questType);
    }
  });

  it("has Practical Quests that need only a board or a free offline program", () => {
    for (const s of skills) {
      const { quest } = chessBasics.skills[s.id];
      if (quest.type !== "practical") continue;
      expect(quest.task, s.id).toMatch(/chessboard/i);
      expect(quest.task, s.id).toMatch(/no account or purchase/i);
    }
  });

  it("gives every Lesson 200-400 words, objectives, a worked example and 2-5 search phrases", () => {
    for (const s of skills) {
      const { lesson } = chessBasics.skills[s.id];
      const n = words(lesson.body);
      expect(n, `${s.id} has ${n} words`).toBeGreaterThanOrEqual(200);
      expect(n, `${s.id} has ${n} words`).toBeLessThanOrEqual(400);
      expect(lesson.learningObjectives.length, s.id).toBeGreaterThan(0);
      expect(lesson.searchPhrases.length, s.id).toBeGreaterThanOrEqual(2);
      expect(lesson.searchPhrases.length, s.id).toBeLessThanOrEqual(5);
      expect(lesson.body, s.id).toContain("Worked example");
    }
  });

  it("teaches both FIDE and computer spellings of castling and promotion, claiming neither is the only one", () => {
    const { body } = chessBasics.skills["algebraic-notation"].lesson;
    for (const form of ["0-0", "0-0-0", "d8Q", "O-O", "O-O-O", "e8=Q"]) {
      expect(body, form).toContain(form);
    }
    expect(body).toMatch(/both spellings/i);
    expect(body).not.toMatch(/\b(only|must be written)\b[^.]*\b(O-O|0-0)/i);
    // The castling Lesson also shows the zero form next to the letter form.
    const castling = chessBasics.skills["special-moves"].lesson.body;
    expect(castling).toContain("O-O");
    expect(castling).toContain("0-0");
  });

  it("states the rule of the square with both end squares included", () => {
    const { body } = chessBasics.skills["king-pawn-endgames"].lesson;
    expect(body).toMatch(/both included/i);
    expect(body).toMatch(/one square longer than the number of moves/i);
    // Worked example: c5 to c8 is three moves and a four-square side.
    expect(body).toContain("c5 to c8");
    expect(body).toContain("four squares");
    expect(body).not.toMatch(/sides of that many squares/i);
  });

  it("keeps rationales from naming or pointing at the correct option", () => {
    const questions = [
      ...skills.flatMap((s) => {
        const quest = chessBasics.skills[s.id].quest;
        return quest.type === "knowledge" ? quest.questions : [];
      }),
      ...chessBasics.bossQuest.questions,
    ];
    const knowledge = skills.filter((s) => s.questType === "knowledge").length;
    expect(questions.length).toBe(knowledge * 5 + 10);
    for (const question of questions) {
      expect(question.options.filter((o) => o.correct), question.id).toHaveLength(1);
      for (const o of question.options) {
        expect(o.rationale, o.id).not.toMatch(
          /correct (answer|option)|right (answer|option)|all of the above|none of the above/i,
        );
      }
    }
  });

  it("has a 10-question Boss Quest drawing on the whole tree, with a combined capstone", () => {
    const { questions, capstoneTask } = chessBasics.bossQuest;
    expect(questions).toHaveLength(10);
    expect(capstoneTask.trim()).not.toBe("");
    const lower = capstoneTask.toLowerCase();
    // The capstone combines several Skills.
    for (const term of [
      "algebraic notation",
      "opening principles",
      "piece values",
      "tactic",
      "castle",
      "en passant",
      "promote",
      "checkmate",
      "stalemating",
      "rule of the square",
    ]) {
      expect(lower, term).toContain(term);
    }
    // Boss questions touch every Skill: one marker per Skill.
    const text = questions
      .map((x) => `${x.text} ${x.options.map((o) => o.text).join(" ")}`)
      .join(" ")
      .toLowerCase();
    for (const term of [
      "starting position", // board and setup
      "jump over", // piece movement
      "qh4", // check and checkmate
      "reaches e8", // special moves
      "nxf3", // algebraic notation
      "point scale", // piece values
      "pattern", // tactics
      "opening plan", // opening principles
      "stalemate", // basic checkmates
      "pawn's square", // king and pawn endgames
    ]) {
      expect(text, term).toContain(term);
    }
  });

  it("puts links only in the links field, only on the FIDE handbook, for known Skills", () => {
    const links = chessBasics.links ?? {};
    const ids = new Set(skills.map((s) => s.id));
    for (const [skillId, list] of Object.entries(links)) {
      expect(ids.has(skillId), skillId).toBe(true);
      for (const link of list) {
        expect(link.title.trim(), skillId).not.toBe("");
        const url = new URL(link.url);
        expect(url.protocol, link.url).toBe("https:");
        expect(url.hostname, link.url).toBe("handbook.fide.com");
      }
    }
  });
});
