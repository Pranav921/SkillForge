// The sample texts are assembled from parts, so this file holds no credential,
// address or user path of its own.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classifyPaths } from "./classify.mjs";
import { git, listTree } from "./git.mjs";
import { formatHit, scanFile, scanFiles, validateAllowNarrowing } from "./scan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

const references = [".scratch/", "CLAUDE.md", "docs/agents/", "docs/PORTFOLIO.md"];
const scan = (text, allow = [], file = "src/a.txt") =>
  scanFile(file, Buffer.from(text), { references, allow }).hits.map((hit) => `${hit.line}:${hit.rule}`);

const joined = (...parts) => parts.join("");

describe("credential rules", () => {
  it.each([
    ["anthropic-api-key", joined("sk-ant-", "api03-", "Ab1-".repeat(8))],
    ["openai-api-key", joined("sk-", "proj-", "Zy9_".repeat(8))],
    ["openai-api-key", joined("sk-", "a1b2".repeat(8))],
    ["google-api-key", joined("AIza", "Sy", "Qw3-".repeat(9))],
    ["github-token", joined("ghp_", "k9".repeat(20))],
    ["github-token", joined("github_pat_", "Ab1_".repeat(8))],
    ["private-key-block", joined("-----BEGIN ", "OPENSSH PRIVATE KEY-----")],
    ["private-key-block", joined("-----BEGIN ", "PRIVATE KEY-----")],
    ["jwt", [joined("eyJ", "hbGciOiJIUzI1"), joined("eyJ", "zdWIiOiIxMjM0"), "signatureValue12"].join(".")],
    ["database-url-password", joined("postgres", "://", "app:", "hunter2x", "@host/db")],
    ["database-url-password", joined("postgresql", "://", "app:", "hunter2x", "@host/db")],
    ["database-url-password", joined("mongodb+srv", "://", "app:", "hunter2x", "@host/db")],
  ])("finds %s", (rule, text) => {
    expect(scan(`one\nvalue = ${text}\n`)).toContain(`2:${rule}`);
  });

  it.each([
    "sk-ant-[A-Za-z0-9_-]{20,}",
    "risk-assessment-framework-for-everyone",
    "sk-short",
    "AIza-too-short",
    "ghp_short",
    joined("postgres", "://", "localhost:5432/db"),
    joined("postgres", "://", "user@host/db"),
    "-----BEGIN-----",
    "eyJ.eyJ.sig",
  ])("does not flag %s", (text) => {
    expect(scan(text)).toEqual([]);
  });
});

describe("email addresses", () => {
  it("flags an ordinary address", () => {
    expect(scan(joined("write to someone", "@", "corp.io today"))).toEqual(["1:email-address"]);
  });

  it.each([
    "12345+owner@users.noreply.github.com",
    "a@example.com",
    "a@mail.example.com",
    "b@example.org",
    "c@host.test",
    "d@db.invalid",
    "e@b.example",
  ])("accepts %s", (address) => {
    expect(scan(`mail ${address}`)).toEqual([]);
  });

  it("does not take package versions or scopes for addresses", () => {
    expect(scan("npm i next@16.4.0 @types/node@25 @xyflow/react@13.1.2")).toEqual([]);
  });

  it("flags an address next to harmless ones", () => {
    expect(scan(joined("a@example.com and someone", "@", "corp.io"))).toEqual(["1:email-address"]);
  });
});

describe("user-profile paths", () => {
  it.each([
    joined("C:", "\\", "Users", "\\", "someone", "\\project"),
    joined("c:", "/", "Users", "/", "someone"),
    joined("C:", "\\\\", "Users", "\\\\", "someone"),
    joined("at /", "Users", "/someone/code"),
  ])("finds %s", (text) => {
    expect(scan(text)).toEqual(["1:user-profile-path"]);
  });

  it("ignores URL paths and bare directory names", () => {
    expect(scan("https://example.com/Users/list and src/Users/")).toEqual([]);
  });
});

describe("private path references", () => {
  it.each([".scratch/plan.md", "CLAUDE.md", "docs/agents/publication.md", "docs/PORTFOLIO.md"])("finds %s", (text) => {
    expect(scan(`see ${text} for details`)).toEqual(["1:private-path-reference"]);
  });

  it("is silent about other documents", () => {
    expect(scan("see docs/SECURITY.md and README.md")).toEqual([]);
  });

  it("is silenced by an allowlist entry for the file, optionally for one reference", () => {
    const entry = { file: "src/**", rule: "private-path-reference", reason: "documented" };
    expect(scan("see CLAUDE.md", [entry])).toEqual([]);
    expect(scan("see CLAUDE.md", [{ ...entry, reference: "CLAUDE.md" }])).toEqual([]);
    expect(scan("see CLAUDE.md", [{ ...entry, reference: ".scratch/" }])).toEqual(["1:private-path-reference"]);
    expect(scan("see CLAUDE.md", [{ ...entry, file: "docs/**" }])).toEqual(["1:private-path-reference"]);
    expect(scan("see CLAUDE.md", [{ ...entry, rule: "email-address" }])).toEqual(["1:private-path-reference"]);
  });
});

describe("results", () => {
  it("reports line numbers and rule ids, one hit per rule and line", () => {
    const key = joined("sk-ant-", "api03-", "Ab1-".repeat(8));
    const hits = scanFile("src/a.txt", Buffer.from(`ok\n${key} ${key}\n\nsee CLAUDE.md\n`), { references }).hits;
    expect(hits).toEqual([
      { file: "src/a.txt", line: 2, rule: "anthropic-api-key" },
      { file: "src/a.txt", line: 4, rule: "private-path-reference" },
    ]);
  });

  it("keeps no matched text and prints only file, line and rule", () => {
    const key = joined("sk-ant-", "api03-", "Qx7-".repeat(8));
    const address = joined("private.person", "@", "mail.net");
    const { hits } = scanFile("src/a.txt", Buffer.from(`${key}\n${address}\n`), { references });
    const printed = JSON.stringify(hits) + hits.map(formatHit).join("\n");
    expect(printed).not.toContain("Qx7-");
    expect(printed).not.toContain("private.person");
    expect(hits.map(formatHit)).toEqual(["src/a.txt:1  anthropic-api-key", "src/a.txt:2  email-address"]);
  });

  it("skips binary files", () => {
    const content = Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(joined("a@", "corp.io"))]);
    expect(scanFile("a.bin", content, { references })).toEqual({ hits: [], skipped: true });
  });
});

describe("narrowed credential allowlist entries", () => {
  const local = { file: "src/a.txt", rule: "database-url-password", hosts: ["127.0.0.1", "localhost"], reason: "local default" };
  const url = (host) => joined("postgres", "://", "app:", "hunter2x", "@", host, "/db");

  it("lets the documented local default through, and only that", () => {
    expect(scan(url("127.0.0.1:5432"), [local])).toEqual([]);
    expect(scan(url("LocalHost"), [local])).toEqual([]);
    expect(scan(url("prod-host:5432"), [local])).toEqual(["1:database-url-password"]);
    expect(scan(url("localhost-evil"), [local])).toEqual(["1:database-url-password"]);
    expect(scan(`${url("evil@127.0.0.1")} ${url("prod-host")}`, [local])).toEqual(["1:database-url-password"]);
  });

  it("reports a URL to another host in an allowlisted file, and prints nothing of it", () => {
    const hits = scanFile("src/a.txt", Buffer.from(`${url("127.0.0.1")}\n${url("prod-host")}\n`), {
      references,
      allow: [local],
    }).hits;
    expect(hits).toEqual([{ file: "src/a.txt", line: 2, rule: "database-url-password" }]);
    const printed = JSON.stringify(hits) + hits.map(formatHit).join("\n");
    expect(printed).not.toContain("hunter2x");
    expect(printed).not.toContain("prod-host");
  });

  it("counts the hosts a query string names", () => {
    const withQuery = (query, host = "localhost") =>
      joined("postgres", "://", "u:", "hunter2x", "@", host, "/db?", query);
    const both = { ...local, hosts: ["localhost", "127.0.0.1"] };
    const hit = ["1:database-url-password"];
    expect(scan(withQuery("host=prod-host"), [{ ...local, hosts: ["localhost"] }])).toEqual(hit);
    expect(scan(withQuery("host=127.0.0.1"), [both])).toEqual([]);
    expect(scan(withQuery("sslmode=require&hostaddr=10.0.0.5"), [both])).toEqual(hit);
    expect(scan(withQuery("HostAddr=10.0.0.5"), [both])).toEqual(hit);
    expect(scan(withQuery("host=localhost,prod-host"), [both])).toEqual(hit);
    expect(scan(withQuery("host=localhost,127.0.0.1"), [both])).toEqual([]);
    expect(scan(withQuery("host=%70rod-host"), [both])).toEqual(hit);
    expect(scan(withQuery("host=LOCALHOST"), [both])).toEqual([]);
    expect(scan(withQuery("host=/var/run/postgresql"), [both])).toEqual(hit);
    expect(scan(withQuery("host=%2Fvar%2Frun%2Fpostgresql"), [both])).toEqual(hit);
    expect(scan(withQuery("host=%2Fvar%2Frun%2Fpostgresql"), [{ ...both, hosts: [...both.hosts, "/var/run/postgresql"] }])).toEqual([]);
    expect(scan(withQuery("host="), [both])).toEqual(hit);
    expect(scan(withQuery("sslmode=require&application_name=host"), [both])).toEqual([]);
  });

  it("splits a query on the separators HTML, Markdown and JSON write", () => {
    const withQuery = (query) =>
      joined("postgres", "://", "u:", "hunter2x", "@localhost/db?", query);
    const only = { ...local, hosts: ["localhost"] };
    const hit = ["1:database-url-password"];
    expect(scan(withQuery("sslmode=require&amp;host=prod-host"), [only])).toEqual(hit);
    expect(scan(withQuery("sslmode=require\\u0026host=prod-host"), [only])).toEqual(hit);
    expect(scan(withQuery("sslmode=require&amp;host=localhost"), [only])).toEqual([]);
    expect(scan(withQuery("sslmode=require\\u0026host=localhost"), [only])).toEqual([]);
  });

  it("finds a second URL joined to the first with a comma", () => {
    const first = url("127.0.0.1");
    const second = url("prod-host");
    expect(scan(`${first},${second}`, [local])).toEqual(["1:database-url-password"]);
    expect(scan(`${first}?sslmode=require,${second}`, [local])).toEqual(["1:database-url-password"]);
    expect(scan(`${first},${url("localhost")}`, [local])).toEqual([]);
  });

  it("prints nothing of a query host", () => {
    const text = joined("postgres", "://", "u:", "hunter2x", "@localhost/db?host=prod-host");
    const hits = scanFile("src/a.txt", Buffer.from(text), {
      references,
      allow: [{ ...local, hosts: ["localhost"] }],
    }).hits;
    expect(hits.map(formatHit)).toEqual(["src/a.txt:1  database-url-password"]);
    const printed = JSON.stringify(hits) + hits.map(formatHit).join("\n");
    expect(printed).not.toContain("prod-host");
    expect(printed).not.toContain("hunter2x");
  });

  it("does not let an entry without hosts exempt a file", () => {
    const { hosts, ...open } = local;
    expect(hosts).toBeDefined();
    expect(scan(url("127.0.0.1"), [open])).toEqual(["1:database-url-password"]);
  });

  it("does not let an entry for one file allow another", () => {
    expect(scan(url("127.0.0.1"), [local], "src/b.txt")).toEqual(["1:database-url-password"]);
  });

  it("narrows other rules by the exact text", () => {
    const address = joined("someone", "@", "corp.io");
    const entry = { file: "src/a.txt", rule: "email-address", matches: [address], reason: "a documented contact" };
    expect(scan(address, [entry])).toEqual([]);
    expect(scan(joined("other", "@", "corp.io"), [entry])).toEqual(["1:email-address"]);
    expect(scan(address, [{ ...entry, matches: undefined }])).toEqual(["1:email-address"]);
  });

  it("refuses entries without narrowing, naming the entry", () => {
    const problems = validateAllowNarrowing([
      { file: "src/**", rule: "private-path-reference", reason: "r" },
      local,
      { file: "README.md", rule: "database-url-password", reason: "r" },
      { file: "src/x.txt", rule: "anthropic-api-key", reason: "r" },
      { file: "src/y.txt", rule: "email-address", matches: [], reason: "r" },
    ]);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain('entry 3 (rule database-url-password, file "README.md")');
    expect(problems[1]).toContain("entry 4");
    expect(problems[2]).toContain("entry 5");
  });

  it("narrows every database URL entry of the rules file, and today's tree has no unlisted credential", () => {
    const rules = JSON.parse(readFileSync(path.join(here, "public-paths.json"), "utf8"));
    expect(validateAllowNarrowing(rules.allow)).toEqual([]);
    const root = path.resolve(here, "..", "..");
    const { published } = classifyPaths(
      listTree(root, "HEAD").map((entry) => entry.path),
      rules,
    );
    const files = published.filter((name) => existsSync(path.join(root, name))).map((name) => ({
      path: name,
      content: readFileSync(path.join(root, name)),
    }));
    const { hits } = scanFiles(files, { references: [], allow: rules.allow });
    const credential = hits.filter((hit) => !["email-address", "user-profile-path"].includes(hit.rule));
    expect(credential.map(formatHit)).toEqual([]);
  });
});

describe("git wrapper", () => {
  it.each(["push", "remote", "fetch", "pull", "clone", "ls-remote", "submodule"])("does not run git %s", (command) => {
    expect(() => git(process.cwd(), command, [])).toThrow("not used by the publication sync");
  });
});
