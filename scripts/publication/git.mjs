// Runs git with argument arrays (never a shell string), and only the
// subcommands the publication sync needs. Anything that could reach a network or
// change a remote is not on the list, so a coding mistake cannot push.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ALLOWED = new Set([
  "cat-file",
  "checkout",
  "commit",
  "config",
  "diff",
  "hash-object",
  "log",
  "ls-tree",
  "merge-base",
  "rev-parse",
  "status",
  "update-index",
]);

// Variables that would point git at another repository than the one we name.
const REPOSITORY_VARIABLES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_COMMON_DIR",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
];

// An empty directory for `core.hooksPath`: no hook of the target repository (or
// of the machine's git configuration) runs during a sync.
let emptyHooksDirectory;
function hooksOverride() {
  if (emptyHooksDirectory === undefined) {
    emptyHooksDirectory = mkdtempSync(path.join(os.tmpdir(), "publication-no-hooks-"));
    process.on("exit", () => {
      try {
        rmSync(emptyHooksDirectory, { recursive: true, force: true });
      } catch {
        // The operating system clears the temp folder.
      }
    });
  }
  return `core.hooksPath=${emptyHooksDirectory.replaceAll("\\", "/")}`;
}

function cleanEnvironment(extra) {
  const env = { ...process.env, ...extra };
  for (const name of REPOSITORY_VARIABLES) delete env[name];
  return env;
}

/**
 * Runs `git <subcommand> <args…>` in `cwd` and returns stdout as a string, or as
 * a Buffer when `binary` is set. `input` is written to stdin. `env` adds
 * environment variables.
 */
export function git(cwd, subcommand, args = [], { input, binary = false, env } = {}) {
  if (!ALLOWED.has(subcommand)) {
    throw new Error(`git ${subcommand} is not used by the publication sync`);
  }
  const output = execFileSync("git", ["-c", hooksOverride(), subcommand, ...args], {
    cwd,
    env: cleanEnvironment(env),
    input,
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  return binary ? output : output.toString("utf8");
}

/** Like `git`, but returns null instead of throwing when git exits with an error. */
export function tryGit(cwd, subcommand, args = [], options) {
  try {
    return git(cwd, subcommand, args, options);
  } catch {
    return null;
  }
}

/** One entry per file of a tree: `{ path, mode, type, oid }`. */
export function listTree(cwd, ref) {
  const raw = git(cwd, "ls-tree", ["-r", "-z", "--full-tree", ref]);
  const entries = [];
  for (const record of raw.split("\0")) {
    if (record === "") continue;
    const tab = record.indexOf("\t");
    const [mode, type, oid] = record.slice(0, tab).split(" ");
    entries.push({ path: record.slice(tab + 1), mode, type, oid });
  }
  return entries;
}

/** Reads blobs by object id with one git process. Returns a Map oid -> Buffer. */
export function readBlobs(cwd, oids) {
  const unique = [...new Set(oids)];
  const contents = new Map();
  if (unique.length === 0) return contents;
  const out = git(cwd, "cat-file", ["--batch"], { input: `${unique.join("\n")}\n`, binary: true });
  let offset = 0;
  for (const oid of unique) {
    const newline = out.indexOf(0x0a, offset);
    const header = out.toString("utf8", offset, newline).split(" ");
    if (header[1] !== "blob") throw new Error(`Object ${oid} is not a blob`);
    const size = Number(header[2]);
    const start = newline + 1;
    contents.set(oid, out.subarray(start, start + size));
    offset = start + size + 1;
  }
  return contents;
}
