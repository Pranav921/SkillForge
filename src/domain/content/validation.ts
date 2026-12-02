import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from "../limits";
import type {
  BossQuestContent,
  GoalRefusal,
  Lesson,
  Question,
  SkillContent,
  SkillTreeOutline,
} from "./schemas";

export type Violation = { code: string; message: string };
export type ValidationResult =
  | { ok: true }
  | { ok: false; violations: Violation[] };

/** Lesson length target, for use in prompts. Validation is looser (below). */
export const LESSON_TARGET_WORDS = { min: 200, max: 400 } as const;
export const LESSON_LIMIT_WORDS = { min: 120, max: 600 } as const;
export const SKILL_COUNT = { min: 10, max: 15 } as const;
export const SEARCH_PHRASE_COUNT = { min: 2, max: 5 } as const;
export const SKILL_QUESTION_COUNT = 5;
export const BOSS_QUESTION_COUNT = 10;
export const OPTIONS_PER_QUESTION = 4;

// `http://`, `https://`, `www.`, or a URL scheme with URL-like text directly
// after its colon (browsers do not need the slashes). What must follow the colon
// depends on the scheme, so prose like "JavaScript: the basics" is not a URL. A
// scheme on its own must not follow a letter or digit, so "metadata:x" is not
// one.
const URL_PATTERN =
  /(https?:\/\/|www\.)|(?<![a-z0-9])(?:(?:https?|ftp):[a-z0-9/\\%]|mailto:[^\s@]+@|javascript:[a-z0-9(%]|data:(?:[a-z]+\/|,))/i;

// A protocol-relative `//host` (also with backslashes, which browsers read as
// slashes). The `//` must not follow a word character, `:` or another slash, and
// must be followed directly by a character that can start a host, so the `//`
// operator in "//, %", "`//`" or "A // B" is not a URL.
const PROTOCOL_RELATIVE_PATTERN = /(?<![\w:/\\])[/\\]{2,}[\p{L}\p{Nd}%[@_-]/u;

/** Quizzes with fewer questions than this can't show an answer-length pattern. */
const LENGTH_BIAS_MIN_QUESTIONS = 3;

/** Answers shorter than this leak only as standalone tokens. */
const SUBSTRING_LEAK_LENGTH = 4;

function result(violations: Violation[]): ValidationResult {
  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/**
 * Whether a Rationale gives away the correct option's text (both normalised). A
 * short answer such as "2" occurs inside unrelated notation ("x^2", "(x-2)"),
 * so it counts only where the Rationale states it as a value on its own.
 */
function leaksAnswer(rationale: string, answer: string): boolean {
  if (answer.length >= SUBSTRING_LEAK_LENGTH) return rationale.includes(answer);
  const literal = answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Before: the start, a space or an opening quote. After: the end, a space, a
  // closing quote, punctuation, or a "." that does not begin a decimal.
  return new RegExp(
    `(?<![^\\s"'\`“‘„‚«‹])${literal}(?=$|[\\s"'\`”’»›,;:!?)]|\\.(?!\\d))`,
  ).test(rationale);
}

function urlCheck(text: string, where: string, out: Violation[]): void {
  if (URL_PATTERN.test(text) || PROTOCOL_RELATIVE_PATTERN.test(text)) {
    out.push({
      code: "url_in_content",
      message: `${where} contains a URL, which is not allowed.`,
    });
  }
}

/** A Goal refusal's message is shown to the Learner, so it may not hold a URL. */
export function validateGoalRefusal(refusal: GoalRefusal): ValidationResult {
  const v: Violation[] = [];
  urlCheck(refusal.message, "Goal refusal message", v);
  return result(v);
}

export function validateSkillTree(tree: SkillTreeOutline): ValidationResult {
  const v: Violation[] = [];
  const skills = tree.skills;

  if (skills.length < SKILL_COUNT.min || skills.length > SKILL_COUNT.max) {
    v.push({
      code: "skill_count",
      message: `A Skill Tree needs ${SKILL_COUNT.min}-${SKILL_COUNT.max} Skills (not counting the Boss Quest), found ${skills.length}.`,
    });
  }
  if (tree.bossQuests.length !== 1) {
    v.push({
      code: "boss_quest_count",
      message: `A Skill Tree needs exactly one Boss Quest, found ${tree.bossQuests.length}.`,
    });
  }

  for (const b of tree.bossQuests) {
    urlCheck(b.name, "Boss Quest name", v);
    urlCheck(b.description, "Boss Quest description", v);
  }

  const seenIds = new Set<string>();
  const dupIds = new Set<string>();
  const seenNames = new Set<string>();
  const dupNames = new Set<string>();
  for (const s of skills) {
    if (seenIds.has(s.id)) dupIds.add(s.id);
    seenIds.add(s.id);
    const n = norm(s.name);
    if (seenNames.has(n)) dupNames.add(n);
    seenNames.add(n);
  }
  for (const id of dupIds) {
    v.push({
      code: "duplicate_skill_id",
      message: `Skill id "${id}" is used more than once.`,
    });
  }
  for (const n of dupNames) {
    v.push({
      code: "duplicate_skill_name",
      message: `Skill name "${n}" is used more than once (case-insensitive).`,
    });
  }

  for (const s of skills) {
    urlCheck(s.name, `Skill "${s.id}" name`, v);
    urlCheck(s.description, `Skill "${s.id}" description`, v);
    if (s.name.length > MAX_NAME_LENGTH) {
      v.push({
        code: "skill_name_length",
        message: `Skill "${s.id}" name has ${s.name.length} characters; the limit is ${MAX_NAME_LENGTH}.`,
      });
    }
    if (s.description.length > MAX_DESCRIPTION_LENGTH) {
      v.push({
        code: "skill_description_length",
        message: `Skill "${s.id}" description has ${s.description.length} characters; the limit is ${MAX_DESCRIPTION_LENGTH}.`,
      });
    }
    s.learningObjectives.forEach((o) =>
      urlCheck(o, `Skill "${s.id}" learning objective`, v),
    );
    if (![1, 2, 3].includes(s.tier)) {
      v.push({
        code: "invalid_tier",
        message: `Skill "${s.id}" has Tier ${s.tier}; it must be 1, 2 or 3.`,
      });
    }
    if (s.questType !== "knowledge" && s.questType !== "practical") {
      v.push({
        code: "invalid_quest_type",
        message: `Skill "${s.id}" has Quest type "${s.questType}"; it must be knowledge or practical.`,
      });
    }
    for (const p of s.prerequisites) {
      if (p === s.id) {
        v.push({
          code: "self_prerequisite",
          message: `Skill "${s.id}" is its own Prerequisite.`,
        });
      } else if (!seenIds.has(p)) {
        v.push({
          code: "unknown_prerequisite",
          message: `Skill "${s.id}" has Prerequisite "${p}", which is not in the tree.`,
        });
      }
    }
  }

  // Edges only between known, distinct Skills.
  const prereqs = new Map<string, string[]>();
  for (const s of skills) {
    prereqs.set(
      s.id,
      s.prerequisites.filter((p) => p !== s.id && seenIds.has(p)),
    );
  }

  // Topological sort (Kahn): whatever is left over is in or behind a cycle.
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const [id, ps] of prereqs) {
    indegree.set(id, ps.length);
    for (const p of ps) dependents.set(p, [...(dependents.get(p) ?? []), id]);
  }
  const queue = [...indegree].filter(([, d]) => d === 0).map(([id]) => id);
  const sorted = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    sorted.add(id);
    for (const d of dependents.get(id) ?? []) {
      indegree.set(d, indegree.get(d)! - 1);
      if (indegree.get(d) === 0) queue.push(d);
    }
  }
  const stuck = [...prereqs.keys()].filter((id) => !sorted.has(id));
  if (stuck.length > 0) {
    v.push({
      code: "cycle",
      message: `Prerequisites form a cycle involving: ${stuck.join(", ")}.`,
    });
  }

  const roots = skills.filter((s) => s.prerequisites.length === 0);
  if (skills.length > 0 && roots.length === 0) {
    v.push({
      code: "no_root_skill",
      message: "No Skill is without Prerequisites.",
    });
  }
  const reached = new Set<string>();
  const stack = roots.map((s) => s.id);
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    stack.push(...(dependents.get(id) ?? []));
  }
  const unreachable = [...prereqs.keys()].filter((id) => !reached.has(id));
  if (unreachable.length > 0) {
    v.push({
      code: "unreachable_skill",
      message: `Skills not reachable from a Skill without Prerequisites: ${unreachable.join(", ")}.`,
    });
  }

  return result(v);
}

function validateQuestions(
  questions: Question[],
  expected: number,
  where: string,
  out: Violation[],
): void {
  if (questions.length !== expected) {
    out.push({
      code: "question_count",
      message: `${where} needs exactly ${expected} questions, found ${questions.length}.`,
    });
  }
  questions.forEach((q, qi) => {
    const qw = `${where} question ${qi + 1}`;
    urlCheck(q.text, `${qw} text`, out);
    if (q.options.length !== OPTIONS_PER_QUESTION) {
      out.push({
        code: "option_count",
        message: `${qw} needs exactly ${OPTIONS_PER_QUESTION} options, found ${q.options.length}.`,
      });
    }
    const texts = new Set<string>();
    let dupReported = false;
    q.options.forEach((o, oi) => {
      const ow = `${qw} option ${oi + 1}`;
      const t = norm(o.text);
      if (t === "") {
        out.push({ code: "empty_option", message: `${ow} has empty text.` });
      } else if (texts.has(t) && !dupReported) {
        dupReported = true;
        out.push({
          code: "duplicate_option",
          message: `${qw} has duplicate option text "${t}".`,
        });
      }
      texts.add(t);
      if (norm(o.rationale) === "") {
        out.push({
          code: "missing_rationale",
          message: `${ow} has no Rationale.`,
        });
      }
      urlCheck(o.text, `${ow} text`, out);
      urlCheck(o.rationale, `${ow} Rationale`, out);
    });
    const correct = q.options.filter((o) => o.correct);
    if (correct.length !== 1) {
      out.push({
        code: "correct_option_count",
        message: `${qw} needs exactly one correct option, found ${correct.length}.`,
      });
    } else {
      const answer = norm(correct[0].text);
      if (answer !== "") {
        q.options.forEach((o, oi) => {
          if (!o.correct && leaksAnswer(norm(o.rationale), answer)) {
            out.push({
              code: "rationale_leaks_answer",
              message: `${qw} option ${oi + 1} Rationale contains the correct option's text.`,
            });
          }
        });
      }
    }
  });
}

/**
 * Rejects a quiz whose answers length gives away: in every question, the correct
 * option is strictly longer than every wrong one. It is a check on AI output
 * only, so the content validators here don't include it.
 */
export function validateAnswerLengths(
  questions: Question[],
  where: string,
): ValidationResult {
  const correctIsLongest = (q: Question) => {
    const correct = q.options.filter((o) => o.correct);
    if (correct.length !== 1) return false;
    const length = correct[0].text.trim().length;
    return q.options.every((o) => o.correct || o.text.trim().length < length);
  };
  if (questions.length < LENGTH_BIAS_MIN_QUESTIONS || !questions.every(correctIsLongest)) {
    return result([]);
  }
  return result([
    {
      code: "answer_length_bias",
      message: `${where} gives its answers away by length: in every question the correct option is the longest. Make some wrong options as long and detailed as the correct one.`,
    },
  ]);
}

export function validateLesson(
  lesson: Lesson,
  where = "Lesson",
): ValidationResult {
  const v: Violation[] = [];
  const words = wordCount(lesson.body);
  if (words < LESSON_LIMIT_WORDS.min || words > LESSON_LIMIT_WORDS.max) {
    v.push({
      code: "lesson_length",
      message: `${where} body has ${words} words; it must have ${LESSON_LIMIT_WORDS.min}-${LESSON_LIMIT_WORDS.max} (target ${LESSON_TARGET_WORDS.min}-${LESSON_TARGET_WORDS.max}).`,
    });
  }
  const n = lesson.searchPhrases.length;
  if (n < SEARCH_PHRASE_COUNT.min || n > SEARCH_PHRASE_COUNT.max) {
    v.push({
      code: "search_phrase_count",
      message: `${where} needs ${SEARCH_PHRASE_COUNT.min}-${SEARCH_PHRASE_COUNT.max} search phrases, found ${n}.`,
    });
  }
  if (
    lesson.learningObjectives.length === 0 ||
    lesson.learningObjectives.some((o) => norm(o) === "")
  ) {
    v.push({
      code: "missing_objectives",
      message: `${where} has missing learning objectives.`,
    });
  }
  urlCheck(lesson.body, `${where} body`, v);
  lesson.learningObjectives.forEach((o) =>
    urlCheck(o, `${where} learning objective`, v),
  );
  lesson.searchPhrases.forEach((p) =>
    urlCheck(p, `${where} search phrase`, v),
  );
  return result(v);
}

function validateTask(task: string, where: string, out: Violation[]): void {
  if (norm(task) === "") {
    out.push({
      code: "empty_task",
      message: `${where} has an empty task description.`,
    });
  }
  urlCheck(task, `${where} task`, out);
}

export function validateSkillContent(
  content: SkillContent,
  where = "Skill",
): ValidationResult {
  const v: Violation[] = [];
  const lesson = validateLesson(content.lesson, `${where} Lesson`);
  if (!lesson.ok) v.push(...lesson.violations);
  if (content.quest.type === "knowledge") {
    validateQuestions(
      content.quest.questions,
      SKILL_QUESTION_COUNT,
      `${where} Knowledge Quest`,
      v,
    );
  } else {
    validateTask(content.quest.task, `${where} Practical Quest`, v);
  }
  return result(v);
}

export function validateBossQuestContent(
  content: BossQuestContent,
): ValidationResult {
  const v: Violation[] = [];
  validateQuestions(
    content.questions,
    BOSS_QUESTION_COUNT,
    "Boss Quest knowledge part",
    v,
  );
  validateTask(content.capstoneTask, "Boss Quest capstone", v);
  return result(v);
}
