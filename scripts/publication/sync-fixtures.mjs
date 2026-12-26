// Shared set-up for the sync command's tests (sync-*.test.mjs).
import { expect, vi } from "vitest";
import {
  advanceSource,
  createSource,
  createTarget,
  gitIn,
  runSync,
  today,
} from "./test-repos.mjs";

export { advanceSource };

// Each test builds repositories and starts the command several times.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

export const CRLF = Buffer.from("line one\r\nline two\r\n");
export const BINARY = Buffer.from([0, 1, 2, 255, 254, 0, 13, 10, 0, 7]);

export const SOURCE_FILES = {
  "README.md": "# Demo\n",
  "src/app.ts": "export const a = 1;\n",
  "src/crlf.txt": CRLF,
  "data/blob.bin": BINARY,
  "docs/pub.md": "public doc\n",
  ".scratch/plan.md": "private plan\n",
  "CLAUDE.md": "private instructions\n",
  "docs/agents/notes.md": "private notes\n",
  "docs/PORTFOLIO.md": "private portfolio\n",
};
export const PUBLISHED = ["README.md", "data/blob.bin", "docs/pub.md", "src/app.ts", "src/crlf.txt"];

export const TARGET_FILES = {
  "README.md": "# Old\n",
  "src/app.ts": "export const a = 1;\n",
  "src/old.ts": "removed from the source\n",
};

/** A source and a public copy, plus the name of the branch a sync would create. */
export function world({ sourceFiles = SOURCE_FILES, targetFiles = TARGET_FILES, rules, targetOptions } = {}) {
  const source = createSource(sourceFiles, rules === undefined ? {} : { rules });
  const target = createTarget({ files: targetFiles, ...targetOptions });
  return { source, target, branch: () => `sync/${today()}-${source.short}` };
}

/** Runs the command for a world; the first sync names the baseline with --since. */
export function sync(w, extra = [], { first = true } = {}) {
  const args = ["--source", w.source.dir, "--target", w.target.dir];
  if (first) args.push("--since", w.target.base);
  return runSync([...args, ...extra]);
}

export function trackedFiles(dir, ref = "HEAD") {
  return gitIn(dir, ["ls-tree", "-r", "--name-only", ref]).split("\n").filter(Boolean).sort();
}

/** Merges the sync branch into public-release, as the owner would. */
export function acceptSync(w) {
  gitIn(w.target.dir, ["checkout", "-q", "public-release"]);
  gitIn(w.target.dir, ["merge", "-q", "--ff-only", w.branch()]);
}

export function expectRefused(result, text) {
  expect(result.status).toBe(2);
  if (text) expect(result.output).toContain(text);
}
