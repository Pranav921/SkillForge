import { describe, expect, it } from "vitest";
import { makeQuestions } from "./content/fixtures";
import {
  buildFeedback,
  grade,
  passingCount,
  presentQuiz,
  seededRandom,
  type Answer,
} from "./quiz";

/** Answers with the first `right` questions correct (option 0), the rest wrong (option 1). */
function answersWith(count: number, right: number): Answer[] {
  return Array.from({ length: count }, (_, i) => ({
    questionId: `q${i + 1}`,
    optionId: `q${i + 1}o${i < right ? 0 : 1}`,
  }));
}

describe("presentQuiz", () => {
  const questions = makeQuestions(5);
  it("is repeatable for a seed and shuffles", () => {
    const a = presentQuiz(questions, seededRandom(1));
    expect(presentQuiz(questions, seededRandom(1))).toEqual(a);
    const orders = new Set(
      [1, 2, 3, 4, 5, 6].map((s) =>
        JSON.stringify(presentQuiz(questions, seededRandom(s))),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
  });
  it("keeps every question and option, with no answer data", () => {
    const p = presentQuiz(questions, seededRandom(7));
    expect(p.questions.map((q) => q.id).sort()).toEqual([
      "q1",
      "q2",
      "q3",
      "q4",
      "q5",
    ]);
    for (const q of p.questions) expect(q.options).toHaveLength(4);
    const json = JSON.stringify(p);
    expect(json).not.toContain("correct");
    expect(json).not.toContain("rationale");
    expect(json).not.toContain("This one is");
  });
});

describe("grade", () => {
  it.each([
    [5, 4, true],
    [5, 3, false],
    [10, 8, true],
    [10, 7, false],
    [5, 5, true],
    [5, 0, false],
  ])("%i questions, %i right -> passed %s", (n, right, passed) => {
    const r = grade(makeQuestions(n), answersWith(n, right));
    expect(r).toMatchObject({ ok: true, correctCount: right, passed });
  });

  it("gives the same result in any answer order", () => {
    const qs = makeQuestions(5);
    const answers = answersWith(5, 4);
    expect(grade(qs, [...answers].reverse())).toEqual(grade(qs, answers));
  });

  it.each([
    ["unknown question", { questionId: "zz", optionId: "q1o0" }],
    ["unknown option", { questionId: "q1", optionId: "nope" }],
    ["option of another question", { questionId: "q1", optionId: "q2o0" }],
  ])("rejects %s", (_name, bad) => {
    const answers = [...answersWith(5, 5).slice(1), bad];
    expect(grade(makeQuestions(5), answers).ok).toBe(false);
  });
  it("rejects skipped and duplicate answers", () => {
    expect(grade(makeQuestions(5), answersWith(5, 5).slice(1)).ok).toBe(false);
    const dup = [...answersWith(5, 5), { questionId: "q1", optionId: "q1o0" }];
    expect(grade(makeQuestions(5), dup).ok).toBe(false);
  });
});

describe("passingCount", () => {
  it("is the fewest correct answers that grade as passed", () => {
    expect(passingCount(5)).toBe(4);
    expect(passingCount(10)).toBe(8);
    for (let total = 1; total <= 10; total++) {
      const passes = (right: number) => {
        const result = grade(makeQuestions(total), answersWith(total, right));
        return result.ok && result.passed;
      };
      expect(passes(passingCount(total))).toBe(true);
      expect(passes(passingCount(total) - 1)).toBe(false);
    }
  });
});

describe("buildFeedback", () => {
  const qs = makeQuestions(5);
  it("failed feedback never identifies a correct option", () => {
    const f = buildFeedback(qs, answersWith(5, 3));
    expect(f.passed).toBe(false);
    if (f.passed) return;
    expect(f.score).toEqual({ correct: 3, total: 5 });
    expect(f.wrong.map((w) => w.questionId)).toEqual(["q4", "q5"]);
    expect(f.wrong[0].rationale).toBe("This one is wrong.");
    const json = JSON.stringify(f);
    for (const q of qs) {
      const correct = q.options.find((o) => o.correct)!;
      expect(json).not.toContain(correct.id);
      expect(json).not.toContain(correct.text);
    }
  });
  it("passing feedback has every correct option and rationale", () => {
    const f = buildFeedback(qs, answersWith(5, 4));
    expect(f.passed).toBe(true);
    if (!f.passed) return;
    expect(f.review).toHaveLength(5);
    expect(f.review[0].correctOptionId).toBe("q1o0");
    expect(f.review.every((r) => r.rationales.length === 4)).toBe(true);
  });
  it("throws on invalid answers", () => {
    expect(() => buildFeedback(qs, [])).toThrow();
  });
});
