// The test-only auth provider's session: a signed, httpOnly cookie naming a
// test user. It is used only when `loadAuthConfig` allows the `test` provider.

import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SignedInUser } from "./user";

export const TEST_SESSION_COOKIE = "skillforge_test_session";

const NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,39}$/;

const globalForKey = globalThis as unknown as {
  skillforgeTestAuthSeed?: string;
  skillforgeForgottenTestUsers?: Set<string>;
};

/** Ids of deleted test users, whose old cookies no longer sign anyone in. */
const forgotten = () => (globalForKey.skillforgeForgottenTestUsers ??= new Set());
const idFor = (name: string) => `test-${name.toLowerCase().replaceAll(" ", "-")}`;

/** The test provider's equivalent of deleting an Auth user. */
export function forgetTestUser(id: string): void {
  forgotten().add(id);
}

/** The test provider's equivalent of asking Auth whether a user still exists. */
export function testUserExists(id: string): boolean {
  return !forgotten().has(id);
}

/**
 * Derived from the database URL (a server secret) so a dev server restart keeps
 * its test sessions; random for each process when there is none.
 */
function signature(payload: string): Buffer {
  const seed =
    process.env.SKILLFORGE_DATABASE_URL ||
    (globalForKey.skillforgeTestAuthSeed ??= randomBytes(32).toString("hex"));
  return createHmac("sha256", `skillforge-test-auth\n${seed}`).update(payload).digest();
}

/** The cookie value for a test user, or null for a name that is not allowed. */
export function testSessionValue(name: string): string | null {
  const trimmed = name.trim();
  if (!NAME.test(trimmed)) return null;
  // Signing in again makes the user anew.
  forgotten().delete(idFor(trimmed));
  const payload = Buffer.from(trimmed).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}

export function readTestSession(value: string | undefined): SignedInUser | null {
  const [payload, given, extra] = value?.split(".") ?? [];
  if (!payload || !given || extra !== undefined) return null;
  const expected = signature(payload);
  const actual = Buffer.from(given, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const name = Buffer.from(payload, "base64url").toString();
  if (!NAME.test(name) || forgotten().has(idFor(name))) return null;
  return { id: idFor(name), name: name.split(" ")[0] };
}
