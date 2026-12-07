import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOCAL_LEARNER_ID, resolveLearner } from "./learner";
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
  it("creates the single local Learner on first use and returns it afterwards", async () => {
    expect(await t.db.select().from(learner)).toEqual([]);
    const first = await resolveLearner(t.appDb);
    const second = await resolveLearner(t.appDb);
    expect(first.id).toBe(LOCAL_LEARNER_ID);
    expect(second).toEqual(first);
    expect(await t.db.select().from(learner)).toHaveLength(1);
  });

  it("still returns the local Learner when another Learner exists", async () => {
    await t.db
      .insert(learner)
      .values({ id: "someone-else", createdAt: new Date() });
    expect((await resolveLearner(t.appDb)).id).toBe(LOCAL_LEARNER_ID);
  });

  it("resolves safely when called concurrently", async () => {
    const fresh = await createTestDatabase();
    try {
      const all = await Promise.all(
        Array.from({ length: 5 }, () => resolveLearner(fresh.appDb)),
      );
      expect(new Set(all.map((l) => l.id))).toEqual(new Set([LOCAL_LEARNER_ID]));
      expect(await fresh.db.select().from(learner)).toHaveLength(1);
    } finally {
      await fresh.cleanup();
    }
  });
});
