import { describe, expect, it } from "vitest";
import { pythonBasics, pythonBasicsMeta } from "./python-starter-tree";
import { loadStarterTree } from "./starter-tree";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("Python Basics Starter Tree", () => {
  const skills = pythonBasics.outline.skills;

  it("loads through the Starter Tree loader with no violations", () => {
    const result = loadStarterTree(pythonBasics);
    expect(result.ok ? [] : result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("is a Beginner tree", () => {
    expect(pythonBasicsMeta.level).toBe("Beginner");
    expect(pythonBasicsMeta.title).toBe("Python Basics");
  });

  it("has 10 Skills, one Boss Quest and all three Tiers", () => {
    expect(skills).toHaveLength(10);
    expect(pythonBasics.outline.bossQuests).toHaveLength(1);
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
    expect(roots.map((s) => s.id)).toEqual(["running-python"]);
  });

  it("has mostly Knowledge Quests (at least 7 of 10) and some Practical Quests", () => {
    const types = skills.map((s) => s.questType);
    expect(types.filter((t) => t === "knowledge").length).toBeGreaterThanOrEqual(7);
    expect(types.filter((t) => t === "practical").length).toBeGreaterThanOrEqual(1);
    for (const s of skills) {
      expect(pythonBasics.skills[s.id].quest.type, s.id).toBe(s.questType);
    }
  });

  it("gives every Lesson 200-400 words, objectives, a worked example and 2-5 search phrases", () => {
    for (const s of skills) {
      const { lesson } = pythonBasics.skills[s.id];
      const n = words(lesson.body);
      expect(n, `${s.id} has ${n} words`).toBeGreaterThanOrEqual(200);
      expect(n, `${s.id} has ${n} words`).toBeLessThanOrEqual(400);
      expect(lesson.learningObjectives.length, s.id).toBeGreaterThan(0);
      expect(lesson.searchPhrases.length, s.id).toBeGreaterThanOrEqual(2);
      expect(lesson.searchPhrases.length, s.id).toBeLessThanOrEqual(5);
      expect(lesson.body, s.id).toContain("Worked example");
      expect(lesson.body, s.id).toContain("```python");
    }
  });

  it("marks code in every Lesson body and learning objective with backticks", () => {
    const strip = (text: string) =>
      text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "");
    const checks = [
      /\b[a-z_]+\(\)/,
      /\.py\b/,
      /\bpython3? (-m|--version|\S+\.py)/,
      /==/,
      /!=/,
      /<=/,
      />=/,
      /\+=/,
    ];
    for (const s of skills) {
      const { lesson } = pythonBasics.skills[s.id];
      for (const text of [lesson.body, ...lesson.learningObjectives, ...s.learningObjectives]) {
        for (const check of checks) expect(strip(text), `${s.id}: ${check}`).not.toMatch(check);
      }
    }
  });

  it("uses Python 3 in code examples (no Python 2 print statements)", () => {
    for (const s of skills) {
      const { body } = pythonBasics.skills[s.id].lesson;
      expect(body, s.id).not.toMatch(/^\s*print\s+["'\w]/m);
      expect(body, s.id).not.toMatch(/raw_input|xrange|\bunicode\(/);
    }
  });

  it("keeps rationales from naming or pointing at the correct option", () => {
    const questions = [
      ...skills.flatMap((s) => {
        const quest = pythonBasics.skills[s.id].quest;
        return quest.type === "knowledge" ? quest.questions : [];
      }),
      ...pythonBasics.bossQuest.questions,
    ];
    expect(questions.length).toBe(8 * 5 + 10);
    for (const question of questions) {
      expect(question.options.filter((o) => o.correct), question.id).toHaveLength(1);
      for (const o of question.options) {
        expect(o.rationale, o.id).not.toMatch(
          /correct (answer|option)|right (answer|option)|all of the above|none of the above/i,
        );
      }
    }
  });

  it("has a 10-question Boss Quest drawing on the whole tree, with a capstone project", () => {
    const { questions, capstoneTask } = pythonBasics.bossQuest;
    expect(questions).toHaveLength(10);
    expect(capstoneTask.trim()).not.toBe("");
    const lower = capstoneTask.toLowerCase();
    // The capstone combines several Skills.
    for (const term of ["function", "dictionary", "loop", "try", "f-string", "__main__"]) {
      expect(lower, term).toContain(term);
    }
    // Boss questions cover Skills from all three Tiers, including Practical-only ones.
    const text = questions
      .map((x) => `${x.text} ${x.options.map((o) => o.text).join(" ")}`)
      .join(" ")
      .toLowerCase();
    for (const term of ["range", "__name__", "sort", "python app.py", "%", "replace", "elif", ".items()", "def double", "filenotfounderror"]) {
      expect(text, term).toContain(term);
    }
  });

  it("puts links only in the links field, only on docs.python.org, for known Skills", () => {
    const links = pythonBasics.links ?? {};
    const ids = new Set(skills.map((s) => s.id));
    for (const [skillId, list] of Object.entries(links)) {
      expect(ids.has(skillId), skillId).toBe(true);
      for (const link of list) {
        expect(link.title.trim(), skillId).not.toBe("");
        const url = new URL(link.url);
        expect(url.protocol, link.url).toBe("https:");
        expect(url.hostname, link.url).toBe("docs.python.org");
        expect(url.pathname.startsWith("/3/"), link.url).toBe(true);
      }
    }
    expect(Object.keys(links).length).toBeGreaterThan(0);
  });
});
