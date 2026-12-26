// Publishes this repository's committed application files into the public copy
// as one content-only commit on a new local branch. It never pushes.
//
//   node scripts/publication/sync-public.mjs --target <dir>            (dry run)
//   node scripts/publication/sync-public.mjs --target <dir> --apply
//
// See `--help` and ADR 0009 (docs/adr/0009-one-source-repository-and-content-sync.md).
// Exit codes: 0 = done (or a clean dry run), 1 = unexpected error, 2 = refused.
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyPaths, privateReferences, validateRules } from "./classify.mjs";
import { buildPlan, findDrift, parseSyncedFrom } from "./drift.mjs";
import { git, listTree, readBlobs, tryGit } from "./git.mjs";
import { formatHit, scanFiles, validateAllowNarrowing } from "./scan.mjs";

const RULES_PATH = "scripts/publication/public-paths.json";
const MARKER = ".publication-copy";
const NOREPLY_SUFFIX = "@users.noreply.github.com";
const ZERO_EXIT = 0;
const ERROR_EXIT = 1;
const REFUSED_EXIT = 2;

const HELP = `Publishes the committed files of this repository into the public copy as one
commit on a new local branch. It never pushes and uses no network.

Usage:
  node scripts/publication/sync-public.mjs --target <dir> [options]

Options:
  --target <dir>   The public copy: the root of a git work tree that contains the
                   ${MARKER} marker file. Required.
  --apply          Write the plan into the target and commit it on a new branch
                   sync/<YYYY-MM-DD>-<short sha>, created from the base ref.
                   Without --apply nothing is changed: the plan is only printed.
  --from <ref>     The base ref in the target that the sync builds on and compares
                   with (default: public-release).
  --since <commit> The target commit whose files matched this repository's public
                   files. Needed only for the first sync, while no commit reachable
                   from the base ref has a Synced-From trailer; ignored afterwards.
  --source <dir>   The repository to publish (default: the repository containing
                   this script). Its committed tree at HEAD is the source; the
                   working tree is never read.
  --help, -h       Show this text.

What it checks (the run stops, changing nothing, when one fails):
  - the target is a git work tree other than the source, has the marker file and
    no changes to tracked files, has the base ref, and its configured user.email
    ends in ${NOREPLY_SUFFIX};
  - every tracked file is classified exactly once in ${RULES_PATH};
  - nothing changed in the public copy since the last sync would be overwritten;
  - the files to publish contain no credentials, email addresses, user-profile
    paths or references to private paths. Only file, line and rule id are printed.

Exit codes: 0 = done (or a clean dry run), 1 = unexpected error, 2 = refused.
`;

/** A reason to stop: printed to stderr, exit code 2. */
class Refusal extends Error {
  /** @param {{ title: string, items?: string[] }[]} sections */
  constructor(sections) {
    super(sections.map((section) => section.title).join("; "));
    this.sections = sections;
  }
}

function refuse(title, items = []) {
  return new Refusal([{ title, items }]);
}

// ---------------------------------------------------------------------------
// Arguments

function parseArguments(argv) {
  const options = { apply: false, from: "public-release" };
  const valueOptions = new Map([
    ["--target", "target"],
    ["--from", "from"],
    ["--since", "since"],
    ["--source", "source"],
  ]);
  for (let i = 0; i < argv.length; i += 1) {
    let arg = argv[i];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--apply") {
      options.apply = true;
      continue;
    }
    let value;
    const equals = arg.indexOf("=");
    if (arg.startsWith("--") && equals > 0) {
      value = arg.slice(equals + 1);
      arg = arg.slice(0, equals);
    }
    const key = valueOptions.get(arg);
    if (key === undefined) throw refuse(`Unknown option ${arg}. Use --help to see the options.`);
    if (value === undefined) {
      i += 1;
      value = argv[i];
    }
    if (value === undefined || value === "") throw refuse(`${arg} needs a value.`);
    options[key] = value;
  }
  if (options.target === undefined) throw refuse("--target <dir> is required. Use --help to see the options.");
  for (const key of ["from", "since"]) {
    if (options[key]?.startsWith("-")) throw refuse(`--${key} must be a commit or ref name.`);
  }
  return { options };
}

// ---------------------------------------------------------------------------
// Repositories

function sameDirectory(a, b) {
  const first = statSync(a, { bigint: true });
  const second = statSync(b, { bigint: true });
  return first.ino === second.ino && first.dev === second.dev;
}

/** `{ root, common }` (work tree root and shared git directory) of the work tree containing `directory`, or null. */
function inspectWorkTree(directory) {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) return null;
  const out = tryGit(directory, "rev-parse", ["--is-inside-work-tree", "--show-toplevel", "--git-common-dir"]);
  if (out === null) return null;
  const [inside, top, common] = out.split("\n");
  if (inside !== "true" || !top || !common) return null;
  return { root: path.resolve(directory, top), common: path.resolve(directory, common) };
}

/** The user.name and user.email that git would commit with in this repository. */
function configuredIdentity(root) {
  const out = tryGit(root, "config", ["-z", "--get-regexp", "^user\\.(name|email)$"]) ?? "";
  const identity = { name: "", email: "" };
  for (const record of out.split("\0")) {
    const newline = record.indexOf("\n");
    if (newline < 0) continue;
    const key = record.slice(0, newline);
    if (key === "user.name") identity.name = record.slice(newline + 1).trim();
    if (key === "user.email") identity.email = record.slice(newline + 1).trim();
  }
  return identity;
}

function resolveCommit(root, ref) {
  const out = tryGit(root, "rev-parse", ["--verify", "--quiet", `${ref}^{commit}`]);
  return out === null ? null : out.trim();
}

function loadRules(sourceRoot) {
  const raw = tryGit(sourceRoot, "cat-file", ["blob", `HEAD:${RULES_PATH}`]);
  if (raw === null) throw refuse(`${RULES_PATH} is not committed at HEAD of the source.`);
  let rules;
  try {
    rules = JSON.parse(raw);
  } catch {
    throw refuse(`${RULES_PATH} is not valid JSON.`);
  }
  const problems = [...validateRules(rules), ...validateAllowNarrowing(rules.allow ?? [])];
  if (problems.length > 0) throw refuse(`${RULES_PATH} is not usable:`, problems);
  return rules;
}

/** Checks the target before anything is read from it or written to it. */
function checkTarget(targetArgument, source, options) {
  const directory = path.resolve(targetArgument);
  const found = inspectWorkTree(directory);
  if (found === null) throw refuse("The target is not a git work tree (or the directory does not exist).");
  const { root } = found;
  if (!sameDirectory(root, directory)) throw refuse("The target must be the root of its git work tree.");
  if (sameDirectory(root, source.root) || sameDirectory(found.common, source.common)) {
    throw refuse("The target is the source repository (or one of its work trees). Name the public copy.");
  }

  const problems = [];
  const marker = path.join(root, MARKER);
  if (!existsSync(marker) || !statSync(marker).isFile()) {
    problems.push(`The target has no ${MARKER} marker file, so it is not known to be the public copy.`);
  }
  const changes = git(root, "status", ["--porcelain", "-z", "--untracked-files=no"]).split("\0").filter(Boolean);
  if (changes.length > 0) {
    problems.push(`The target has changes to tracked files (${changes.length}). Commit or discard them first.`);
  }
  const baseCommit = resolveCommit(root, options.from);
  if (baseCommit === null) problems.push(`The base ref ${options.from} does not exist in the target.`);

  const { name, email } = configuredIdentity(root);
  if (!name || !email) {
    problems.push("The target has no user.name and user.email configured.");
  } else if (!email.toLowerCase().endsWith(NOREPLY_SUFFIX)) {
    problems.push(`The target's configured user.email does not end in ${NOREPLY_SUFFIX}.`);
  }
  if (problems.length > 0) throw refuse("The target cannot be used:", problems);
  return { root, baseCommit, identity: { name, email } };
}

// ---------------------------------------------------------------------------
// Source files, drift, scan

function treeMap(entries) {
  return new Map(entries.filter((entry) => entry.type === "blob").map((entry) => [entry.path, entry]));
}

function unsafePath(filePath) {
  if (/[\u0000-\u001f\u007f\\]/.test(filePath) || filePath.startsWith('"')) return true;
  return filePath.split("/").some((part) => part === "" || part === "." || part === ".." || part.toLowerCase() === ".git");
}

function findSyncPoint(targetRoot, baseCommit, since) {
  const log = git(targetRoot, "log", ["--grep=^Synced-From:", "--format=%H%x1f%B%x1e", baseCommit]);
  for (const record of log.split("\x1e")) {
    const [commit, message] = record.replace(/^\n/, "").split("\x1f");
    if (commit && message !== undefined && parseSyncedFrom(message) !== null) {
      return { commit, first: false };
    }
  }
  if (since === undefined) {
    throw refuse("No commit reachable from the base ref has a Synced-From trailer, so this is the first sync.", [
      "Name the target commit whose files matched this repository's public files with --since <commit>.",
      "See --help and docs/adr/0009-one-source-repository-and-content-sync.md for the first sync.",
    ]);
  }
  const commit = resolveCommit(targetRoot, since);
  if (commit === null) throw refuse(`--since ${since} is not a commit in the target.`);
  if (tryGit(targetRoot, "merge-base", ["--is-ancestor", commit, baseCommit]) === null) {
    throw refuse(`--since ${since} is not reachable from the base ref.`);
  }
  return { commit, first: true };
}

/** Files tracked at the target's current HEAD (none when it has no commits). */
function trackedAtHead(targetRoot) {
  return new Set((tryGit(targetRoot, "ls-tree", ["-r", "--name-only", "-z", "HEAD"]) ?? "").split("\0").filter(Boolean));
}

/** True when the directory holds any entry (file, link or empty directory) not tracked at HEAD. */
function holdsUntracked(targetRoot, directory, tracked) {
  const names = readdirSync(path.join(targetRoot, directory));
  if (names.length === 0) return true;
  return names.some((name) => {
    const entry = `${directory}/${name}`;
    if (lstatSync(path.join(targetRoot, entry)).isDirectory()) return holdsUntracked(targetRoot, entry, tracked);
    return !tracked.has(entry);
  });
}

function findCollisions(targetRoot, writePaths) {
  let trackedFiles;
  const tracked = {
    has: (name) => (trackedFiles ??= trackedAtHead(targetRoot)).has(name),
    some: (test) => [...(trackedFiles ??= trackedAtHead(targetRoot))].some(test),
  };
  const collisions = [];
  for (const filePath of writePaths) {
    const parts = filePath.split("/");
    for (let i = 1; i <= parts.length; i += 1) {
      const prefix = parts.slice(0, i).join("/");
      let stat;
      try {
        stat = lstatSync(path.join(targetRoot, prefix));
      } catch {
        break;
      }
      const isLast = i === parts.length;
      if (stat.isDirectory() && !isLast) continue;
      // A directory where a file goes is only safe to replace when git tracks all of it.
      const blocked = isLast && stat.isDirectory()
        ? !tracked.some((name) => name.startsWith(`${prefix}/`)) || holdsUntracked(targetRoot, prefix, tracked)
        : !tracked.has(prefix);
      if (blocked) collisions.push(filePath);
      break;
    }
  }
  return collisions;
}

// ---------------------------------------------------------------------------
// Output

function printList(stream, label, items) {
  for (const item of items) stream.write(`  ${label}${item}\n`);
}

function printPlan(plan, context) {
  const out = process.stdout;
  out.write(`Source:  ${context.sourceShort} (${context.sourceCommit}) from ${context.sourceRoot}\n`);
  out.write(`Target:  ${context.targetRoot}\n`);
  out.write(`Base:    ${context.from} at ${context.baseCommit.slice(0, 7)}\n`);
  out.write(
    context.syncPoint.first
      ? `Last sync point: ${context.syncPoint.commit.slice(0, 7)} (first sync, from --since)\n`
      : `Last sync point: ${context.syncPoint.commit.slice(0, 7)} (newest commit with a Synced-From trailer)\n`,
  );
  out.write(
    `Plan: ${plan.add.length} to add, ${plan.change.length} to change, ${plan.remove.length} to delete, ${plan.unchanged} unchanged\n`,
  );
  printList(out, "add     ", plan.add);
  printList(out, "change  ", plan.change);
  printList(out, "delete  ", plan.remove);
}

function printRefusal(refusal) {
  const err = process.stderr;
  err.write("Refused: nothing was changed.\n");
  for (const section of refusal.sections) {
    err.write(`${section.title}\n`);
    printList(err, "", section.items ?? []);
  }
}

function limited(paths, limit = 100) {
  if (paths.length <= limit) return paths;
  return [...paths.slice(0, limit), `... and ${paths.length - limit} more`];
}

// ---------------------------------------------------------------------------
// Apply

function pruneEmptyDirectories(targetRoot, filePath) {
  let directory = path.dirname(path.join(targetRoot, filePath));
  while (directory !== targetRoot && directory.startsWith(targetRoot)) {
    if (readdirSync(directory).length > 0) return;
    rmdirSync(directory);
    directory = path.dirname(directory);
  }
}

function apply({ plan, published, contents, target, baseCommit, identity, branch, sourceShort, sourceCommit }) {
  const root = target;
  git(root, "checkout", ["-q", "-b", branch, baseCommit]);

  // Removals first, so a path can change between file and directory.
  for (const filePath of plan.remove) {
    rmSync(path.join(root, filePath), { force: true });
    pruneEmptyDirectories(root, filePath);
  }
  const writes = [...plan.add, ...plan.change];
  for (const filePath of writes) {
    const absolute = path.join(root, filePath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents.get(published.get(filePath).oid));
  }

  if (writes.length > 0) {
    const hashes = git(root, "hash-object", ["-w", "--no-filters", "--stdin-paths"], {
      input: `${writes.join("\n")}\n`,
    })
      .split("\n")
      .filter(Boolean);
    writes.forEach((filePath, index) => {
      if (hashes[index] !== published.get(filePath).oid) {
        throw new Error(`A written file does not match the source blob: ${filePath}`);
      }
    });
  }
  const zero = "0".repeat(published.size > 0 ? [...published.values()][0].oid.length : 40);
  const indexLines = [
    ...plan.remove.map((filePath) => `0 ${zero}\t${filePath}\0`),
    ...writes.map((filePath) => {
      const entry = published.get(filePath);
      return `${entry.mode} ${entry.oid}\t${filePath}\0`;
    }),
  ];
  git(root, "update-index", ["-z", "--index-info"], { input: indexLines.join("") });

  const staged = git(root, "diff", ["--cached", "--name-only", "-z", "--no-renames"]).split("\0").filter(Boolean);
  const expected = new Set([...plan.add, ...plan.change, ...plan.remove]);
  if (staged.length !== expected.size || staged.some((filePath) => !expected.has(filePath))) {
    throw new Error("The staged changes in the target do not match the plan.");
  }

  const message = `Sync from development ${sourceShort}\n\nSynced-From: ${sourceCommit}\n`;
  git(root, "commit", ["-q", "-F", "-"], {
    input: message,
    env: {
      GIT_AUTHOR_NAME: identity.name,
      GIT_AUTHOR_EMAIL: identity.email,
      GIT_COMMITTER_NAME: identity.name,
      GIT_COMMITTER_EMAIL: identity.email,
    },
  });
  return git(root, "rev-parse", ["--short", "HEAD"]).trim();
}

// ---------------------------------------------------------------------------

function today() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function run(argv) {
  const parsed = parseArguments(argv);
  if (parsed.help) {
    process.stdout.write(HELP);
    return ZERO_EXIT;
  }
  const { options } = parsed;

  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const source = inspectWorkTree(options.source ? path.resolve(options.source) : scriptDirectory);
  if (source === null) throw refuse("The source is not a git work tree.");
  const sourceRoot = source.root;
  const sourceCommit = tryGit(sourceRoot, "rev-parse", ["--verify", "--quiet", "HEAD^{commit}"])?.trim();
  if (!sourceCommit) throw refuse("The source repository has no commits.");
  const sourceShort = git(sourceRoot, "rev-parse", ["--short", sourceCommit]).trim();
  const branch = `sync/${today()}-${sourceShort}`;

  const target = checkTarget(options.target, source, options);
  const rules = loadRules(sourceRoot);

  // Classification of every file tracked at HEAD.
  const sourceEntries = listTree(sourceRoot, sourceCommit);
  const sourceTree = new Map(sourceEntries.map((entry) => [entry.path, entry]));
  const classes = classifyPaths(
    sourceEntries.map((entry) => entry.path),
    rules,
  );
  const sections = [];
  if (classes.unclassified.length > 0) {
    sections.push({
      title: `Tracked files that match neither the public nor the private list in ${RULES_PATH} (${classes.unclassified.length}):`,
      items: limited(classes.unclassified),
    });
  }
  if (classes.ambiguous.length > 0) {
    sections.push({
      title: `Tracked files that match both lists in ${RULES_PATH} (${classes.ambiguous.length}):`,
      items: limited(classes.ambiguous),
    });
  }
  if (sections.length > 0) throw new Refusal(sections);

  const published = new Map();
  const odd = [];
  for (const filePath of classes.published) {
    const entry = sourceTree.get(filePath);
    if (entry.type !== "blob" || (entry.mode !== "100644" && entry.mode !== "100755") || unsafePath(filePath)) {
      odd.push(filePath);
    } else {
      published.set(filePath, entry);
    }
  }
  if (odd.length > 0) {
    throw refuse("Public files that cannot be copied (symlinks, submodules or unsafe names):", limited(odd));
  }

  // Drift: what changed in the public copy since the last sync.
  const syncPoint = findSyncPoint(target.root, target.baseCommit, options.since);
  const changedInPublic = git(target.root, "diff", [
    "--name-only",
    "-z",
    "--no-renames",
    "--no-ext-diff",
    syncPoint.commit,
    target.baseCommit,
  ])
    .split("\0")
    .filter(Boolean);
  const baseTree = treeMap(listTree(target.root, target.baseCommit));
  const drift = findDrift(changedInPublic, baseTree, sourceTree);
  if (drift.length > 0) {
    sections.push({
      title: `Files changed in the public copy since the last sync; import them first (${drift.length}):`,
      items: limited(drift),
    });
  }

  const plan = buildPlan(published, baseTree);

  // Scan what is about to be published.
  const writes = [...plan.add, ...plan.change];
  const contents = readBlobs(sourceRoot, writes.map((filePath) => published.get(filePath).oid));
  const scan = scanFiles(
    writes.map((filePath) => ({ path: filePath, content: contents.get(published.get(filePath).oid) })),
    { references: privateReferences(rules), allow: rules.allow ?? [] },
  );
  if (scan.hits.length > 0) {
    const files = new Set(scan.hits.map((hit) => hit.file));
    sections.push({
      title: `Scan hits: ${scan.hits.length} in ${files.size} files (path, line and rule id only):`,
      items: limited(scan.hits.map(formatHit), 200),
    });
  }

  const collisions = findCollisions(target.root, writes);
  if (collisions.length > 0) {
    sections.push({
      title: "Untracked or ignored files in the target are in the way of published files:",
      items: limited(collisions),
    });
  }
  const hasChanges = plan.add.length + plan.change.length + plan.remove.length > 0;
  if (hasChanges && tryGit(target.root, "rev-parse", ["--verify", "--quiet", `refs/heads/${branch}`]) !== null) {
    sections.push({ title: `The branch ${branch} already exists in the target.` });
  }
  if (sections.length > 0) throw new Refusal(sections);

  printPlan(plan, {
    sourceShort,
    sourceCommit,
    sourceRoot,
    targetRoot: target.root,
    from: options.from,
    baseCommit: target.baseCommit,
    syncPoint,
  });
  if (scan.skipped > 0) process.stdout.write(`Scan: ${scan.skipped} binary files were not scanned.\n`);

  if (!hasChanges) {
    process.stdout.write("The public copy already has these files: nothing to sync.\n");
    return ZERO_EXIT;
  }
  if (!options.apply) {
    process.stdout.write(`Dry run: nothing was changed. Run again with --apply to create the branch ${branch}.\n`);
    return ZERO_EXIT;
  }

  let commitShort;
  try {
    commitShort = apply({
      plan,
      published,
      contents,
      target: target.root,
      baseCommit: target.baseCommit,
      identity: target.identity,
      branch,
      sourceShort,
      sourceCommit,
    });
  } catch (error) {
    process.stderr.write(
      `The sync stopped part-way. The target is on branch ${branch}; inspect it with git status.\n`,
    );
    throw error;
  }
  process.stdout.write(`Committed ${commitShort} on branch ${branch} in ${target.root}. Nothing was pushed.\n`);
  const leftover = git(target.root, "status", ["--porcelain", "-z", "--untracked-files=no"]).split("\0").filter(Boolean);
  if (leftover.length > 0) {
    process.stderr.write(
      `Note: ${leftover.length} tracked files in the target differ from the commit on disk (line-ending settings?).\n`,
    );
  }
  return ZERO_EXIT;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  if (error instanceof Refusal) {
    printRefusal(error);
    process.exitCode = REFUSED_EXIT;
  } else {
    const detail = error?.stderr?.toString().trim().split("\n")[0];
    process.stderr.write(`Unexpected error: ${error?.message?.split("\n")[0]}${detail ? ` (${detail})` : ""}\n`);
    process.exitCode = ERROR_EXIT;
  }
}
