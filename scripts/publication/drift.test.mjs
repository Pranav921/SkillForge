import { describe, expect, it } from "vitest";
import { buildPlan, findDrift, parseSyncedFrom } from "./drift.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const tree = (entries) => new Map(Object.entries(entries).map(([name, oid]) => [name, { oid, mode: "100644" }]));

describe("parseSyncedFrom", () => {
  it("reads the trailer of a sync commit", () => {
    expect(parseSyncedFrom(`Sync from development 0123456\n\nSynced-From: ${SHA}\n`)).toBe(SHA);
    expect(parseSyncedFrom(`Sync from development 0123456\r\n\r\nSynced-From: ${SHA}\r\n`)).toBe(SHA);
  });

  it("ignores a Synced-From line that is not in the trailer block", () => {
    expect(parseSyncedFrom(`Subject\n\nSynced-From: ${SHA}\n\nA later paragraph.\n`)).toBeNull();
    expect(parseSyncedFrom(`Synced-From: ${SHA}\n`)).toBeNull();
    expect(parseSyncedFrom("Subject\n\nSynced-From: not-a-commit\n")).toBeNull();
    expect(parseSyncedFrom("Plain commit\n\nBody\n")).toBeNull();
  });
});

describe("findDrift", () => {
  const base = tree({ "a.ts": "1", "b.ts": "2", "c.ts": "3", "only-public.ts": "9" });
  const source = tree({ "a.ts": "1", "b.ts": "other", "c.ts": "3", "only-source.ts": "8" });

  it("lists changed files whose content differs between the public base and the source", () => {
    expect(findDrift(["b.ts"], base, source)).toEqual(["b.ts"]);
  });

  it("does not list a public change that the source already has", () => {
    expect(findDrift(["a.ts", "c.ts"], base, source)).toEqual([]);
  });

  it("lists a file that exists on one side only", () => {
    expect(findDrift(["only-public.ts", "only-source.ts"], base, source)).toEqual(["only-public.ts", "only-source.ts"]);
  });

  it("lists a file whose mode differs", () => {
    const executable = new Map([["a.ts", { oid: "1", mode: "100755" }]]);
    expect(findDrift(["a.ts"], base, executable)).toEqual(["a.ts"]);
  });

  it("does not list a file deleted on both sides", () => {
    expect(findDrift(["gone.ts"], base, source)).toEqual([]);
  });

  it("only looks at the changed paths", () => {
    expect(findDrift([], base, source)).toEqual([]);
  });
});

describe("buildPlan", () => {
  it("adds, changes, deletes and counts unchanged files", () => {
    const published = tree({ "new.ts": "1", "same.ts": "2", "edited.ts": "4" });
    const baseTree = tree({ "same.ts": "2", "edited.ts": "3", "removed.ts": "5" });
    expect(buildPlan(published, baseTree)).toEqual({
      add: ["new.ts"],
      change: ["edited.ts"],
      remove: ["removed.ts"],
      unchanged: 1,
    });
  });

  it("changes a file whose content is the same but whose mode differs", () => {
    const published = new Map([["run.sh", { oid: "1", mode: "100755" }]]);
    const baseTree = new Map([["run.sh", { oid: "1", mode: "100644" }]]);
    expect(buildPlan(published, baseTree).change).toEqual(["run.sh"]);
  });
});
