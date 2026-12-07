import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  signInTestUserAction,
  signInWithProviderAction,
} from "@/app/auth-actions";
import { GET as callback } from "@/app/auth/callback/route";
import { POST as signOutRoute } from "@/app/auth/sign-out/route";
import { proxy } from "@/proxy";
import { accountExists, getCurrentUser } from "./session";

// The OAuth flow with a mocked Supabase client: nothing reaches a real project.

interface Options {
  cookieOptions: Record<string, unknown>;
  cookies: {
    getAll(): { name: string; value: string }[];
    setAll(
      list: { name: string; value: string; options: Record<string, unknown> }[],
      headers: Record<string, string>,
    ): void;
  };
}

const supabase = vi.hoisted(() => ({
  options: undefined as unknown,
  auth: {
    getClaims: vi.fn(),
    getSession: vi.fn(),
    getUser: vi.fn(),
    signInWithOAuth: vi.fn(),
    exchangeCodeForSession: vi.fn(),
    signOut: vi.fn(),
  },
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: unknown) => {
    supabase.options = options;
    return { auth: supabase.auth };
  },
}));

const request = vi.hoisted(() => ({
  headers: new Map<string, string>(),
  jar: new Map<string, { value: string; options?: Record<string, unknown> }>(),
}));
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => request.headers.get(name) ?? null }),
  cookies: async () => ({
    get: (name: string) => {
      const cookie = request.jar.get(name);
      return cookie && { name, value: cookie.value };
    },
    getAll: () => [...request.jar].map(([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options: Record<string, unknown>) =>
      request.jar.set(name, { value, options }),
  }),
}));

const NO_STORE = { "Cache-Control": "private, no-cache, no-store" };
const options = () => supabase.options as Options;
/** What the library does when it writes the session. */
const writeSession = (headers: Record<string, string> = NO_STORE) =>
  options().cookies.setAll(
    [{ name: "sb-x-auth-token", value: "new-token", options: { httpOnly: false, maxAge: 60 } }],
    headers,
  );

/** The address a `redirect()` call asked for. */
async function redirectOf(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e as { digest?: string },
  );
  expect(error?.digest).toMatch(/^NEXT_REDIRECT;/);
  return error!.digest!.split(";").slice(2, -2).join(";");
}

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
}

const logged: unknown[] = [];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-test-key");
  vi.resetAllMocks();
  request.headers = new Map([
    ["host", "127.0.0.1:3000"],
    ["origin", "http://127.0.0.1:3000"],
  ]);
  request.jar = new Map();
  logged.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  expect(logged).toEqual([]);
});

describe("the auth gateway", () => {
  it("is signed in only by the claims `getClaims` verifies", async () => {
    supabase.auth.getClaims.mockResolvedValue({
      data: {
        claims: {
          sub: "user-1",
          app_metadata: { provider: "github" },
          user_metadata: { full_name: "Ada Lovelace" },
        },
      },
      error: null,
    });

    expect(await getCurrentUser()).toEqual({ id: "user-1", name: "Ada", provider: "github" });
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it.each([
    ["an auth error", () => Promise.resolve({ data: null, error: new Error("token abc") })],
    ["claims beside an error", () => Promise.resolve({ data: { claims: { sub: "u" } }, error: {} })],
    ["no session", () => Promise.resolve({ data: null, error: null })],
    ["claims without a subject", () => Promise.resolve({ data: { claims: {} }, error: null })],
    ["a thrown error", () => Promise.reject(new Error("token abc"))],
  ])("fails closed on %s", async (_name, result) => {
    supabase.auth.getClaims.mockImplementation(result);
    expect(await getCurrentUser()).toBeNull();
  });

  it("confirms an account with the Auth server, not with the token", async () => {
    supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    expect(await accountExists("user-1")).toBe(true);
    expect(supabase.auth.getClaims).not.toHaveBeenCalled();
  });

  it.each([
    ["a deleted user", () => Promise.resolve({ data: { user: null }, error: { code: "x" } })],
    ["no user", () => Promise.resolve({ data: { user: null }, error: null })],
    ["another user", () => Promise.resolve({ data: { user: { id: "user-2" } }, error: null })],
    ["a thrown error", () => Promise.reject(new Error("token abc"))],
  ])("does not confirm an account on %s", async (_name, result) => {
    supabase.auth.getUser.mockImplementation(result);
    expect(await accountExists("user-1")).toBe(false);
  });

  it("ignores a test session cookie when the provider is Supabase", async () => {
    request.jar.set("skillforge_test_session", { value: "anything" });
    supabase.auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await getCurrentUser()).toBeNull();
  });

  it("writes session cookies httpOnly, SameSite=Lax and Secure", async () => {
    supabase.auth.getClaims.mockImplementation(async () => {
      writeSession();
      return { data: null, error: null };
    });

    await getCurrentUser();

    const wanted = { httpOnly: true, sameSite: "lax", secure: true, path: "/" };
    expect(options().cookieOptions).toEqual(wanted);
    expect(request.jar.get("sb-x-auth-token")?.options).toEqual({ ...wanted, maxAge: 60 });
  });
});

describe("starting sign-in", () => {
  it.each(["google", "github"])("sends the person to %s with this origin", async (provider) => {
    supabase.auth.signInWithOAuth.mockResolvedValue({
      data: { url: "https://project.supabase.invalid/auth/v1/authorize" },
      error: null,
    });

    const target = await redirectOf(
      signInWithProviderAction(form({ provider, next: "/account" })),
    );

    expect(target).toBe("https://project.supabase.invalid/auth/v1/authorize");
    expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider,
      options: { redirectTo: "http://127.0.0.1:3000/auth/callback?next=%2Faccount" },
    });
  });

  it("never passes another origin on as `next`", async () => {
    supabase.auth.signInWithOAuth.mockResolvedValue({ data: { url: "/x" }, error: null });
    await redirectOf(
      signInWithProviderAction(form({ provider: "google", next: "//evil.example" })),
    );
    expect(supabase.auth.signInWithOAuth.mock.calls[0][0].options.redirectTo).toBe(
      "http://127.0.0.1:3000/auth/callback?next=%2F",
    );
  });

  it.each<[string, Record<string, string>, string]>([
    ["another provider", {}, "azure"],
    ["an Origin that is not the Host", { origin: "https://evil.example" }, "google"],
    [
      "a Host that is not allowed",
      { host: "evil.example", origin: "https://evil.example" },
      "google",
    ],
  ])("refuses %s", async (_name, headers, provider) => {
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);

    const target = await redirectOf(signInWithProviderAction(form({ provider })));

    expect(target).toBe("/sign-in?error=start");
    expect(supabase.auth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("shows a fixed error when Supabase fails", async () => {
    supabase.auth.signInWithOAuth.mockResolvedValue({
      data: { url: null },
      error: new Error("provider says no"),
    });
    expect(await redirectOf(signInWithProviderAction(form({ provider: "google" })))).toBe(
      "/sign-in?error=start",
    );
  });

  it("does not sign in a test user", async () => {
    await redirectOf(signInTestUserAction(form({ name: "Ada" })));
    expect(request.jar.size).toBe(0);
  });
});

describe("/auth/callback", () => {
  const get = (query: string) =>
    callback(new Request(`http://127.0.0.1:3000/auth/callback?${query}`));

  it("exchanges the code and goes to the own path, uncacheable", async () => {
    supabase.auth.exchangeCodeForSession.mockImplementation(async () => {
      writeSession();
      return { error: null };
    });

    const response = await get("code=abc&next=%2Fadventures%2Fa1");

    expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/adventures/a1");
    expect(response.headers.get("cache-control")).toBe(NO_STORE["Cache-Control"]);
    expect(request.jar.get("sb-x-auth-token")?.options?.httpOnly).toBe(true);
  });

  it.each([
    "https%3A%2F%2Fevil.example",
    "%2F%2Fevil.example",
    "%2F%5Cevil.example",
    "%2F%09%2Fevil.example",
    "%2F..%2F%2Fevil.example",
  ])("goes to / instead of next=%s", async (next) => {
    supabase.auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    expect((await get(`code=abc&next=${next}`)).headers.get("location")).toBe("/");
  });

  it.each([
    ["a failed exchange", "code=abc", () => Promise.resolve({ error: new Error("secret text") })],
    ["a thrown exchange", "code=abc", () => Promise.reject(new Error("secret text"))],
    ["no code", "error=access_denied&error_description=hostile", () => Promise.resolve({})],
  ])("sends %s to a fixed error", async (_name, query, exchange) => {
    supabase.auth.exchangeCodeForSession.mockImplementation(exchange);
    const response = await get(query);
    expect(response.headers.get("location")).toBe("/sign-in?error=callback");
  });
});

describe("signing out", () => {
  const post = (origin: string) =>
    signOutRoute(
      new Request("http://127.0.0.1:3000/auth/sign-out", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", origin },
      }),
    );

  it("refuses a post from another origin and keeps the session", async () => {
    request.jar.set("sb-x-auth-token.0", { value: "token" });

    expect((await post("http://evil.example")).status).toBe(403);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
    expect(request.jar.get("sb-x-auth-token.0")?.value).toBe("token");
  });

  it.each([
    ["succeeds", () => Promise.resolve({ error: null })],
    ["fails", () => Promise.reject(new Error("offline"))],
  ])("removes the session cookies and goes home when Supabase %s", async (_name, signOut) => {
    supabase.auth.signOut.mockImplementation(signOut);
    request.jar.set("sb-x-auth-token.0", { value: "token" });

    const response = await post("http://127.0.0.1:3000");

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");

    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(request.jar.get("sb-x-auth-token.0")).toMatchObject({
      value: "",
      options: { maxAge: 0 },
    });
  });
});

describe("the proxy's session refresh", () => {
  const send = () =>
    proxy(new NextRequest("http://127.0.0.1:3000/", { headers: { host: "127.0.0.1:3000" } }));

  it("puts refreshed cookies and the cache headers on the response", async () => {
    supabase.auth.getClaims.mockImplementation(async () => {
      writeSession();
      return { data: null, error: null };
    });

    const response = await send();

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("cache-control")).toBe(NO_STORE["Cache-Control"]);
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain("sb-x-auth-token=new-token");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/i);
  });

  it("lets the request go on when the refresh fails", async () => {
    supabase.auth.getClaims.mockRejectedValue(new Error("offline"));
    expect((await send()).headers.get("x-middleware-next")).toBe("1");
  });
});
