import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeTempDir, removeDir } from "../test-support";

const SCRIPT = path.join(process.cwd(), "scripts", "scan-client-secrets.mjs");
const SENTINEL = "SENTINEL-BUILD-SCAN-5d2b";

let dir: string;
beforeAll(async () => {
  dir = await makeTempDir();
  await mkdir(path.join(dir, "clean", "chunks"), { recursive: true });
  await mkdir(path.join(dir, "leaky", "chunks"), { recursive: true });
  await writeFile(path.join(dir, "clean", "chunks", "a.js"), "console.log('hi')");
  await writeFile(path.join(dir, "leaky", "chunks", "b.js"), `var k="${SENTINEL}";`);
});
afterAll(async () => {
  await removeDir(dir);
});

function scan(...args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

describe("scan-client-secrets script", () => {
  it("exits 0 when the sentinel is absent", () => {
    expect(scan(SENTINEL, path.join(dir, "clean")).status).toBe(0);
  });

  it("exits non-zero when the sentinel is present, naming the file but not the value", () => {
    const r = scan(SENTINEL, path.join(dir, "leaky"));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("b.js");
    expect(r.stderr + r.stdout).not.toContain(SENTINEL);
  });

  it("exits 2 without a sentinel or for a missing directory", () => {
    expect(scan().status).toBe(2);
    expect(scan(SENTINEL, path.join(dir, "missing")).status).toBe(2);
  });
});

describe("scan-client-secrets --build (npm run scan:secrets)", () => {
  // A stand-in for `next build` that writes one client file.
  async function fakeNext(name: string, body: string) {
    const cwd = path.join(dir, name);
    const bin = path.join(cwd, "node_modules", "next", "dist", "bin");
    await mkdir(bin, { recursive: true });
    await writeFile(
      path.join(bin, "next"),
      `const fs = require("node:fs");
       fs.mkdirSync(".next/static", { recursive: true });
       fs.mkdirSync(".next/server/app", { recursive: true });
       ${body}`,
    );
    return cwd;
  }
  const build = (cwd: string) =>
    spawnSync(process.execPath, [SCRIPT, "--build"], { cwd, encoding: "utf8" });

  it("passes when no secret setting reaches the client output", async () => {
    const cwd = await fakeNext("fake-clean", `fs.writeFileSync(".next/static/a.js", "hi");`);
    expect(build(cwd).status).toBe(0);
  });

  it.each([
    "SKILLFORGE_DATABASE_ADMIN_URL",
    "SKILLFORGE_DATABASE_URL",
    "SKILLFORGE_APP_DB_PASSWORD",
    "SUPABASE_SECRET_KEY",
    "CRON_SECRET",
    "SKILLFORGE_ANTHROPIC_API_KEY",
    "SKILLFORGE_GEMINI_API_KEY",
  ])("fails when the build leaks %s, without printing it", async (name) => {
    const cwd = await fakeNext(
      `fake-${name}`,
      `fs.writeFileSync(".next/static/leak.js", process.env.${name});`,
    );
    const r = build(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("leak.js");
    // Every sentinel holds this marker; no value may be echoed.
    expect(r.stdout + r.stderr).not.toContain("SENTINEL-");
  });

  it("exits 2 when the build fails", async () => {
    const cwd = await fakeNext("fake-broken", "process.exit(1);");
    expect(build(cwd).status).toBe(2);
  });
});

describe("scan-client-secrets default build layout", () => {
  // Builds a fake `.next` folder in its own working directory.
  async function fakeBuild(name: string, files: Record<string, string>) {
    const cwd = path.join(dir, name);
    const base = {
      ".next/static/chunks/a.js": "console.log('hi')",
      ".next/server/app/base.html": "<html></html>",
    };
    for (const [rel, content] of Object.entries({ ...base, ...files })) {
      const full = path.join(cwd, rel);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, content);
    }
    return cwd;
  }
  function scanIn(cwd: string) {
    return spawnSync(process.execPath, [SCRIPT, SENTINEL], { cwd, encoding: "utf8" });
  }

  it("passes a clean build, even when server code reads the key", async () => {
    const cwd = await fakeBuild("build-clean", {
      ".next/server/app/index.html": "<html>hello</html>",
      ".next/server/app/index.segments/_tree.segment.rsc": "0:[]",
      ".next/server/app/page.js": `process.env.KEY; var k="${SENTINEL}";`,
      ".next/server/chunks/c.js": `var k="${SENTINEL}";`,
    });
    expect(scanIn(cwd).status).toBe(0);
  });

  it("fails when the sentinel is in a prerendered HTML file", async () => {
    const cwd = await fakeBuild("build-html", {
      ".next/server/app/index.html": `<html>${SENTINEL}</html>`,
    });
    const r = scanIn(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("index.html");
    expect(r.stderr + r.stdout).not.toContain(SENTINEL);
  });

  it("fails when the sentinel is in an RSC payload file", async () => {
    const cwd = await fakeBuild("build-rsc", {
      ".next/server/app/adventures.segments/_tree.segment.rsc": `0:"${SENTINEL}"`,
    });
    const r = scanIn(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("_tree.segment.rsc");
  });

  it("fails when the sentinel is in a client static asset", async () => {
    const cwd = await fakeBuild("build-static", {
      ".next/static/chunks/b.js": `var k="${SENTINEL}";`,
    });
    expect(scanIn(cwd).status).toBe(1);
  });

  it("exits 2 when the build output is missing", async () => {
    const cwd = path.join(dir, "no-build");
    await mkdir(cwd, { recursive: true });
    expect(scanIn(cwd).status).toBe(2);
  });
});
