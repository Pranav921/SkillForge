// What the sync command refuses before it writes anything (exit code 2).
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SOURCE_FILES, TARGET_FILES, expectRefused, sync, world } from "./sync-fixtures.mjs";
import { RULES_PATH, cleanUp, commitFiles, gitIn, rulesFor, runSync, snapshot, tempDirectory, writeFiles } from "./test-repos.mjs";

afterAll(cleanUp);

describe("target safety", () => {
  it("refuses a directory that is not a git work tree", () => {
    const w = world();
    expectRefused(runSync(["--source", w.source.dir, "--target", tempDirectory("plain")]), "not a git work tree");
  });

  it("refuses the source repository itself", () => {
    const w = world();
    expectRefused(runSync(["--source", w.source.dir, "--target", w.source.dir]), "source repository");
  });

  it("refuses a sub-directory of a work tree", () => {
    const w = world();
    const sub = runSync(["--source", w.source.dir, "--target", path.join(w.target.dir, "src"), "--since", w.target.base]);
    expectRefused(sub, "root of its git work tree");
  });

  it("refuses a target without the .publication-copy marker", () => {
    const w = world({ targetOptions: { marker: false } });
    const before = snapshot(w.target.dir);
    expectRefused(sync(w, ["--apply"]), ".publication-copy");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("refuses a target with changes to tracked files", () => {
    const w = world();
    writeFileSync(path.join(w.target.dir, "README.md"), "# edited by hand\n");
    const before = snapshot(w.target.dir);
    expectRefused(sync(w, ["--apply"]), "changes to tracked files");
    expect(snapshot(w.target.dir)).toBe(before);
    expect(readFileSync(path.join(w.target.dir, "README.md"), "utf8")).toBe("# edited by hand\n");
  });

  it("accepts untracked files in the target", () => {
    const w = world();
    writeFileSync(path.join(w.target.dir, "scratch-notes.txt"), "untracked\n");
    expect(sync(w).status).toBe(0);
  });

  it("refuses a missing base ref", () => {
    const w = world();
    const before = snapshot(w.target.dir);
    expectRefused(sync(w, ["--apply", "--from", "no-such-ref"]), "no-such-ref");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("refuses an email that is not a GitHub noreply address, without printing it", () => {
    const personal = ["someone", "@", "corp.io"].join("");
    const w = world({ targetOptions: { email: personal } });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expectRefused(result, "noreply.github.com");
    expect(result.output).not.toContain(personal);
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("refuses a target with no identity configured", () => {
    const w = world({ targetOptions: { email: "" } });
    expectRefused(sync(w, ["--apply"]), "user.email");
  });

  it("refuses when the sync branch already exists", () => {
    const w = world();
    gitIn(w.target.dir, ["branch", w.branch(), "public-release"]);
    expectRefused(sync(w, ["--apply"]), "already exists");
  });

  it("refuses untracked files that a published file would overwrite", () => {
    const w = world();
    writeFiles(w.target.dir, { "docs/pub.md": "my own untracked notes\n" });
    expectRefused(sync(w, ["--apply"]), "docs/pub.md");
    expect(readFileSync(path.join(w.target.dir, "docs", "pub.md"), "utf8")).toBe("my own untracked notes\n");
  });

  it("refuses a directory with untracked files where a published file would go, before the branch is made", () => {
    const w = world({ targetFiles: { ...TARGET_FILES, "docs/pub.md/tracked.txt": "tracked\n" } });
    writeFiles(w.target.dir, { "docs/pub.md/notes.txt": "my own untracked notes\n" });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expectRefused(result, "docs/pub.md");
    expect(snapshot(w.target.dir)).toBe(before);
    expect(gitIn(w.target.dir, ["branch", "--list", w.branch()]).trim()).toBe("");
    expect(readFileSync(path.join(w.target.dir, "docs", "pub.md", "notes.txt"), "utf8")).toBe("my own untracked notes\n");
    expect(readFileSync(path.join(w.target.dir, "docs", "pub.md", "tracked.txt"), "utf8")).toBe("tracked\n");
  });

  it("refuses a directory holding only ignored files where a published file would go", () => {
    const w = world();
    appendFileSync(path.join(w.target.dir, ".git", "info", "exclude"), "docs/pub.md/\n");
    writeFiles(w.target.dir, { "docs/pub.md/cache.bin": "ignored\n" });
    expectRefused(sync(w, ["--apply"]), "docs/pub.md");
    expect(readFileSync(path.join(w.target.dir, "docs", "pub.md", "cache.bin"), "utf8")).toBe("ignored\n");
  });

  it("replaces a directory that git tracks entirely with a published file", () => {
    const w = world({ targetFiles: { ...TARGET_FILES, "docs/pub.md/tracked.txt": "tracked\n" } });
    expect(sync(w, ["--apply"]).status).toBe(0);
    expect(readFileSync(path.join(w.target.dir, "docs", "pub.md"), "utf8")).toBe("public doc\n");
  });

  it("needs --since for the first sync, and the commit must be in the base ref's history", () => {
    const w = world();
    expectRefused(sync(w, [], { first: false }), "first sync");
    gitIn(w.target.dir, ["checkout", "-q", "-b", "elsewhere"]);
    const stray = commitFiles(w.target.dir, { "stray.txt": "x" }, "stray");
    gitIn(w.target.dir, ["checkout", "-q", "public-release"]);
    expectRefused(runSync(["--source", w.source.dir, "--target", w.target.dir, "--since", stray]), "not reachable");
  });
});

describe("classification", () => {
  it("refuses a tracked file that matches neither list, and lists it", () => {
    const w = world({ sourceFiles: { ...SOURCE_FILES, "misc/unlisted.txt": "x\n" } });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expectRefused(result, "misc/unlisted.txt");
    expect(result.output).toContain("neither");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("refuses a tracked file that matches both lists, and lists it", () => {
    const base = rulesFor();
    const w = world({ rules: { ...base, public: [...base.public, "CLAUDE.md"] } });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expectRefused(result, "CLAUDE.md");
    expect(result.output).toContain("both");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("refuses a source without a committed rules file", () => {
    const w = world({ rules: null });
    expectRefused(sync(w), RULES_PATH);
  });

  it("refuses an allowlist entry without a reason", () => {
    const w = world({ rules: rulesFor({ allow: [{ file: "src/**", rule: "email-address", reason: " " }] }) });
    expectRefused(sync(w), "reason");
  });

  it("refuses public symlinks", () => {
    const w = world();
    const oid = gitIn(w.source.dir, ["hash-object", "-w", "--stdin"], "src/app.ts").trim();
    gitIn(w.source.dir, ["update-index", "--add", "--cacheinfo", `120000,${oid},src/link`]);
    gitIn(w.source.dir, ["commit", "-q", "-m", "link"]);
    expectRefused(sync(w), "src/link");
  });
});
