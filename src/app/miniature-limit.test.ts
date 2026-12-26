import { describe, expect, it } from "vitest";
import { canDrawMiniature } from "./miniature-limit";

describe("canDrawMiniature", () => {
  it("draws small trees and skips a 510-Skill Adventure", () => {
    expect(canDrawMiniature(12)).toBe(true);
    expect(canDrawMiniature(510)).toBe(false);
  });
});
