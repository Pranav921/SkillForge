import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { appRolePasswordStatement, setAppRolePassword } from "../../../scripts/lib/pg-migrate.mjs";
import {
  APP_ROLE,
  TEST_APP_ROLE_PASSWORD,
  testAdminUrl,
  urlForRole,
} from "../../test-setup/pg-config";

// Against the real local PostgreSQL. A role's password is shared by the whole
// server, so this sets the same local test password the global setup uses.

async function logIn(password: string) {
  const sql = postgres(urlForRole(testAdminUrl(), APP_ROLE, password), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const [row] = await sql`SELECT current_user AS role`;
    return row.role as string;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

describe("setting the app role's password", () => {
  it("stores a SCRAM verifier that the password, and only it, logs in with", async () => {
    expect(await setAppRolePassword(testAdminUrl(), TEST_APP_ROLE_PASSWORD)).toBe(true);

    expect(await logIn(TEST_APP_ROLE_PASSWORD)).toBe(APP_ROLE);
    await expect(logIn("not-the-password")).rejects.toMatchObject({ code: "28P01" });

    const admin = postgres(testAdminUrl(), { max: 1, onnotice: () => {} });
    try {
      const [{ rolpassword }] =
        await admin`SELECT rolpassword FROM pg_authid WHERE rolname = ${APP_ROLE}`;
      expect(rolpassword).toMatch(/^SCRAM-SHA-256\$4096:/);
    } finally {
      await admin.end({ timeout: 5 });
    }
  });

  it("puts only a freshly salted verifier in the statement, never the password", () => {
    const password = "plain'text\\password-sentinel";
    const first = appRolePasswordStatement(password);

    expect(first).not.toContain("sentinel");
    expect(first).toMatch(
      /^ALTER ROLE skillforge_app WITH LOGIN PASSWORD 'SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}='$/,
    );
    expect(appRolePasswordStatement(password)).not.toBe(first);
  });
});
