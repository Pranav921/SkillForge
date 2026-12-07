import { sql } from "drizzle-orm";
import type { RunInTx } from "./daily-cap";

// Database leases for AI work, so the limits hold across serverless instances:
//   * a concurrency slot per running generation (per Learner and in total)
//   * a content lease per Skill or Boss Quest being written (single-flight)
// Both expire on their own, so a function that timed out frees what it held.
// Only `SECURITY DEFINER` functions touch the tables; the Learner is the one the
// transaction is bound to.

/** A held lease. Releasing never throws; an unreleased lease simply expires. */
export interface Lease {
  release(): Promise<void>;
}

/**
 * How long a lease lasts: two provider calls (a first and one repair) at the AI
 * timeout, plus a margin for saving. A function that timed out frees its lease
 * no later than this.
 */
export function leaseSeconds(timeoutMs: number): number {
  return Math.ceil((2 * timeoutMs) / 1000) + 15;
}

function lease(run: RunInTx, key: string, token: string): Lease {
  let released = false;
  return {
    async release() {
      if (released) return;
      released = true;
      try {
        await run((tx) => tx.execute(sql`SELECT skillforge.ai_release_lease(${key}, ${token})`));
      } catch {
        // It expires by itself.
      }
    },
  };
}

/** A concurrency slot, or null when the Learner or the site is at its limit. */
export async function acquireSlot(
  run: RunInTx,
  limits: { perLearner: number; total: number; timeoutMs: number },
): Promise<Lease | null> {
  const rows = await run((tx) =>
    tx.execute<{ token: string | null }>(sql`
      SELECT skillforge.ai_acquire_slot(
        ${limits.perLearner}, ${limits.total}, ${leaseSeconds(limits.timeoutMs)}) AS token`),
  );
  const token = rows[0]?.token;
  return token ? lease(run, `slot:${token}`, token) : null;
}

/** The lease on one piece of content (`skill:<id>`, `boss:<id>`), or null while another holds it. */
export async function acquireContentLease(
  run: RunInTx,
  key: string,
  timeoutMs: number,
): Promise<Lease | null> {
  const rows = await run((tx) =>
    tx.execute<{ token: string | null }>(sql`
      SELECT skillforge.ai_acquire_content_lease(${key}, ${leaseSeconds(timeoutMs)}) AS token`),
  );
  const token = rows[0]?.token;
  return token ? lease(run, key, token) : null;
}
