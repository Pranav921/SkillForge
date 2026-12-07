import { rootCertificates } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadAiConfig } from "./ai/config";
import { loadAuthConfig } from "./auth/config";
import { requirePageContext, getUseCaseContext } from "./context";
import {
  checkRuntimeConfig,
  configProblems,
  REQUIRED_SETTINGS,
  requireRuntimeConfig,
} from "./runtime-config";

const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("./auth/session", () => ({ getCurrentUser: async () => auth.user }));

const GOOD: Record<string, string> = {
  NODE_ENV: "production",
  SKILLFORGE_DATABASE_URL: "postgres://skillforge_app.abc123:pw-value@pooler.invalid:6543/postgres",
  SKILLFORGE_DATABASE_CA_CERT: rootCertificates[0],
  NEXT_PUBLIC_SUPABASE_URL: "https://abc123.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test-value",
  SUPABASE_SECRET_KEY: "test-secret-value",
  CRON_SECRET: "test-cron-secret-value",
};

function check(env: Record<string, string | undefined>) {
  const lines: string[] = [];
  const problems = checkRuntimeConfig({
    env,
    logger: { warn: (line) => lines.push(line) },
    logged: new Set(),
  });
  return { problems, lines };
}

afterEach(() => {
  vi.unstubAllEnvs();
  auth.user = null;
});

describe("production configuration check", () => {
  it("accepts a complete configuration and logs nothing", () => {
    expect(check(GOOD)).toEqual({ problems: [], lines: [] });
  });

  it.each(REQUIRED_SETTINGS)("reports a missing %s by name, in one line", (name) => {
    for (const value of [undefined, "", "   "]) {
      const { problems, lines } = check({ ...GOOD, [name]: value });
      expect(problems).toEqual([name]);
      expect(lines).toEqual([`[skillforge:config] ${name} is missing or malformed.`]);
    }
  });

  it.each([
    ["SKILLFORGE_DATABASE_URL", "not a url"],
    ["SKILLFORGE_DATABASE_URL", "https://skillforge_app:pw@db.invalid/postgres"],
    // An owner login would bypass row-level security.
    ["SKILLFORGE_DATABASE_URL", "postgres://postgres:owner-pw@db.invalid:5432/postgres"],
    // A hosted database is never reached unencrypted.
    [
      "SKILLFORGE_DATABASE_URL",
      "postgres://skillforge_app:pw@db.invalid:6543/postgres?sslmode=disable",
    ],
    ["NEXT_PUBLIC_SUPABASE_URL", "abc123.supabase.co"],
    ["NEXT_PUBLIC_SUPABASE_URL", "http://abc123.supabase.co"],
    ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_pasted-here"],
    ["SUPABASE_SECRET_KEY", "sb_publishable_pasted-here"],
    ["SUPABASE_SECRET_KEY", "two words"],
    ["CRON_SECRET", "too-short"],
  ])("reports a malformed %s without its value", (name, value) => {
    const { problems, lines } = check({ ...GOOD, [name]: value });
    expect(problems).toEqual([name]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(name);
    expect(lines[0]).not.toContain(value);
  });

  it("reports a hosted database without a usable certificate by that setting, in one line", () => {
    for (const value of [undefined, "", "garbage-value"]) {
      const { problems, lines } = check({ ...GOOD, SKILLFORGE_DATABASE_CA_CERT: value });
      expect(problems).toEqual(["SKILLFORGE_DATABASE_CA_CERT"]);
      expect(lines).toEqual([
        "[skillforge:config] SKILLFORGE_DATABASE_CA_CERT is missing or malformed.",
      ]);
    }
  });

  it("needs no certificate for a loopback database", () => {
    const env = {
      ...GOOD,
      SKILLFORGE_DATABASE_URL: "postgres://skillforge_app:pw@127.0.0.1:54329/postgres",
      SKILLFORGE_DATABASE_CA_CERT: undefined,
    };
    expect(check(env)).toEqual({ problems: [], lines: [] });
  });

  it("logs each line once however often it is checked", () => {
    const lines: string[] = [];
    const options = {
      env: { ...GOOD, CRON_SECRET: "" },
      logger: { warn: (line: string) => lines.push(line) },
      logged: new Set<string>(),
    };
    expect(() => requireRuntimeConfig(options)).toThrow("The server is not configured.");
    expect(() => requireRuntimeConfig(options)).toThrow();
    expect(lines).toHaveLength(1);
  });

  it("warns that the admin URL must not be at runtime, without refusing", () => {
    const url = "postgres://postgres:owner-pw@db.invalid:5432/postgres";
    const { problems, lines } = check({ ...GOOD, SKILLFORGE_DATABASE_ADMIN_URL: url });
    expect(problems).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("SKILLFORGE_DATABASE_ADMIN_URL");
    expect(lines[0]).toContain("must not be there");
    expect(lines[0]).not.toContain("owner-pw");
  });

  it("checks nothing outside a production build", () => {
    expect(configProblems({})).toEqual([...REQUIRED_SETTINGS]);
    expect(check({ NODE_ENV: "development" })).toEqual({ problems: [], lines: [] });
  });

  it("still refuses the test auth provider and the fixture AI provider there", () => {
    const quiet = { warn: () => undefined };
    const env = {
      ...GOOD,
      SKILLFORGE_AUTH_PROVIDER: "test",
      SKILLFORGE_AUTH_TEST_ENABLED: "1",
      SKILLFORGE_AI_PROVIDER: "fixture",
      SKILLFORGE_AI_FIXTURE_ENABLED: "1",
    };
    expect(loadAuthConfig(env, { logger: quiet })).toEqual({ mode: "unconfigured" });
    expect(loadAiConfig(env, { logger: quiet }).available).toBe(false);
  });
});

describe("protected requests on a misconfigured production server", () => {
  function misconfigured() {
    for (const [name, value] of Object.entries(GOOD)) vi.stubEnv(name, value);
    vi.stubEnv("SKILLFORGE_DATABASE_ADMIN_URL", "");
    vi.stubEnv("CRON_SECRET", "");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  }

  it("fails a protected page instead of sending the visitor to sign in", async () => {
    misconfigured();
    await expect(requirePageContext("/account")).rejects.toThrow("The server is not configured.");
  });

  it("fails a signed-in request before the database is opened", async () => {
    misconfigured();
    auth.user = { id: "verified-user", name: "Ada" };
    await expect(getUseCaseContext()).rejects.toThrow("The server is not configured.");
    expect((globalThis as { skillforgeDatabase?: unknown }).skillforgeDatabase).toBeUndefined();
  });
});
