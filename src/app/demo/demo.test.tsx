import { prerender } from "react-dom/static";
import type { ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { exampleAdventure } from "./example";
import DemoPage from "./page";
import DemoSkillPage from "./skills/[skillId]/page";

// Outside a request, `connection()` has nothing to wait for.
vi.mock("next/server", () => ({ connection: async () => {} }));
// Importing any of these from a page under /demo fails this file.
const forbidden = vi.hoisted(() => (name: string) => () => {
  throw new Error(`/demo must not use ${name}`);
});
vi.mock("@/server/db/client", forbidden("the database"));
vi.mock("@/server/context", forbidden("a Learner context"));
vi.mock("@/server/auth/session", forbidden("the session"));
vi.mock("@/server/ai/instance", forbidden("the AI provider"));

beforeAll(() => {
  vi.stubEnv("SKILLFORGE_DATABASE_URL", "postgres://nobody:nothing@127.0.0.1:1/none");
  vi.stubEnv("SKILLFORGE_AI_PROVIDER", "none");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

async function html(node: ReactNode) {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

describe("the example Adventure", () => {
  const { skills, boss } = exampleAdventure();

  it("shows a new Learner's states", () => {
    expect(skills.filter((s) => s.state === "available").length).toBeGreaterThan(0);
    expect(skills.every((s) => s.state !== "completed")).toBe(true);
    expect(boss.state).toBe("locked");
  });

  it("renders the Skill Tree without a database or AI", async () => {
    const page = await html(<DemoPage />);
    // The Map is the default view and loads on the client: the page has the top bar.
    expect(page).toContain("Skill Tree view");
    expect(page).toContain("Python Basics");
    expect(page).toContain("Sign in to play");
  });

  it("renders every Skill's Lesson and Quest with nothing to submit", async () => {
    for (const s of skills) {
      const page = await html(
        <DemoSkillPage
          params={Promise.resolve({ skillId: s.id })}
          searchParams={Promise.resolve({})}
        />,
      );
      expect(page).toContain("Learning objectives");
      expect(page).toContain(s.questType === "practical" ? "Practical Quest" : "Knowledge Quest");
      expect(page).not.toMatch(/<(form|input|textarea|button type="submit")\b/);
    }
  });
});
