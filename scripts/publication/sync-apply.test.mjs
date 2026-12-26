// The sync command's dry run and apply, against temporary git repositories.
// They never touch a real public copy.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  BINARY,
  CRLF,
  PUBLISHED,
  acceptSync,
  advanceSource,
  sync,
  trackedFiles,
  world,
} from "./sync-fixtures.mjs";
import { NOREPLY, cleanUp, commitFiles, gitBuffer, gitIn, snapshot, tempDirectory, writeFiles } from "./test-repos.mjs";

afterAll(cleanUp);

describe("dry run", () => {
  it("prints the plan and changes nothing", () => {
    const w = world();
    const before = snapshot(w.target.dir);
    const result = sync(w);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Plan: 3 to add, 1 to change, 1 to delete, 1 unchanged");
    for (const file of ["data/blob.bin", "docs/pub.md", "src/crlf.txt"]) expect(result.stdout).toContain(`add     ${file}`);
    expect(result.stdout).toContain("change  README.md");
    expect(result.stdout).toContain("delete  src/old.ts");
    expect(result.stdout).toContain("Dry run");
    expect(snapshot(w.target.dir)).toBe(before);
    expect(existsSync(path.join(w.target.dir, "docs", "pub.md"))).toBe(false);
    expect(existsSync(path.join(w.target.dir, "src", "old.ts"))).toBe(true);
  });

  it("does nothing when the public copy already has the files", () => {
    const w = world();
    expect(sync(w, ["--apply"]).status).toBe(0);
    acceptSync(w);
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"], { first: false });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("nothing to sync");
    expect(snapshot(w.target.dir)).toBe(before);
  });
});

describe("apply", () => {
  it("commits the plan on a new branch with the target's identity and a Synced-From trailer", () => {
    const w = world();
    const dir = w.target.dir;
    appendFileSync(path.join(dir, ".git", "info", "exclude"), ".vercel/\n");
    writeFiles(dir, { "local-notes.txt": "untracked\n", ".vercel/project.json": "ignored\n" });
    const base = w.target.base;

    const result = sync(w, ["--apply"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Nothing was pushed");

    const branch = w.branch();
    expect(gitIn(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).trim()).toBe(branch);
    expect(gitIn(dir, ["rev-parse", "HEAD^"]).trim()).toBe(base);
    expect(gitIn(dir, ["log", "-1", "--format=%B"]).trimEnd()).toBe(
      `Sync from development ${w.source.short}\n\nSynced-From: ${w.source.commit}`,
    );
    expect(gitIn(dir, ["log", "-1", "--format=%an|%ae|%cn|%ce"]).trim()).toBe(`Owner|${NOREPLY}|Owner|${NOREPLY}`);

    // Exactly the public files, byte for byte; private files and the old file are not there.
    expect(trackedFiles(dir)).toEqual(PUBLISHED);
    expect(gitBuffer(dir, ["show", "HEAD:src/crlf.txt"]).equals(CRLF)).toBe(true);
    expect(gitBuffer(dir, ["show", "HEAD:data/blob.bin"]).equals(BINARY)).toBe(true);
    expect(readFileSync(path.join(dir, "src", "crlf.txt")).equals(CRLF)).toBe(true);
    expect(readFileSync(path.join(dir, "data", "blob.bin")).equals(BINARY)).toBe(true);
    expect(readFileSync(path.join(dir, "README.md"), "utf8")).toBe("# Demo\n");
    expect(existsSync(path.join(dir, "src", "old.ts"))).toBe(false);

    // The tree is clean and untracked or ignored files are untouched.
    expect(gitIn(dir, ["status", "--porcelain", "--untracked-files=no"])).toBe("");
    expect(readFileSync(path.join(dir, "local-notes.txt"), "utf8")).toBe("untracked\n");
    expect(existsSync(path.join(dir, ".publication-copy"))).toBe(true);
    expect(readFileSync(path.join(dir, ".vercel", "project.json"), "utf8")).toBe("ignored\n");
    // One commit on top of the base, and the base branch did not move.
    expect(gitIn(dir, ["rev-list", "--count", `${base}..HEAD`]).trim()).toBe("1");
    expect(gitIn(dir, ["rev-parse", "public-release"]).trim()).toBe(base);
  });

  it("publishes the committed tree, never the working tree", () => {
    const w = world();
    writeFileSync(path.join(w.source.dir, "src", "app.ts"), "export const a = 'edited, not committed';\n");
    writeFileSync(path.join(w.source.dir, "src", "untracked.ts"), "untracked\n");
    appendFileSync(path.join(w.source.dir, ".git", "info", "exclude"), "ignored.txt\n");
    writeFileSync(path.join(w.source.dir, "ignored.txt"), "ignored\n");
    writeFileSync(path.join(w.source.dir, "README.md"), "# edited, not committed\n");

    const result = sync(w, ["--apply"]);
    expect(result.status).toBe(0);
    expect(trackedFiles(w.target.dir)).toEqual(PUBLISHED);
    expect(readFileSync(path.join(w.target.dir, "README.md"), "utf8")).toBe("# Demo\n");
    expect(gitIn(w.target.dir, ["show", "HEAD:src/app.ts"])).toBe("export const a = 1;\n");
    expect(existsSync(path.join(w.target.dir, "src", "untracked.ts"))).toBe(false);
    expect(existsSync(path.join(w.target.dir, "ignored.txt"))).toBe(false);
  });

  it("runs none of the target's git hooks", () => {
    const w = world();
    const dir = w.target.dir;
    const hooks = path.join(dir, ".git", "hooks");
    mkdirSync(hooks, { recursive: true });
    for (const [hook, marker] of [["pre-commit", "pre-commit-ran.txt"], ["post-checkout", "post-checkout-ran.txt"]]) {
      writeFileSync(path.join(hooks, hook), `#!/bin/sh\necho ran > "${marker}"\n`, { mode: 0o755 });
    }

    const result = sync(w, ["--apply"]);
    expect(result.status).toBe(0);
    expect(existsSync(path.join(dir, "pre-commit-ran.txt"))).toBe(false);
    expect(existsSync(path.join(dir, "post-checkout-ran.txt"))).toBe(false);
    expect(gitIn(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).trim()).toBe(w.branch());

    // Control: the hooks are real, so git itself would have run them.
    gitIn(dir, ["checkout", "-q", "public-release"]);
    expect(existsSync(path.join(dir, "post-checkout-ran.txt"))).toBe(true);
  });

  it("starts the branch from the base ref when another branch is checked out", () => {
    const w = world();
    const dir = w.target.dir;
    gitIn(dir, ["checkout", "-q", "-b", "feature"]);
    commitFiles(dir, { "feature-only.txt": "work in progress\n" }, "feature work");
    const featureHead = gitIn(dir, ["rev-parse", "HEAD"]).trim();

    const result = sync(w, ["--apply"]);
    expect(result.status).toBe(0);
    expect(gitIn(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).trim()).toBe(w.branch());
    expect(gitIn(dir, ["rev-parse", "HEAD^"]).trim()).toBe(w.target.base);
    expect(trackedFiles(dir)).not.toContain("feature-only.txt");
    expect(gitIn(dir, ["rev-parse", "feature"]).trim()).toBe(featureHead);
  });

  it("uses --from as the base ref", () => {
    const w = world();
    const dir = w.target.dir;
    gitIn(dir, ["branch", "release-candidate", "public-release"]);
    commitFiles(dir, { "unrelated.txt": "only on public-release\n" }, "later");
    const result = sync(w, ["--apply", "--from", "release-candidate"]);
    expect(result.status).toBe(0);
    expect(gitIn(dir, ["rev-parse", "HEAD^"]).trim()).toBe(w.target.base);
  });

  it("needs no --since after the first sync, and publishes the next change", () => {
    const w = world();
    expect(sync(w, ["--apply"]).status).toBe(0);
    acceptSync(w);
    const first = w.source.commit;
    advanceSource(w.source, { "src/app.ts": "export const a = 2;\n", "src/new.ts": "new\n" });
    const result = sync(w, ["--apply"], { first: false });
    expect(result.status).toBe(0);
    expect(gitIn(w.target.dir, ["log", "-1", "--format=%B"])).toContain(`Synced-From: ${w.source.commit}`);
    expect(w.source.commit).not.toBe(first);
    expect(gitIn(w.target.dir, ["show", "HEAD:src/app.ts"])).toBe("export const a = 2;\n");
    expect(trackedFiles(w.target.dir)).toContain("src/new.ts");
  });

  it("never changes remotes", () => {
    const w = world();
    gitIn(w.target.dir, ["remote", "add", "origin", path.join(tempDirectory("nowhere"), "missing.git")]);
    const remotes = gitIn(w.target.dir, ["config", "--get-regexp", "^remote\\."]);
    expect(sync(w, ["--apply"]).status).toBe(0);
    expect(gitIn(w.target.dir, ["config", "--get-regexp", "^remote\\."])).toBe(remotes);
  });
});
