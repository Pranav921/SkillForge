import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/server/db/client";
import { createTestDatabase, type TestDatabase } from "@/server/test-support";
import { GET } from "./route";

const SECRET = "test-cron-secret-value";
const globalForDb = globalThis as unknown as { skillforgeDatabase?: Database };

async function resetPool() {
  await globalForDb.skillforgeDatabase?.close().catch(() => undefined);
  globalForDb.skillforgeDatabase = undefined;
}

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterEach(async () => {
  await resetPool();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await t.cleanup();
});

function call(authorization?: string) {
  return GET(
    new Request("http://localhost/api/health", {
      headers: authorization ? { authorization } : {},
    }),
  );
}

describe("GET /api/health", () => {
  it("answers only `ok` after a query as skillforge_app, and is not cached", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.appUrl);

    const response = await call(`Bearer ${SECRET}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([undefined, "Bearer wrong", SECRET, `Bearer ${SECRET}x`])(
    "answers 401 to %s without touching the database",
    async (authorization) => {
      vi.stubEnv("CRON_SECRET", SECRET);
      vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.appUrl);

      const response = await call(authorization);

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(globalForDb.skillforgeDatabase).toBeUndefined();
    },
  );

  it("refuses everything while CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
  });

  it("fails, saying nothing, when the connection is not the application role", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.adminUrl);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const response = await call(`Bearer ${SECRET}`);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    expect(warn).toHaveBeenCalledWith("[skillforge:health] The database check failed.");
  });

  it("fails, saying nothing, when the database cannot be reached", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("SKILLFORGE_DATABASE_URL", "postgres://skillforge_app:pw-value@127.0.0.1:1/none");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const response = await call(`Bearer ${SECRET}`);

    expect(response.status).toBe(503);
    expect(await response.text()).toBe('{"ok":false}');
    expect(JSON.stringify(warn.mock.calls)).not.toContain("pw-value");
  });
});
