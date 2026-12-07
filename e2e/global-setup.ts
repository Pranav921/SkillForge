import { chromium, expect, type FullConfig } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { E2E_USER, savedCookies, submitTestSignIn } from "./auth-state";
import { missingClassSelectors } from "./stylesheet";

/**
 * The dev server compiles a route on its first request, which can take about
 * 30 seconds. Request each route once, signed in, and read the whole response,
 * before any test runs. The ids below do not exist, so only the signed-in
 * Learner is written to the database. The generation endpoint only accepts POST,
 * so the GET is answered with 405 after the route has compiled and nothing runs.
 */
const WARM_UP_ROUTES = [
  "/",
  "/sign-in",
  "/demo",
  "/demo/skills/warm-up",
  "/privacy",
  "/account",
  "/auth/callback",
  // POST only, like the generation endpoints below: a GET compiles them.
  "/auth/sign-out",
  "/account/delete",
  "/adventures/warm-up",
  "/adventures/warm-up/skills/warm-up",
  "/adventures/warm-up/boss",
  // Any unknown route: compiles the not-found page.
  "/warm-up-unknown-route",
  "/api/adventures/generate",
  "/api/skills/regenerate-quest",
  // Answers 401 without the cron secret, after compiling.
  "/api/health",
];

async function fetchText(url: string | URL) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  return response.text();
}

/** Signs the tests' user in through the test provider and saves the browser state. */
async function signIn(baseURL: string, stateFile: string) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL });
    page.setDefaultTimeout(120_000);
    await page.goto("/sign-in");
    await submitTestSignIn(page, E2E_USER);
    await expect(page.getByTestId("header-level")).toBeVisible({ timeout: 120_000 });
    await page.context().storageState({ path: stateFile });
  } finally {
    await browser.close();
  }
}

/**
 * Throws if the home page's stylesheets lack a class that `globals.css`
 * defines, because the server compiled them before the latest edit.
 */
async function checkStylesAreCurrent(baseURL: string) {
  const html = await fetchText(baseURL);
  const hrefs = [...html.matchAll(/<link\b[^>]*\srel="stylesheet"[^>]*>/g)].flatMap(
    ([tag]) => tag.match(/\shref="([^"]*)"/)?.[1].replaceAll("&amp;", "&") ?? [],
  );
  const served = await Promise.all(hrefs.map((href) => fetchText(new URL(href, baseURL))));
  const source = readFileSync(path.join(__dirname, "../src/app/globals.css"), "utf8");
  const missing = missingClassSelectors(source, served.join("\n"));
  if (missing.length > 0) {
    throw new Error(
      `The test server at ${baseURL} serves a stale stylesheet. src/app/globals.css ` +
        `defines class selectors it lacks, such as: ${missing.slice(0, 10).join(", ")}`,
    );
  }
}

export default async function globalSetup(config: FullConfig) {
  // Each project has its own server, warmed side by side.
  await Promise.all(
    config.projects.map(async ({ use: { baseURL, storageState } }) => {
      if (!baseURL || typeof storageState !== "string") {
        throw new Error("baseURL and storageState must be configured.");
      }
      await signIn(baseURL, storageState);
      const cookie = savedCookies(storageState)
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
      for (const route of WARM_UP_ROUTES) {
        const response = await fetch(new URL(route, baseURL), {
          headers: { cookie },
          signal: AbortSignal.timeout(120_000),
        });
        await response.text();
      }
      await checkStylesAreCurrent(baseURL);
    }),
  );
}
