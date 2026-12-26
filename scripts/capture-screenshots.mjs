// Retakes the README and landing screenshots from the running app, in both themes.
//
//   npm run dev   (in another terminal, with the test auth provider and the fixture AI
//                  provider, as the browser tests use: nothing leaves this computer)
//   node scripts/capture-screenshots.mjs [http://localhost:3000]
//
// Everything shows Starter Tree content (Python Basics). No AI is called and nothing
// but the local server is contacted. Each theme signs in a new test Learner with a plain
// sample name, so run it against a database those names have not used yet (a new one).
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const baseURL = process.argv[2] ?? "http://localhost:3000";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL)) {
  throw new Error("This script only talks to a local server.");
}
const OUT = path.join(import.meta.dirname, "..", "docs", "screenshots");
mkdirSync(OUT, { recursive: true });
const SIZE = { width: 1440, height: 900 };
const LEARNER = { light: "Ada", dark: "Grace" };

const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({
      baseURL,
      viewport: SIZE,
      colorScheme: scheme,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const shot = async (name) => {
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(OUT, `${name}-${scheme}.png`), animations: "disabled" });
      console.log(`${name}-${scheme}.png`);
    };

    // Signed out: the landing page with its live example tree.
    await page.goto("/");
    await page.getByTestId("skill-node-running-python").waitFor();
    await shot("landing");

    // Signed in with the test auth provider, and a Python Basics Starter Tree.
    await page.goto("/sign-in");
    await page.getByLabel("Test user name").fill(LEARNER[scheme]);
    await page.getByRole("button", { name: "Sign in as test user" }).click();
    await page.getByRole("region", { name: "Welcome" }).waitFor();
    await shot("first-visit");
    await page.getByRole("button", { name: "Start Python Basics" }).click();
    await page.waitForURL((url) => /^\/adventures\/[^/]+$/.test(url.pathname));
    const runningPython = page.getByTestId("skill-graph").getByRole("button", { name: /^Running Python/ });
    await runningPython.waitFor();
    await runningPython.click();
    await page.getByTestId("inspector").waitFor();
    await shot("skill-inspector");
    await page.getByTestId("inspector").getByRole("link").first().click();
    await page.getByRole("heading", { name: "Lesson" }).waitFor();
    await shot("lesson");
    await context.close();
  }
} finally {
  await browser.close();
}
