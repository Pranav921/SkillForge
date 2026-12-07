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
    const response = await send("evil.example", method, path, headers);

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
  ])("allows %s", async (host) => {
    for (const [, method, path, headers] of REQUESTS) {
      expect(passed(await send(host, method, path, headers))).toBe(true);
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
  ])("refuses %j", async (host) => {
    expect((await send(host)).status).toBe(403);
  });

  it("refuses a request without a Host header", async () => {
    expect((await send(undefined)).status).toBe(403);
  });

  // The image optimizer's internal request for its source file.
  it("lets a Host-less request read a public build image, and nothing else", async () => {
    const image = "/_next/static/media/shot.abc.png";
    expect(passed(await send(undefined, "GET", image))).toBe(true);
    expect((await send("evil.example", "GET", image)).status).toBe(403);
    expect((await send(undefined, "GET", "/_next/static/chunks/a.js")).status).toBe(403);
  });

  it("allows only the names listed in the setting", async () => {
    const name = "my-pc.tail1234.ts.net";
    expect((await send(`${name}:3000`)).status).toBe(403);

    vi.stubEnv(ENV.allowedHosts, ` other.example , ${name.toUpperCase()},`);

    expect(passed(await send(`${name}:3000`))).toBe(true);
    expect(passed(await send(name))).toBe(true);
    expect(passed(await send("other.example"))).toBe(true);
    expect((await send("evil.example")).status).toBe(403);
    expect((await send(`sub.${name}`)).status).toBe(403);
    expect((await send("")).status).toBe(403);
  });
});

describe("no response may be cached", () => {
  it.each([
    ["the Dashboard", "GET", "/"],
    ["an Adventure", "GET", "/adventures/a1"],
    ["a Skill", "GET", "/adventures/a1/skills/s1"],
    ["a Boss Quest", "GET", "/adventures/a1/boss"],
    ["the account", "GET", "/account"],
    ["generate Adventure", "POST", "/api/adventures/generate"],
    ["regenerate Quest", "POST", "/api/skills/regenerate-quest"],
  ])("marks %s private and no-store", async (_name, method, path) => {
    const response = await send("127.0.0.1:3000", method, path);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("leaves the public build assets cacheable", async () => {
    const response = await send("127.0.0.1:3000", "GET", "/_next/static/chunks/a.js");
    expect(response.headers.get("cache-control")).toBeNull();
  });

  // The production server writes its own Cache-Control only when none is set.
  it("is not replaced when Next.js sends a rendered page", async () => {
    const { sendRenderResult } = await import("next/dist/server/send-payload");
    const headers = new Map([["cache-control", "private, no-store"]]);
    const res = {
      finished: false,
      sent: false,
      statusCode: 200,
      getHeader: (name: string) => headers.get(name.toLowerCase()),
      setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value),
      end: () => undefined,
    };
    await sendRenderResult({
      req: { method: "HEAD", headers: {} } as never,
      res: res as never,
      result: {
        isNull: false,
        isDynamic: false,
        contentType: "text/html; charset=utf-8",
        toUnchunkedString: () => "<p></p>",
      } as never,
      generateEtags: false,
      poweredByHeader: false,
      cacheControl: { revalidate: 31536000, expire: undefined },
    });
    expect(headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("the Host check on Vercel", () => {
  const OWN = {
    VERCEL_URL: "skillforge-abc123.vercel.app",
    VERCEL_BRANCH_URL: "skillforge-git-main.vercel.app",
    VERCEL_PROJECT_PRODUCTION_URL: "skillforge.example",
  };
  const stub = (env: Record<string, string>) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  };

  it("allows the deployment's own host names and the listed ones, and no others", async () => {
    stub({ ...OWN, VERCEL: "1", [ENV.allowedHosts]: "custom.example" });

    for (const host of [...Object.values(OWN), "custom.example"]) {
      expect(passed(await send(host)), host).toBe(true);
    }
    for (const host of ["evil.example", "other.vercel.app", `sub.${OWN.VERCEL_URL}`]) {
      expect((await send(host)).status, host).toBe(403);
    }
  });

  it("ignores those variables off Vercel", async () => {
    stub({ ...OWN, VERCEL: "" });
    for (const host of Object.values(OWN)) {
      expect((await send(host)).status, host).toBe(403);
    }
  });
});
