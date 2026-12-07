import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { deleteAuthUser } from "./auth/admin";
import { routeContext } from "./auth/route";
import { UnauthenticatedError } from "./auth/unauthenticated";
import type { SignedInUser } from "./auth/user";
import { getSignedInUser, getUseCaseContext, requirePageContext } from "./context";
import type { Database } from "./db/client";
import { learner } from "./db/schema";
import { createTestDatabase, type TestDatabase } from "./test-support";
import { deleteAccount } from "./use-cases/account";

// The session's identity is set here; whether its account still exists is the
// real auth gateway's answer, from the test auth provider.
const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("./auth/session", async (original) => ({
  ...(await original<typeof import("./auth/session")>()),
  getCurrentUser: async () => auth.user as SignedInUser | null,
}));

function useTestProvider() {
  vi.stubEnv("SKILLFORGE_AUTH_PROVIDER", "test");
  vi.stubEnv("SKILLFORGE_AUTH_TEST_ENABLED", "1");
}

const globalForDb = globalThis as unknown as { skillforgeDatabase?: Database };

/** Closes and forgets the cached pool, so the next request opens one from the environment. */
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
});
afterAll(async () => {
  await t.cleanup();
});

describe("getUseCaseContext", () => {
  it("binds the Learner to the verified user id and creates it once", async () => {
    vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.appUrl);
    useTestProvider();
    auth.user = { id: "verified-user", name: "Ada" };

    const contexts = await Promise.all(Array.from({ length: 5 }, () => getUseCaseContext()));

    expect(new Set(contexts.map((c) => c.learner.id))).toEqual(new Set(["verified-user"]));
    expect((await t.db.select().from(learner)).map((l) => l.id)).toEqual(["verified-user"]);
  });

  it("refuses a signed-out request before opening the database", async () => {
    vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.appUrl);
    auth.user = null;

    await expect(getUseCaseContext()).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(globalForDb.skillforgeDatabase).toBeUndefined();
  });

  it("never re-creates the Learner of a deleted account from its leftover session", async () => {
    vi.stubEnv("SKILLFORGE_DATABASE_URL", t.pg.appUrl);
    useTestProvider();
    // A verified token stays valid after its account is deleted.
    auth.user = { id: "test-leaver", name: "Leaver" };
    const rows = async () =>
      (await t.db.select().from(learner)).filter((l) => l.id === "test-leaver");
    const ctx = await getUseCaseContext();
    expect(await rows()).toHaveLength(1);

    const deleted = await deleteAccount(ctx, { confirmation: "DELETE" }, { deleteAuthUser });
    expect(deleted.ok).toBe(true);

    // A Server Action's answer, an API route's, a page's, and the header's.
    await expect(getUseCaseContext()).rejects.toBeInstanceOf(UnauthenticatedError);
    const api = await routeContext();
    expect(api.ok ? 200 : api.response.status).toBe(401);
    await expect(requirePageContext("/account")).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in?next=%2Faccount"),
    });
    expect(await getSignedInUser()).toBeNull();
    expect(await rows()).toEqual([]);
  });

  it("says only that the database is not available when it cannot be reached", async () => {
    await resetPool();
    vi.stubEnv(
      "SKILLFORGE_DATABASE_URL",
      "postgres://skillforge_app:s3cret-password@127.0.0.1:1/skillforge",
    );
    auth.user = { id: "verified-user", name: "Ada" };

    const error = await getUseCaseContext().catch((e: unknown) => e as Error);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("The database is not available.");
    expect((error as Error).message).not.toContain("s3cret-password");
    expect((error as Error).message).not.toContain("127.0.0.1");
  });
});
