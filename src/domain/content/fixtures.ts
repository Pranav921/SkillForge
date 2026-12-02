import type {
  BossQuestContent,
  Question,
  SkillContent,
  SkillTreeOutline,
  StarterTreeFile,
} from "./schemas";

// Test helpers: build a valid baseline that every rule test mutates.

export function makeQuestion(n: number): Question {
  return {
    id: `q${n}`,
    text: `Question number ${n}?`,
    options: [0, 1, 2, 3].map((i) => ({
      id: `q${n}o${i}`,
      text: `Choice ${n}-${i}`,
      correct: i === 0,
      rationale: i === 0 ? "This one is right." : "This one is wrong.",
    })),
  };
}

export function makeQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => makeQuestion(i + 1));
}

export function makeBody(words: number): string {
  return Array.from({ length: words }, (_, i) => `word${i}`).join(" ");
}

export function makeSkillContent(
  type: "knowledge" | "practical",
): SkillContent {
  return {
    lesson: {
      body: makeBody(250),
      learningObjectives: ["Explain the idea"],
      searchPhrases: ["intro to the idea", "idea examples"],
    },
    quest:
      type === "knowledge"
        ? { type, questions: makeQuestions(5) }
        : { type, task: "Write a short summary of the idea." },
  };
}

export function makeBossContent(): BossQuestContent {
  return {
    questions: makeQuestions(10),
    capstoneTask: "Build a small project.",
  };
}

/** 10 Skills in a chain: s1 is the root, each later Skill needs the one before. */
export function makeOutline(): SkillTreeOutline {
  return {
    skills: Array.from({ length: 10 }, (_, i) => ({
      id: `s${i + 1}`,
      name: `Skill ${i + 1}`,
      description: `About skill ${i + 1}`,
      learningObjectives: ["Understand it"],
      tier: i < 4 ? 1 : i < 8 ? 2 : 3,
      questType: i % 2 === 0 ? "knowledge" : "practical",
      prerequisites: i === 0 ? [] : [`s${i}`],
    })),
    bossQuests: [{ name: "The Boss", description: "Final challenge" }],
  };
}

export function makeStarterTree(): StarterTreeFile {
  const outline = makeOutline();
  return {
    outline,
    skills: Object.fromEntries(
      outline.skills.map((s) => [
        s.id,
        makeSkillContent(s.questType as "knowledge" | "practical"),
      ]),
    ),
    bossQuest: makeBossContent(),
    links: { s1: [{ title: "Docs", url: "https://example.com/docs" }] },
  };
}
