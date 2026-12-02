// Runs before a Playwright web server starts: browser tests always begin on
// a fresh database. The tests use their own files, never the development one.
// Usage: node e2e/reset-db.mjs data/<name>.db
import { rmSync } from "node:fs";

const file = process.argv[2];
if (!file || !/^data\/e2e[\w-]*\.db$/.test(file)) {
  console.error("Usage: node e2e/reset-db.mjs data/e2e<name>.db");
  process.exit(1);
}

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  rmSync(`${file}${suffix}`, { force: true });
}
