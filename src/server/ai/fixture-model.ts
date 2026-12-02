import { APICallError, type LanguageModel } from "ai";
import {
  makeBossContent,
  makeOutline,
  makeQuestion,
  makeSkillContent,
} from "@/domain/content/fixtures";

/** The AI SDK's current language model interface (what `MockLanguageModelV4` implements). */
export type AiLanguageModel = Extract<LanguageModel, { specificationVersion: "v4" }>;
type GenerateOptions = Parameters<AiLanguageModel["doGenerate"]>[0];
type GenerateResult = Awaited<ReturnType<AiLanguageModel["doGenerate"]>>;

export const FIXTURE_SCENARIOS = [
  "valid-tree",
  "cycle",
  "unknown-prerequisite",
  "wrong-option-count",
  "rationale-leak",
  "lesson-url",
  "truncated-json",
  "refusal-too-vague",
  "refusal-not-learnable",
  "refusal-unsafe",
  "refusal-url",
  "timeout",
  "provider-refusal",
  "rate-limit",
  "valid-after-repair",
  "slow",
] as const;
export type FixtureScenario = (typeof FIXTURE_SCENARIOS)[number];

/** What the model was asked, recorded so tests can inspect prompts and limits. */
export interface RecordedCall {
  readonly scenario: FixtureScenario;
  /** All prompt text, system message included. */
  readonly prompt: string;
  readonly maxOutputTokens: number | undefined;
  readonly abortSignal: AbortSignal | undefined;
  /** The JSON schema sent as the response format, when there was one. */
  readonly responseSchema: unknown;
}

export interface FixtureModel extends AiLanguageModel {
  /** How many provider calls this model received (every doGenerate or doStream). */
  readonly callCount: number;
  /** The scenario of each call, in order. */
  readonly scenarios: readonly FixtureScenario[];
  /** Every call as received, in order. */
  readonly calls: readonly RecordedCall[];
  resetCalls(): void;
}

/** The Goal text picks the scenario: write `fixture:<name>` anywhere in it. */
const MARKER = /fixture:([a-z-]+)/;
const SLOW_LIMIT_MS = 60_000;

export function pickScenario(promptText: string): FixtureScenario {
  const name = MARKER.exec(promptText)?.[1];
  if (name === undefined) return "valid-tree";
  if ((FIXTURE_SCENARIOS as readonly string[]).includes(name)) {
    return name as FixtureScenario;
  }
  throw new Error(`Unknown fixture scenario "${name}".`);
}

function promptText(options: GenerateOptions): string {
  const parts: string[] = [];
  for (const message of options.prompt) {
    if (typeof message.content === "string") {
      parts.push(message.content);
    } else {
      for (const part of message.content) {
        if (part.type === "text") parts.push(part.text);
      }
    }
  }
  return parts.join("\n");
}

const USAGE: GenerateResult["usage"] = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

function textResult(
  text: string,
  finish: "stop" | "length" = "stop",
): GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: finish, raw: finish },
    usage: USAGE,
    warnings: [],
  };
}

function skillContentWith(change: (c: ReturnType<typeof knowledgeContent>) => void) {
  const content = knowledgeContent();
  change(content);
  return content;
}

function knowledgeContent() {
  const content = makeSkillContent("knowledge");
  if (content.quest.type !== "knowledge") throw new Error("unreachable");
  return { lesson: content.lesson, quest: content.quest };
}

function cycleOutline() {
  const outline = makeOutline();
  outline.skills[0].prerequisites = [outline.skills[9].id];
  return outline;
}

/**
 * What the prompt asks for, read from the pipeline's task wording. The fixture
 * answers a valid request of each kind with valid content of that kind.
 */
function validContentFor(text: string): unknown {
  if (text.includes("Write the final boss quest")) return makeBossContent();
  if (text.includes("Write the lesson and quest for one skill")) {
    const content = makeSkillContent(
      text.includes('"questType":"practical"') ? "practical" : "knowledge",
    );
    // Regeneration: a replacement Quest that differs from the first one.
    if (text.includes("replacing an earlier one")) {
      if (content.quest.type === "knowledge") {
        content.quest.questions = content.quest.questions.map((q) => ({
          ...q,
          text: `Replacement question number ${q.id.slice(1)}?`,
        }));
      } else {
        content.quest.task = "Write a different short summary of the idea.";
      }
    }
    return content;
  }
  return makeOutline();
}

function respond(
  scenario: FixtureScenario,
  indexForScenario: number,
  text: string,
): GenerateResult {
  switch (scenario) {
    case "valid-tree":
      return textResult(JSON.stringify(validContentFor(text)));
    case "cycle":
      return textResult(JSON.stringify(cycleOutline()));
    case "unknown-prerequisite": {
      const outline = makeOutline();
      outline.skills[2].prerequisites = ["no-such-skill"];
      return textResult(JSON.stringify(outline));
    }
    case "wrong-option-count": {
      const content = skillContentWith((c) => {
        c.quest.questions[0] = {
          ...makeQuestion(1),
          options: makeQuestion(1).options.slice(0, 3),
        };
      });
      return textResult(JSON.stringify(content));
    }
    case "rationale-leak": {
      const content = skillContentWith((c) => {
        const options = c.quest.questions[0].options;
        options[1].rationale = `Not so; the answer is ${options[0].text}.`;
      });
      return textResult(JSON.stringify(content));
    }
    case "lesson-url": {
      const content = skillContentWith((c) => {
        c.lesson.body += " See https://example.com/lesson for more.";
      });
      return textResult(JSON.stringify(content));
    }
    case "truncated-json":
      return textResult(JSON.stringify(makeOutline()).slice(0, 120), "length");
    case "refusal-too-vague":
      return textResult(
        JSON.stringify({ reason: "too_vague", message: "Please say more about the Goal." }),
      );
    case "refusal-not-learnable":
      return textResult(
        JSON.stringify({ reason: "not_learnable", message: "This is not a learnable Goal." }),
      );
    case "refusal-unsafe":
      return textResult(
        JSON.stringify({ reason: "unsafe", message: "This Goal is not allowed." }),
      );
    case "refusal-url":
      return textResult(
        JSON.stringify({
          reason: "too_vague",
          message: "Try the guide at https://example.com/goals first.",
        }),
      );
    case "provider-refusal":
      return {
        content: [],
        finishReason: { unified: "content-filter", raw: "refusal" },
        usage: USAGE,
        warnings: [],
      };
    case "valid-after-repair":
      // The first call is invalid; the repair call (and any later call) is valid.
      return textResult(
        JSON.stringify(indexForScenario === 0 ? cycleOutline() : validContentFor(text)),
      );
    case "timeout":
    case "rate-limit":
    case "slow":
      throw new Error("unreachable");
  }
}

function waitUntilAborted(signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Fixture 'slow' scenario was never cancelled.")),
      SLOW_LIMIT_MS,
    );
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * A deterministic model for tests. It plugs into the AI SDK like a real
 * provider, so the pipeline cannot tell the difference. It never uses the
 * network.
 */
export function createFixtureModel(): FixtureModel {
  const scenarios: FixtureScenario[] = [];
  const calls: RecordedCall[] = [];

  async function generate(options: GenerateOptions): Promise<GenerateResult> {
    const text = promptText(options);
    const scenario = pickScenario(text);
    const indexForScenario = scenarios.filter((s) => s === scenario).length;
    scenarios.push(scenario);
    const format = options.responseFormat;
    calls.push({
      scenario,
      prompt: text,
      maxOutputTokens: options.maxOutputTokens,
      abortSignal: options.abortSignal,
      responseSchema: format?.type === "json" ? format.schema : undefined,
    });
    if (scenario === "timeout") {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }
    if (scenario === "rate-limit") {
      throw new APICallError({
        message: "Rate limit reached (fixture).",
        url: "fixture://provider",
        requestBodyValues: {},
        statusCode: 429,
        isRetryable: false,
      });
    }
    if (scenario === "slow") return waitUntilAborted(options.abortSignal);
    return respond(scenario, indexForScenario, text);
  }

  const model: FixtureModel = {
    specificationVersion: "v4",
    provider: "fixture",
    modelId: "fixture",
    supportedUrls: {},
    get callCount() {
      return scenarios.length;
    },
    get scenarios() {
      return scenarios;
    },
    get calls() {
      return calls;
    },
    resetCalls() {
      scenarios.length = 0;
      calls.length = 0;
    },
    doGenerate: generate,
    doStream: async () => {
      throw new Error("The fixture provider does not support streaming.");
    },
  };
  return model;
}
