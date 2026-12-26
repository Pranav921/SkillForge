import { describe, expect, it } from "vitest";
import { goalRepeatsName } from "./goal-line";

describe("goalRepeatsName", () => {
  it("hides a Goal equal to the name", () => {
    expect(goalRepeatsName("Learn Python", "Learn Python")).toBe(true);
  });

  it("ignores a ' (2)'-style suffix on the name, the Goal or both", () => {
    expect(goalRepeatsName("Learn Python (2)", "Learn Python")).toBe(true);
    expect(goalRepeatsName("Learn Python", "Learn Python (3)")).toBe(true);
    expect(goalRepeatsName("Learn Python (2)", "Learn Python (12)")).toBe(true);
  });

  it("ignores case and outer spaces", () => {
    expect(goalRepeatsName("Learn Python", "  learn PYTHON ")).toBe(true);
  });

  it("shows a different Goal", () => {
    expect(goalRepeatsName("Learn Python", "Learn Chess")).toBe(false);
    expect(goalRepeatsName("Python (2)", "Python basics")).toBe(false);
  });
});
