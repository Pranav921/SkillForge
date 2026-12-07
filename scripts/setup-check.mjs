// `npm run setup:check`: which required settings are present in this
// environment (names only, never values) and whether the database is reachable
// as `skillforge_app` with row-level security active. It reads no Learner data
// and writes nothing. Exit code 0 only when everything is in place.
import postgres from "postgres";
import { CA_SETTING, databaseTls, isHostedUrl, refusalMessage } from "./lib/db-tls.mjs";
import { describeError } from "./lib/pg-migrate.mjs";

// The same list as REQUIRED_SETTINGS in src/server/runtime-config.ts (tested).
const REQUIRED = [
  "SKILLFORGE_DATABASE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "CRON_SECRET",
];

const present = (name) => Boolean(process.env[name]?.trim());
let ok = true;

console.log("Required settings:");
for (const name of REQUIRED) {
  console.log(`  ${present(name) ? "present" : "MISSING"}  ${name}`);
  if (!present(name)) ok = false;
}
// Needed for a hosted database only. Whether its absence is a failure is the
// TLS rule's call, in the database check below.
if (present("SKILLFORGE_DATABASE_URL") && isHostedUrl(process.env.SKILLFORGE_DATABASE_URL.trim())) {
  console.log(`  ${present(CA_SETTING) ? "present" : "MISSING"}  ${CA_SETTING}`);
}
if (present("SKILLFORGE_DATABASE_ADMIN_URL")) {
  console.log(
    "Note: SKILLFORGE_DATABASE_ADMIN_URL is set. It is for db:migrate and db:setup-app-role only; never give it to the running app.",
  );
}

function fail(message) {
  console.log(`Database: ${message}`);
  ok = false;
}

async function checkDatabase(url) {
  const tls = databaseTls(url, process.env[CA_SETTING]);
  if (tls.refused) return fail(refusalMessage(tls.refused, "SKILLFORGE_DATABASE_URL"));
  let sql;
  try {
    sql = postgres(url, { ...tls, max: 1, prepare: false, connect_timeout: 10, onnotice: () => {} });
    const [row] = await sql`
      SELECT current_user AS role,
        (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypasses,
        count(c.oid)::int AS tables,
        (count(c.oid) FILTER (WHERE NOT c.relrowsecurity))::int AS unprotected,
        bool_and(row_security_active(c.oid)) AS active
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'skillforge' AND c.relkind = 'r'`;
    if (row.role !== "skillforge_app") return fail("reachable, but NOT as skillforge_app.");
    if (row.tables === 0) return fail("reachable, but the tables are missing. Run db:migrate.");
    if (row.bypasses || row.unprotected > 0 || !row.active) {
      return fail("reachable as skillforge_app, but row-level security is NOT active.");
    }
    console.log("Database: reachable as skillforge_app, row-level security active.");
  } catch (error) {
    fail(`not reachable (${describeError(error)}).`);
  } finally {
    await sql?.end({ timeout: 5 });
  }
}

if (present("SKILLFORGE_DATABASE_URL")) {
  await checkDatabase(process.env.SKILLFORGE_DATABASE_URL.trim());
} else {
  fail("not checked: SKILLFORGE_DATABASE_URL is not set.");
}

process.exitCode = ok ? 0 : 1;
