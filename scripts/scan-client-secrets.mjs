// Scans build output that can reach a browser for a sentinel secret value.
//
//   node scripts/scan-client-secrets.mjs <sentinel> [directory ...]
//   (or set SKILLFORGE_SCAN_SENTINEL instead of passing the sentinel)
//
// With explicit directories, every file in them is scanned. By default it
// scans, relative to the working directory:
//   - .next/static: client static assets (every file);
//   - .next/server/app: only the prerendered HTML (*.html) and RSC payload
//     (*.rsc, including *.segments/**) files. The rest of .next/server is
//     server-only code that legitimately reads the key, so it is not scanned.
// Exit codes: 0 = not found, 1 = found (file names are printed, never the
// value), 2 = bad usage or a directory that does not exist.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

const args = process.argv.slice(2);
const fromEnv = process.env.SKILLFORGE_SCAN_SENTINEL;
const sentinel = args.length > 0 ? args.shift() : fromEnv;
const sentToBrowsers = (file) => /\.(html|rsc)$/.test(file);
const targets =
  args.length > 0
    ? args.map((dir) => ({ dir, accept: () => true }))
    : [
        { dir: path.join(".next", "static"), accept: () => true },
        { dir: path.join(".next", "server", "app"), accept: sentToBrowsers },
      ];
const dirs = targets.map((t) => t.dir);

if (!sentinel) {
  console.error("Usage: node scripts/scan-client-secrets.mjs <sentinel> [directory ...]");
  process.exit(2);
}

const needle = Buffer.from(sentinel);
const hits = [];
for (const { dir, accept } of targets) {
  let isDir = false;
  try {
    isDir = statSync(dir).isDirectory();
  } catch {
    // Handled below.
  }
  if (!isDir) {
    console.error(`Not a directory: ${dir}. Build first.`);
    process.exit(2);
  }
  for (const file of walk(dir)) {
    if (accept(file) && readFileSync(file).includes(needle)) hits.push(file);
  }
}

if (hits.length > 0) {
  console.error("Secret sentinel found in client build output:");
  for (const file of hits) console.error(`  ${file}`);
  process.exit(1);
}
console.log(`Sentinel not found in ${dirs.join(", ")}.`);
