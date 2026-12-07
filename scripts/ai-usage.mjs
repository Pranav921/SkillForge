// `npm run ai:usage`: the attempted AI calls (the daily cap's counter) and the
// recorded token usage and estimated cost per UTC day, read from PostgreSQL.
// Read-only: it never creates, migrates or writes anything. It reads with the
// owner/admin connection (SKILLFORGE_DATABASE_ADMIN_URL), because the app role
// has no privilege to read `ai_usage`; the running app never uses that URL.
// Neither the URL nor a driver message is ever printed.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";

const DAYS = 30;
const ATTEMPTED_FOOTER =
  "Attempted calls include failed and cancelled ones, which can still be billed.";
const FOOTER =
  "Estimated from provider-reported tokens and SKILLFORGE_AI_PRICES. Your provider's billing shows the actual charge.";

/** The admin URL: the environment, else `.env.local`. Only this setting is read. */
function adminUrl() {
  let url = process.env.SKILLFORGE_DATABASE_ADMIN_URL;
  if (url === undefined) {
    try {
      url = parseEnv(readFileSync(".env.local", "utf8")).SKILLFORGE_DATABASE_ADMIN_URL;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return url || undefined;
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

async function main() {
  const url = adminUrl();
  if (!url) {
    console.log(
      "SKILLFORGE_DATABASE_ADMIN_URL is not set (see .env.example). Nothing to report.",
    );
    return;
  }
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10, onnotice: () => {} });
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
    console.log(`\n${ATTEMPTED_FOOTER}\n${FOOTER}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch(() => {
  console.error("Could not read the AI usage database.");
  process.exitCode = 1;
});
