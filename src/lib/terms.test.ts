import { expect, test } from "vitest";
import { TERMS } from "./terms";

test("every definition is short: at most 25 words", () => {
  for (const [term, definition] of Object.entries(TERMS)) {
    expect(definition.split(/\s+/).length, term).toBeLessThanOrEqual(25);
  }
});
