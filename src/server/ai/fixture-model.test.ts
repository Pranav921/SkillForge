import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { skillTreeOutlineSchema } from "@/domain/content/schemas";
import { validateSkillContent, validateSkillTree } from "@/domain/content/validation";
import {
  createFixtureModel,
  FIXTURE_SCENARIOS,
  pickScenario,
} from "./fixture-model";

const run = (model: ReturnType<typeof createFixtureModel>, goal: string, signal?: AbortSignal) =>
  generateText({ model, prompt: `Goal: ${goal}`, maxRetries: 0, abortSignal: signal });

describe("fixture model", () => {
  it("selects the scenario from the Goal text, defaulting to a valid tree", () => {
    expect(pickScenario("Learn chess")).toBe("valid-tree");
    expect(pickScenario("Learn chess fixture:cycle please")).toBe("cycle");
    expect(() => pickScenario("fixture:nope")).toThrow(/Unknown fixture scenario/);
  });

  it("returns a valid tree that passes domain validation", async () => {
    const model = createFixtureModel();
    const { text } = await run(model, "Learn chess");
    const outline = skillTreeOutlineSchema.parse(JSON.parse(text));
    expect(validateSkillTree(outline).ok).toBe(true);
  });

  it("is deterministic and counts its calls", async () => {
    const a = createFixtureModel();
    const b = createFixtureModel();
    expect(a.callCount).toBe(0);
    const first = await run(a, "Learn chess fixture:cycle");
    const second = await run(a, "Learn chess fixture:cycle");
    const other = await run(b, "Learn chess fixture:cycle");
    expect(second.text).toBe(first.text);
    expect(other.text).toBe(first.text);
    expect(a.callCount).toBe(2);
    expect(b.callCount).toBe(1);
    expect(a.scenarios).toEqual(["cycle", "cycle"]);
    a.resetCalls();
    expect(a.callCount).toBe(0);
  });

  it("produces each validation failure", async () => {
    const outline = async (name: string) => {
      const { text } = await run(createFixtureModel(), `fixture:${name}`);
      return validateSkillTree(skillTreeOutlineSchema.parse(JSON.parse(text)));
    };
    const cycle = await outline("cycle");
    expect(cycle.ok).toBe(false);
    const unknown = await outline("unknown-prerequisite");
    expect(unknown.ok).toBe(false);

    const content = async (name: string) => {
      const { text } = await run(createFixtureModel(), `fixture:${name}`);
      return validateSkillContent(JSON.parse(text));
    };
    for (const name of ["wrong-option-count", "rationale-leak", "lesson-url"]) {
      expect((await content(name)).ok, name).toBe(false);
    }
  });

  it("produces truncated JSON", async () => {
    const { text, finishReason } = await run(createFixtureModel(), "fixture:truncated-json");
    expect(finishReason).toBe("length");
    expect(() => JSON.parse(text)).toThrow();
  });

  it("produces each Goal refusal", async () => {
    for (const [name, reason] of [
      ["refusal-too-vague", "too_vague"],
      ["refusal-not-learnable", "not_learnable"],
      ["refusal-unsafe", "unsafe"],
    ]) {
      const { text } = await run(createFixtureModel(), `fixture:${name}`);
      expect(JSON.parse(text).reason).toBe(reason);
    }
  });

  it("produces timeout, provider refusal and rate limit", async () => {
    await expect(run(createFixtureModel(), "fixture:timeout")).rejects.toMatchObject({
      name: "TimeoutError",
    });
    const refusal = await run(createFixtureModel(), "fixture:provider-refusal");
    expect(refusal.finishReason).toBe("content-filter");
    await expect(run(createFixtureModel(), "fixture:rate-limit")).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  it("is invalid first and valid after one repair call", async () => {
    const model = createFixtureModel();
    const first = await run(model, "fixture:valid-after-repair");
    const second = await run(model, "fixture:valid-after-repair");
    const parse = (t: string) => validateSkillTree(skillTreeOutlineSchema.parse(JSON.parse(t)));
    expect(parse(first.text).ok).toBe(false);
    expect(parse(second.text).ok).toBe(true);
    expect(model.callCount).toBe(2);
  });

  it("stays slow until cancelled", async () => {
    const model = createFixtureModel();
    const controller = new AbortController();
    const pending = run(model, "fixture:slow", controller.signal);
    const settled = expect(pending).rejects.toBeDefined();
    controller.abort();
    await settled;
    expect(model.callCount).toBe(1);
  });

  it("covers every named scenario", () => {
    expect(FIXTURE_SCENARIOS).toHaveLength(16);
  });
});
