import { describe, expect, it } from "vitest";
import { sampleGitBasics, sampleGitBasicsMeta } from "./sample-starter-tree";
import { loadStarterTree } from "./starter-tree";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("Sample: Git Basics Starter Tree", () => {
  it("loads through the Starter Tree loader with no violations", () => {
    const result = loadStarterTree(sampleGitBasics);
    expect(result.ok ? [] : result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("is marked as a Beginner sample", () => {
    expect(sampleGitBasicsMeta.title.startsWith("Sample:")).toBe(true);
    expect(sampleGitBasicsMeta.level).toBe("Beginner");
  });

  const skills = sampleGitBasics.outline.skills;

  it("has 10 Skills, one Boss Quest and all three Tiers", () => {
    expect(skills).toHaveLength(10);
    expect(sampleGitBasics.outline.bossQuests).toHaveLength(1);
    expect(new Set(skills.map((s) => s.tier))).toEqual(new Set([1, 2, 3]));
  });

  it("exercises progression shape", () => {
    const roots = skills.filter((s) => s.prerequisites.length === 0);
    expect(roots.length).toBeGreaterThanOrEqual(2);
    expect(skills.some((s) => s.prerequisites.length >= 2)).toBe(true);
  });

  it("gives every root Skill a Knowledge Quest and has a Quest mix", () => {
    for (const s of skills.filter((s) => s.prerequisites.length === 0)) {
      expect(sampleGitBasics.skills[s.id].quest.type).toBe("knowledge");
    }
    const types = skills.map((s) => s.questType);
    expect(types.filter((t) => t === "knowledge").length).toBeGreaterThanOrEqual(3);
    expect(types.filter((t) => t === "practical").length).toBeGreaterThanOrEqual(2);
  });

  it("has a 10-question Boss Quest with a capstone task", () => {
    expect(sampleGitBasics.bossQuest.questions).toHaveLength(10);
    expect(sampleGitBasics.bossQuest.capstoneTask.trim()).not.toBe("");
  });

  it("has complete Lessons of 150-300 words, with an example and no links", () => {
    for (const s of skills) {
      const { lesson } = sampleGitBasics.skills[s.id];
      const n = words(lesson.body);
      expect(n, s.id).toBeGreaterThanOrEqual(150);
      expect(n, s.id).toBeLessThanOrEqual(300);
      expect(lesson.learningObjectives.length, s.id).toBeGreaterThan(0);
      expect(lesson.searchPhrases.length, s.id).toBeGreaterThanOrEqual(2);
      expect(lesson.searchPhrases.length, s.id).toBeLessThanOrEqual(5);
      expect(lesson.body, s.id).toContain("Worked example");
      expect(lesson.body, s.id).not.toMatch(/https?:\/\/|www\.|\]\(/i);
    }
    expect(sampleGitBasics.links).toBeUndefined();
  });

  it("marks code in every Lesson body and learning objective with backticks", () => {
    const strip = (text: string) =>
      text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "");
    const checks = [/\bgit [a-z]/, /\.gitignore\b/, /\.git\b/];
    for (const s of skills) {
      const { lesson } = sampleGitBasics.skills[s.id];
      for (const text of [lesson.body, ...lesson.learningObjectives, ...s.learningObjectives]) {
        for (const check of checks) expect(strip(text), `${s.id}: ${check}`).not.toMatch(check);
      }
    }
  });
});
