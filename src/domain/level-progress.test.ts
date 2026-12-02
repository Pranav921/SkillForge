import { describe, expect, it } from "vitest";
import { levelProgress } from "./level-progress";

describe("levelProgress", () => {
  it("starts Level 1 at zero XP", () => {
    expect(levelProgress(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForLevel: 200 });
  });

  it("measures XP from the start of the current Level", () => {
    expect(levelProgress(250)).toEqual({ level: 2, xpIntoLevel: 50, xpForLevel: 400 });
  });

  it("rolls over exactly at a Level boundary", () => {
    expect(levelProgress(200).level).toBe(2);
    expect(levelProgress(199).level).toBe(1);
  });
});
