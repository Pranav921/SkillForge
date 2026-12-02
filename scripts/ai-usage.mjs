// `npm run ai:usage`: the attempted AI calls (the daily cap's counter) and the
// recorded token usage and estimated cost per UTC day.
// Read-only: it never creates, migrates or writes a database.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createClient } from "@libsql/client";

/** The same default as `src/server/db/client.ts`. */
const DEFAULT_DATABASE_URL = "file:./data/skillforge.db";
const DAYS = 30;
const ATTEMPTED_FOOTER =
  "Attempted calls include failed and cancelled ones, which can still be billed.";
const FOOTER =
  "Estimated from provider-reported tokens and SKILLFORGE_AI_PRICES. Your provider's billing shows the actual charge.";

/** The app's database URL: the environment, else `.env.local`, else the default. */
function databaseUrl() {
  let url = process.env.SKILLFORGE_DATABASE_URL;
  if (url === undefined) {
    try {
      // Only this one setting is read; the file's other values are not used.
      url = parseEnv(readFileSync(".env.local", "utf8")).SKILLFORGE_DATABASE_URL;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return url || DEFAULT_DATABASE_URL;
}

function databaseFile(url) {
  const bare = url.split("?")[0];
  const rest = bare.slice("file:".length);
  return rest.startsWith("//") ? fileURLToPath(bare) : decodeURIComponent(rest);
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
  const url = databaseUrl();
  if (!url.startsWith("file:")) {
    console.log("Only file: database URLs are supported. Nothing to report.");
    return;
  }
  const file = databaseFile(url);
  // Checked first, because opening a missing file would create it.
  if (!existsSync(file)) {
    console.log(`No database found at ${file}. Nothing to report.`);
    return;
  }
  const client = createClient({ url, concurrency: 1 });
  try {
    await client.execute("PRAGMA query_only = ON");
    const table = await client.execute(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ai_usage'",
    );
    if (table.rows.length === 0) {
      console.log(
        `The database at ${file} has no AI usage table yet. Nothing to report; the app adds the table when it next opens the database.`,
      );
      return;
    }
    // A day is listed if it has a recorded call or an attempted one. The
    // counter's table is older than `ai_usage`, so it exists here too.
    const result = await client.execute(`
      WITH recorded AS (
        SELECT date(created_at / 1000, 'unixepoch') AS day,
          COUNT(*) AS calls,
          SUM(input_tokens) AS input,
          SUM(output_tokens) AS output,
          SUM(estimated_cost_usd) AS cost,
          COUNT(*) - COUNT(estimated_cost_usd) AS unpriced,
          COUNT(*) - COUNT(input_tokens + output_tokens) AS untold
        FROM ai_usage
        GROUP BY day
      ),
      days AS (SELECT day FROM recorded UNION SELECT day FROM ai_call_counter)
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
      LEFT JOIN ai_call_counter AS counter ON counter.day = days.day
      ORDER BY days.day DESC
      LIMIT ${DAYS}
    `);
    if (result.rows.length === 0) console.log("No AI calls are recorded yet.");
    else report(result.rows);
    console.log(`\n${ATTEMPTED_FOOTER}\n${FOOTER}`);
  } finally {
    client.close();
  }
}

main().catch(() => {
  console.error("Could not read the AI usage database.");
  process.exitCode = 1;
});
