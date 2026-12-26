import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classifyPaths, globToRegExp, matchesGlob, privateReferences, validateRules } from "./classify.mjs";
import { listTree } from "./git.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(here, "..", "..");
const rules = JSON.parse(readFileSync(path.join(here, "public-paths.json"), "utf8"));

describe("glob matching", () => {
  it.each([
    ["README.md", "README.md", true],
    ["README.md", "docs/README.md", false],
    ["src/*.ts", "src/a.ts", true],
    ["src/*.ts", "src/deep/a.ts", false],
    ["src/**", "src/a/b/c.ts", true],
    ["src/**", "srcs/a.ts", false],
    ["src/", "src/a/b.ts", true],
    ["**/*.test.ts", "a.test.ts", true],
    ["**/*.test.ts", "a/b/c.test.ts", true],
    ["a/**/z.txt", "a/z.txt", true],
    ["a/**/z.txt", "a/b/c/z.txt", true],
    ["a/**/z.txt", "ab/z.txt", false],
    ["file?.md", "file1.md", true],
    ["file?.md", "file/.md", false],
    [".env.example", ".env.example", true],
    [".env.example", "xenvxexample", false],
    ["a+b(1).md", "a+b(1).md", true],
    ["docs/agents/**", "docs/agents/publication.md", true],
    ["docs/agents/**", "docs/agentsx/a.md", false],
  ])("%s against %s is %s", (glob, filePath, expected) => {
    expect(matchesGlob(glob, filePath)).toBe(expected);
  });

  it("is case-sensitive", () => {
    expect(globToRegExp("CLAUDE.md").test("claude.md")).toBe(false);
  });
});

describe("classification", () => {
  const sample = { public: ["src/**", "README.md"], private: [".scratch/**", "src/secret.ts"] };

  it("sorts every path into exactly one class", () => {
    const result = classifyPaths(
      ["README.md", "src/a.ts", ".scratch/x.md", "other.txt", "src/secret.ts", "src/b.ts"],
      sample,
    );
    expect(result.published).toEqual(["README.md", "src/a.ts", "src/b.ts"]);
    expect(result.privateFiles).toEqual([".scratch/x.md"]);
    expect(result.unclassified).toEqual(["other.txt"]);
    expect(result.ambiguous).toEqual(["src/secret.ts"]);
  });

  it("derives the private references from literal and directory globs", () => {
    expect(
      privateReferences({ private: [".scratch/**", "CLAUDE.md", "docs/agents/", "**/*.pem", "docs/x?.md"] }),
    ).toEqual([".scratch/", "CLAUDE.md", "docs/agents/"]);
  });
});

describe("rules file validation", () => {
  it("accepts the repository's rules file", () => {
    expect(validateRules(rules)).toEqual([]);
  });

  it.each([
    [null, "JSON object"],
    [{ public: "src/**", private: [] }, '"public" must be a list'],
    [{ public: [], private: ["/abs"] }, "relative"],
    [{ public: ["../up"], private: [] }, "relative"],
    [{ public: [], private: [], allow: [{ file: "a", rule: "x" }] }, '"reason" is required'],
    [{ public: [], private: [], allow: [{ file: "a", reason: "r" }] }, '"rule" is required'],
  ])("reports %j", (value, text) => {
    expect(validateRules(value).join("\n")).toContain(text);
  });

  it("gives a reason for every allowlist entry", () => {
    for (const entry of rules.allow) expect(entry.reason.trim()).not.toBe("");
  });
});

describe("this repository", () => {
  const tracked = listTree(repositoryRoot, "HEAD").map((entry) => entry.path);

  it("classifies every file tracked at HEAD exactly once", () => {
    const result = classifyPaths(tracked, rules);
    expect(result.unclassified).toEqual([]);
    expect(result.ambiguous).toEqual([]);
    expect(result.published.length).toBeGreaterThan(0);
  });

  it("keeps the private paths private", () => {
    const personal = ["OWNER_NEXT_STEPS", "PORTFOLIO", "LEARNING_GUIDE", "LEARNING_SOLUTIONS", "INTERVIEW_QUESTIONS", "PROJECT_CONTEXT", "PROJECT_BRIEF"];
    const privatePaths = [
      ".scratch/redesign/spec.md",
      ".claude/efficient-dev.json",
      "CLAUDE.md",
      "docs/agents/publication.md",
      ...personal.map((name) => `docs/${name}.md`),
    ];
    const result = classifyPaths(privatePaths, rules);
    expect(result.privateFiles).toEqual([...privatePaths].sort());
  });

  it("publishes the application", () => {
    const result = classifyPaths(["src/app/page.tsx", "package.json", "docs/adr/0009-x.md", "scripts/publication/sync-public.mjs"], rules);
    expect(result.unclassified).toEqual([]);
    expect(result.privateFiles).toEqual([]);
  });

  it("names the private paths public files must not mention", () => {
    expect(privateReferences(rules)).toEqual(
      expect.arrayContaining([".scratch/", ".claude/", "CLAUDE.md", "docs/agents/", "docs/PORTFOLIO.md"]),
    );
  });
});
