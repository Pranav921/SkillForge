// Drift: files changed in the public copy since the last sync are never overwritten.
import { afterAll, describe, expect, it } from "vitest";
import { acceptSync, advanceSource, expectRefused, sync, world } from "./sync-fixtures.mjs";
import { cleanUp, commitFiles, rulesFor, snapshot } from "./test-repos.mjs";

afterAll(cleanUp);

/** A world after a first sync that the owner merged into public-release. */
function syncedWorld() {
  const w = world();
  expect(sync(w, ["--apply"]).status).toBe(0);
  acceptSync(w);
  return w;
}

/** The rules with docs/pub.md moved from the public to the private list. */
function rulesWithoutPubDoc() {
  const base = rulesFor();
  return { ...base, public: base.public.filter((glob) => glob !== "docs/pub.md"), private: [...base.private, "docs/pub.md"] };
}

describe("drift", () => {
  it("refuses to overwrite a file changed in the public copy, and lists it", () => {
    const w = syncedWorld();
    commitFiles(w.target.dir, { "src/app.ts": "export const a = 'changed in public';\n" }, "public edit");
    advanceSource(w.source, { "src/other.ts": "x\n" });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"], { first: false });
    expectRefused(result, "changed in the public copy since the last sync; import them first");
    expect(result.output).toContain("src/app.ts");
    expect(result.output).not.toContain("src/other.ts");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("treats a file that exists only in the public copy as drift", () => {
    const w = syncedWorld();
    commitFiles(w.target.dir, { "extra/public-only.ts": "x\n" }, "public addition");
    expectRefused(sync(w, [], { first: false }), "extra/public-only.ts");
  });

  it("treats a file deleted in the public copy but still in the source as drift", () => {
    const w = syncedWorld();
    commitFiles(w.target.dir, { "docs/pub.md": null }, "public deletion");
    expectRefused(sync(w, [], { first: false }), "docs/pub.md");
  });

  it("does not treat an already-imported public change as drift", () => {
    const w = syncedWorld();
    commitFiles(w.target.dir, { "src/app.ts": "export const a = 2;\n", "extra/added.ts": "x\n" }, "public edit");
    // The same content was imported into the source, along with a new change.
    advanceSource(w.source, {
      "src/app.ts": "export const a = 2;\n",
      "extra/added.ts": "x\n",
      "src/more.ts": "new\n",
    });
    const result = sync(w, [], { first: false });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("add     src/more.ts");
    expect(result.stdout).not.toContain("src/app.ts");
    expect(result.stdout).not.toContain("extra/added.ts");
  });

  it("does not invent drift when the rules change", () => {
    const w = syncedWorld();
    advanceSource(w.source, {}, { rules: rulesWithoutPubDoc() });
    const result = sync(w, [], { first: false });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("delete  docs/pub.md");
  });

  it("does not hide drift when the rules change", () => {
    const w = syncedWorld();
    commitFiles(w.target.dir, { "docs/pub.md": "edited in public\n" }, "public edit");
    advanceSource(w.source, {}, { rules: rulesWithoutPubDoc() });
    expectRefused(sync(w, [], { first: false }), "docs/pub.md");
  });

  it("uses the newest Synced-From commit as the sync point", () => {
    const w = syncedWorld();
    // A public edit, imported into the source and carried by the second sync.
    commitFiles(w.target.dir, { "src/app.ts": "export const a = 9;\n" }, "public edit");
    advanceSource(w.source, { "src/app.ts": "export const a = 9;\n", "src/second.ts": "x\n" });
    expect(sync(w, ["--apply"], { first: false }).status).toBe(0);
    acceptSync(w);
    // Measured from the first sync, the edit above would now look like drift.
    advanceSource(w.source, { "src/app.ts": "export const a = 10;\n" });
    const result = sync(w, [], { first: false });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("change  src/app.ts");
  });
});
