import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as deleteRoute } from "@/app/account/delete/route";
import { ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE } from "@/lib/account";
import { deleteAuthUser, type AuthAdminClient } from "../auth/admin";
import { readTestSession, testSessionValue } from "../auth/test-provider";
import {
  createTestDatabase,
  learnerContext,
  seedLearnerWithAdventure,
  type SeededAdventure,
  type TestDatabase,
} from "../test-support";
import { deleteAccount, getAccountSummary } from "./account";
import { getDashboard } from "./adventures";
import type { UseCaseContext } from "./result";

// Account deletion against real PostgreSQL, as the app role. The Auth Admin API
// is always a fake: nothing reaches a Supabase project.

const SECRET = "sb_secret_SENTINEL_do_not_log";
const SUPABASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.invalid",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-test-key",
  SUPABASE_SECRET_KEY: SECRET,
};

let t: TestDatabase;
let a: UseCaseContext;
let seededA: SeededAdventure;
let seededB: SeededAdventure;
const logged: unknown[] = [];

beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.pg.admin`DELETE FROM skillforge.learner`;
  await t.pg.admin`DELETE FROM skillforge.ai_usage`;
  seededA = await seedLearnerWithAdventure(t.pg.admin, "learner-a");
  seededB = await seedLearnerWithAdventure(t.pg.admin, "learner-b");
  for (const id of [seededA.learnerId, seededB.learnerId]) {
    await t.pg.admin`INSERT INTO skillforge.ai_usage
      (id, created_at, provider, model, call_kind, input_tokens, learner_id)
      VALUES (${`usage-${id}`}, now(), 'fixture', 'm', 'outline', 7, ${id})`;
    await t.pg.admin`INSERT INTO skillforge.ai_learner_counter (learner_id, day, calls)
      VALUES (${id}, '2026-01-01', 3)`;
  }
  a = await learnerContext(t, "learner-a");
  logged.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Every row below a Learner, read by the owner (which bypasses RLS). */
async function rowsOf(ids: SeededAdventure) {
  const one = async (query: PromiseLike<readonly unknown[]>) => [...(await query)];
  const admin = t.pg.admin;
  const [skillA, skillB] = ids.skillIds;
  return {
    learner: await one(admin`SELECT * FROM skillforge.learner WHERE id = ${ids.learnerId}`),
    adventure: await one(admin`SELECT * FROM skillforge.adventure WHERE learner_id = ${ids.learnerId}`),
    skill: await one(admin`SELECT * FROM skillforge.skill WHERE adventure_id = ${ids.adventureId} ORDER BY id`),
    prerequisite: await one(admin`SELECT * FROM skillforge.prerequisite WHERE skill_id IN (${skillA}, ${skillB})`),
    lesson: await one(admin`SELECT * FROM skillforge.lesson WHERE skill_id IN (${skillA}, ${skillB})`),
    questVersion: await one(admin`SELECT * FROM skillforge.quest_version WHERE skill_id IN (${skillA}, ${skillB}) ORDER BY id`),
    attempt: await one(admin`SELECT * FROM skillforge.attempt WHERE id = ${ids.attemptId}`),
    completion: await one(admin`SELECT * FROM skillforge.completion WHERE id = ${ids.completionId}`),
    bossQuest: await one(admin`SELECT * FROM skillforge.boss_quest WHERE adventure_id = ${ids.adventureId}`),
    bossVersion: await one(admin`SELECT * FROM skillforge.boss_quest_version WHERE adventure_id = ${ids.adventureId}`),
    bossAttempt: await one(admin`SELECT * FROM skillforge.boss_attempt WHERE adventure_id = ${ids.adventureId}`),
    bossPart: await one(admin`SELECT * FROM skillforge.boss_part_completion WHERE adventure_id = ${ids.adventureId}`),
    counter: await one(admin`SELECT * FROM skillforge.ai_learner_counter WHERE learner_id = ${ids.learnerId}`),
    usage: await one(admin`SELECT * FROM skillforge.ai_usage WHERE id = ${`usage-${ids.learnerId}`}`),
  };
}

const confirmed = { confirmation: "DELETE" };

function fakeAdmin(deleteUser: AuthAdminClient["auth"]["admin"]["deleteUser"]) {
  const made: [string, string][] = [];
  const createAdmin = (url: string, key: string): AuthAdminClient => {
    made.push([url, key]);
    return { auth: { admin: { deleteUser } } };
  };
  return {
    made,
    remove: (id: string) => deleteAuthUser(id, { env: SUPABASE_ENV, createAdmin }),
  };
}

describe("the runtime connection", () => {
  it("is the `skillforge_app` role, which cannot bypass row-level security", async () => {
    const rows = await a.tx((tx) =>
      tx.execute(sql`SELECT current_user AS role, rolbypassrls AS bypass
        FROM pg_roles WHERE rolname = current_user`),
    );
    expect([...rows]).toEqual([{ role: "skillforge_app", bypass: false }]);
  });
});

describe("account deletion", () => {
  it("removes all of A's rows, keeps A's usage numbers and leaves B untouched", async () => {
    const beforeB = await rowsOf(seededB);
    expect(await getAccountSummary(a)).toEqual({ ok: true, value: { adventureCount: 1 } });
    const deleteUser = vi.fn(async () => ({ error: null }));
    const admin = fakeAdmin(deleteUser);

    expect(await deleteAccount(a, confirmed, { deleteAuthUser: admin.remove })).toEqual({
      ok: true,
      value: null,
    });

    const { usage, ...rest } = await rowsOf(seededA);
    for (const [table, rows] of Object.entries(rest)) expect(rows, table).toEqual([]);
    expect(usage).toMatchObject([{ input_tokens: 7, learner_id: null }]);
    expect(await rowsOf(seededB)).toEqual(beforeB);
    expect(admin.made).toEqual([["https://project.supabase.invalid", SECRET]]);
    expect(deleteUser.mock.calls).toEqual([["learner-a"]]);
    expect(logged).toEqual([]);

    // Signing in again starts empty.
    const again = await learnerContext(t, "learner-a");
    const dashboard = await getDashboard(again);
    expect(dashboard).toMatchObject({ ok: true, value: { adventures: [], totalXp: 0 } });
  });

  it.each([
    ["no word", {}],
    ["another word", { confirmation: "delete" }],
    ["a Learner id", { confirmation: "DELETE", learnerId: "learner-b" }],
  ])("does nothing with %s", async (_name, input) => {
    const before = [await rowsOf(seededA), await rowsOf(seededB)];
    const remove = vi.fn(async () => true);

    const result = await deleteAccount(a, input, { deleteAuthUser: remove });

    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(remove).not.toHaveBeenCalled();
    expect([await rowsOf(seededA), await rowsOf(seededB)]).toEqual(before);
  });

  it.each([
    ["returns an error", async () => ({ error: { code: "unexpected_failure", message: SECRET } })],
    ["throws", async () => Promise.reject(new Error(`bad key ${SECRET}`))],
  ])("reports a retry when the Admin API %s, and the retry completes", async (_name, failing) => {
    const first = await deleteAccount(a, confirmed, { deleteAuthUser: fakeAdmin(failing).remove });

    expect(first).toEqual({
      ok: false,
      error: { code: "account_removal_incomplete", message: ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE },
    });
    expect((await rowsOf(seededA)).adventure).toEqual([]);
    expect(JSON.stringify(logged)).not.toContain(SECRET);

    // The next request re-creates the empty Learner row, as the server does.
    const retry = await learnerContext(t, "learner-a");
    const admin = fakeAdmin(async () => ({ error: null }));
    expect(await deleteAccount(retry, confirmed, { deleteAuthUser: admin.remove })).toMatchObject({
      ok: true,
    });
    expect((await rowsOf(seededA)).learner).toEqual([]);
  });

  it("counts a user who is already gone as removed", async () => {
    const admin = fakeAdmin(async () => ({ error: { code: "user_not_found" } }));
    expect(await admin.remove("learner-a")).toBe(true);
  });

  it("does not claim success without the secret key", async () => {
    const createAdmin = vi.fn();
    const env = { ...SUPABASE_ENV, SUPABASE_SECRET_KEY: "" };
    expect(await deleteAuthUser("learner-a", { env, createAdmin })).toBe(false);
    expect(createAdmin).not.toHaveBeenCalled();
  });

  it("the test provider forgets the user until they sign in again", async () => {
    const env = { SKILLFORGE_AUTH_PROVIDER: "test", SKILLFORGE_AUTH_TEST_ENABLED: "1" };
    const cookie = testSessionValue("Forget Me")!;
    expect(await deleteAuthUser("test-forget-me", { env })).toBe(true);
    expect(readTestSession(cookie)).toBeNull();
    expect(readTestSession(testSessionValue("Forget Me")!)?.id).toBe("test-forget-me");
  });
});

describe("the deletion route", () => {
  const post = (headers: Record<string, string>) =>
    deleteRoute(
      new Request("http://127.0.0.1:3000/account/delete", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", ...headers },
        body: "confirmation=DELETE",
      }),
    );

  it.each([
    ["another origin", { origin: "http://evil.example" }, 403],
    ["no origin", {}, 403],
    ["another content type", { origin: "http://127.0.0.1:3000" }, 415],
  ])("refuses %s before doing anything", async (_name, headers, status) => {
    expect((await post(headers)).status).toBe(status);
    expect((await rowsOf(seededA)).adventure).toHaveLength(1);
  });
});
