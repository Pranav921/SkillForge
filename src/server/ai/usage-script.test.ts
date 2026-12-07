import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aiCallCounter, aiUsage } from "../db/schema";
import {
  createEmptyPgDatabase,
  createTestDatabase,
  makeTempDir,
  removeDir,
  resetAiUsage,
  type TestDatabase,
} from "../test-support";

const SCRIPT = path.join(process.cwd(), "scripts", "ai-usage.mjs");
const ATTEMPTED_FOOTER =
  "Attempted calls include failed and cancelled ones, which can still be billed.";
const FOOTER =
  "Estimated from provider-reported tokens and SKILLFORGE_AI_PRICES. Your provider's billing shows the actual charge.";

let t: TestDatabase;
let dir: string;
beforeAll(async () => {
  t = await createTestDatabase();
  dir = await makeTempDir();
});
afterAll(async () => {
  await t.cleanup();
  await removeDir(dir);
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM ai_usage`);
  await resetAiUsage(t.db);
});

/** Runs the script in a temporary folder, so no real `.env.local` is read. */
function run(url?: string, cwd: string = dir) {
  const env = { ...process.env };
  delete env.SKILLFORGE_DATABASE_ADMIN_URL;
  if (url !== undefined) env.SKILLFORGE_DATABASE_ADMIN_URL = url;
  return spawnSync(process.execPath, [SCRIPT], { cwd, env, encoding: "utf8" });
}

let nextId = 0;
function row(at: string, input: number | null, output: number | null, cost: number | null) {
  return {
    id: `row-${++nextId}`,
    createdAt: new Date(at),
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    callKind: "outline" as const,
    inputTokens: input,
    outputTokens: output,
    estimatedCostUsd: cost,
  };
}

/** The table's lines as columns of text. */
function columns(output: string, label: string) {
  const found = output.split("\n").find((l) => l.startsWith(label));
  return found?.trim().split(/\s{1,}/);
}

describe("npm run ai:usage", () => {
  it("prints each UTC day and the totals, then says they are estimates", async () => {
    await t.db.insert(aiUsage).values([
      row("2026-11-28T00:00:00.000Z", 1000, 2000, 0.022),
      row("2026-11-28T23:59:59.999Z", 500, 100, 0.002),
      row("2026-11-29T10:00:00Z", 300, 400, null),
      row("2026-11-29T11:00:00Z", null, null, null),
      row("2026-11-30T09:00:00Z", null, null, null),
    ]);
    const r = run(t.pg.adminUrl);
    expect(r.status).toBe(0);
    expect(columns(r.stdout, "2026-11-28")).toEqual([
      "2026-11-28", "2", "1,500", "2,100", "$0.0240",
    ]);
    expect(columns(r.stdout, "2026-11-29")).toEqual(["2026-11-29", "2", "300", "400", "unknown"]);
    // A recent day whose only call reported no tokens is still listed.
    expect(columns(r.stdout, "2026-11-30")).toEqual([
      "2026-11-30", "1", "unknown", "unknown", "unknown",
    ]);
    expect(r.stdout).toMatch(/Total\s+5\s+1,800\s+2,500\s+\$0\.0240 \(unknown for 3 of the calls\)/);
    expect(r.stdout).toContain("Calls missing a token count: 2.");
    expect(r.stdout.trimEnd().endsWith(FOOTER)).toBe(true);
  });

  it("shows only the last 30 days with activity", async () => {
    const days = Array.from({ length: 31 }, (_, i) =>
      new Date(Date.UTC(2026, 0, 1 + i * 3)).toISOString(),
    );
    await t.db.insert(aiUsage).values(days.map((d) => row(d, 1, 2, 0.5)));
    const r = run(t.pg.adminUrl);
    expect(r.stdout).not.toContain(days[0].slice(0, 10));
    for (const d of days.slice(1)) expect(r.stdout).toContain(d.slice(0, 10));
    expect(r.stdout).toMatch(/Total\s+30\s+30\s+60\s+\$15\.0000/);
  });

  it("prints each day's attempted calls beside the recorded ones", async () => {
    await t.db.insert(aiUsage).values([
      row("2026-11-28T10:00:00Z", 1000, 2000, 0.022),
      row("2026-11-28T11:00:00Z", 500, 100, 0.002),
    ]);
    await t.db.insert(aiCallCounter).values([
      { day: "2026-11-28", calls: 5 },
      // Every call that day failed or was cancelled, so none is recorded.
      { day: "2026-11-29", calls: 3 },
    ]);
    const r = run(t.pg.adminUrl);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Day\s+Attempted\s+Calls\s+Input tokens/);
    expect(columns(r.stdout, "2026-11-28")).toEqual([
      "2026-11-28", "5", "2", "1,500", "2,100", "$0.0240",
    ]);
    expect(columns(r.stdout, "2026-11-29")).toEqual([
      "2026-11-29", "3", "0", "unknown", "unknown", "unknown",
    ]);
    expect(columns(r.stdout, "Total")).toEqual([
      "Total", "8", "2", "1,500", "2,100", "$0.0240",
    ]);
    expect(r.stdout).toContain(ATTEMPTED_FOOTER);
    expect(r.stdout.trimEnd().endsWith(FOOTER)).toBe(true);
  });

  it("lists each Learner's calls and estimated cost by Learner id only", async () => {
    await t.db.execute(
      sql`INSERT INTO skillforge.learner (id, created_at) VALUES ('learner-a', now()), ('learner-b', now())`,
    );
    await t.db.insert(aiUsage).values([
      { ...row("2026-11-28T10:00:00Z", 10, 20, 0.5), learnerId: "learner-a" },
      { ...row("2026-11-28T11:00:00Z", 10, 20, 0.25), learnerId: "learner-a" },
      { ...row("2026-11-28T12:00:00Z", 10, 20, 0.1), learnerId: "learner-b" },
    ]);
    await t.db.execute(
      sql`INSERT INTO skillforge.ai_learner_counter (day, learner_id, calls)
        VALUES ('2026-11-28', 'learner-a', 3), ('2026-11-28', 'learner-b', 1)`,
    );
    const r = run(t.pg.adminUrl);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Per Learner");
    expect(columns(r.stdout, "2026-11-28 learner-a")).toEqual([
      "2026-11-28", "learner-a", "3", "2", "$0.7500",
    ]);
    expect(columns(r.stdout, "2026-11-28 learner-b")).toEqual([
      "2026-11-28", "learner-b", "1", "1", "$0.1000",
    ]);
  });

  it("says when no call is recorded", () => {
    const r = run(t.pg.adminUrl);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("No AI calls are recorded yet.");
    expect(r.stdout).toContain(FOOTER);
  });

  it("reports an unconfigured database without connecting anywhere", () => {
    // Replaces "a missing database file" and "the default data/skillforge.db".
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("SKILLFORGE_DATABASE_ADMIN_URL is not set");
  });

  it("reads the database URL from .env.local", async () => {
    await t.db.insert(aiUsage).values(row("2026-11-27T10:00:00Z", 7, 8, 0.1));
    const cwd = path.join(dir, "with-env");
    await mkdir(cwd, { recursive: true });
    await writeFile(
      path.join(cwd, ".env.local"),
      `SKILLFORGE_DATABASE_ADMIN_URL="${t.pg.adminUrl}"\n`,
    );
    const r = run(undefined, cwd);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("2026-11-27");
  });

  it("reports a missing table without creating or migrating anything", async () => {
    const empty = await createEmptyPgDatabase();
    try {
      const r = run(empty.adminUrl);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("no AI usage table yet");
      // Nothing was created or migrated: the database still has no tables.
      const owner = postgres(empty.adminUrl, { max: 1, onnotice: () => undefined });
      try {
        const tables = await owner`
          SELECT table_schema, table_name FROM information_schema.tables
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`;
        expect(tables.map((x) => `${x.table_schema}.${x.table_name}`)).toEqual([]);
      } finally {
        await owner.end({ timeout: 5 });
      }
    } finally {
      await empty.cleanup();
    }
  });

  it("prints no URL or password when the database cannot be reached", () => {
    const url = "postgres://someone:hunter2-secret@127.0.0.1:1/nope";
    const r = run(url);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).not.toContain("hunter2-secret");
    expect(r.stdout + r.stderr).not.toContain("127.0.0.1");
  });
});
