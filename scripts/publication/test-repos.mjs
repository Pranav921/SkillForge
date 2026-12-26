// Helpers for the publication sync tests: temporary git repositories and a way
// to run the sync command against them. Used only by *.test.mjs files; nothing
// here touches a real repository.
//
// Building a repository takes many git processes, which is slow on Windows, so
// each distinct repository is built once and copied for every test that needs it.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SYNC_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "sync-public.mjs");
export const RULES_PATH = "scripts/publication/public-paths.json";
export const NOREPLY = "12345+owner@users.noreply.github.com";

const roots = [];

/** A fresh temporary directory, removed by `cleanUp`. */
export function tempDirectory(label = "sync") {
  const directory = mkdtempSync(path.join(os.tmpdir(), `publication-${label}-`));
  roots.push(directory);
  return directory;
}

export function cleanUp() {
  for (const directory of roots.splice(0)) {
    try {
      rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Read-only git objects can resist on Windows; the operating system clears the temp folder.
    }
  }
}

let isolation;
function environment() {
  if (isolation === undefined) {
    const directory = tempDirectory("config");
    const globalConfig = path.join(directory, "gitconfig");
    writeFileSync(globalConfig, "");
    // An empty template: no sample hooks to copy, but the info/exclude file tests append to.
    mkdirSync(path.join(directory, "template", "info"), { recursive: true });
    writeFileSync(path.join(directory, "template", "info", "exclude"), "");
    isolation = { globalConfig, template: path.join(directory, "template") };
  }
  // The tests do not depend on the machine's git settings or identity.
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: isolation.globalConfig,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  };
}

/** Runs git in `cwd`; returns stdout as text. Throws on failure. */
export function gitIn(cwd, args, input) {
  return execFileSync("git", args, { cwd, env: environment(), input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
}

export function gitBuffer(cwd, args) {
  return execFileSync("git", args, { cwd, env: environment(), maxBuffer: 1 << 28 });
}

/** Rules for the temporary source repositories. */
export function rulesFor(overrides = {}) {
  return {
    public: ["README.md", "src/**", "docs/pub.md", "docs/more.md", "data/**", "extra/**"],
    private: [
      ".scratch/**",
      ".claude/**",
      "CLAUDE.md",
      "docs/agents/**",
      "docs/PORTFOLIO.md",
      // The rules file itself stays out of the public tree in these tests.
      RULES_PATH,
    ],
    allow: [],
    ...overrides,
  };
}

/** Writes files into a work tree. A value of null deletes the file. */
export function writeFiles(repo, files) {
  for (const [name, content] of Object.entries(files)) {
    const absolute = path.join(repo, name);
    if (content === null) {
      rmSync(absolute, { force: true });
    } else {
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
    }
  }
}

/** Writes, stages everything tracked or new, and commits. Returns the commit id. */
export function commitFiles(repo, files, message = "commit") {
  writeFiles(repo, files);
  gitIn(repo, ["add", "-A"]);
  gitIn(repo, ["commit", "-q", "--allow-empty", "-m", message]);
  return gitIn(repo, ["rev-parse", "HEAD"]).trim();
}

function initialise(repo, branch, { name, email }) {
  gitIn(repo, ["init", "-q", `--template=${isolation.template}`]);
  writeFileSync(path.join(repo, ".git", "HEAD"), `ref: refs/heads/${branch}\n`);
  appendFileSync(
    path.join(repo, ".git", "config"),
    `[user]\n\tname = ${name}\n\temail = ${email}\n[commit]\n\tgpgsign = false\n[core]\n\tautocrlf = false\n`,
  );
}

const templates = new Map();
function fromTemplate(key, label, build) {
  let template = templates.get(key);
  if (template === undefined) {
    template = build();
    templates.set(key, template);
  }
  const copy = tempDirectory(label);
  cpSync(template.dir, copy, { recursive: true });
  return { ...template, dir: copy };
}

/**
 * A source repository with one commit. `rules` are committed as the rules file
 * (pass null to leave it out). Returns `{ dir, commit, short }`.
 */
export function createSource(files, { rules = rulesFor() } = {}) {
  return fromTemplate(JSON.stringify(["source", files, rules]), "source", () => {
    environment();
    const dir = tempDirectory("source-template");
    initialise(dir, "main", { name: "Developer", email: "dev@private.invalid" });
    const all = { ...files };
    if (rules !== null) all[RULES_PATH] = `${JSON.stringify(rules, null, 2)}\n`;
    const commit = commitFiles(dir, all, "source commit");
    return { dir, commit, short: commit.slice(0, 7) };
  });
}

/** Commits new content in the source. Returns the source with its new commit. */
export function advanceSource(source, files, { rules } = {}) {
  const all = { ...files };
  if (rules !== undefined) all[RULES_PATH] = `${JSON.stringify(rules, null, 2)}\n`;
  source.commit = commitFiles(source.dir, all, "source change");
  source.short = source.commit.slice(0, 7);
  return source;
}

/**
 * A public copy: branch `public-release` with one commit holding `files`, the
 * `.publication-copy` marker (ignored through .git/info/exclude, like the real
 * one) and the noreply identity. Returns `{ dir, base }`.
 */
export function createTarget({ files = {}, marker = true, email = NOREPLY, name = "Owner" } = {}) {
  return fromTemplate(JSON.stringify(["target", files, marker, email, name]), "target", () => {
    environment();
    const dir = tempDirectory("target-template");
    initialise(dir, "public-release", { name, email: NOREPLY });
    appendFileSync(path.join(dir, ".git", "info", "exclude"), ".publication-copy\n");
    if (marker) writeFileSync(path.join(dir, ".publication-copy"), "public copy\n");
    const base = commitFiles(dir, files, "public commit");
    // The identity under test is set after the first commit, so it may be empty.
    appendFileSync(path.join(dir, ".git", "config"), `[user]\n\temail = ${email}\n`);
    return { dir, base };
  });
}

/** Runs the sync command. Returns `{ status, stdout, stderr, output }`. */
export function runSync(args, { cwd } = {}) {
  const result = spawnSync(process.execPath, [SYNC_SCRIPT, ...args], {
    cwd: cwd ?? os.tmpdir(),
    env: environment(),
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output: `${result.stdout}${result.stderr}`,
  };
}

/** The date the sync puts in branch names. */
export function today() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Everything that identifies the target's state: refs, HEAD and tracked changes. */
export function snapshot(dir) {
  return [
    gitIn(dir, ["for-each-ref", "--format=%(refname) %(objectname)"]),
    gitIn(dir, ["symbolic-ref", "-q", "HEAD"]).trim(),
    gitIn(dir, ["status", "--porcelain"]),
  ].join("\n");
}
