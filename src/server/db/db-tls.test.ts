import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { rootCertificates } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CA_SETTING, databaseTls, refusalMessage } from "../../../scripts/lib/db-tls.mjs";
import { configProblems } from "../runtime-config";
import { openDatabase } from "./client";

// The TLS rule. Nothing here opens a connection: the hosts are reserved
// `.invalid` names, and refused URLs are refused before connecting.

const HOSTED = "postgres://skillforge_app:pw-sentinel@db.invalid:6543/postgres";
const CA = rootCertificates[0].trim();
/** A leaf certificate (`CA:FALSE`). */
const LEAF = readFileSync("src/server/db/fixtures/not-a-ca.crt", "utf8");
const VERIFIED = { ssl: { ca: CA, rejectUnauthorized: true } };

describe("databaseTls", () => {
  it.each(["127.0.0.1:54329", "localhost:5432", "LocalHost", "[::1]:5432"])(
    "leaves a loopback URL (%s) as it is, with or without a certificate",
    (host) => {
      const url = `postgres://postgres:postgres@${host}/postgres`;
      for (const ca of [undefined, CA, "garbage"]) {
        expect(databaseTls(url, ca)).toEqual({});
        expect(databaseTls(`${url}?sslmode=disable`, ca)).toEqual({});
      }
    },
  );

  it("judges the host after the last @, as postgres.js does for one host", () => {
    const hosted = "postgres://u:a@localhost:b@db.example.com/x";
    expect(databaseTls(hosted, CA)).toEqual(VERIFIED);
    expect(databaseTls(hosted, undefined)).toEqual({ refused: "ca" });
    expect(databaseTls(`${hosted}?sslmode=disable`, CA)).toEqual({ refused: "url" });
    expect(databaseTls("postgres://u:a@b@127.0.0.1:54329/postgres", undefined)).toEqual({});
    expect(databaseTls("postgres://u:p@[::1]:54329/postgres", undefined)).toEqual({});
  });

  it.each([
    HOSTED,
    `${HOSTED}?sslmode=require`,
    `${HOSTED}?connect_timeout=5`,
    `${HOSTED}?ssl=false`,
    `${HOSTED}?sslmode=`,
    "postgres://u:p@10.0.0.5/postgres",
    "postgres://u:p@localhost.db.invalid/postgres",
    "postgres://u:p@127.0.0.1:5432,db.invalid:5432/postgres",
    "postgres://u:p@/postgres",
    "not a url",
  ])("verifies %s against the certificate, and refuses it without one", (url) => {
    expect(databaseTls(url, CA)).toEqual(VERIFIED);
    for (const none of [undefined, "", "  \n "]) {
      expect(databaseTls(url, none)).toEqual({ refused: "ca" });
    }
  });

  it.each(["sslmode=verify-ca", "sslmode=verify-full", "sslrootcert=system"])(
    "verifies against the supplied certificate whatever %s says",
    (query) => {
      expect(databaseTls(`${HOSTED}?${query}`, CA)).toEqual(VERIFIED);
    },
  );

  it("reads literal \\n sequences as newlines and ignores surrounding whitespace", () => {
    const escaped = CA.replaceAll("\n", "\\n");
    expect(escaped).not.toContain("\n");
    expect(databaseTls(HOSTED, escaped)).toEqual(VERIFIED);
    expect(databaseTls(HOSTED, `${escaped}\\n`)).toEqual(VERIFIED);
    expect(databaseTls(HOSTED, `\n  ${CA}\n\n`)).toEqual(VERIFIED);
  });

  it("accepts several certificates", () => {
    const several = `${CA}\n${rootCertificates[1].trim()}`;
    expect(databaseTls(HOSTED, several)).toEqual({
      ssl: { ca: several, rejectUnauthorized: true },
    });
  });

  it.each([
    ["a certificate that is not a CA", LEAF],
    ["text that is not a certificate", "garbage"],
  ])("refuses %s, whatever the URL asks for", (_, ca) => {
    for (const query of ["", "?sslmode=require", "?sslmode=verify-full", "?sslrootcert=system"]) {
      expect(databaseTls(`${HOSTED}${query}`, ca)).toEqual({ refused: "ca" });
    }
  });

  it.each([
    "sslmode=verify-ca",
    "sslmode=verify-full",
    "sslrootcert=system",
    "ssl=verify-ca",
    "ssl=verify-full",
  ])("keeps %s as given when there is no certificate", (query) => {
    expect(databaseTls(`${HOSTED}?${query}`, undefined)).toEqual({});
  });

  // postgres.js lets `sslmode` replace `ssl`, so this would verify nothing.
  it("refuses ssl=verify-full that sslmode=require overrides", () => {
    expect(databaseTls(`${HOSTED}?ssl=verify-full&sslmode=require`, undefined)).toEqual({
      refused: "ca",
    });
  });

  it.each([
    "sslmode=disable",
    "sslmode=allow",
    "sslmode=prefer",
    "sslmode=false",
    "sslmode=require&sslmode=disable",
    "sslmode=disable&sslrootcert=system",
  ])("refuses %s on a host that is not loopback, even with a certificate", (query) => {
    expect(databaseTls(`${HOSTED}?${query}`, CA)).toEqual({ refused: "url" });
    expect(databaseTls(`${HOSTED}?${query}`, undefined)).toEqual({ refused: "url" });
  });

  it("names the setting at fault in a refusal", () => {
    expect(refusalMessage("url", "SKILLFORGE_DATABASE_ADMIN_URL")).toContain(
      "SKILLFORGE_DATABASE_ADMIN_URL",
    );
    const message = refusalMessage("ca", "SKILLFORGE_DATABASE_ADMIN_URL");
    expect(message).toContain(CA_SETTING);
    expect(message).toContain("Database Settings, SSL Configuration");
    expect(message).not.toContain("SKILLFORGE_DATABASE_ADMIN_URL");
  });
});

describe("what uses the rule", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives the app's pool verified TLS for a hosted URL, and none for loopback", async () => {
    vi.stubEnv(CA_SETTING, CA);
    const hosted = openDatabase(`${HOSTED}?sslmode=require`);
    const local = openDatabase("postgres://postgres:postgres@127.0.0.1:54329/postgres");
    expect(hosted.client.options.ssl).toEqual(VERIFIED.ssl);
    expect(local.client.options.ssl).toBe(false);
    await Promise.all([hosted.close(), local.close()]);
  });

  it("refuses to open an unencrypted or unverified hosted pool, naming the setting only", () => {
    vi.stubEnv(CA_SETTING, "");
    expect(() => openDatabase(`${HOSTED}?sslmode=disable`)).toThrow(
      refusalMessage("url", "SKILLFORGE_DATABASE_URL"),
    );
    expect(() => openDatabase(`${HOSTED}?sslmode=require`)).toThrow(
      refusalMessage("ca", "SKILLFORGE_DATABASE_URL"),
    );
  });

  it("makes the production check name the setting at fault", () => {
    const problems = (url: string, ca?: string) =>
      configProblems({ SKILLFORGE_DATABASE_URL: url, [CA_SETTING]: ca });
    expect(problems(`${HOSTED}?sslmode=prefer`, CA)).toContain("SKILLFORGE_DATABASE_URL");
    for (const ca of [undefined, LEAF, "garbage"]) {
      expect(problems(`${HOSTED}?sslmode=require`, ca)).toContain(CA_SETTING);
      expect(problems(`${HOSTED}?sslmode=require`, ca)).not.toContain("SKILLFORGE_DATABASE_URL");
    }
    for (const found of [
      problems(`${HOSTED}?sslmode=require`, CA),
      problems(`${HOSTED}?sslmode=verify-full`),
      problems("postgres://skillforge_app:pw@127.0.0.1:54329/postgres"),
    ]) {
      expect(found).not.toContain(CA_SETTING);
      expect(found).not.toContain("SKILLFORGE_DATABASE_URL");
    }
  });

  const SCRIPTS = [
    ["db-migrate", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["db-setup-app-role", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["ai-usage", "SKILLFORGE_DATABASE_ADMIN_URL"],
    ["setup-check", "SKILLFORGE_DATABASE_URL"],
  ];

  const REFUSALS = [
    { reason: "a weak sslmode", query: "?sslmode=disable", ca: CA, refused: "url" },
    { reason: "no certificate", query: "?sslmode=require", ca: "", refused: "ca" },
    { reason: "a certificate that is not a CA", query: "", ca: LEAF, refused: "ca" },
  ] as const;

  it.each(
    SCRIPTS.flatMap(([script, setting]) =>
      REFUSALS.map((refusal) => ({ script, setting, ...refusal })),
    ),
  )("makes $script fail with a fixed message for $reason", (c) => {
    const run = spawnSync(process.execPath, [`scripts/${c.script}.mjs`], {
      encoding: "utf8",
      env: {
        ...process.env,
        [c.setting]: `${HOSTED}${c.query}`,
        [CA_SETTING]: c.ca,
        SKILLFORGE_APP_DB_PASSWORD: "role-pw-sentinel",
      },
    });
    const output = run.stdout + run.stderr;
    expect(run.status).toBe(1);
    expect(output).toContain(refusalMessage(c.refused, c.setting));
    expect(output).not.toMatch(/sentinel|db\.invalid|BEGIN CERTIFICATE/);
  });
});
