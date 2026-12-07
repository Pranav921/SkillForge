import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resolveLearner } from "./learner";
import { learner } from "./db/schema";
import { createTestDatabase, type TestDatabase } from "./test-support";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
});

const exists = async () => true;
const resolve = async (id: string) => (await resolveLearner(t.appDb, id, exists))!;

describe("resolveLearner", () => {
  it("creates the Learner on first use, storing only its id and creation time", async () => {
    expect(await t.db.select().from(learner)).toEqual([]);
    const first = await resolve("user-a");
    const second = await resolve("user-a");
    expect(first.id).toBe("user-a");
    expect(second).toEqual(first);
    const rows = await t.db.select().from(learner);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["createdAt", "id"]);
  });

  it("gives each user id its own Learner", async () => {
    expect((await resolve("user-b")).id).toBe("user-b");
    expect((await resolve("user-a")).id).toBe("user-a");
    expect(await t.db.select().from(learner)).toHaveLength(2);
  });

  it("resolves safely under simultaneous first requests", async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => resolve("user-c")));
    expect(new Set(all.map((l) => l.id))).toEqual(new Set(["user-c"]));
    expect(new Set(all.map((l) => l.createdAt.getTime())).size).toBe(1);
    expect(await t.db.select().from(learner)).toHaveLength(3);
  });

  it("does not ask about the account of an existing Learner", async () => {
    const accountExists = vi.fn(async () => false);
    expect((await resolveLearner(t.appDb, "user-a", accountExists))?.id).toBe("user-a");
    expect(accountExists).not.toHaveBeenCalled();
  });

  it("writes nothing for an id whose account is gone", async () => {
    expect(await resolveLearner(t.appDb, "user-gone", async () => false)).toBeNull();
    expect((await t.db.select().from(learner)).map((l) => l.id)).not.toContain("user-gone");
  });

  it("asks about a new id's account with no transaction open", async () => {
    let open: number | undefined;
    await resolveLearner(t.appDb, "user-d", async () => {
      const [row] = await t.pg.admin`SELECT count(*)::int AS open FROM pg_stat_activity
        WHERE datname = current_database() AND state LIKE 'idle in transaction%'`;
      open = row.open;
      return true;
    });
    expect(open).toBe(0);
  });
});
