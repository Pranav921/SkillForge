import { readFileSync } from "node:fs";
import path from "node:path";
import type { APIRequestContext } from "@playwright/test";
import { signedInContext } from "./auth-state";
import { createClient } from "./db";
import { expect, test } from "./fixtures";

// The two-user proof over HTTP. A knows every one of B's ids and sends them
// straight to each Server Action and API route, not through the UI. It runs
// against the server with the `fixture` AI provider, so that a provider call or
// a unit of quota would show in the database.

const BASE_URL = "http://127.0.0.1:3101";
const DATABASE_URL = "file:./data/e2e-ai.db";

test.use({ baseURL: BASE_URL, storageState: { cookies: [], origins: [] } });

type Row = Record<string, unknown>;

async function query(sql: string, ...args: (string | number)[]): Promise<Row[]> {
  const client = createClient({ url: DATABASE_URL });
  try {
    return (await client.execute({ sql, args })).rows;
  } finally {
    client.close();
  }
}

interface ActionEntry {
  filename?: string;
  exportedName?: string;
  workers: Record<string, unknown>;
}

/** The ids the server accepts for `src/app/actions.ts`, from its own manifest. */
function serverActions(): Map<string, { id: string; path: string }> {
  const file = path.join(
    __dirname,
    "..",
    ".next-e2e-ai",
    "dev",
    "server",
    "server-reference-manifest.json",
  );
  const manifest = JSON.parse(readFileSync(file, "utf8")) as { node: Record<string, ActionEntry> };
  const actions = new Map<string, { id: string; path: string }>();
  for (const [id, entry] of Object.entries(manifest.node)) {
    if (entry.filename !== "src/app/actions.ts" || !entry.exportedName) continue;
    const workers = Object.keys(entry.workers);
    const worker = workers.includes("app/page") ? "app/page" : workers[0];
    const route = worker.replace(/^app/, "").replace(/\/page$/, "");
    actions.set(entry.exportedName, { id, path: route.replace(/\[\w+\]/g, "warm-up") || "/" });
  }
  return actions;
}

/** Sends a Server Action request as the browser would, and reads its return value. */
async function replay(request: APIRequestContext, name: string, args: unknown[]) {
  const action = serverActions().get(name)!;
  const response = await request.post(action.path, {
    headers: {
      "next-action": action.id,
      accept: "text/x-component",
      origin: BASE_URL,
      "content-type": "text/plain;charset=UTF-8",
    },
    data: JSON.stringify(args),
  });
  // Next.js writes this header itself on a Server Action response.
  expect(response.headers()["cache-control"], name).toContain("no-store");
  const body = await response.text();
  const line = body.split("\n").find((l) => l.startsWith("1:{"));
  if (!line) throw new Error(`${name} returned ${response.status()} and no result.`);
  return JSON.parse(line.slice(2)) as { ok: boolean; value?: unknown; error?: { code: string } };
}

/** `startAdventureAction` is a form action: it is sent as a form without scripts is. */
function postStart(request: APIRequestContext, starterTreeId: string) {
  const { id } = serverActions().get("startAdventureAction")!;
  return request.post("/", {
    headers: { origin: BASE_URL },
    multipart: { [`$ACTION_ID_${id}`]: "", starterTreeId },
    maxRedirects: 0,
  });
}

interface Question {
  id: string;
  options: { id: string; correct?: boolean }[];
}

/** A submission that passes: every question's correct option, from the database. */
async function passing(table: "quest_version" | "boss_quest_version", versionId: string) {
  const [row] = await query(`SELECT content FROM ${table} WHERE id = ?`, versionId);
  const { questions } = row.content as { questions: Question[] };
  return {
    questVersionId: versionId,
    shownOrder: questions.map((q) => ({ questionId: q.id, optionIds: q.options.map((o) => o.id) })),
    answers: questions.map((q) => ({
      questionId: q.id,
      optionId: q.options.find((o) => o.correct)!.id,
    })),
  };
}

/** Everything B owns, and everything an AI call or a quota charge would change. */
async function snapshot(learnerId: string, adventureId: string) {
  const mine = "SELECT id FROM skill WHERE adventure_id = ?";
  const read = async (sql: string, ...args: string[]) =>
    (await query(`SELECT row_to_json(r)::text AS row FROM (${sql}) r ORDER BY 1`, ...args)).map(
      (r) => r.row,
    );
  return {
    learner: await read("SELECT * FROM learner WHERE id = ?", learnerId),
    adventures: await read("SELECT * FROM adventure WHERE learner_id = ?", learnerId),
    skills: await read("SELECT * FROM skill WHERE adventure_id = ?", adventureId),
    lessons: await read(`SELECT * FROM lesson WHERE skill_id IN (${mine})`, adventureId),
    versions: await read(`SELECT * FROM quest_version WHERE skill_id IN (${mine})`, adventureId),
    attempts: await read(`SELECT * FROM attempt WHERE skill_id IN (${mine})`, adventureId),
    completions: await read(`SELECT * FROM completion WHERE skill_id IN (${mine})`, adventureId),
    boss: await read("SELECT * FROM boss_quest WHERE adventure_id = ?", adventureId),
    bossVersions: await read("SELECT * FROM boss_quest_version WHERE adventure_id = ?", adventureId),
    bossAttempts: await read("SELECT * FROM boss_attempt WHERE adventure_id = ?", adventureId),
    bossParts: await read("SELECT * FROM boss_part_completion WHERE adventure_id = ?", adventureId),
    quota: await read("SELECT * FROM ai_learner_counter WHERE learner_id = ?", learnerId),
    usage: await read("SELECT * FROM ai_usage"),
    calls: await read("SELECT * FROM ai_call_counter"),
  };
}

test("A cannot read, change, delete or generate anything of B's", async ({ browser }) => {
  test.setTimeout(180_000);
  const run = Date.now().toString(36);
  const secret = `Quokka${run}`;
  const a = await signedInContext(browser, BASE_URL, `iso-a-${run}`);
  const b = await signedInContext(browser, BASE_URL, `iso-b-${run}`);
  const bId = `test-iso-b-${run}`;

  // B: a full Adventure. The names are then replaced with ones only B has.
  const started = await postStart(b.context.request, "python-basics");
  expect(started.status()).toBe(303);
  const [{ id }] = await query("SELECT id FROM adventure WHERE learner_id = ?", bId);
  const adventureId = String(id);
  await query("UPDATE adventure SET name = ? WHERE id = ?", `${secret} adventure`, adventureId);
  await query(
    "UPDATE skill SET name = ? || ' skill ' || position, description = ? WHERE adventure_id = ?",
    secret,
    `${secret} description`,
    adventureId,
  );
  await query(
    "UPDATE lesson SET body = ? || body WHERE skill_id IN (SELECT id FROM skill WHERE adventure_id = ?)",
    `${secret} lesson. `,
    adventureId,
  );
  await query(
    "UPDATE boss_quest SET name = ?, description = ?, capstone_task = ? WHERE adventure_id = ?",
    `${secret} boss`,
    `${secret} boss description`,
    `${secret} capstone`,
    adventureId,
  );

  const skills = await query(
    `SELECT s.id, s.quest_type, v.id AS version,
            EXISTS (SELECT 1 FROM prerequisite p WHERE p.skill_id = s.id) AS needs
     FROM skill s LEFT JOIN quest_version v ON v.skill_id = s.id AND v.is_current
     WHERE s.adventure_id = ? ORDER BY s.position`,
    adventureId,
  );
  const first = skills.find((s) => !s.needs && s.quest_type === "knowledge")!;
  const skillId = String(first.id);
  const practical = String((skills.find((s) => s.quest_type === "practical") ?? first).id);
  const versionId = String(first.version);
  const [bossVersion] = await query(
    "SELECT id FROM boss_quest_version WHERE adventure_id = ? AND is_current",
    adventureId,
  );

  // B's own requests work: an Attempt and a Completion, by the same replay A uses.
  expect((await replay(b.context.request, "startAttemptAction", [skillId])).ok).toBe(true);
  const attempt = { skillId, ...(await passing("quest_version", versionId)) };
  expect((await replay(b.context.request, "submitAttemptAction", [attempt])).ok).toBe(true);

  // One Skill without content, so that A opening it would call the provider.
  const unwritten = String(skills.at(-1)!.id);
  expect(unwritten).not.toBe(skillId);
  await query("DELETE FROM lesson WHERE skill_id = ?", unwritten);
  await query("DELETE FROM quest_version WHERE skill_id = ?", unwritten);
  await query("UPDATE skill SET content_state = 'not_generated' WHERE id = ?", unwritten);

  const before = await snapshot(bId, adventureId);
  expect(before.completions).toHaveLength(1);
  expect(before.attempts).toHaveLength(1);
  expect(before.bossVersions).toHaveLength(1);

  // Every Server Action, with B's ids, as A.
  const bossSubmission = {
    adventureId,
    ...(await passing("boss_quest_version", String(bossVersion.id))),
  };
  const calls: Record<string, unknown[]> = {
    startAttemptAction: [skillId],
    submitAttemptAction: [attempt],
    completePracticalQuestAction: [{ skillId: practical, adventureId, confirmed: true }],
    renameAdventureAction: [{ adventureId, name: "Hijacked" }],
    editSkillAction: [{ skillId, adventureId, name: "Hijacked", description: "Hijacked" }],
    previewAdventureDeletionAction: [adventureId],
    deleteAdventureAction: [{ adventureId, confirmed: true }],
    startBossAttemptAction: [adventureId],
    submitBossAttemptAction: [bossSubmission],
    completeCapstoneAction: [{ adventureId, confirmed: true }],
  };
  expect([...Object.keys(calls), "startAdventureAction"].sort()).toEqual(
    [...serverActions().keys()].sort(),
  );
  for (const [name, args] of Object.entries(calls)) {
    const result = await replay(a.context.request, name, args);
    expect(result, name).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(JSON.stringify(result), name).not.toContain(secret);
  }
  // The form action takes a Starter Tree id; B's Adventure id is not one.
  const refused = await postStart(a.context.request, adventureId);
  expect(refused.status()).toBeGreaterThanOrEqual(400);
  expect(await refused.text()).not.toContain(secret);

  // Both API routes.
  const api = (url: string, data: object) =>
    a.context.request.post(url, { headers: { origin: BASE_URL }, data });
  const regenerate = await api("/api/skills/regenerate-quest", { skillId, adventureId });
  expect(regenerate.status()).toBe(404);
  expect((await regenerate.json()).error.code).toBe("not_found");
  const generate = await api("/api/adventures/generate", {
    goal: "Learn chess fixture:valid-tree",
    startingDifficulty: "Beginner",
    learnerId: bId,
    adventureId,
  });
  expect(generate.status()).toBe(400);
  expect((await generate.json()).error.code).toBe("invalid_input");

  // B's pages, opened by A.
  for (const url of [
    `/adventures/${adventureId}`,
    `/adventures/${adventureId}/skills/${skillId}`,
    `/adventures/${adventureId}/skills/${unwritten}`,
    `/adventures/${adventureId}/boss`,
  ]) {
    expect(await (await a.context.request.get(url)).text(), url).not.toContain(secret);
    await a.page.goto(url);
    await expect(a.page.getByRole("heading", { level: 1, name: "Not found" }), url).toBeVisible();
    expect(await a.page.content(), url).not.toContain(secret);
  }

  // A's Dashboard, XP and Level hold nothing of B's.
  await a.page.goto("/");
  await expect(a.page.getByRole("region", { name: "Welcome" })).toBeVisible();
  await expect(a.page.getByTestId("header-xp")).toHaveText("0 XP");
  await expect(a.page.getByTestId("header-level")).toHaveText("Level 1");
  expect(await a.page.content()).not.toContain(secret);

  // Nothing of B's changed, in the database or as B sees it.
  expect(await snapshot(bId, adventureId)).toEqual(before);
  expect(
    await query("SELECT id FROM adventure WHERE learner_id = ?", `test-iso-a-${run}`),
  ).toEqual([]);
  await b.page.goto("/");
  await expect(
    b.page.getByRole("link", { name: `${secret} adventure`, exact: true }),
  ).toBeVisible();
  await expect(b.page.getByTestId("header-xp")).not.toHaveText("0 XP");

  await a.context.close();
  await b.context.close();
});
