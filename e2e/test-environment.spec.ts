import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { NextConfig } from "next";
import playwrightConfig, { E2E_AI_DATABASE_URL, E2E_DATABASE_URL } from "../playwright.config";
import { ENV } from "../src/server/ai/config";
import { expect, test } from "./fixtures";
import { definesGraphLibrary } from "./graph-library";
import { missingClassSelectors } from "./stylesheet";

// Checks of the browser-test environment itself. None of them opens a browser.

// The whole 871-byte dev chunk (2026-11-26) that loads the graph. It only lists
// the library's files and module paths.
const LOADER_STUB = `(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push([typeof document === "object" ? document.currentScript : undefined,
"[project]/src/app/adventures/[adventureId]/skill-graph.tsx [app-client] (ecmascript, next/dynamic entry, async loader)", ((__turbopack_context__) => {

__turbopack_context__.v((parentImport) => {
    return Promise.all([
  {
    "path": "static/chunks/node_modules_@xyflow_react_dist_style_css_0637kl6bx80sl.css",
    "included": [
      "[project]/node_modules/@xyflow/react/dist/style.css.css [app-client] (css)"
    ]
  },
  "static/chunks/node_modules_12cyphwo3hnu7._.js",
  "static/chunks/src_1d5f9t4wj1xst._.js"
].map((chunk) => __turbopack_context__.l(chunk))).then(() => {
        return parentImport("[project]/src/app/adventures/[adventureId]/skill-graph.tsx [app-client] (ecmascript, next/dynamic entry)");
    });
});
}),
]);`;

// Trimmed from the dev chunk that holds the library.
const LIBRARY_CHUNK = `(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push([typeof document === "object" ? document.currentScript : undefined,
"[project]/node_modules/@xyflow/react/dist/index.js [app-client] (ecmascript) <locals>", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "Background",
    ()=>Ua,
    "BackgroundVariant",
    ()=>Ra,
]);
}),
]);`;

// Trimmed from the app's own graph chunk, which imports and queries the library.
const APP_CHUNK = `(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push([typeof document === "object" ? document.currentScript : undefined,
"[project]/src/app/adventures/[adventureId]/skill-graph.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

var xyflow = __turbopack_context__.i("[project]/node_modules/@xyflow/react/dist/index.js [app-client] (ecmascript) <locals>");
        const pane = node?.closest(".react-flow");
        for (const el of [
            pane,
            ...pane.querySelectorAll(".react-flow__renderer")
        ]){
            el.scrollLeft = 0;
        }
}),
]);`;

test.describe("the graph library detector", () => {
  test("ignores a loader that only lists the library", () => {
    expect(Buffer.byteLength(LOADER_STUB)).toBe(871);
    expect(definesGraphLibrary(LOADER_STUB)).toBe(false);
  });

  test("finds a chunk that defines a library module", () => {
    expect(definesGraphLibrary(LIBRARY_CHUNK)).toBe(true);
  });

  test("ignores an app chunk that only queries the library's elements", () => {
    expect(definesGraphLibrary(APP_CHUNK)).toBe(false);
  });
});

test("the stylesheet check reports the class selectors a stale stylesheet lacks", () => {
  const source = `/* Shared styles: .only-in-a-comment */
.view-row { margin-top: -0.5rem; }
@media (min-width: 961px) {
  .skill-graph .graph-where p span { color: gray; }
}`;
  const stale = `/* .graph-where isn't compiled yet */
.view-row { margin-top: -.5rem }
.skill-graph::after { content: ".graph-where {"; }`;
  const fresh = `.view-row{margin-top:-.5rem}
@media (width>=961px){.skill-graph .graph-where p span{color:gray}}`;

  expect(missingClassSelectors(source, stale)).toEqual([".graph-where"]);
  expect(missingClassSelectors(source, fresh)).toEqual([]);
});

/** next.config reads the environment when loaded, so each call loads it afresh. */
function loadNextConfig(devCache: string | undefined): NextConfig {
  const load = createRequire(__filename);
  const file = load.resolve("../next.config.ts");
  const saved = process.env.SKILLFORGE_DEV_CACHE;
  const set = (value: string | undefined) => {
    if (value === undefined) delete process.env.SKILLFORGE_DEV_CACHE;
    else process.env.SKILLFORGE_DEV_CACHE = value;
  };
  set(devCache);
  try {
    delete load.cache[file];
    return load(file).default;
  } finally {
    set(saved);
    delete load.cache[file];
  }
}

test("next.config turns the dev cache off only when asked", () => {
  const off = loadNextConfig("off").experimental;
  expect(off?.turbopackFileSystemCacheForDev).toBe(false);
  expect(off?.turbopackFileSystemCacheForBuild).toBe(false);
  // Left unset, so Next.js applies its default: on.
  const unset = loadNextConfig(undefined).experimental;
  expect(unset?.turbopackFileSystemCacheForDev).toBeUndefined();
  expect(unset?.turbopackFileSystemCacheForBuild).toBe(false);
});

test("npm run dev and npm start listen only on this computer", () => {
  const file = path.join(__dirname, "../package.json");
  const { scripts } = JSON.parse(readFileSync(file, "utf8"));
  expect(scripts.dev).toBe("next dev --hostname 127.0.0.1");
  expect(scripts.start).toBe("next start --hostname 127.0.0.1");
});

test("both test servers run without the dev cache", () => {
  const servers = [playwrightConfig.webServer ?? []].flat();
  expect(servers.map((server) => server.env?.SKILLFORGE_DEV_CACHE)).toEqual(["off", "off"]);
});

/** Every SKILLFORGE_* variable read outside `ENV`, apart from the per-server ones. */
const OTHER_SETTINGS = [
  "SKILLFORGE_OFFER_SAMPLE",
  "SKILLFORGE_ALLOWED_HOSTS",
  "SKILLFORGE_EVAL_CONFIRM",
  "SKILLFORGE_EVAL_KEEP_RAW",
  "SKILLFORGE_EVAL_SET",
  "SKILLFORGE_SCAN_SENTINEL",
  "SKILLFORGE_AUTH_PROVIDER",
  "SKILLFORGE_AUTH_TEST_ENABLED",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "CRON_SECRET",
];

test("both test servers set every setting, so .env.local can fill none", () => {
  const names = Object.values(ENV).flatMap((entry) =>
    typeof entry === "string" ? [entry] : Object.values(entry),
  );
  const servers = [playwrightConfig.webServer ?? []].flat();
  for (const server of servers) {
    const missing = [...names, ...OTHER_SETTINGS].filter((name) => server.env?.[name] === undefined);
    expect(missing).toEqual([]);
  }
  // Apart from what each server chooses, every setting is empty.
  const chosen = servers.map((server) =>
    Object.fromEntries(Object.entries(server.env ?? {}).filter(([, value]) => value !== "")),
  );
  expect(chosen).toEqual([
    {
      SKILLFORGE_AUTH_PROVIDER: "test",
      SKILLFORGE_AUTH_TEST_ENABLED: "1",
      SKILLFORGE_AI_PROVIDER: "none",
      SKILLFORGE_OFFER_SAMPLE: "1",
      SKILLFORGE_DATABASE_URL: E2E_DATABASE_URL,
      SKILLFORGE_DIST_DIR: ".next-e2e",
      SKILLFORGE_DEV_CACHE: "off",
    },
    {
      SKILLFORGE_AUTH_PROVIDER: "test",
      SKILLFORGE_AUTH_TEST_ENABLED: "1",
      SKILLFORGE_AI_PROVIDER: "fixture",
      SKILLFORGE_AI_FIXTURE_ENABLED: "1",
      SKILLFORGE_AI_DAILY_CAP: "500",
      SKILLFORGE_AI_DAILY_CAP_PER_LEARNER: "500",
      SKILLFORGE_DATABASE_URL: E2E_AI_DATABASE_URL,
      SKILLFORGE_DIST_DIR: ".next-e2e-ai",
      SKILLFORGE_DEV_CACHE: "off",
    },
  ]);
});

// Runs Next.js's own env loader the way a server is started (Playwright's shell,
// then npm, then Node) beside a made-up .env.local that sets every variable.
test("empty settings survive the shell and npm, and .env.local leaves them empty", ({}, testInfo) => {
  const nextRequire = createRequire(createRequire(__filename).resolve("next/package.json"));
  const probe = `const { loadEnvConfig } = require(${JSON.stringify(nextRequire.resolve("@next/env"))});
loadEnvConfig(__dirname, true);
const names = JSON.parse(require("node:fs").readFileSync(__dirname + "/names.json", "utf8"));
console.log(JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name]]))));`;
  // A variable no server sets. It shows that the made-up file was really loaded.
  const control = "SKILLFORGE_PROBE_CONTROL";

  for (const [index, server] of [playwrightConfig.webServer ?? []].flat().entries()) {
    const dir = testInfo.outputPath(`server-${index}`);
    const names = [...Object.keys(server.env ?? {}), control];
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "package.json"), `{ "scripts": { "probe": "node probe.js" } }`);
    writeFileSync(path.join(dir, "probe.js"), probe);
    writeFileSync(path.join(dir, "names.json"), JSON.stringify(names));
    writeFileSync(
      path.join(dir, ".env.local"),
      names.map((name) => `${name}=from-env-local\n`).join(""),
    );

    const output = execSync("npm run --silent probe", {
      cwd: dir,
      encoding: "utf8",
      timeout: 20_000,
      // Merged as Playwright merges a server's env.
      env: {
        ...process.env,
        ...server.env,
        NODE_ENV: "development",
        npm_config_update_notifier: "false",
      },
    });

    // Next.js logs the files it loads, so the probe's answer is the last line.
    expect(JSON.parse(output.trim().split("\n").at(-1)!)).toEqual({
      ...server.env,
      [control]: "from-env-local",
    });
  }
});
