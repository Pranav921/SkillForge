import { sql } from "drizzle-orm";
import type { AppDb } from "../db/client";

export type CapResult = { ok: true; count: number } | { ok: false };

/** The UTC day of an instant, as YYYY-MM-DD. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Takes one provider call from today's budget. This is one SQL statement, so
 * it is atomic: the row is created or incremented only while the count is
 * still below the cap, and the statement returns no row once the cap is
 * reached. With a cap of K and more than K simultaneous callers, exactly K get
 * `ok: true`. A cap of 0 refuses every call.
 */
export async function reserveAiCall(
  db: AppDb,
  cap: number,
  now: Date,
): Promise<CapResult> {
  if (!(cap >= 1)) return { ok: false };
  // Global accounting: no Learner content, so no Learner binding is needed.
  const rows = await db.execute<{ calls: number }>(sql`
    INSERT INTO skillforge.ai_call_counter AS c (day, calls) VALUES (${utcDay(now)}, 1)
    ON CONFLICT (day) DO UPDATE SET calls = c.calls + 1 WHERE c.calls < ${cap}
    RETURNING c.calls AS calls
  `);
  const row = rows[0];
  return row ? { ok: true, count: Number(row.calls) } : { ok: false };
}
