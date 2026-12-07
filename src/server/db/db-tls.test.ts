import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { databaseTls, insecureUrlMessage } from "../../../scripts/lib/db-tls.mjs";
import { configProblems } from "../runtime-config";
import { openDatabase } from "./client";

// The TLS rule. Nothing here opens a connection: the hosts are reserved
// `.invalid` names, and refused URLs are refused before connecting.

const HOSTED = "postgres://skillforge_app:pw-sentinel@db.invalid:6543/postgres";

describe("databaseTls", () => {
  it.each(["127.0.0.1:54329", "localhost:5432", "LocalHost", "[::1]:5432"])(
    "leaves a loopback URL (%s) as it is, whatever it asks for",
    (host) => {
      const url = `postgres://postgres:postgres@${host}/postgres`;
      expect(databaseTls(url)).toEqual({});
      expect(databaseTls(`${url}?sslmode=disable`)).toEqual({});
    },
  );

  it("judges the host after the last @, as postgres.js does for one host", () => {
    const hosted = "postgres://u:a@localhost:b@db.example.com/x";
    expect(databaseTls(hosted)).toEqual({ ssl: "require" });
    expect(databaseTls(`${hosted}?sslmode=disable`)).toBeNull();
    expect(databaseTls("postgres://u:a@b@127.0.0.1:54329/postgres")).toEqual({});
    expect(databaseTls("postgres://u:p@[::1]:54329/postgres")).toEqual({});
  });

  it.each([
    HOSTED,
    `${HOSTED}?connect_timeout=5`,
    `${HOSTED}?ssl=false`,
    `${HOSTED}?sslmode=`,
    "postgres://u:p@10.0.0.5/postgres",
    "postgres://u:p@localhost.db.invalid/postgres",
    "postgres://u:p@127.0.0.1:5432,db.invalid:5432/postgres",
    "postgres://u:p@/postgres",
    "not a url",
  ])("requires TLS when %s has no sslmode", (url) => {
    expect(databaseTls(url)).toEqual({ ssl: "require" });
  });

  it.each([
    "sslmode=require",
    "sslmode=verify-ca",
    "sslmode=verify-full",
    "sslrootcert=system",
    "ssl=verify-full",
  ])("keeps %s as given", (query) => {
    expect(databaseTls(`${HOSTED}?${query}`)).toEqual({});
  });

  it.each([
    "sslmode=disable",
    "sslmode=allow",
    "sslmode=prefer",
    "sslmode=false",
    "sslmode=require&sslmode=disable",
    "sslmode=disable&sslrootcert=system",
  ])("refuses %s on a host that is not loopback", (query) => {
    expect(databaseTls(`${HOSTED}?${query}`)).toBeNull();
  });
});

describe("what uses the rule", () => {
  it("gives the app's pool TLS for a hosted URL, and none for loopback", async () => {
    const hosted = openDatabase(HOSTED);
    const local = openDatabase("postgres://postgres:postgres@127.0.0.1:54329/postgres");
    expect(hosted.client.options.ssl).toBe("require");
    expect(local.client.options.ssl).toBe(false);
    await Promise.all([hosted.close(), local.close()]);
  });

  it("refuses to open an unencrypted hosted pool, naming the setting only", () => {
    expect(() => openDatabase(`${HOSTED}?sslmode=disable`)).toThrow(
      insecureUrlMessage("SKILLFORGE_DATABASE_URL"),
    );
  });

  it("counts such a URL as malformed in a production build", () => {
    const problems = (url: string) => configProblems({ SKILLFORGE_DATABASE_URL: url });
    expect(problems(`${HOSTED}?sslmode=prefer`)).toContain("SKILLFORGE_DATABASE_URL");
    expect(problems(`${HOSTED}?sslmode=require`)).not.toContain("SKILLFORGE_DATABASE_URL");
  });

  it.each([
    ["db-migrate", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["db-setup-app-role", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["ai-usage", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["setup-check", "SKILLFORGE_DATABASE_URL"],
  ])("makes %s fail with a fixed message naming %s", (script, setting) => {
    const run = spawnSync(process.execPath, [`scripts/${script}.mjs`], {
      encoding: "utf8",
      env: {
        ...process.env,
        [setting]: `${HOSTED}?sslmode=disable`,
        SKILLFORGE_APP_DB_PASSWORD: "role-pw-sentinel",
      },
    });
    const output = run.stdout + run.stderr;
    expect(run.status).toBe(1);
    expect(output).toContain(insecureUrlMessage(setting));
    expect(output).not.toMatch(/sentinel|db\.invalid/);
  });
});
