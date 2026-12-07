import postgres from "postgres";
import { DEFAULT_TEST_ADMIN_URL, urlForDatabase } from "../src/test-setup/pg-config";

// A small client for the browser tests' own PostgreSQL databases, used to set
// up and inspect data directly (as the owner, which bypasses row-level
// security). The app under test never uses these connections.
//
// The tests name a database by its old logical URL: `file:./data/e2e.db` is the
// no-AI server's database and `file:./data/e2e-ai.db` the fixture-provider
// server's. The shim maps them to `skillforge_e2e` and `skillforge_e2e_ai`
// (created by e2e/reset-db.mjs), turns `?` into numbered parameters and ignores
// SQLite PRAGMAs, so the test helpers stay readable.

export const E2E_DATABASES = {
  default: "skillforge_e2e",
  ai: "skillforge_e2e_ai",
} as const;

export function adminUrl(): string {
  return process.env.SKILLFORGE_TEST_DATABASE_ADMIN_URL || DEFAULT_TEST_ADMIN_URL;
}

type Statement = string | { sql: string; args?: (string | number)[] };

export interface QueryResult {
  rows: Record<string, unknown>[];
  rowsAffected: number;
}

function databaseNameFor(url: string): string {
  return url.includes("e2e-ai") ? E2E_DATABASES.ai : E2E_DATABASES.default;
}

/** SQLite's random ids, and millisecond timestamps, in PostgreSQL terms. */
function translate(statement: Statement): { text: string; params: (string | number)[] } {
  const { sql, args = [] } = typeof statement === "string" ? { sql: statement } : statement;
  const params: (string | number)[] = [];
  let index = 0;
  const text = sql
    .replace(/lower\(hex\(randomblob\(16\)\)\)/g, "md5(random()::text || clock_timestamp()::text)")
    .replace(/\?/g, () => {
      const arg = args[index++];
      params.push(arg);
      // A number this large is a `Date.now()` value.
      return typeof arg === "number" && arg > 1e12
        ? `to_timestamp($${params.length}::float8 / 1000)`
        : `$${params.length}`;
    });
  return { text, params };
}

const isPragma = (s: Statement) => /^\s*PRAGMA\b/i.test(typeof s === "string" ? s : s.sql);

export function createClient({ url }: { url: string }) {
  const sql = postgres(urlForDatabase(adminUrl(), databaseNameFor(url)), {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    onnotice: () => undefined,
    connection: { search_path: "skillforge" },
  });
  const run = async (
    runner: { unsafe: (q: string, p: (string | number)[]) => PromiseLike<unknown> },
    statement: Statement,
  ): Promise<QueryResult> => {
    if (isPragma(statement)) return { rows: [], rowsAffected: 0 };
    const { text, params } = translate(statement);
    const result = (await runner.unsafe(text, params)) as unknown as Record<string, unknown>[] & {
      count: number;
    };
    return { rows: [...result], rowsAffected: result.count ?? 0 };
  };
  return {
    execute: (statement: Statement) => run(sql, statement),
    /** All statements in one transaction. The mode argument is accepted and ignored. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    batch: (statements: Statement[], _mode?: string) =>
      sql.begin(async (tx) => {
        const results: QueryResult[] = [];
        for (const s of statements) results.push(await run(tx, s));
        return results;
      }) as Promise<QueryResult[]>,
    close: () => {
      void sql.end({ timeout: 5 });
    },
  };
}
