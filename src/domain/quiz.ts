// Quiz rules: presentation, grading and feedback. Pure; randomness is injected.
import type { Question } from "./content/schemas";

export const PASS_MARK_PERCENT = 80;

/** The fewest correct answers that pass a quiz of `total` questions. */
export function passingCount(total: number): number {
  return Math.ceil((PASS_MARK_PERCENT * total) / 100);
}

/** Returns a float in [0, 1), like Math.random. */
export type RandomSource = () => number;

/** Deterministic random source for a numeric seed (mulberry32). */
export function seededRandom(seed: number): RandomSource {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: RandomSource): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface PresentedQuestion {
  id: string;
  text: string;
  options: { id: string; text: string }[];
}

export interface QuizPresentation {
  questions: PresentedQuestion[];
}

/** No correct-option flags and no Rationales. */
export function presentQuiz(
  questions: readonly Question[],
  random: RandomSource,
): QuizPresentation {
  return {
    questions: shuffled(questions, random).map((q) => ({
      id: q.id,
      text: q.text,
      options: shuffled(q.options, random).map((o) => ({
        id: o.id,
        text: o.text,
      })),
    })),
  };
}

export interface Answer {
  questionId: string;
  optionId: string;
}

export type GradeResult =
  | {
      ok: true;
      correctCount: number;
      total: number;
      passed: boolean;
      /** Ids of wrongly answered questions, in quest order. */
      wrongQuestionIds: string[];
    }
  | { ok: false; error: string };

export function grade(
  questions: readonly Question[],
  answers: readonly Answer[],
): GradeResult {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const chosen = new Map<string, string>();
  for (const a of answers) {
    const q = byId.get(a.questionId);
    if (!q) return { ok: false, error: `Unknown question id: ${a.questionId}` };
    if (!q.options.some((o) => o.id === a.optionId)) {
      return { ok: false, error: `Unknown option id: ${a.optionId}` };
    }
    if (chosen.has(a.questionId)) {
      return { ok: false, error: `Question answered twice: ${a.questionId}` };
    }
    chosen.set(a.questionId, a.optionId);
  }
  const missing = questions.find((q) => !chosen.has(q.id));
  if (missing) return { ok: false, error: `Question skipped: ${missing.id}` };

  const wrongQuestionIds = questions
    .filter((q) => !q.options.find((o) => o.id === chosen.get(q.id))?.correct)
    .map((q) => q.id);
  const total = questions.length;
  const correctCount = total - wrongQuestionIds.length;
  return {
    ok: true,
    correctCount,
    total,
    passed: total > 0 && correctCount * 100 >= PASS_MARK_PERCENT * total,
    wrongQuestionIds,
  };
}

export type Feedback =
  | {
      passed: false;
      score: { correct: number; total: number };
      wrong: { questionId: string; chosenOptionId: string; rationale: string }[];
    }
  | {
      passed: true;
      score: { correct: number; total: number };
      review: {
        questionId: string;
        correctOptionId: string;
        rationales: { optionId: string; rationale: string }[];
      }[];
    };

/** Failed feedback never identifies a correct option. Throws on invalid answers. */
export function buildFeedback(
  questions: readonly Question[],
  answers: readonly Answer[],
): Feedback {
  const result = grade(questions, answers);
  if (!result.ok) throw new Error(result.error);
  const score = { correct: result.correctCount, total: result.total };
  if (!result.passed) {
    const chosen = new Map(answers.map((a) => [a.questionId, a.optionId]));
    const wrongIds = new Set(result.wrongQuestionIds);
    return {
      passed: false,
      score,
      wrong: questions
        .filter((q) => wrongIds.has(q.id))
        .map((q) => {
          const optionId = chosen.get(q.id)!;
          return {
            questionId: q.id,
            chosenOptionId: optionId,
            rationale: q.options.find((o) => o.id === optionId)!.rationale,
          };
        }),
    };
  }
  return {
    passed: true,
    score,
    review: questions.map((q) => ({
      questionId: q.id,
      correctOptionId: q.options.find((o) => o.correct)!.id,
      rationales: q.options.map((o) => ({
        optionId: o.id,
        rationale: o.rationale,
      })),
    })),
  };
}
