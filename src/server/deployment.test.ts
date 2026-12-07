import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";
import { TEST_APP_ROLE_PASSWORD } from "../test-setup/pg-config";
import { REQUIRED_SETTINGS } from "./runtime-config";
import { createTestDatabase, type TestDatabase } from "./test-support";

// What a deployment depends on: route settings, the cron entry, the CI and
// migration workflows (read as text), response headers and `setup:check`.

const run = promisify(execFile);
const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replaceAll("\r\n", "\n");

describe("Vercel runtime settings", () => {
  it.each([
    "src/app/api/adventures/generate/route.ts",
    "src/app/api/skills/regenerate-quest/route.ts",
    "src/app/adventures/[adventureId]/skills/[skillId]/page.tsx",
    "src/app/adventures/[adventureId]/boss/page.tsx",
  ])("gives %s 300 seconds", (file) => {
    expect(read(file)).toMatch(/^export const maxDuration = 300;$/m);
  });

  it("sets the runtime of no route", () => {
    const withRuntime = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => /^export const runtime\b/m.test(read(path.join("src", file))));
    expect(withRuntime).toEqual([]);
  });

  it("has only the daily health cron in vercel.json", () => {
    expect(JSON.parse(read("vercel.json"))).toEqual({
      crons: [{ path: "/api/health", schedule: "0 6 * * *" }],
    });
  });
});

describe("security headers", () => {
  afterEach(() => vi.unstubAllEnvs());

  const keys = async () => (await nextConfig.headers!())[0].headers.map((h) => h.key);
  const KEPT = [
    "X-Frame-Options",
    "Content-Security-Policy",
    "X-Content-Type-Options",
    "Referrer-Policy",
  ];

  it("adds HSTS in production and keeps the others", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await keys()).toEqual([...KEPT, "Strict-Transport-Security"]);
  });

  it("sends no HSTS from a development server", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await keys()).toEqual(KEPT);
  });
});

describe("GitHub Actions workflows", () => {
  const ci = read(".github/workflows/ci.yml");
  const migrate = read(".github/workflows/migrate.yml");
  const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const runsScripts = (text: string) =>
    [...text.matchAll(/npm (?:run ([\w:-]+)|(test)\b)/g)].map((m) => m[1] ?? m[2]);
  /** The top-level block of a key: its indented lines. */
  const block = (text: string, key: string) =>
    new RegExp(`^${key}:\\n((?:[ ].*\\n|\\n)+)`, "m").exec(text)?.[1].trim();

  it.each([
    ["ci.yml", ci],
    ["migrate.yml", migrate],
  ])("%s runs only scripts in package.json, with read-only permissions", (_name, text) => {
    for (const script of runsScripts(text)) expect(scripts).toHaveProperty([script]);
    expect(block(text, "permissions")).toBe("contents: read");
    expect(text.match(/^\s*permissions:/gm)).toHaveLength(1);
    const actions = [...text.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(actions).toEqual(["actions/checkout@v7", "actions/setup-node@v7"]);
    expect(text).toMatch(/node-version: 24\n\s+cache: npm/);
  });

  it("ci.yml runs every check and references no secret", () => {
    expect(runsScripts(ci)).toEqual([
      "db:migrate",
      "db:setup-app-role",
      "lint",
      "typecheck",
      "test",
      "build",
      "scan:secrets",
      "test:e2e",
    ]);
    expect(ci).toContain("npm ci");
    expect(ci).toContain("npx playwright install --with-deps chromium");
    expect(ci).toContain("git grep -lIE");
    expect(ci).not.toContain("secrets.");
    expect(block(ci, "on")).toBe("pull_request:\n  push:\n    branches: [main, public-release]");
    expect(block(ci, "concurrency")).toContain("cancel-in-progress: true");
  });

  it("ci.yml connects to the database its postgres:17 service creates", () => {
    expect(ci).toContain("image: postgres:17\n");
    expect(ci).toContain("POSTGRES_USER: postgres\n");
    expect(ci).toContain("POSTGRES_PASSWORD: postgres\n");
    expect(ci).toContain("- 5432:5432\n");
    const urls = [...ci.matchAll(/(SKILLFORGE\w*DATABASE\w*URL): (\S+)/g)].map((m) => [m[1], m[2]]);
    const local = "postgres://postgres:postgres@127.0.0.1:5432/postgres";
    expect(urls).toEqual([
      ["SKILLFORGE_TEST_DATABASE_ADMIN_URL", local],
      ["SKILLFORGE_DATABASE_ADMIN_URL", local],
    ]);
    expect(ci).toContain(`SKILLFORGE_APP_DB_PASSWORD: ${TEST_APP_ROLE_PASSWORD}\n`);
  });

  it("migrate.yml is started by hand only, in the production environment", () => {
    expect(block(migrate, "on")).toBe("workflow_dispatch:");
    expect(migrate).toMatch(/^ {4}environment: production$/m);
    expect(runsScripts(migrate)).toEqual(["db:migrate"]);
    expect(migrate.match(/secrets\.\w+/g)).toEqual(["secrets.SKILLFORGE_DATABASE_ADMIN_URL"]);
    expect(migrate).toContain(
      "SKILLFORGE_DATABASE_CA_CERT: ${{ vars.SKILLFORGE_DATABASE_CA_CERT }}",
    );
  });
});

describe("npm run setup:check", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
  });
  afterAll(async () => {
    await t.cleanup();
  });

  const VALUES = {
    NEXT_PUBLIC_SUPABASE_URL: "https://value-url.invalid",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "value-publishable",
    SUPABASE_SECRET_KEY: "value-secret",
    CRON_SECRET: "value-cron",
  };

  /** Runs the script itself, so no .env.local is read. */
  async function setupCheck(settings: Record<string, string>) {
    const env = { ...process.env };
    const optional = ["SKILLFORGE_DATABASE_ADMIN_URL", "SKILLFORGE_DATABASE_CA_CERT"];
    for (const name of [...REQUIRED_SETTINGS, ...optional]) delete env[name];
    try {
      const { stdout, stderr } = await run(process.execPath, ["scripts/setup-check.mjs"], {
        env: { ...env, ...settings },
      });
      return { code: 0, output: stdout + stderr };
    } catch (error) {
      const failed = error as { code: number; stdout: string; stderr: string };
      return { code: failed.code, output: failed.stdout + failed.stderr };
    }
  }

  const expectNoValue = (output: string) => {
    for (const value of [...Object.values(VALUES), TEST_APP_ROLE_PASSWORD, "postgres:postgres"]) {
      expect(output).not.toContain(value);
    }
  };

  it("passes with every setting and the app role under row-level security", async () => {
    const { code, output } = await setupCheck({
      ...VALUES,
      SKILLFORGE_DATABASE_URL: t.pg.appUrl,
    });
    for (const name of REQUIRED_SETTINGS) expect(output).toContain(`present  ${name}`);
    expect(output).toContain("reachable as skillforge_app, row-level security active");
    expect(code).toBe(0);
    expectNoValue(output);
  });

  it("names what is missing", async () => {
    const { code, output } = await setupCheck({});
    for (const name of REQUIRED_SETTINGS) expect(output).toContain(`MISSING  ${name}`);
    expect(code).toBe(1);
  });

  it("rejects a connection that is not the app role", async () => {
    const { code, output } = await setupCheck({
      ...VALUES,
      SKILLFORGE_DATABASE_URL: t.pg.adminUrl,
    });
    expect(output).toContain("NOT as skillforge_app");
    expect(code).toBe(1);
    expectNoValue(output);
  });

  it("reports an unreachable database without its URL", async () => {
    const { code, output } = await setupCheck({
      ...VALUES,
      SKILLFORGE_DATABASE_URL: "postgres://skillforge_app:value-password@127.0.0.1:1/none",
    });
    expect(output).toContain("not reachable");
    expect(output).not.toContain("value-password");
    expect(code).toBe(1);
  });

  it("says whether a hosted database has its certificate setting, names only", async () => {
    // A weak sslmode is refused before connecting, so nothing is contacted.
    const url = "postgres://skillforge_app:value-password@db.invalid:6543/x?sslmode=disable";
    const check = (settings: Record<string, string>) =>
      setupCheck({ ...VALUES, SKILLFORGE_DATABASE_URL: url, ...settings });
    const without = await check({});
    const given = await check({ SKILLFORGE_DATABASE_CA_CERT: "value-cert" });
    expect(without.output).toContain("MISSING  SKILLFORGE_DATABASE_CA_CERT");
    expect(given.output).toContain("present  SKILLFORGE_DATABASE_CA_CERT");
    for (const { code, output } of [without, given]) {
      expect(output).not.toMatch(/value-|db\.invalid/);
      expect(code).toBe(1);
    }
    const local = await check({ SKILLFORGE_DATABASE_URL: t.pg.appUrl });
    expect(local.output).not.toContain("SKILLFORGE_DATABASE_CA_CERT");
  });

  it("reports row-level security turned off", async () => {
    await t.pg.admin`ALTER TABLE skillforge.adventure DISABLE ROW LEVEL SECURITY`;
    const { code, output } = await setupCheck({
      ...VALUES,
      SKILLFORGE_DATABASE_URL: t.pg.appUrl,
    });
    expect(output).toContain("row-level security is NOT active");
    expect(code).toBe(1);
  });
});
