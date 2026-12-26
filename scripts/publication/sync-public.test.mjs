// The sync command's command line. The behaviour is tested in sync-apply,
// sync-refusals, sync-drift and sync-scan (all use temporary git repositories).
import { afterAll, describe, expect, it } from "vitest";
import { world } from "./sync-fixtures.mjs";
import { cleanUp, runSync } from "./test-repos.mjs";

afterAll(cleanUp);

describe("command line", () => {
  it("--help documents every option", () => {
    const result = runSync(["--help"]);
    expect(result.status).toBe(0);
    for (const option of ["--target", "--apply", "--from", "--since", "--source", "--help"]) {
      expect(result.stdout).toContain(option);
    }
    expect(result.stdout).toContain("public-release");
    expect(result.stdout).toContain("Exit codes");
  });

  it("refuses unknown options and a missing --target", () => {
    expect(runSync(["--push"]).status).toBe(2);
    const missing = runSync([]);
    expect(missing.status).toBe(2);
    expect(missing.output).toContain("--target");
  });

  it("accepts --option=value", () => {
    const w = world();
    const result = runSync([`--source=${w.source.dir}`, `--target=${w.target.dir}`, `--since=${w.target.base}`]);
    expect(result.status).toBe(0);
  });
});
