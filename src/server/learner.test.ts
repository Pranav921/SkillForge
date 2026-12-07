import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

describe("resolveLearner", () => {
  it("creates the Learner on first use, storing only its id and creation time", async () => {
    expect(await t.db.select().from(learner)).toEqual([]);
    const first = await resolveLearner(t.appDb, "user-a");
    const second = await resolveLearner(t.appDb, "user-a");
    expect(first.id).toBe("user-a");
    expect(second).toEqual(first);
    const rows = await t.db.select().from(learner);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["createdAt", "id"]);
  });

  it("gives each user id its own Learner", async () => {
    expect((await resolveLearner(t.appDb, "user-b")).id).toBe("user-b");
    expect((await resolveLearner(t.appDb, "user-a")).id).toBe("user-a");
    expect(await t.db.select().from(learner)).toHaveLength(2);
  });

  it("resolves safely under simultaneous first requests", async () => {
    const all = await Promise.all(
      Array.from({ length: 8 }, () => resolveLearner(t.appDb, "user-c")),
    );
    expect(new Set(all.map((l) => l.id))).toEqual(new Set(["user-c"]));
    expect(new Set(all.map((l) => l.createdAt.getTime())).size).toBe(1);
    expect(await t.db.select().from(learner)).toHaveLength(3);
  });
});
