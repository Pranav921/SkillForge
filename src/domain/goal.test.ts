import { describe, expect, it } from "vitest";
import { adventureNameForGoal } from "./goal";
import { MAX_NAME_LENGTH } from "./limits";

describe("adventureNameForGoal", () => {
  it("keeps a Goal that fits the editing limit", () => {
    expect(adventureNameForGoal("Learn chess")).toBe("Learn chess");
  });

  it("cuts a longer Goal to the limit, without half a surrogate pair", () => {
    const start = "a".repeat(MAX_NAME_LENGTH - 1);
    expect(adventureNameForGoal(`${start}bc`)).toBe(`${start}b`);
    expect(adventureNameForGoal(`${start}😀`)).toBe(start);
  });
});
