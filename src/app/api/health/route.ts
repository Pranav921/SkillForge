import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/server/db/client";

// The daily Vercel cron (vercel.json) calls this, which also keeps a free
// Supabase project from pausing. It says only whether one trivial query ran as
// the application role: no data, version or configuration. Without a matching
// `Authorization: Bearer <CRON_SECRET>` nothing is read.

const answer = (ok: boolean, status: number) =>
  Response.json({ ok }, { status, headers: { "cache-control": "no-store" } });

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  // Reading the header first also keeps the route out of prerendering.
  const sent = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) {
    return answer(false, 401);
  }
  try {
    const rows = await getDatabase().db.execute<{ ok: boolean }>(
      sql`SELECT current_user = 'skillforge_app' AS ok`,
    );
    if (rows[0]?.ok) return answer(true, 200);
  } catch {
    // Driver errors can quote connection details; only the line below is logged.
  }
  console.warn("[skillforge:health] The database check failed.");
  return answer(false, 503);
}
