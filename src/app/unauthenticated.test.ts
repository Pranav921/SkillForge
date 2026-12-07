import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "./actions";
import { POST as deleteRoute } from "./account/delete/route";
import AccountPage from "./account/page";
import HomePage from "./page";
import * as adventurePage from "./adventures/[adventureId]/page";
import * as bossPage from "./adventures/[adventureId]/boss/page";
import * as skillPage from "./adventures/[adventureId]/skills/[skillId]/page";
import { POST as generateRoute } from "./api/adventures/generate/route";
import { POST as regenerateRoute } from "./api/skills/regenerate-quest/route";

// Every entry point refuses a signed-out request before any database or AI work.
// The real auth gateway runs; the database and the AI runtime are only watched.

const watched = vi.hoisted(() => ({
  getDatabase: vi.fn(),
  getAiRuntime: vi.fn(),
  cookies: new Map<string, string>(),
}));
vi.mock("@/server/db/client", () => ({
  getDatabase: watched.getDatabase,
  inLearnerTransaction: watched.getDatabase,
}));
vi.mock("@/server/ai/instance", () => ({ getAiRuntime: watched.getAiRuntime }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => undefined,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = watched.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => [],
    set: () => undefined,
  }),
}));

const forged = Buffer.from("Ada").toString("base64url");

/** Signed out in every way a visitor can be, including with a made-up cookie. */
const VISITORS: [string, Record<string, string>, string | undefined][] = [
  ["no auth configuration", {}, undefined],
  [
    "a forged test session",
    { SKILLFORGE_AUTH_PROVIDER: "test", SKILLFORGE_AUTH_TEST_ENABLED: "1" },
    `${forged}.${forged}`,
  ],
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe.each(VISITORS)("a signed-out request with %s", (_name, env, cookie) => {
  beforeEach(() => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    watched.cookies = new Map(cookie ? [["skillforge_test_session", cookie]] : []);
    watched.getDatabase.mockClear();
    watched.getAiRuntime.mockClear();
  });
  afterEach(() => {
    expect(watched.getDatabase).not.toHaveBeenCalled();
    expect(watched.getAiRuntime).not.toHaveBeenCalled();
  });

  const refused = { ok: false, error: { code: "unauthenticated", message: "Sign in to continue." } };
  const input = { adventureId: "a1", skillId: "s1", name: "x", confirmed: true };

  const CALLS: Record<Exclude<keyof typeof actions, "startAdventureAction">, () => unknown> = {
    startAttemptAction: () => actions.startAttemptAction("s1"),
    completePracticalQuestAction: () => actions.completePracticalQuestAction(input),
    renameAdventureAction: () => actions.renameAdventureAction(input),
    editSkillAction: () => actions.editSkillAction(input),
    previewAdventureDeletionAction: () => actions.previewAdventureDeletionAction("a1"),
    deleteAdventureAction: () => actions.deleteAdventureAction(input),
    startBossAttemptAction: () => actions.startBossAttemptAction("a1"),
    submitBossAttemptAction: () => actions.submitBossAttemptAction(input),
    completeCapstoneAction: () => actions.completeCapstoneAction(input),
    submitAttemptAction: () => actions.submitAttemptAction(input),
  };

  it("covers every Server Action", () => {
    expect([...Object.keys(CALLS), "startAdventureAction"].sort()).toEqual(
      Object.keys(actions).sort(),
    );
  });

  it.each(Object.entries(CALLS))("%s returns unauthenticated", async (_action, call) => {
    expect(await call()).toEqual(refused);
  });

  it("startAdventureAction throws unauthenticated", async () => {
    const form = new FormData();
    form.set("starterTreeId", "python-basics");
    await expect(actions.startAdventureAction(form)).rejects.toMatchObject({
      code: "unauthenticated",
    });
  });

  it.each([
    ["generate Adventure", generateRoute, "/api/adventures/generate"],
    ["regenerate Quest", regenerateRoute, "/api/skills/regenerate-quest"],
  ])("the %s route answers 401 JSON", async (_route, post, path) => {
    const origin = "http://127.0.0.1:3000";
    const response = await post(
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: { host: "127.0.0.1:3000", origin, "content-type": "application/json" },
        body: JSON.stringify({ goal: "Learn chess", startingDifficulty: "Beginner" }),
      }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: refused.error });
  });

  it("the account deletion post goes to sign-in", async () => {
    const origin = "http://127.0.0.1:3000";
    const response = await deleteRoute(
      new Request(`${origin}/account/delete`, {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "confirmation=DELETE",
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/sign-in?next=%2Faccount");
  });

  it("shows the public page in place of the Dashboard, with no database read", async () => {
    const page = HomePage({ params, searchParams: Promise.resolve({}) } as never) as ReactElement;

    const html = renderToStaticMarkup((await renderBoundary(page)) as ReactElement);

    expect(html).toContain('href="/sign-in"');
    // The landing page may mention Starter Trees; the Dashboard's section is absent.
    expect(html).not.toContain("starter-trees-heading");
  });

  /** Renders what a page puts inside its Suspense boundary. */
  function renderBoundary(page: ReactNode): Promise<unknown> {
    const find = (node: ReactNode): ReactElement | undefined => {
      if (Array.isArray(node)) return node.map(find).find(Boolean);
      if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
      return typeof node.type === "function" ? node : find(node.props.children);
    };
    const element = find(page)!;
    return (element.type as (props: unknown) => Promise<unknown>)(element.props);
  }

  const params = Promise.resolve({ adventureId: "a1", skillId: "s1" });
  const PAGES: [string, () => ReactNode, string][] = [
    [
      "the Skill Tree",
      () => createElement(adventurePage.default, { params } as never),
      "%2Fadventures%2Fa1",
    ],
    ["the Boss Quest", () => createElement(bossPage.default, { params } as never), "%2Fboss"],
    ["a Quest", () => createElement(skillPage.default, { params } as never), "%2Fskills%2Fs1"],
    [
      "the account",
      () => createElement(AccountPage, { searchParams: Promise.resolve({}) } as never),
      "%2Faccount",
    ],
  ];

  it.each(PAGES)("%s redirects to sign-in", async (_page, element, end) => {
    const page = element() as ReactElement;
    const rendered = (page.type as (props: unknown) => ReactNode)(page.props);

    const error = await renderBoundary(rendered).catch((e: unknown) => e);

    const [kind, , target] = (error as { digest: string }).digest.split(";");
    expect(kind).toBe("NEXT_REDIRECT");
    expect(target.startsWith("/sign-in?next=%2F")).toBe(true);
    expect(target.endsWith(end)).toBe(true);
  });

  it("reads nothing for a protected page's title", async () => {
    for (const page of [adventurePage, bossPage, skillPage]) {
      const metadata = await page.generateMetadata({ params } as never);
      expect(metadata.title).toBe("Sign in · SkillForge");
    }
  });
});
