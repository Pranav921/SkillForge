// `npm run db:migrate`: applies pending PostgreSQL migration files using
// SKILLFORGE_DATABASE_ADMIN_URL (the owner/admin connection). Run by a
// developer or a manually triggered job, never by the app. Prints only file
// names and counts.
import { CA_SETTING, databaseTls, refusalMessage } from "./lib/db-tls.mjs";
import { describeError, runPgMigrations } from "./lib/pg-migrate.mjs";

const url = process.env.SKILLFORGE_DATABASE_ADMIN_URL;
if (!url) {
  console.error(
    "SKILLFORGE_DATABASE_ADMIN_URL is not set. Set it to the owner/admin connection URL (see .env.example).",
  );
  process.exit(1);
}
const { refused } = databaseTls(url, process.env[CA_SETTING]);
if (refused) {
  console.error(refusalMessage(refused, "SKILLFORGE_DATABASE_ADMIN_URL"));
  process.exit(1);
}

try {
  const applied = await runPgMigrations(url);
  for (const file of applied) console.log(`applied ${file}`);
  console.log(
    applied.length === 0
      ? "No pending migrations."
      : `Applied ${applied.length} migration${applied.length === 1 ? "" : "s"}.`,
  );
} catch (error) {
  console.error(`Migration failed (${describeError(error)}). No URL or SQL is printed.`);
  process.exit(1);
}
