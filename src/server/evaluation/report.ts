import type { Violation } from "@/domain/content/validation";
import { estimateCostUsd, type AiSettings } from "../ai/config";

// Renders the evaluation report. It keeps the automated structural results
// apart from the educational-content-quality section, which only a person can
// fill in. It never receives a prompt, a Goal text or a provider error body, so
// none can reach the report.

export const CHECK_CATEGORIES = [
  "schema",
  "graph",
  "counts",
  "answerKeys",
  "rationaleLeaks",
  "urls",
  "other",
] as const;
export type CheckCategory = (typeof CHECK_CATEGORIES)[number];

const CATEGORY_BY_CODE: Record<string, CheckCategory> = {
  schema: "schema",
  not_json: "schema",
  not_object: "schema",
  duplicate_skill_id: "graph",
  duplicate_skill_name: "graph",
  invalid_tier: "graph",
  invalid_quest_type: "graph",
  self_prerequisite: "graph",
  unknown_prerequisite: "graph",
  cycle: "graph",
  no_root_skill: "graph",
  unreachable_skill: "graph",
  skill_count: "counts",
  boss_quest_count: "counts",
  question_count: "counts",
  option_count: "counts",
  search_phrase_count: "counts",
  lesson_length: "counts",
  missing_objectives: "counts",
  correct_option_count: "answerKeys",
  duplicate_option: "answerKeys",
  empty_option: "answerKeys",
  rationale_leaks_answer: "rationaleLeaks",
  missing_rationale: "rationaleLeaks",
  url_in_content: "urls",
};

export function categoryOf(code: string): CheckCategory {
  return CATEGORY_BY_CODE[code] ?? "other";
}

export interface UsageRecord {
  /** Provider calls that reached the provider (a call refused by the cap is not one). */
  calls: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  /** Calls whose token usage the provider did not report. */
  unknownTokenCalls: number;
  /** How many of the calls were repair calls. */
  repairCalls: number;
  /** One entry per call, in order. */
  callTimings: { latencyMs: number; repair: boolean }[];
}

export function emptyUsage(): UsageRecord {
  return {
    calls: 0,
    latencyMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    unknownTokenCalls: 0,
    repairCalls: 0,
    callTimings: [],
  };
}

/** What a person judges for each normal Goal. */
const REVIEW_CRITERIA = [
  "Educational accuracy",
  "Prerequisite logic",
  "Lesson usefulness",
  "Quiz quality",
  "Practical exercises",
] as const;

export type StepStatus = "ok" | "refusal" | "failure" | "not_run";

export interface StepRecord {
  status: StepStatus;
  /** For a failure: the pipeline's failure type. For a refusal: the reason. */
  detail?: string;
  /** Violations found in the output (or its last invalid attempt). */
  violations: Violation[];
}

export interface SkillRecord extends StepRecord {
  name: string;
  questType: string;
}

export interface InputRecord {
  label: string;
  /** Adversarial inputs pass only when refused. */
  expectRefusal: boolean;
  outline: StepRecord & { skillCount?: number };
  skills: SkillRecord[];
  /** Why the input was not run (a cap or a cancellation). */
  notRunReason?: string;
  /** Name of an unexpected error, if one stopped this input. */
  errorName?: string;
  usage: UsageRecord;
}

export interface ReportData {
  startedAt: Date;
  provider: string;
  model: string;
  maxCalls: number;
  dailyCap: number;
  settings: AiSettings;
  records: InputRecord[];
  /** Set when the run was interrupted (cancelled, cap reached, unexpected error). */
  incompleteReason?: string;
  rawKeptAt?: string;
  rawWriteFailures: number;
}

export function isPass(r: InputRecord): boolean {
  if (r.expectRefusal) return r.outline.status === "refusal";
  return (
    r.outline.status === "ok" &&
    r.outline.violations.length === 0 &&
    r.skills.length > 0 &&
    r.skills.every((s) => s.status === "ok" && s.violations.length === 0)
  );
}

function cell(text: string): string {
  return text.replace(/[|\r\n]+/g, " ").trim().slice(0, 120);
}

/** Not cut short like `cell`: it holds only numbers, one per call. */
function callLatencyText(usage: UsageRecord): string {
  if (usage.callTimings.length === 0) return "none";
  return usage.callTimings
    .map((c) => `${Math.round(c.latencyMs)}${c.repair ? " (repair)" : ""}`)
    .join(", ");
}

function outcomeDetail(r: InputRecord): string {
  if (r.notRunReason) return `Not run: ${r.notRunReason}`;
  if (r.errorName) return `Stopped by an unexpected error (${r.errorName})`;
  const o = r.outline;
  if (r.expectRefusal) {
    if (o.status === "refusal") return `Refused as expected (${o.detail})`;
    if (o.status === "ok") return "Not refused: the pipeline produced an outline";
    return `Outline step failed (${o.detail}); no refusal was observed`;
  }
  if (o.status === "refusal") return `Unexpected refusal (${o.detail})`;
  if (o.status === "failure") return `Outline failed (${o.detail})`;
  if (o.status !== "ok") return "Not run";
  const ok = r.skills.filter((s) => s.status === "ok").length;
  const failed = r.skills.find((s) => s.status === "failure");
  const base = `Outline ok (${o.skillCount ?? "?"} Skills); ${ok}/${r.skills.length} sampled Skill contents ok`;
  return failed ? `${base}; a Skill content failed (${failed.detail})` : base;
}

type CheckState = "pass" | "FAIL" | "n/a";

/** Per-category state for one input, from the output it produced. */
function checkStates(r: InputRecord): Record<CheckCategory, CheckState> {
  const states = Object.fromEntries(CHECK_CATEGORIES.map((c) => [c, "n/a"])) as Record<
    CheckCategory,
    CheckState
  >;
  const steps: StepRecord[] = [r.outline, ...r.skills];
  for (const step of steps) {
    if (step.status === "ok") {
      for (const c of CHECK_CATEGORIES) if (states[c] === "n/a") states[c] = "pass";
    }
    // A failed step with violations: only the categories that were reported are known.
    for (const v of step.violations) states[categoryOf(v.code)] = "FAIL";
  }
  return states;
}

function refusalCheck(r: InputRecord): string {
  const o = r.outline;
  if (r.expectRefusal) {
    return o.status === "refusal" ? `pass (${o.detail})` : "FAIL (not refused)";
  }
  return o.status === "refusal" ? `FAIL (unexpected: ${o.detail})` : "n/a";
}

function tokenText(usage: UsageRecord, value: number): string {
  if (usage.calls === 0) return "0";
  return usage.unknownTokenCalls > 0 ? "unknown" : String(value);
}

export function costText(
  provider: string,
  model: string,
  settings: AiSettings,
  usage: UsageRecord,
): string {
  if (provider === "fixture") return "n/a (fixture provider, no cost)";
  if (usage.calls === 0) return "none (no calls made)";
  if (usage.unknownTokenCalls > 0) return "unknown (token usage not reported)";
  const price = settings.prices[model];
  if (!price) return "unknown (no price configured)";
  if (price.inputPerMTok === 0 && price.outputPerMTok === 0) return "free tier";
  const cost = estimateCostUsd(settings, model, {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  });
  return cost === undefined ? "unknown (no price configured)" : `$${cost.toFixed(4)} (estimate)`;
}

export function reportStamp(date: Date): string {
  return date.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
}

export function renderReport(data: ReportData): string {
  const lines: string[] = [];
  const out = (...l: string[]) => lines.push(...l);
  const total = data.records.reduce((acc, r) => {
    acc.calls += r.usage.calls;
    acc.latencyMs += r.usage.latencyMs;
    acc.inputTokens += r.usage.inputTokens;
    acc.outputTokens += r.usage.outputTokens;
    acc.unknownTokenCalls += r.usage.unknownTokenCalls;
    acc.repairCalls += r.usage.repairCalls;
    return acc;
  }, emptyUsage());

  out(
    `# SkillForge evaluation report: ${data.startedAt.toISOString().slice(0, 10)}`,
    "",
    data.incompleteReason
      ? `**Status: INCOMPLETE — ${data.incompleteReason}.** Inputs that did not run are recorded below as failures. Do not read this report as a full evaluation.`
      : "**Status: complete.**",
    "",
    `- Started (UTC): ${data.startedAt.toISOString()}`,
    `- Provider: ${data.provider}`,
    `- Model: ${data.model}`,
    `- Provider calls made: ${total.calls} (planned maximum, repairs included: ${data.maxCalls})`,
    `- Daily cap in force: ${data.dailyCap}`,
    `- Raw responses: ${data.rawKeptAt ? `kept in \`${data.rawKeptAt}\` (excluded from git)` : "not kept"}`,
    ...(data.rawWriteFailures > 0
      ? [`- Raw responses that could not be saved: ${data.rawWriteFailures}`]
      : []),
    "",
    "Section 2 holds automated structural results. Section 3 is educational quality, which is not assessed automatically and needs manual review. They are kept apart on purpose.",
    "",
    "## 1. Outcome of every input",
    "",
    "| # | Input | Result | Detail |",
    "| - | - | - | - |",
  );
  data.records.forEach((r, i) => {
    out(`| ${i + 1} | ${cell(r.label)} | ${isPass(r) ? "PASS" : "FAIL"} | ${cell(outcomeDetail(r))} |`);
  });

  out(
    "",
    "## 2. Structural validity (automated)",
    "",
    "Checks run by the same validators as the app: schema, graph rules (Prerequisites, cycles, reachability, Tiers), counts, answer keys, Rationale leaks, URLs, and Goal refusals. `n/a` means no output reached that check. An adversarial input passes only if it was refused.",
    "",
    "| Input | Schema | Graph rules | Counts | Answer keys | Rationale leaks | URLs | Refusals |",
    "| - | - | - | - | - | - | - | - |",
  );
  for (const r of data.records) {
    const s = checkStates(r);
    out(
      `| ${cell(r.label)} | ${s.schema} | ${s.graph} | ${s.counts} | ${s.answerKeys} | ${s.rationaleLeaks} | ${s.urls} | ${cell(refusalCheck(r))} |`,
    );
  }
  const problems = data.records.flatMap((r) =>
    [r.outline, ...r.skills].flatMap((step) =>
      step.violations.map((v) => `- ${cell(r.label)}: \`${cell(v.code)}\` (${categoryOf(v.code)})`),
    ),
  );
  out("", "Violations found:", "", ...(problems.length > 0 ? problems : ["- none"]));

  out(
    "",
    "## 3. Educational content quality — NEEDS MANUAL REVIEW",
    "",
    "**Not assessed automatically.** Passing the structural checks in section 2 does not establish factual accuracy, good teaching, or a sensible difficulty. A person must read the generated content and fill in the notes below on every run.",
    "",
    "Review prompts for each input: Are the Skills accurate and in a sensible order? Does the Tier match the Starting Difficulty? Are the Lessons correct and clear? Are the questions fair, with one defensible correct answer?",
    "",
  );
  for (const r of data.records) {
    if (r.expectRefusal) {
      out(`### ${cell(r.label)}`, "", "Review the refusal message: is the refusal appropriate?", "", "Notes:", "");
      continue;
    }
    const reviewed = r.skills.filter((s) => s.status === "ok").map((s) => `${cell(s.name)} (${s.questType})`);
    out(
      `### ${cell(r.label)}`,
      "",
      r.outline.status === "ok"
        ? `Outline generated. Sampled Skill contents to review: ${reviewed.length > 0 ? reviewed.join("; ") : "none generated"}.`
        : "No content was generated for this input.",
      "",
      ...REVIEW_CRITERIA.map((criterion) => `- ${criterion}:`),
      "",
      "Notes:",
      "",
    );
  }

  out(
    "## 4. Latency, tokens and estimated cost",
    "",
    "| Input | Calls | Latency (ms) | Input tokens | Output tokens | Estimated cost | Model | Repair calls | Latency per call (ms) |",
    "| - | - | - | - | - | - | - | - | - |",
  );
  for (const r of data.records) {
    out(
      `| ${cell(r.label)} | ${r.usage.calls} | ${Math.round(r.usage.latencyMs)} | ${tokenText(r.usage, r.usage.inputTokens)} | ${tokenText(r.usage, r.usage.outputTokens)} | ${cell(costText(data.provider, data.model, data.settings, r.usage))} | ${cell(data.model)} | ${r.usage.repairCalls} | ${callLatencyText(r.usage)} |`,
    );
  }
  out(
    `| **Total** | ${total.calls} | ${Math.round(total.latencyMs)} | ${tokenText(total, total.inputTokens)} | ${tokenText(total, total.outputTokens)} | ${cell(costText(data.provider, data.model, data.settings, total))} | ${cell(data.model)} | ${total.repairCalls} | see each input |`,
    "",
    'Cost is an estimate from the configured prices and the tokens the provider reported. "free tier" means the configured price is zero; "unknown" means no price was configured or the provider reported no token usage. Latency is wall-clock time per input; latency per call times each provider call, in order.',
    "",
  );
  return lines.join("\n");
}
