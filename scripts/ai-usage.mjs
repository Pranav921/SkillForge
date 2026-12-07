// `npm run ai:usage`: the attempted AI calls (the daily cap's counter) and the
// recorded token usage and estimated cost per UTC day, read from PostgreSQL.
// Read-only: it never creates, migrates or writes anything. It reads with the
// owner/admin connection (SKILLFORGE_DATABASE_ADMIN_URL), because the app role
// has no privilege to read `ai_usage`; the running app never uses that URL.
// Neither the URL nor a driver message is ever printed.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";
import { CA_SETTING, databaseTls, refusalMessage } from "./lib/db-tls.mjs";

const DAYS = 30;
const ATTEMPTED_FOOTER =
  "Attempted calls include failed and cancelled ones, which can still be billed.";
const FOOTER =
  "Estimated from provider-reported tokens and SKILLFORGE_AI_PRICES. Your provider's billing shows the actual charge.";

/** One setting: the environment, else `.env.local`. Only the named one is read. */
function setting(name) {
  let value = process.env[name];
  if (value === undefined) {
    try {
      value = parseEnv(readFileSync(".env.local", "utf8"))[name];
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return value || undefined;
}

/** A sum that stays unknown (null) until something known is added. */
function add(a, b) {
  return a === null ? b : b === null ? a : a + b;
}

const count = (n) => (n === null ? "unknown" : n.toLocaleString("en-US"));

function money({ cost, unpriced }) {
  if (cost === null) return "unknown";
  const known = `$${cost.toFixed(4)}`;
  return unpriced > 0 ? `${known} (unknown for ${unpriced} of the calls)` : known;
}

function line(label, row) {
  return [
    label.padEnd(10),
    // Blank when the daily cap counter has no row for the day.
    (row.attempted === null ? "" : count(row.attempted)).padStart(9),
    String(row.calls).padStart(7),
    count(row.input).padStart(14),
    count(row.output).padStart(15),
    ` ${money(row)}`,
  ].join(" ");
}

function report(rows) {
  const total = rows.reduce(
    (sum, row) => ({
      attempted: add(sum.attempted, row.attempted),
      calls: sum.calls + row.calls,
      input: add(sum.input, row.input),
      output: add(sum.output, row.output),
      cost: add(sum.cost, row.cost),
      unpriced: sum.unpriced + row.unpriced,
      untold: sum.untold + row.untold,
    }),
    { attempted: null, calls: 0, input: null, output: null, cost: null, unpriced: 0, untold: 0 },
  );
  console.log(`AI usage by UTC day (the last ${DAYS} days with calls)\n`);
  console.log("Day        Attempted   Calls   Input tokens   Output tokens  Estimated cost");
  for (const row of rows) console.log(line(row.day, row));
  console.log(line("Total", total));
  if (total.untold > 0) {
    console.log(
      `\nCalls missing a token count: ${total.untold}. They are counted under Calls, but the missing tokens are not in the token figures.`,
    );
  }
}

/** Per UTC day and Learner id (nothing else about the Learner): attempted and recorded calls. */
async function perLearnerRows(tx) {
  const [{ table }] = await tx`SELECT to_regclass('skillforge.ai_learner_counter') IS NOT NULL AS table`;
  if (!table) return [];
  return tx`
    WITH recorded AS (
      SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, learner_id,
        COUNT(*)::int AS calls,
        SUM(estimated_cost_usd)::float8 AS cost,
        (COUNT(*) - COUNT(estimated_cost_usd))::int AS unpriced
      FROM skillforge.ai_usage
      WHERE learner_id IS NOT NULL
      GROUP BY 1, 2
    ),
    keys AS (
      SELECT day, learner_id FROM recorded
      UNION SELECT day, learner_id FROM skillforge.ai_learner_counter
    )
    SELECT keys.day AS day, keys.learner_id AS learner,
      counter.calls AS attempted,
      COALESCE(recorded.calls, 0) AS calls,
      recorded.cost AS cost,
      COALESCE(recorded.unpriced, 0) AS unpriced
    FROM keys
    LEFT JOIN recorded ON recorded.day = keys.day AND recorded.learner_id = keys.learner_id
    LEFT JOIN skillforge.ai_learner_counter AS counter
      ON counter.day = keys.day AND counter.learner_id = keys.learner_id
    ORDER BY keys.day DESC, keys.learner_id
    LIMIT 100`;
}

function reportLearners(rows) {
  console.log("\nPer Learner (Learner ids only; the latest 100 day and Learner pairs)\n");
  console.log("Day        Learner                                Attempted   Calls  Estimated cost");
  for (const r of rows) {
    console.log(
      [
        r.day.padEnd(10),
        String(r.learner).padEnd(38),
        (r.attempted === null ? "" : count(r.attempted)).padStart(9),
        String(r.calls).padStart(7),
        ` ${money(r)}`,
      ].join(" "),
    );
  }
}

async function main() {
  const url = setting("SKILLFORGE_DATABASE_ADMIN_URL");
  if (!url) {
    console.log(
      "SKILLFORGE_DATABASE_ADMIN_URL is not set (see .env.example). Nothing to report.",
    );
    return;
  }
  const tls = databaseTls(url, setting(CA_SETTING));
  if (tls.refused) {
    console.error(refusalMessage(tls.refused, "SKILLFORGE_DATABASE_ADMIN_URL"));
    process.exitCode = 1;
    return;
  }
  const sql = postgres(url, { ...tls, max: 1, prepare: false, connect_timeout: 10, onnotice: () => {} });
  try {
    const rows = await sql.begin("read only", async (tx) => {
      const [{ table }] = await tx`SELECT to_regclass('skillforge.ai_usage') IS NOT NULL AS table`;
      if (!table) return null;
      // A day is listed if it has a recorded call or an attempted one.
      return tx`
        WITH recorded AS (
          SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
            COUNT(*)::int AS calls,
            SUM(input_tokens)::float8 AS input,
            SUM(output_tokens)::float8 AS output,
            SUM(estimated_cost_usd)::float8 AS cost,
            (COUNT(*) - COUNT(estimated_cost_usd))::int AS unpriced,
            (COUNT(*) - COUNT(*) FILTER (
              WHERE input_tokens IS NOT NULL AND output_tokens IS NOT NULL))::int AS untold
          FROM skillforge.ai_usage
          GROUP BY 1
        ),
        days AS (SELECT day FROM recorded UNION SELECT day FROM skillforge.ai_call_counter)
        SELECT days.day AS day,
          counter.calls AS attempted,
          COALESCE(recorded.calls, 0) AS calls,
          recorded.input AS input,
          recorded.output AS output,
          recorded.cost AS cost,
          COALESCE(recorded.unpriced, 0) AS unpriced,
          COALESCE(recorded.untold, 0) AS untold
        FROM days
        LEFT JOIN recorded ON recorded.day = days.day
        LEFT JOIN skillforge.ai_call_counter AS counter ON counter.day = days.day
        ORDER BY days.day DESC
        LIMIT ${DAYS}`;
    });
    if (rows === null) {
      console.log(
        "The database has no AI usage table yet. Nothing to report; run `npm run db:migrate` first.",
      );
      return;
    }
    if (rows.length === 0) console.log("No AI calls are recorded yet.");
    else report([...rows]);
    const learners = await sql.begin("read only", (tx) => perLearnerRows(tx));
    if (learners.length > 0) reportLearners(learners);
    console.log(`\n${ATTEMPTED_FOOTER}\n${FOOTER}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch(() => {
  console.error("Could not read the AI usage database.");
  process.exitCode = 1;
});
