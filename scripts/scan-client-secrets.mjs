// Scans build output that can reach a browser for a sentinel secret value.
//
//   node scripts/scan-client-secrets.mjs --build        (npm run scan:secrets)
//   node scripts/scan-client-secrets.mjs <sentinel> [directory ...]
//   (or set SKILLFORGE_SCAN_SENTINEL instead of passing the sentinel)
//
// `--build` runs a production build with a sentinel value in every secret
// setting (it wins over any real value in the environment or an .env file) and
// scans the output for all of them.
//
// With explicit directories, every file in them is scanned. By default it
// scans, relative to the working directory:
//   - .next/static: client static assets (every file);
//   - .next/server/app: only the prerendered HTML (*.html) and RSC payload
//     (*.rsc, including *.segments/**) files. The rest of .next/server is
//     server-only code that legitimately reads the key, so it is not scanned.
// Exit codes: 0 = not found, 1 = found (file names are printed, never the
// value), 2 = bad usage, a failed build or a directory that does not exist.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

/** A build with sentinel secrets. Returns the sentinels by setting name. */
function buildWithSentinels() {
  const mark = (name) => `SENTINEL-${name}-${randomUUID()}`;
  const sentinels = {
    SKILLFORGE_DATABASE_ADMIN_URL: mark("admin-url"),
    SKILLFORGE_APP_DB_PASSWORD: mark("app-password"),
    SUPABASE_SECRET_KEY: mark("supabase-secret"),
    CRON_SECRET: mark("cron"),
    SKILLFORGE_ANTHROPIC_API_KEY: mark("anthropic"),
    SKILLFORGE_GEMINI_API_KEY: mark("gemini"),
  };
  const env = {
    ...process.env,
    ...sentinels,
    // The two database URLs carry a sentinel as their password. Nothing connects.
    SKILLFORGE_DATABASE_ADMIN_URL: `postgres://postgres:${sentinels.SKILLFORGE_DATABASE_ADMIN_URL}@127.0.0.1:1/postgres`,
    SKILLFORGE_DATABASE_URL: `postgres://skillforge_app:${sentinels.SKILLFORGE_APP_DB_PASSWORD}@127.0.0.1:1/postgres`,
    SKILLFORGE_AI_PROVIDER: "none",
    SKILLFORGE_DIST_DIR: ".next",
  };
  const next = path.join("node_modules", "next", "dist", "bin", "next");
  const build = spawnSync(process.execPath, [next, "build"], { env, stdio: "inherit" });
  if (build.status !== 0) {
    console.error("The build failed, so nothing was scanned.");
    process.exit(2);
  }
  return sentinels;
}

const args = process.argv.slice(2);
const building = args[0] === "--build";
const sentinels = building
  ? buildWithSentinels()
  : { sentinel: args.length > 0 ? args.shift() : process.env.SKILLFORGE_SCAN_SENTINEL };
if (building) args.shift();
const sentToBrowsers = (file) => /\.(html|rsc)$/.test(file);
const targets =
  args.length > 0
    ? args.map((dir) => ({ dir, accept: () => true }))
    : [
        { dir: path.join(".next", "static"), accept: () => true },
        { dir: path.join(".next", "server", "app"), accept: sentToBrowsers },
      ];
const dirs = targets.map((t) => t.dir);

if (!Object.values(sentinels).every(Boolean)) {
  console.error("Usage: node scripts/scan-client-secrets.mjs --build | <sentinel> [directory ...]");
  process.exit(2);
}

const needles = Object.entries(sentinels).map(([name, value]) => [name, Buffer.from(value)]);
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
    if (!accept(file)) continue;
    const content = readFileSync(file);
    for (const [name, needle] of needles) {
      if (content.includes(needle)) hits.push(building ? `${file} (${name})` : file);
    }
  }
}

if (hits.length > 0) {
  console.error("Secret sentinel found in client build output:");
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
const what = building ? `No sentinel of ${Object.keys(sentinels).join(", ")}` : "Sentinel not found";
console.log(`${what} in ${dirs.join(", ")}.`);
