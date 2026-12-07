import { describe, expect, it } from "vitest";
import { loadAuthConfig, sessionCookieOptions, type AuthEnv } from "./config";
import { safeNextPath, signInPath } from "./next-path";
import { readTestSession, testSessionValue } from "./test-provider";
import { userFromClaims } from "./user";

const TEST_ENV = { SKILLFORGE_AUTH_PROVIDER: "test", SKILLFORGE_AUTH_TEST_ENABLED: "1" };
const SUPABASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.invalid",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-test-key",
};

function load(env: AuthEnv) {
  const warnings: string[] = [];
  const config = loadAuthConfig(env, { logger: { warn: (m) => warnings.push(m) } });
  return { config, warnings };
}

describe("loadAuthConfig", () => {
  it("honours the test provider only with its flag, locally", () => {
    expect(load({ ...TEST_ENV, NODE_ENV: "development" })).toEqual({
      config: { mode: "test" },
      warnings: [],
    });
  });

  it.each<[string, AuthEnv, RegExp]>([
    ["no flag", { SKILLFORGE_AUTH_PROVIDER: "test" }, /SKILLFORGE_AUTH_TEST_ENABLED=1/],
    ["another flag value", { ...TEST_ENV, SKILLFORGE_AUTH_TEST_ENABLED: "true" }, /ENABLED=1/],
    ["a production build", { ...TEST_ENV, NODE_ENV: "production" }, /production build/],
    ["Vercel", { ...TEST_ENV, VERCEL: "1" }, /hosted/],
    ["a Vercel environment", { ...TEST_ENV, VERCEL_ENV: "preview" }, /hosted/],
    ["another host", { ...TEST_ENV, RENDER: "true" }, /hosted/],
    ["an unknown provider", { SKILLFORGE_AUTH_PROVIDER: "Test" }, /unknown value/],
  ])("refuses and logs the test provider with %s", (_name, env, reason) => {
    // A Supabase project in the same environment is not a fallback.
    const { config, warnings } = load({ ...SUPABASE_ENV, ...env });
    expect(config).toEqual({ mode: "unconfigured" });
    expect(warnings).toEqual([expect.stringMatching(reason)]);
  });

  it("uses Supabase only when both its settings are present", () => {
    expect(load(SUPABASE_ENV).config).toEqual({
      mode: "supabase",
      url: SUPABASE_ENV.NEXT_PUBLIC_SUPABASE_URL,
      publishableKey: SUPABASE_ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    });
    expect(load({}).config).toEqual({ mode: "unconfigured" });
    expect(load({ ...SUPABASE_ENV, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " " }).config).toEqual({
      mode: "unconfigured",
    });
  });
});

describe("session cookie options", () => {
  it("are httpOnly and SameSite=Lax, and Secure outside local development", () => {
    expect(sessionCookieOptions({ NODE_ENV: "development" })).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
    });
    expect(sessionCookieOptions({ NODE_ENV: "production" }).secure).toBe(true);
    expect(sessionCookieOptions({ NODE_ENV: "development", VERCEL: "1" }).secure).toBe(true);
    expect(sessionCookieOptions({}).secure).toBe(true);
  });
});

describe("safeNextPath", () => {
  it.each(["/", "/account", "/adventures/a1/skills/s2", "/adventures/a1?view=graph#top"])(
    "keeps the own path %s",
    (path) => expect(safeNextPath(path)).toBe(path),
  );

  it.each([
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "/\n//evil.example",
    "/..//evil.example",
    "/.//evil.example",
    "javascript:alert(1)",
    "evil.example",
    " /account",
    "",
    `/${"a".repeat(2_000)}`,
    undefined,
    null,
    ["/account"],
  ])("refuses %j", (next) => expect(safeNextPath(next)).toBe("/"));

  it("builds the sign-in address with an encoded own path", () => {
    expect(signInPath("/adventures/a1")).toBe("/sign-in?next=%2Fadventures%2Fa1");
    expect(signInPath("//evil.example")).toBe("/sign-in?next=%2F");
  });
});

describe("the test session", () => {
  it("names a distinct user for each name", () => {
    expect(readTestSession(testSessionValue("Ada Lovelace")!)).toEqual({
      id: "test-ada-lovelace",
      name: "Ada",
    });
    expect(readTestSession(testSessionValue("Grace")!)?.id).toBe("test-grace");
  });

  it("refuses a name that is not allowed", () => {
    for (const name of ["", " ", "a@b.example", "x".repeat(41), "<b>"]) {
      expect(testSessionValue(name)).toBeNull();
    }
  });

  it("refuses a value the server did not sign", () => {
    const [, signature] = testSessionValue("Ada")!.split(".");
    const forged = Buffer.from("Grace").toString("base64url");
    for (const value of [undefined, "", forged, `${forged}.`, `${forged}.${signature}`, "a.b.c"]) {
      expect(readTestSession(value)).toBeNull();
    }
  });
});

describe("userFromClaims", () => {
  const google = { app_metadata: { provider: "google" } };
  const claims = (more: object) => userFromClaims({ sub: "u1", ...google, ...more });
  const user = (name: string) => ({ id: "u1", name, provider: "google" });

  it("takes the id from `sub` and only a first name or an initial", () => {
    expect(claims({ email: "ada@x.example", user_metadata: { full_name: "Ada L" } })).toEqual(
      user("Ada"),
    );
    expect(claims({ email: "ada@x.example" })).toEqual(user("A"));
    expect(claims({ email: "ada@x.example", user_metadata: { name: "ada@x" } })).toEqual(
      user("A"),
    );
  });

  it.each(["google", "github"])("accepts a %s account", (provider) => {
    expect(userFromClaims({ sub: "u1", app_metadata: { provider } })).toMatchObject({
      id: "u1",
      provider,
    });
  });

  it.each([
    { sub: "u1", app_metadata: { provider: "email" } },
    { sub: "u1", app_metadata: { provider: "phone" } },
    { sub: "u1", app_metadata: {} },
    { sub: "u1" },
    // Only `app_metadata`, which the account holder cannot edit, counts.
    { sub: "u1", user_metadata: { provider: "google" } },
  ])("is signed out without Google or GitHub: %j", (other) =>
    expect(userFromClaims(other)).toBeNull(),
  );

  it.each([
    null,
    {},
    { sub: "" },
    { sub: 5 },
    { sub: "x".repeat(101) },
    { sub: "u1", is_anonymous: true },
  ])("is signed out for %j", (bad) =>
    // With an accepted provider, so each case fails for its own reason.
    expect(userFromClaims(bad && { ...google, ...bad })).toBeNull(),
  );
});
