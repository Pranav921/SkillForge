import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import { PG_MIGRATIONS_DIR, runPgMigrations } from "../../../scripts/lib/pg-migrate.mjs";
import { createEmptyPgDatabase } from "../test-support";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

async function emptyDatabase() {
  const db = await createEmptyPgDatabase();
  cleanups.push(db.cleanup);
  return db;
}

async function query<T>(url: string, run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const committedFiles = async () =>
  (await readdir(PG_MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();

describe("PostgreSQL migrations", () => {
  it("has one migrations directory, holding the baseline and the later migrations", async () => {
    // Replaces the SQLite-era check that the two sets of files stayed apart.
    expect(path.basename(PG_MIGRATIONS_DIR)).toBe("pg-migrations");
    expect(await committedFiles()).toEqual([
      "0001_baseline.sql",
      "0002_rls_policy_performance.sql",
      "0003_ai_usage_controls.sql",
    ]);
  });

  it("migrates a fresh database, and a second run applies nothing", async () => {
    const db = await emptyDatabase();
    const files = await committedFiles();
    expect(await runPgMigrations(db.adminUrl)).toEqual(files);
    expect(await runPgMigrations(db.adminUrl)).toEqual([]);

    const recorded = await query(db.adminUrl, (sql) =>
      sql`SELECT name FROM skillforge._migration ORDER BY name`,
    );
    expect(recorded.map((r) => r.name)).toEqual(files);
    const tables = await query(db.adminUrl, (sql) =>
      sql`SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'skillforge'`,
    );
    expect(tables[0].n).toBe(18); // 17 application tables + _migration
  });

  it("two simultaneous runs apply each file exactly once", async () => {
    const db = await emptyDatabase();
    const files = await committedFiles();
    const results = await Promise.all([runPgMigrations(db.adminUrl), runPgMigrations(db.adminUrl)]);
    expect(results.flat().sort()).toEqual(files);
    expect(results.filter((r) => r.length > 0)).toHaveLength(1);
    const recorded = await query(db.adminUrl, (sql) => sql`SELECT name FROM skillforge._migration`);
    expect(recorded).toHaveLength(files.length);
  });

  it("applies each file and its record in one transaction", async () => {
    const db = await emptyDatabase();
    const dir = await mkdtemp(path.join(tmpdir(), "skillforge-pg-migrations-"));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    await writeFile(path.join(dir, "0001_first.sql"), "CREATE TABLE skillforge.t1 (x int);");
    await writeFile(
      path.join(dir, "0002_broken.sql"),
      "CREATE TABLE skillforge.t2 (x int); SELECT 1/0;",
    );
    await expect(runPgMigrations(db.adminUrl, dir)).rejects.toThrow();

    const state = await query(db.adminUrl, async (sql) => ({
      recorded: (await sql`SELECT name FROM skillforge._migration`).map((r) => r.name),
      tables: (
        await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'skillforge' AND tablename IN ('t1', 't2')`
      ).map((r) => r.tablename),
    }));
    expect(state).toEqual({ recorded: ["0001_first.sql"], tables: ["t1"] });
  });

  it("the migrate command refuses to start without the URL", () => {
    const env = { ...process.env };
    delete env.SKILLFORGE_DATABASE_ADMIN_URL;
    const result = spawnSync(process.execPath, ["scripts/db-migrate.mjs"], { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("SKILLFORGE_DATABASE_ADMIN_URL");
  });

  it("the commands never print a URL or password when the connection fails", () => {
    const env = {
      ...process.env,
      // Nothing listens on port 1.
      SKILLFORGE_DATABASE_ADMIN_URL: "postgres://someadmin:not-a-real-secret-123@127.0.0.1:1/somedb",
      SKILLFORGE_APP_DB_PASSWORD: "app-password-not-real-456",
    };
    for (const script of ["scripts/db-migrate.mjs", "scripts/db-setup-app-role.mjs"]) {
      const result = spawnSync(process.execPath, [script], { env, encoding: "utf8" });
      expect(result.status, script).toBe(1);
      const output = `${result.stdout}${result.stderr}`;
      for (const secret of ["not-a-real-secret-123", "app-password-not-real-456", "someadmin", "somedb", "127.0.0.1"]) {
        expect(output, script).not.toContain(secret);
      }
    }
  });
});
