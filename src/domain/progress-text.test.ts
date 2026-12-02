import { describe, expect, it } from "vitest";
import { progressText } from "./progress-text";

describe("progressText", () => {
  it("says the Boss Quest is still to do while it isn't conquered", () => {
    const text = progressText({
      completionPercentage: 9,
      completedSkills: 1,
      skillCount: 10,
      conquered: false,
    });
    expect(text).toBe("9% complete · 1 of 10 Skills · Boss Quest to go");
  });

  it("drops the Boss Quest once the Adventure is Conquered", () => {
    const text = progressText({
      completionPercentage: 100,
      completedSkills: 10,
      skillCount: 10,
      conquered: true,
    });
    expect(text).toBe("100% complete · 10 of 10 Skills");
  });
});
