import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Learner data must never go into a cache shared between requests, and the
// Supabase secret key stays in its one server-only module.

const SRC = path.join(process.cwd(), "src");

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(ts|tsx|js|mjs)$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({
    file: file.replaceAll("\\", "/"),
    text: readFileSync(path.join(SRC, file), "utf8"),
  }));

describe("the source in src/", () => {
  it("has files to scan", () => {
    expect(sources.map((s) => s.file)).toContain("app/page.tsx");
  });

  it("has no `use cache` directive and no `unstable_cache`", () => {
    const cached = sources.filter((s) => /["']use cache\b|\bunstable_cache\b/.test(s.text));
    expect(cached.map((s) => s.file)).toEqual([]);
  });

  it("reads the Supabase secret key only in the server-only admin module", () => {
    const readers = sources.filter((s) => s.text.includes("SUPABASE_SECRET_KEY"));
    expect(readers.map((s) => s.file)).toEqual(["server/auth/admin.ts"]);
    expect(readers[0].text).toContain('import "server-only";');
    expect(readers[0].text).not.toContain('"use client"');
    expect(sources.filter((s) => s.text.includes("NEXT_PUBLIC_SUPABASE_SECRET"))).toEqual([]);
  });

  it("imports that module from no client code", () => {
    // Relative imports from inside server/ count too.
    const importers = sources.filter((s) =>
      /from ["']([^"']*auth\/admin|\.\/admin)["']/.test(s.text),
    );
    // The configuration check asks only whether the key is usable.
    expect(importers.map((s) => s.file).sort()).toEqual([
      "app/account/delete/route.ts",
      "server/runtime-config.ts",
    ]);
  });
});
