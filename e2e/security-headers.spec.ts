import type { APIResponse } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";

const TREE_TITLE = "Sample: Git Basics";

function expectSecurityHeaders(response: APIResponse) {
  const headers = response.headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
}

test("the health check refuses a request without the cron secret", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ ok: false });
  expect(response.headers()["cache-control"]).toContain("no-store");
  expectSecurityHeaders(response);
});

test("pages and route handlers carry the basic security headers", async ({ page, request }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventurePath = new URL(page.url()).pathname;

  for (const path of ["/", adventurePath]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expectSecurityHeaders(response);
  }

  // No Origin header, so the endpoint rejects it and nothing is generated.
  const rejected = await request.post("/api/adventures/generate", { data: {} });
  expect(rejected.status()).toBe(403);
  expectSecurityHeaders(rejected);
});
