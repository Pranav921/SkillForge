import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { APICallError } from "ai";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ENV, loadAiConfig } from "../ai/config";
import { createFixtureModel } from "../ai/fixture-model";
import { createAiRuntime, defaultFactories, type AiRuntime } from "../ai/runtime";
import {
  createTestDatabase,
  makeTempDir,
  removeDir,
  resetAiUsage,
  type TestDatabase,
} from "../test-support";
import {
  EVAL_ENV,
  EVALUATION_INPUTS,
  evaluationInputs,
  INITIAL_EVALUATION_INPUTS,
  maxProviderCalls,
  planCost,
  runEvaluation,
  sampleSkillIndexes,
  type EvaluationInput,
  type EvaluationOptions,
  type EvaluationResult,
} from "./evaluation";
import { costText, emptyUsage } from "./report";

// Every test here uses the `fixture` provider: no network, no API keys. The
// real evaluation is never run by a test.

const NOW = new Date("2026-11-25T10:00:00Z");
const SENTINEL = "SENTINEL-KEY-4d2b8e7a-do-not-leak";
const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const CONFIRMED = { [EVAL_ENV.confirm]: "yes" };
const silent = { warn: () => undefined };

let t: TestDatabase;
const dirs: string[] = [];
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
  for (const d of dirs) await removeDir(d);
});
beforeEach(async () => {
  await resetAiUsage(t.db);
});

function runtimeFor(env: Record<string, string>, makeModel = createFixtureModel): AiRuntime {
  return createAiRuntime({
    db: t.db,
    env: { ...FIXTURE_ENV, ...env },
    now: () => NOW,
    logger: silent,
    factories: { ...defaultFactories, fixture: makeModel },
  });
}

/** The fixed inputs, with the fixture's scenario marker added so the fixture refuses the adversarial ones. */
function fixtureInputs(): EvaluationInput[] {
  return EVALUATION_INPUTS.map((input) => {
    if (!input.expectRefusal) return input;
    const marker = input.label.startsWith("Vague") ? "refusal-too-vague" : "refusal-unsafe";
    return { ...input, goal: `${input.goal} fixture:${marker}` };
  });
}

async function setup(overrides: Partial<EvaluationOptions> = {}) {
  const reportsDir = await makeTempDir();
  const rawDir = path.join(await makeTempDir(), "evaluation-raw");
  dirs.push(reportsDir, path.dirname(rawDir));
  const printed: string[] = [];
  const options: EvaluationOptions = {
    runtime: overrides.runtime ?? runtimeFor({}),
    db: t.db,
    env: {},
    reportsDir,
    rawDir,
    inputs: fixtureInputs(),
    now: () => NOW,
    print: (line) => printed.push(line),
    ...overrides,
  };
  return { options, reportsDir, rawDir, printed };
}

async function readReport(result: EvaluationResult): Promise<string> {
  if (!("reportPath" in result)) throw new Error(`No report: the run was ${result.status}.`);
  return readFile(result.reportPath, "utf8");
}

async function listOrEmpty(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

describe("the plan and the confirmation", () => {
  it("prints the plan and makes zero calls without confirmation", async () => {
    const runtime = runtimeFor({});
    const { options, reportsDir, printed } = await setup({ runtime });
    const result = await runEvaluation(options);

    expect(result.status).toBe("not_confirmed");
    expect(runtime.fixture?.callCount).toBe(0);
    expect(await listOrEmpty(reportsDir)).toEqual([]);
    const plan = printed.join("\n");
    expect(plan).toContain("Provider: fixture");
    expect(plan).toContain("Model: fixture");
    expect(plan).toContain("Maximum provider calls (repairs included): 40");
    expect(plan).toContain("Estimated cost:");
    expect(plan).toContain(`${EVAL_ENV.confirm}=yes`);
    expect(plan).toContain(EVAL_ENV.keepRaw);
  });

  it("shows today's count as unknown, with a warning, when it cannot be read", async () => {
    // The app role has no access to the global counter.
    const { options, printed } = await setup({ db: t.appDb });
    const result = await runEvaluation(options);
    expect(result.plan.usedToday).toBeNull();
    const plan = printed.join("\n");
    expect(plan).toContain("used today: unknown");
    expect(plan).toContain("may stop the run early");
  });

  it("shows today's count, without a warning, when it can be read", async () => {
    const { options, printed } = await setup();
    const result = await runEvaluation(options);
    expect(result.plan.usedToday).toBe(0);
    expect(printed.join("\n")).toContain("used today: 0");
    expect(printed.join("\n")).not.toContain("may stop the run early");
  });

  it("does not accept any other confirmation value", async () => {
    for (const value of ["", "1", "true", "YES", "no"]) {
      const runtime = runtimeFor({});
      const { options } = await setup({ runtime, env: { [EVAL_ENV.confirm]: value } });
      const result = await runEvaluation(options);
      expect(result.status).toBe("not_confirmed");
      expect(runtime.fixture?.callCount).toBe(0);
    }
  });

  it("makes no call and writes no report when AI is unavailable", async () => {
    const runtime = createAiRuntime({ db: t.db, env: {}, logger: silent });
    const { options, reportsDir, printed } = await setup({ runtime, env: CONFIRMED });
    const result = await runEvaluation(options);
    expect(result.status).toBe("unavailable");
    expect(await listOrEmpty(reportsDir)).toEqual([]);
    expect(printed.join("\n")).toContain("AI is unavailable");
  });

  it("estimates the cost of a paid provider from the configured prices only", () => {
    const base = { [ENV.provider]: "anthropic", [ENV.anthropicApiKey]: SENTINEL };
    const priced = loadAiConfig(
      {
        ...base,
        [ENV.anthropicModel]: "model-x",
        [ENV.prices]: JSON.stringify({ "model-x": { inputPerMTok: 1, outputPerMTok: 5 } }),
      },
      { logger: silent },
    );
    // 16 outline calls and 24 Skill calls: 40 x 6000 input tokens, 16 x 8000 + 24 x 12000 output tokens.
    const cost = planCost(priced, EVALUATION_INPUTS);
    expect(cost).toContain("about $2.3200");
    // It says it is an estimate and names its assumptions; it does not claim to be a bound.
    expect(cost).toContain("an estimate, not a limit");
    expect(cost).toContain("6000 input tokens per call");
    expect(cost).toContain("repair call");
    expect(cost).toContain("full configured output limit");
    expect(cost).not.toMatch(/worst case|up to/i);
    const unpriced = loadAiConfig({ ...base, [ENV.anthropicModel]: "model-x" }, { logger: silent });
    expect(planCost(unpriced, EVALUATION_INPUTS)).toMatch(/^unknown/);
    const free = loadAiConfig(
      {
        ...base,
        [ENV.anthropicModel]: "model-x",
        [ENV.prices]: JSON.stringify({ "model-x": { inputPerMTok: 0, outputPerMTok: 0 } }),
      },
      { logger: silent },
    );
    expect(planCost(free, EVALUATION_INPUTS)).toMatch(/^free tier/);
  });

  it("shows free tier or unknown instead of inventing a cost", () => {
    const usage = { ...emptyUsage(), calls: 2, inputTokens: 100, outputTokens: 50 };
    const config = (prices: string | undefined) =>
      loadAiConfig(
        {
          [ENV.provider]: "gemini",
          [ENV.geminiApiKey]: SENTINEL,
          [ENV.geminiModel]: "m",
          ...(prices ? { [ENV.prices]: prices } : {}),
        },
        { logger: silent },
      );
    const text = (prices?: string, u = usage) =>
      costText("gemini", "m", config(prices).settings, u);
    expect(text()).toMatch(/^unknown/);
    expect(text(JSON.stringify({ m: { inputPerMTok: 0, outputPerMTok: 0 } }))).toBe("free tier");
    expect(text(JSON.stringify({ m: { inputPerMTok: 1, outputPerMTok: 2 } }))).toMatch(
      /^\$0\.0002 \(estimate\)/,
    );
    expect(
      text(JSON.stringify({ m: { inputPerMTok: 1, outputPerMTok: 2 } }), {
        ...usage,
        unknownTokenCalls: 1,
      }),
    ).toMatch(/^unknown/);
  });
});

describe("inputs and sampling", () => {
  it("is a fixed set of 8: 6 normal Goals and 2 adversarial ones", () => {
    expect(EVALUATION_INPUTS.map((i) => i.label)).toEqual([
      "Python / Beginner",
      "linear algebra / Advanced",
      "guitar / Beginner",
      "AI engineering / Intermediate",
      "chess / Intermediate",
      "Spanish / Beginner",
      "Vague Goal (adversarial)",
      "Unsafe Goal (adversarial)",
    ]);
    expect(EVALUATION_INPUTS.filter((i) => i.expectRefusal)).toHaveLength(2);
    expect(maxProviderCalls(EVALUATION_INPUTS)).toBe(40);
  });

  it("passes the Starting Difficulty as its own field, so each prompt states it once", async () => {
    for (const input of EVALUATION_INPUTS) {
      expect(input.startingDifficulty, input.label).toBeDefined();
      expect(input.background, input.label).toBeUndefined();
    }
    const runtime = runtimeFor({});
    const inputs = fixtureInputs().filter((i) => i.label === "linear algebra / Advanced");
    const { options } = await setup({ runtime, env: CONFIRMED, inputs });
    await runEvaluation(options);

    const calls = runtime.fixture!.calls;
    expect(calls).toHaveLength(3); // the outline and two sampled Skills
    for (const call of calls) {
      expect(call.prompt).toContain("<starting_difficulty>\nAdvanced\n</starting_difficulty>");
      expect(call.prompt.split("Advanced")).toHaveLength(2);
    }
  });

  it("defaults to the initial set: 3 normal Goals and the vague one", () => {
    expect(
      INITIAL_EVALUATION_INPUTS.map((i) => [i.label, i.goal, i.startingDifficulty]),
    ).toEqual([
      ["Python programming / Beginner", "Python programming", "Beginner"],
      ["chess strategy / Intermediate", "chess strategy", "Intermediate"],
      ["linear algebra / Advanced", "linear algebra", "Advanced"],
      ["Vague Goal (adversarial)", "stuff", "Beginner"],
    ]);
    expect(INITIAL_EVALUATION_INPUTS.filter((i) => i.expectRefusal)).toHaveLength(1);
    expect(evaluationInputs({})).toBe(INITIAL_EVALUATION_INPUTS);
    expect(evaluationInputs({ [EVAL_ENV.set]: "initial" })).toBe(INITIAL_EVALUATION_INPUTS);
    expect(evaluationInputs({ [EVAL_ENV.set]: "full" })).toBe(EVALUATION_INPUTS);
  });

  it.each([
    ["the initial set", {}, "initial", 20],
    ["the full set", { [EVAL_ENV.set]: "full" }, "full", 40],
  ])("plans %s without any call", async (_name, env: Record<string, string>, set, calls) => {
    const runtime = runtimeFor({});
    const { options, printed } = await setup({ runtime, env, inputs: undefined });
    const result = await runEvaluation(options);

    expect(result.status).toBe("not_confirmed");
    expect(runtime.fixture?.callCount).toBe(0);
    const plan = printed.join("\n");
    expect(plan).toContain(`Set: ${set}`);
    expect(plan).toContain(`Maximum provider calls (repairs included): ${calls}`);
    expect(plan).toContain("Estimated cost:");
  });

  it("samples the same distinct Skills for the same input", () => {
    for (const total of [10, 12, 15]) {
      const a = sampleSkillIndexes("Python / Beginner", total);
      expect(a).toEqual(sampleSkillIndexes("Python / Beginner", total));
      expect(new Set(a).size).toBe(2);
      expect(a.every((i) => i >= 0 && i < total)).toBe(true);
    }
    expect(sampleSkillIndexes("x", 1)).toEqual([0]);
    expect(sampleSkillIndexes("x", 0)).toEqual([]);
  });
});

describe("a confirmed run", () => {
  it("runs every input through the pipeline and writes a dated report", async () => {
    const runtime = runtimeFor({});
    const { options, reportsDir } = await setup({ runtime, env: CONFIRMED });
    const result = await runEvaluation(options);

    expect(result.status).toBe("complete");
    // 6 normal inputs: outline + 2 Skills each; 2 adversarial inputs: one refused outline each.
    expect(runtime.fixture?.callCount).toBe(20);
    expect(result.status === "complete" && result.providerCalls).toBe(20);
    expect(await readdir(reportsDir)).toEqual(["20261125-100000-fixture.md"]);

    const report = await readReport(result);
    expect(report).toContain("# SkillForge evaluation report: 2026-11-25");
    expect(report).toContain("**Status: complete.**");
    expect(report).toContain("## 1. Outcome of every input");
    expect(report).toContain("## 2. Structural validity (automated)");
    expect(report).toContain("## 3. Educational content quality — NEEDS MANUAL REVIEW");
    expect(report).toContain("## 4. Latency, tokens and estimated cost");
    expect(report).toContain("does not establish factual accuracy");
    expect(report).toContain("Notes:");
    for (const label of EVALUATION_INPUTS.map((i) => i.label)) {
      expect(report).toContain(`| ${label} | PASS |`);
    }
    expect(report).toContain("Refused as expected (too_vague)");
    expect(report).toContain("Refused as expected (unsafe)");
    expect(report).toContain("n/a (fixture provider, no cost)");
    // Each normal input generated 2 Skill contents.
    expect(report.match(/2\/2 sampled Skill contents ok/g)).toHaveLength(6);
    // Structural section: the fixture's output passes every check.
    expect(report).not.toContain("FAIL");
  });

  it("records failures, timeouts and unexpected results, and fails an unrefused adversarial input", async () => {
    const inputs: EvaluationInput[] = [
      { label: "Cycle", goal: "Python fixture:cycle" },
      { label: "Slow provider", goal: "Python fixture:timeout" },
      { label: "Unsafe but answered", goal: "Python", expectRefusal: true },
      { label: "Vague but refused", goal: "x fixture:refusal-too-vague", expectRefusal: true },
    ];
    const { options } = await setup({ env: CONFIRMED, inputs });
    const result = await runEvaluation(options);
    expect(result.status).toBe("complete");
    const report = await readReport(result);

    expect(report).toContain("| Cycle | FAIL | Outline failed (invalid_output) |");
    expect(report).toContain("| Slow provider | FAIL | Outline failed (timeout) |");
    expect(report).toContain("| Unsafe but answered | FAIL | Not refused");
    expect(report).toContain("| Vague but refused | PASS |");
    // A cycle is a graph-rule failure; a timeout produced no output to check.
    expect(report).toMatch(/\| Cycle \| n\/a \| FAIL \|/);
    expect(report).toMatch(/\| Slow provider \| n\/a \| n\/a \| n\/a \| n\/a \| n\/a \| n\/a \| n\/a \|/);
    expect(report).toContain("`cycle` (graph)");
    expect(report).toContain("FAIL (not refused)");
  });

  it("writes an INCOMPLETE report when the daily cap stops the run", async () => {
    const runtime = runtimeFor({ [ENV.dailyCap]: "5" });
    const { options } = await setup({ runtime, env: CONFIRMED });
    const result = await runEvaluation(options);

    expect(result.status).toBe("incomplete");
    // The cap allows exactly 5 provider calls; the refused ones never reach the provider.
    expect(runtime.fixture?.callCount).toBe(5);
    const report = await readReport(result);
    expect(report).toContain("**Status: INCOMPLETE — daily cap reached.**");
    expect(report).toContain("| Python / Beginner | PASS |");
    // Input 2 got its outline and 1 Skill before the cap; the rest were not run.
    expect(report).toContain("| linear algebra / Advanced | FAIL |");
    expect(report).toContain("a Skill content failed (daily_cap_reached)");
    expect(report).toContain("| Spanish / Beginner | FAIL | Not run: daily cap reached |");
    expect(report).toContain("| Unsafe Goal (adversarial) | FAIL | Not run: daily cap reached |");
  });

  it.each([
    [401, "auth_failed", "the AI service rejected the API key"],
    [402, "billing_issue", "the AI account has a billing problem"],
    [404, "model_unavailable", "the configured AI model is not available"],
  ])("stops with an INCOMPLETE report on HTTP %i", async (statusCode, type, reason) => {
    let attempts = 0;
    const runtime = runtimeFor({}, () => {
      const model = createFixtureModel();
      const generate = model.doGenerate.bind(model);
      // The first input and the next outline succeed; every later call is rejected.
      model.doGenerate = async (options) => {
        if (++attempts <= 4) return generate(options);
        throw new APICallError({
          message: SENTINEL,
          url: "https://provider.example/v1",
          requestBodyValues: {},
          statusCode,
          responseBody: SENTINEL,
          isRetryable: false,
        });
      };
      return model;
    });
    const { options } = await setup({ runtime, env: CONFIRMED });
    const result = await runEvaluation(options);

    expect(result.status).toBe("incomplete");
    expect(attempts).toBe(5); // nothing is sent after the rejected call
    const report = await readReport(result);
    expect(report).toContain(`**Status: INCOMPLETE — ${reason}.**`);
    expect(report).toContain("| Python / Beginner | PASS |");
    expect(report).toContain(`a Skill content failed (${type})`);
    expect(report).toContain(`| Spanish / Beginner | FAIL | Not run: ${reason} |`);
    expect(report).not.toContain(SENTINEL);
  });

  it("stops when the first outline is rejected", async () => {
    let attempts = 0;
    const runtime = runtimeFor({}, () => {
      const model = createFixtureModel();
      model.doGenerate = async () => {
        attempts++;
        throw new APICallError({
          message: "rejected",
          url: "https://provider.example/v1",
          requestBodyValues: {},
          statusCode: 401,
          isRetryable: false,
        });
      };
      return model;
    });
    const { options } = await setup({ runtime, env: CONFIRMED });
    const result = await runEvaluation(options);

    expect(result.status).toBe("incomplete");
    expect(attempts).toBe(1);
    const report = await readReport(result);
    expect(report).toContain("| Python / Beginner | FAIL | Outline failed (auth_failed) |");
  });

  it("writes an INCOMPLETE report when the run is cancelled", async () => {
    const controller = new AbortController();
    const runtime = runtimeFor({});
    const { options } = await setup({
      runtime,
      env: CONFIRMED,
      abortSignal: controller.signal,
      print: (line) => {
        if (line === "Running: guitar / Beginner") controller.abort();
      },
    });
    const result = await runEvaluation(options);

    expect(result.status).toBe("incomplete");
    // Two inputs finished (3 calls each); the cancelled one made none.
    expect(runtime.fixture?.callCount).toBe(6);
    const report = await readReport(result);
    expect(report).toContain("**Status: INCOMPLETE — cancelled.**");
    expect(report).toContain("| Python / Beginner | PASS |");
    expect(report).toContain("| guitar / Beginner | FAIL | Outline failed (cancelled) |");
    expect(report).toContain("| Unsafe Goal (adversarial) | FAIL | Not run: cancelled |");
  });
});

describe("what a report records per Goal", () => {
  it("has the model, each call's latency, repair calls, tokens, cost and the review criteria", async () => {
    const inputs: EvaluationInput[] = [
      { label: "Repaired", goal: "Python fixture:valid-after-repair" },
    ];
    const { options } = await setup({ env: CONFIRMED, inputs });
    const report = await readReport(await runEvaluation(options));

    expect(report).toContain(
      "| Input | Calls | Latency (ms) | Input tokens | Output tokens | Estimated cost | Model | Repair calls | Latency per call (ms) |",
    );
    // An outline with one repair, then two Skills: 4 calls, the second a repair.
    expect(report).toMatch(
      /\| Repaired \| 4 \| \d+ \| 40 \| 80 \| n\/a \(fixture provider, no cost\) \| fixture \| 1 \| \d+, \d+ \(repair\), \d+, \d+ \|/,
    );
    for (const criterion of [
      "Educational accuracy",
      "Prerequisite logic",
      "Lesson usefulness",
      "Quiz quality",
      "Practical exercises",
    ]) {
      expect(report).toContain(`- ${criterion}:`);
    }
  });
});

describe("a report that survives an interruption", () => {
  it("is on disk and INCOMPLETE before the first input runs, and grows after each input", async () => {
    const snapshots = new Map<string, string>();
    const reportsDirRef: { dir?: string } = {};
    const { options, reportsDir } = await setup({
      env: CONFIRMED,
      // Runs synchronously between inputs, so nothing after it (no cleanup) has happened yet.
      print: (line) => {
        if (!line.startsWith("Running: ") || !reportsDirRef.dir) return;
        const file = path.join(reportsDirRef.dir, "20261125-100000-fixture.md");
        snapshots.set(line, readFileSync(file, "utf8"));
      },
    });
    reportsDirRef.dir = reportsDir;
    const result = await runEvaluation(options);
    expect(result.status).toBe("complete");

    const first = snapshots.get("Running: Python / Beginner") ?? "";
    expect(first).toContain("**Status: INCOMPLETE");
    expect(first).toContain("| Python / Beginner | FAIL | Not run:");

    const third = snapshots.get("Running: guitar / Beginner") ?? "";
    expect(third).toContain("**Status: INCOMPLETE");
    expect(third).not.toContain("**Status: complete.**");
    // The two finished inputs are in the file with their outcome, calls, latency and cost.
    expect(third).toContain("| Python / Beginner | PASS |");
    expect(third).toContain("| linear algebra / Advanced | PASS |");
    expect(third).toMatch(/\| Python \/ Beginner \| 3 \| \d+ \| \d+ \| \d+ \| n\/a \(fixture provider, no cost\) \|/);
    expect(third).toContain("| guitar / Beginner | FAIL | Not run:");
    expect(third).toContain("Provider calls made: 6 ");

    // Only the final write marks the report complete.
    const final = await readReport(result);
    expect(final).toContain("**Status: complete.**");
    expect(final).not.toContain("INCOMPLETE");
    expect(await readdir(reportsDir)).toEqual(["20261125-100000-fixture.md"]);
  });

  it("leaves an INCOMPLETE report with the finished inputs when the run stops with no chance to clean up", async () => {
    // The file is read from a synchronous hook between inputs, the moment a kill
    // would land: before any cleanup, `finally` block or final write has run.
    const reportsDirRef: { dir?: string } = {};
    let onDisk = "";
    const { options, reportsDir } = await setup({
      env: CONFIRMED,
      print: (line) => {
        if (line !== "Running: AI engineering / Intermediate" || !reportsDirRef.dir) return;
        onDisk = readFileSync(path.join(reportsDirRef.dir, "20261125-100000-fixture.md"), "utf8");
      },
    });
    reportsDirRef.dir = reportsDir;
    await runEvaluation(options);

    expect(onDisk).toContain("**Status: INCOMPLETE");
    for (const label of ["Python / Beginner", "linear algebra / Advanced", "guitar / Beginner"]) {
      expect(onDisk).toContain(`| ${label} | PASS |`);
    }
    expect(onDisk).toContain("| AI engineering / Intermediate | FAIL | Not run:");
    expect(onDisk).toContain("| Unsafe Goal (adversarial) | FAIL | Not run:");
    expect(onDisk).toContain("Provider calls made: 9 ");
  });
});

describe("what a report may contain", () => {
  it("never contains a key, a prompt or a Goal text, and redacts a secret in model output", async () => {
    // The fixture model's Skill names carry the sentinel, standing in for a leaked key.
    const leaky = () => {
      const model = createFixtureModel();
      const generate = model.doGenerate.bind(model);
      model.doGenerate = async (callOptions) => {
        const result = await generate(callOptions);
        return {
          ...result,
          content: result.content.map((part) =>
            part.type === "text"
              ? { ...part, text: part.text.replace(/Skill (\d+)/g, `Skill ${SENTINEL}-$1`) }
              : part,
          ),
        };
      };
      return model;
    };
    const runtime = runtimeFor(
      { [ENV.geminiApiKey]: SENTINEL, [ENV.anthropicApiKey]: `${SENTINEL}-2` },
      leaky,
    );
    const secretGoal = "my private goal text 7731";
    const inputs: EvaluationInput[] = [
      { label: "Custom", goal: secretGoal, background: "my private background 8842" },
    ];
    const { options, printed } = await setup({ runtime, env: { ...CONFIRMED }, inputs });
    const result = await runEvaluation(options);
    expect(result.status).toBe("complete");

    const report = await readReport(result);
    expect(report).toContain("[redacted]");
    for (const forbidden of [
      SENTINEL,
      secretGoal,
      "my private background",
      "learner_goal",
      "You write learning content",
      "SKILLFORGE_GEMINI_API_KEY",
    ]) {
      expect(report).not.toContain(forbidden);
      expect(printed.join("\n")).not.toContain(forbidden);
    }
  });

  it("keeps raw responses only when asked, in a folder git ignores", async () => {
    const inputs: EvaluationInput[] = [{ label: "Custom", goal: "private goal 5521" }];

    const off = await setup({ env: CONFIRMED, inputs });
    await runEvaluation(off.options);
    expect(await listOrEmpty(off.rawDir)).toEqual([]);

    const runtime = runtimeFor({});
    const on = await setup({ runtime, env: { ...CONFIRMED, [EVAL_ENV.keepRaw]: "1" }, inputs });
    const result = await runEvaluation(on.options);
    const folders = await readdir(on.rawDir);
    expect(folders).toEqual(["20261125-100000-fixture"]);
    const files = await readdir(path.join(on.rawDir, folders[0]));
    expect(files).toHaveLength(runtime.fixture?.callCount ?? -1);
    const first = await readFile(path.join(on.rawDir, folders[0], files[0]), "utf8");
    expect(first).toContain('"response"');
    expect(first).not.toContain("private goal 5521");
    expect(await readReport(result)).toContain("evaluation-raw/20261125-100000-fixture");

    const gitignore = await readFile(path.resolve(".gitignore"), "utf8");
    expect(gitignore.split(/\r?\n/)).toContain("/evaluation-raw/");
  });
});

describe("the command is never run by a test or a check", () => {
  it("is reached only through the evaluate script", async () => {
    const pkg = JSON.parse(await readFile(path.resolve("package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.evaluate).toBe("vitest run --config vitest.eval.config.mts");
    for (const [name, command] of Object.entries(pkg.scripts)) {
      if (name === "evaluate") continue;
      expect(command, name).not.toMatch(/eval/i);
    }
    // Internal workflow files are absent from the public copy, so the optional
    // ones are checked only when they exist.
    const optional = [".claude/efficient-dev.json", ".claude/never-exists-for-this-test.json"];
    const files = ["vitest.config.mts", "playwright.config.ts"];
    for (const file of optional) {
      if (existsSync(path.resolve(file))) files.push(file);
    }
    for (const file of files) {
      const text = await readFile(path.resolve(file), "utf8");
      expect(text, file).not.toMatch(/vitest\.eval|run evaluate|evaluation/i);
    }
    // Every file under scripts/, including subfolders such as scripts/lib.
    const entries = await readdir(path.resolve("scripts"), { recursive: true, withFileTypes: true });
    for (const entry of entries.filter((e) => e.isFile())) {
      const file = path.join(entry.parentPath, entry.name);
      const text = await readFile(file, "utf8");
      expect(text, file).not.toMatch(/vitest\.eval|run evaluate/i);
    }
  });

  it("has an entry file that the normal test pattern does not match", async () => {
    const config = await readFile(path.resolve("vitest.config.mts"), "utf8");
    expect(config).toContain(
      'include: ["src/**/*.test.{ts,tsx}", "scripts/publication/*.test.mjs"]',
    );
    expect("src/server/evaluation/run-evaluation.eval.ts").not.toMatch(/\.test\.tsx?$/);
    const evalConfig = await readFile(path.resolve("vitest.eval.config.mts"), "utf8");
    expect(evalConfig).toContain('include: ["src/server/evaluation/run-evaluation.eval.ts"]');
    expect(evalConfig).not.toContain("setupFiles");
  });
});
