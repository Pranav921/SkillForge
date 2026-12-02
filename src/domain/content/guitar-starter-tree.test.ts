import { describe, expect, it } from "vitest";
import { guitarBasics, guitarBasicsMeta } from "./guitar-starter-tree";
import { loadStarterTree } from "./starter-tree";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("Guitar Basics Starter Tree", () => {
  const skills = guitarBasics.outline.skills;

  it("loads through the Starter Tree loader with no violations", () => {
    const result = loadStarterTree(guitarBasics);
    expect(result.ok ? [] : result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("is a Beginner tree", () => {
    expect(guitarBasicsMeta.level).toBe("Beginner");
    expect(guitarBasicsMeta.title).toBe("Guitar Basics");
  });

  it("has 10 Skills, one Boss Quest and all three Tiers", () => {
    expect(skills).toHaveLength(10);
    expect(guitarBasics.outline.bossQuests).toHaveLength(1);
    expect(new Set(skills.map((s) => s.tier))).toEqual(new Set([1, 2, 3]));
  });

  it("orders Prerequisites sensibly: one root, and a Skill never needs a higher Tier", () => {
    const tierOf = new Map(skills.map((s) => [s.id, s.tier]));
    for (const s of skills) {
      for (const p of s.prerequisites) {
        expect(tierOf.get(p)!, `${s.id} <- ${p}`).toBeLessThanOrEqual(s.tier);
      }
    }
    const roots = skills.filter((s) => s.prerequisites.length === 0);
    expect(roots.map((s) => s.id)).toEqual(["guitar-anatomy-and-posture"]);
  });

  it("builds chords on the basics, and changes on chords and strumming", () => {
    const byId = new Map(skills.map((s) => [s.id, s]));
    const reaches = (id: string, target: string, seen = new Set<string>()): boolean => {
      if (seen.has(id)) return false;
      seen.add(id);
      return byId
        .get(id)!
        .prerequisites.some((p) => p === target || reaches(p, target, seen));
    };
    expect(reaches("first-open-chords", "standard-tuning")).toBe(true);
    expect(reaches("first-open-chords", "chord-diagrams-and-tab")).toBe(true);
    expect(reaches("strumming-patterns", "rhythm-and-timing")).toBe(true);
    expect(reaches("open-chords-d-g-c", "first-open-chords")).toBe(true);
    expect(reaches("chord-changes", "open-chords-d-g-c")).toBe(true);
    expect(reaches("chord-changes", "strumming-patterns")).toBe(true);
    expect(reaches("tab-melody", "chord-diagrams-and-tab")).toBe(true);
  });

  it("has at least 7 Practical Quests, the rest Knowledge Quests, matching the outline", () => {
    const practical = skills.filter((s) => s.questType === "practical").length;
    expect(practical).toBeGreaterThanOrEqual(7);
    for (const s of skills) {
      expect(guitarBasics.skills[s.id].quest.type, s.id).toBe(s.questType);
    }
  });

  it("makes every Practical Quest a concrete exercise with a number to reach and a self-check", () => {
    for (const s of skills) {
      const { quest } = guitarBasics.skills[s.id];
      if (quest.type !== "practical") continue;
      expect(quest.task, s.id).toMatch(/\d/);
      expect(quest.task, s.id).toMatch(
        /\b(times|attempts|runs|bars|changes|pairs|BPM|minutes?|seconds)\b/i,
      );
      expect(quest.task, s.id).toMatch(/you have succeeded/i);
      expect(quest.task, s.id).toMatch(/no account or purchase/i);
    }
  });

  it("gives every Lesson 200-400 words, objectives, a worked example and 2-5 search phrases", () => {
    for (const s of skills) {
      const { lesson } = guitarBasics.skills[s.id];
      const n = words(lesson.body);
      expect(n, `${s.id} has ${n} words`).toBeGreaterThanOrEqual(200);
      expect(n, `${s.id} has ${n} words`).toBeLessThanOrEqual(400);
      expect(lesson.learningObjectives.length, s.id).toBeGreaterThan(0);
      expect(lesson.searchPhrases.length, s.id).toBeGreaterThanOrEqual(2);
      expect(lesson.searchPhrases.length, s.id).toBeLessThanOrEqual(5);
      expect(lesson.body, s.id).toContain("Worked example");
    }
  });

  it("assumes standard tuning and gives safe-practice guidance in every Lesson", () => {
    for (const s of skills) {
      const { body } = guitarBasics.skills[s.id].lesson;
      expect(body, s.id).toMatch(/standard tuning/i);
      expect(body, s.id).toContain("Safe practice:");
      const safe = body.slice(body.indexOf("Safe practice:"));
      expect(safe, s.id).toMatch(/strain|pain|tense/i);
      expect(safe, s.id).toMatch(/10 (to|or) 15 minutes|rest/i);
    }
  });

  it("states the standard tuning correctly", () => {
    const { body } = guitarBasics.skills["guitar-anatomy-and-posture"].lesson;
    expect(body).toContain("E, A, D, G, B and E");
    expect(guitarBasics.skills["standard-tuning"].lesson.body).toContain(
      "E, A, D, G, B and E",
    );
  });

  it("keeps rationales from naming or pointing at the correct option", () => {
    const questions = [
      ...skills.flatMap((s) => {
        const quest = guitarBasics.skills[s.id].quest;
        return quest.type === "knowledge" ? quest.questions : [];
      }),
      ...guitarBasics.bossQuest.questions,
    ];
    const knowledge = skills.filter((s) => s.questType === "knowledge").length;
    expect(questions.length).toBe(knowledge * 5 + 10);
    for (const question of questions) {
      expect(question.options.filter((o) => o.correct), question.id).toHaveLength(1);
      for (const o of question.options) {
        expect(o.rationale, o.id).not.toMatch(
          /correct (answer|option)|right (answer|option)|all of the above|none of the above|option [a-d1-4]\b/i,
        );
      }
    }
  });

  it("has a 10-question Boss Quest drawing on the whole tree, with a combined capstone", () => {
    const { questions, capstoneTask } = guitarBasics.bossQuest;
    expect(questions).toHaveLength(10);
    expect(capstoneTask.trim()).not.toBe("");
    const lower = capstoneTask.toLowerCase();
    // The capstone combines several Skills.
    for (const term of [
      "posture",
      "standard tuning",
      "5th-fret",
      "metronome",
      "70 bpm",
      "em, c, g, d",
      "d du udu",
      "beat 1",
      "picking its strings one at a time",
      "tab",
      "alternate picking",
    ]) {
      expect(lower, term).toContain(term);
    }
    // Boss questions touch every Skill: one marker per Skill.
    const text = questions
      .map((x) => `${x.text} ${x.options.map((o) => o.text).join(" ")}`)
      .join(" ")
      .toLowerCase();
    for (const term of [
      "tuned to the note d", // anatomy and posture
      "a tuner shows", // standard tuning
      "x above", // chord diagrams and tab
      "fretting fingertip", // fretting and picking
      "open em chord", // first open chords
      "120 bpm", // rhythm and timing
      "d du udu", // strumming patterns
      "open c major", // D, G and C chords
      "chord change", // chord changes
      "ode to joy", // tab melody
    ]) {
      expect(text, term).toContain(term);
    }
  });

  it("contains no links anywhere; the Lessons rely on search phrases", () => {
    expect(guitarBasics.links).toBeUndefined();
    const everything = JSON.stringify(guitarBasics);
    expect(everything).not.toMatch(/https?:|www\.|\.com\b|\.org\b|\/\//i);
  });
});
