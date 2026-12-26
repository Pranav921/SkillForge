import { describe, expect, it } from "vitest";
import { chooseContinuePanel } from "./continue-choice";

describe("chooseContinuePanel", () => {
  it("continues a resumable Adventure that loaded", () => {
    expect(chooseContinuePanel({ ok: true, value: "view" })).toEqual({
      kind: "continue",
      view: "view",
    });
  });

  it("shows no panel when the resumable Adventure is not found", () => {
    expect(
      chooseContinuePanel({ ok: false, error: { code: "not_found", message: "gone" } }),
    ).toEqual({ kind: "none" });
  });

  it("shows the all-Conquered panel when there is nothing to resume", () => {
    expect(chooseContinuePanel(null)).toEqual({ kind: "all-conquered" });
  });

  it("throws on any other error", () => {
    expect(() =>
      chooseContinuePanel({ ok: false, error: { code: "invalid_input", message: "boom" } }),
    ).toThrow("boom");
  });
});
