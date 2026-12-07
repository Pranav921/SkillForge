import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ENV, type AiLogger } from "@/server/ai/config";
import { createAiRuntime, type AiRuntime } from "@/server/ai/runtime";
import { adventure, aiCallCounter, questVersion, skill } from "@/server/db/schema";
import { createTestDatabase, localContext, type TestDatabase } from "@/server/test-support";
import { generateAdventure } from "@/server/use-cases/generate-adventure";
import { openSkill } from "@/server/use-cases/knowledge-quest";
import type { UseCaseContext } from "@/server/use-cases/result";
import { POST as generateRoute } from "./adventures/generate/route";
import { POST as regenerateRoute } from "./skills/regenerate-quest/route";

// The two AI generation endpoints are route handlers, so they need their own
// same-origin, JSON-only and size checks (ticket 23b). The routes run against
// a temporary database and the `fixture` provider.

const state = vi.hoisted(() => ({ runtime: undefined as unknown, ctx: undefined as unknown }));
vi.mock("@/server/ai/instance", () => ({ getAiRuntime: async () => state.runtime }));
vi.mock("@/server/context", () => ({ getUseCaseContext: async () => state.ctx }));

const ORIGIN = "http://127.0.0.1:3100";
const HOST = "127.0.0.1:3100";
const FIXTURE_ENV = { [ENV.provider]: "fixture", [ENV.fixtureFlag]: "1" };
const logger: AiLogger = { warn: () => undefined };
const GOAL = "Learn chess fixture:valid-tree";

let t: TestDatabase;
let ctx: UseCaseContext;
let runtime: AiRuntime;
let skillId = "";
let adventureId = "";

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = await localContext(t.db);
  state.ctx = ctx;
});
afterAll(async () => {
  await t.cleanup();
});
beforeEach(async () => {
  await t.db.execute(sql`DELETE FROM adventure`);
  await t.db.execute(sql`DELETE FROM ai_call_counter`);
  runtime = createAiRuntime({ db: t.db, env: FIXTURE_ENV, logger });
  state.runtime = runtime;
});

/** A generated Adventure whose first Skill has been opened (so it has a Quest). */
async function openedSkill() {
  const made = await generateAdventure(
    ctx,
    { goal: GOAL, startingDifficulty: "Beginner" },
    { runtime, logger },
  );
  if (!made.ok || made.value.status !== "created") throw new Error("Expected created.");
  adventureId = made.value.adventureId;
  const [first] = await t.db
    .select()
    .from(skill)
    .where(eq(skill.adventureId, adventureId))
    .orderBy(skill.position);
  skillId = first.id;
  const opened = await openSkill(ctx, { skillId, adventureId }, { runtime, logger });
  if (!opened.ok) throw new Error("Expected an opened Skill.");
}

const ENDPOINTS = [
  {
    name: "generate Adventure",
    post: generateRoute,
    path: "/api/adventures/generate",
    body: () => ({ goal: GOAL, startingDifficulty: "Beginner" }),
  },
  {
    name: "regenerate Quest",
    post: regenerateRoute,
    path: "/api/skills/regenerate-quest",
    body: () => ({ skillId, adventureId }),
  },
];

function request(path: string, body: string, headers: Record<string, string | undefined>) {
  const h: Record<string, string> = { host: HOST };
  for (const [k, v] of Object.entries(headers)) if (v !== undefined) h[k] = v;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers: h, body });
}

async function snapshot() {
  return {
    calls: runtime.fixture!.callCount,
    counter: await t.db.select().from(aiCallCounter),
    adventures: await t.db.select().from(adventure),
    versions: await t.db.select().from(questVersion),
  };
}

describe.each(ENDPOINTS)("$name endpoint", ({ post, path, body }) => {
  const json = { "content-type": "application/json", origin: ORIGIN };
  const valid = () => JSON.stringify(body());
  const rejections: [string, number, () => Request][] = [
    ["a missing Origin", 403, () => request(path, valid(), { ...json, origin: undefined })],
    ["another origin", 403, () => request(path, valid(), { ...json, origin: "https://evil.example" })],
    ["a different port", 403, () => request(path, valid(), { ...json, origin: "http://127.0.0.1:3000" })],
    ["a null Origin", 403, () => request(path, valid(), { ...json, origin: "null" })],
    ["text/plain", 415, () => request(path, valid(), { ...json, "content-type": "text/plain" })],
    [
      "a form content type",
      415,
      () => request(path, "a=b", { ...json, "content-type": "application/x-www-form-urlencoded" }),
    ],
    ["no content type", 415, () => request(path, valid(), { origin: ORIGIN })],
    [
      "a body over 16 KB",
      413,
      () => request(path, JSON.stringify({ ...body(), pad: "x".repeat(16 * 1024) }), json),
    ],
    [
      "a multi-byte body over 16 KB",
      413,
      () => request(path, JSON.stringify({ pad: "é".repeat(9 * 1024) }), json),
    ],
  ];

  it.each(rejections)("rejects %s with %i and changes nothing", async (_name, status, make) => {
    await openedSkill();
    const before = await snapshot();

    const response = await post(make());

    expect(response.status).toBe(status);
    expect(await snapshot()).toEqual(before);
  });

  it("accepts a same-origin application/json request", async () => {
    await openedSkill();
    const before = await snapshot();

    const response = await post(
      request(path, valid(), {
        origin: ORIGIN,
        "content-type": "application/json; charset=utf-8",
      }),
    );

    expect(response.status).toBe(200);
    expect(runtime.fixture!.callCount).toBeGreaterThan(before.calls);
  });
});
