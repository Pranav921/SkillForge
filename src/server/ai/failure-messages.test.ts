import { describe, expect, it } from "vitest";
import {
  CONTENT_FAILURE_MESSAGES,
  FAILURE_MESSAGES,
  FAILURE_TYPES,
  type FailureType,
} from "./pipeline";

/** The next step each message must name. A new failure type needs an entry. */
const NEXT_STEP: Record<FailureType, RegExp> = {
  invalid_output: /Nothing was saved, so try again or rephrase the Goal/,
  timeout: /try again/i,
  rate_limited: /Wait a minute, then try again; on a free tier, today's request quota may be used up/,
  provider_refusal: /Rephrase the Goal/,
  truncated: /Try again/,
  cancelled: /Try again/,
  daily_cap_reached: /daily limit for everyone\. It resets at midnight UTC\. Starter Trees still work/,
  learner_cap_reached: /your AI allowance for today\. It resets at midnight UTC\. Starter Trees still work/,
  ai_paused: /AI is paused for now\. Starter Trees still work/,
  busy: /Try again in a moment\. Starter Trees still work/,
  still_writing: /Try again shortly/,
  not_written: /couldn't be written this time\. Try again/,
  auth_failed: /Check the key in the AI settings, then restart SkillForge/,
  billing_issue: /Check the billing for your account with the AI provider/,
  model_unavailable: /Check the model name in the AI settings, then restart SkillForge/,
  ai_unavailable: /Try again in a few minutes/,
};

describe("the Learner's failure messages", () => {
  it.each(FAILURE_TYPES)("%s says what happened and gives a next step", (type) => {
    const message = FAILURE_MESSAGES[type];
    // A first sentence for what happened, then more for what to do.
    const sentences = message.split(/(?<=\.)\s+/);
    expect(sentences.length).toBeGreaterThanOrEqual(2);
    expect(sentences.slice(1).join(" ")).not.toBe("");
    expect(message).toMatch(NEXT_STEP[type]);
  });

  it.each([
    ["auth_failed", /rejected SkillForge's API key/],
    ["billing_issue", /billing problem, such as no credit left/],
    ["model_unavailable", /model isn't available to this account/],
  ] as const)("%s names the cause and does not suggest waiting", (type, cause) => {
    expect(FAILURE_MESSAGES[type]).toMatch(cause);
    expect(FAILURE_MESSAGES[type]).not.toMatch(/try again|wait/i);
  });
});

describe("the failure messages for a Skill's or Boss Quest's content", () => {
  it.each(FAILURE_TYPES)("%s never asks to change the Goal", (type) => {
    expect(CONTENT_FAILURE_MESSAGES[type]).not.toMatch(/goal|rephrase|narrow/i);
  });

  it.each(["invalid_output", "provider_refusal", "truncated"] as const)(
    "%s says to try again",
    (type) => {
      expect(CONTENT_FAILURE_MESSAGES[type]).toMatch(/try again\.$/i);
    },
  );
});
