import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENV } from "@/server/ai/config";
import { proxy } from "./proxy";

// The Host check as a function. `e2e/ai/host-check.spec.ts` shows that a
// refused request reaches no use case and no AI call on a running server.

afterEach(() => {
  vi.unstubAllEnvs();
});

const REQUESTS: [string, string, string, Record<string, string>][] = [
  ["a page", "GET", "/", {}],
  ["a server action POST", "POST", "/", { "next-action": "abc123" }],
  ["POST /api/adventures/generate", "POST", "/api/adventures/generate", {}],
  ["POST /api/skills/regenerate-quest", "POST", "/api/skills/regenerate-quest", {}],
];

function send(host: string | undefined, method = "GET", path = "/", headers = {}) {
  return proxy(
    new NextRequest(`http://127.0.0.1:3000${path}`, {
      method,
      // The Origin matches the Host, as it does after a DNS rebinding.
      headers: host === undefined ? headers : { ...headers, host, origin: `http://${host}` },
    }),
  );
}

/** True when the proxy lets the request continue to its route. */
const passed = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("the Host check", () => {
  it.each(REQUESTS)("refuses a foreign Host for %s", async (_name, method, path, headers) => {
    const response = send("evil.example", method, path, headers);

    expect(response.status).toBe(403);
    expect(passed(response)).toBe(false);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toContain("Host name is not allowed");
  });

  it.each([
    "127.0.0.1:3000",
    "127.0.0.1",
    "localhost:3000",
    "LocalHost:3000",
    "[::1]:3000",
    "[::1]",
    "192.168.1.20:3000",
    "100.101.102.103:3000",
    "[fd7a:115c:a1e0::1]:3000",
  ])("allows %s", (host) => {
    for (const [, method, path, headers] of REQUESTS) {
      expect(passed(send(host, method, path, headers))).toBe(true);
    }
  });

  it.each([
    "evil.example:3000",
    "localhost.evil.example",
    "127.0.0.1.evil.example:3000",
    "evil.example@127.0.0.1",
    "127.0.0.1:3000.evil.example",
    "[evil.example]:3000",
    "[::1].evil.example",
    "999.1.1.1",
    "",
  ])("refuses %j", (host) => {
    expect(send(host).status).toBe(403);
  });

  it("refuses a request without a Host header", () => {
    expect(send(undefined).status).toBe(403);
  });

  it("allows only the names listed in the setting", () => {
    const name = "my-pc.tail1234.ts.net";
    expect(send(`${name}:3000`).status).toBe(403);

    vi.stubEnv(ENV.allowedHosts, ` other.example , ${name.toUpperCase()},`);

    expect(passed(send(`${name}:3000`))).toBe(true);
    expect(passed(send(name))).toBe(true);
    expect(passed(send("other.example"))).toBe(true);
    expect(send("evil.example").status).toBe(403);
    expect(send(`sub.${name}`).status).toBe(403);
    expect(send("").status).toBe(403);
  });
});
