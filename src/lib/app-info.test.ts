import { describe, expect, it } from "vitest";
import { APP_NAME } from "@/lib/app-info";

describe("app info", () => {
  it("names the app", () => {
    expect(APP_NAME).toBe("SkillForge");
  });
});
