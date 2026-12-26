// The scan of files about to be published. Samples are assembled from parts, so
// this file holds no credential, address or user path of its own.
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SOURCE_FILES, expectRefused, sync, world } from "./sync-fixtures.mjs";
import { cleanUp, rulesFor, snapshot } from "./test-repos.mjs";

afterAll(cleanUp);

const joined = (...parts) => parts.join("");

// [rule id, sample text, a distinctive fragment that must never be printed]
const SAMPLES = [
  ["anthropic-api-key", joined("sk-ant-", "api03-", "Ab1-".repeat(8)), "Ab1-"],
  ["openai-api-key", joined("sk-", "proj-", "Zy9_".repeat(8)), "Zy9_"],
  ["google-api-key", joined("AIza", "Sy", "Qw3-".repeat(9)), "Qw3-"],
  ["github-token", joined("ghp_", "k9".repeat(20)), "k9k9"],
  ["private-key-block", joined("-----BEGIN ", "RSA PRIVATE KEY-----"), "RSA PRIVATE"],
  ["jwt", [joined("eyJ", "hbGciOiJIUzI1"), joined("eyJ", "zdWIiOiIxMjM0"), "signatureValue12"].join("."), "hbGciOi"],
  ["database-url-password", joined("postgres", "://", "app:", "hunter2x", "@db.internal/app"), "hunter2x"],
  ["email-address", joined("someone", "@", "corp.io"), "someone"],
  ["user-profile-path", ["C:", "Users", "someone", "project"].join("\\"), "someone"],
  ["user-profile-path", ["", "Users", "someone", "project"].join("/"), "someone"],
  ["private-path-reference", joined("see ", ".scratch", "/plan.md"), "plan.md"],
  ["private-path-reference", joined("see ", "CLAUDE", ".md"), "CLAUDE"],
  ["private-path-reference", joined("see ", "docs/agents", "/publication.md"), "publication.md"],
  ["private-path-reference", joined("see ", "docs/PORT", "FOLIO.md"), "PORTFOLIO"],
];

describe("scan", () => {
  it("stops on each rule and prints only path, line and rule id", () => {
    const leaks = Object.fromEntries(SAMPLES.map(([, sample], index) => [`src/leak-${index}.txt`, `first line\n${sample}\nlast line\n`]));
    const w = world({ sourceFiles: { ...SOURCE_FILES, ...leaks } });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expect(result.status).toBe(2);
    SAMPLES.forEach(([rule, sample, distinctive], index) => {
      expect(result.output).toContain(`src/leak-${index}.txt:2  ${rule}`);
      expect(result.output).not.toContain(sample);
      expect(result.output).not.toContain(distinctive);
    });
    expect(snapshot(w.target.dir)).toBe(before);
    expect(existsSync(path.join(w.target.dir, "src", "leak-0.txt"))).toBe(false);
  });

  it("never prints a planted key or address", () => {
    const key = joined("sk-ant-", "api03-", "Qx7-".repeat(8));
    const email = joined("private.person", "@", "mail.example.net");
    const w = world({ sourceFiles: { ...SOURCE_FILES, "src/config.txt": `key = ${key}\ncontact = ${email}\n` } });
    const result = sync(w, ["--apply"]);
    expectRefused(result, "src/config.txt:1  anthropic-api-key");
    expect(result.output).toContain("src/config.txt:2  email-address");
    expect(result.output).not.toContain(key);
    expect(result.output).not.toContain("Qx7-");
    expect(result.output).not.toContain(email);
    expect(result.output).not.toContain("private.person");
  });

  it("accepts noreply and reserved example addresses", () => {
    const addresses = ["12345+owner@users.noreply.github.com", "a@example.com", "b@example.org", "c@mail.test", "d@host.invalid"];
    const w = world({ sourceFiles: { ...SOURCE_FILES, "src/contacts.txt": `${addresses.join("\n")}\n` } });
    expect(sync(w).status).toBe(0);
  });

  it("scans only files about to be published", () => {
    const w = world({ sourceFiles: { ...SOURCE_FILES, ".scratch/contact.md": joined("someone", "@", "corp.io") } });
    expect(sync(w).status).toBe(0);
  });

  it("scans the committed content, not the working tree", () => {
    const w = world();
    writeFileSync(path.join(w.source.dir, "src", "app.ts"), `const mail = "${joined("someone", "@", "corp.io")}";\n`);
    expect(sync(w).status).toBe(0);
  });

  it("lets explicitly allowed hits through, and only those", () => {
    const sample = joined("someone", "@", "corp.io");
    const files = { ...SOURCE_FILES, "src/contact.txt": `${sample}\n` };
    const allow = [{ file: "src/contact.txt", rule: "email-address", matches: [sample], reason: "a documented contact" }];
    expect(sync(world({ sourceFiles: files, rules: rulesFor({ allow }) })).status).toBe(0);
    const other = world({ sourceFiles: { ...files, "src/other.txt": `${sample}\n` }, rules: rulesFor({ allow }) });
    const result = sync(other);
    expectRefused(result, "src/other.txt:1  email-address");
    expect(result.output).not.toContain("src/contact.txt");
  });

  it("lets a database URL through only for the allowed hosts, and still reports another host", () => {
    const local = joined("postgres", "://", "app:", "hunter2x", "@127.0.0.1:5432/db");
    const remote = joined("postgres", "://", "app:", "hunter2x", "@prod-host:5432/db");
    const allow = [{ file: "src/setup.txt", rule: "database-url-password", hosts: ["127.0.0.1"], reason: "local default" }];
    expect(sync(world({ sourceFiles: { ...SOURCE_FILES, "src/setup.txt": `${local}\n` }, rules: rulesFor({ allow }) })).status).toBe(0);
    const mixed = world({ sourceFiles: { ...SOURCE_FILES, "src/setup.txt": `${local}\n${remote}\n` }, rules: rulesFor({ allow }) });
    const result = sync(mixed);
    expectRefused(result, "src/setup.txt:2  database-url-password");
    expect(result.output).not.toContain("src/setup.txt:1");
    expect(result.output).not.toContain("hunter2x");
    expect(result.output).not.toContain("prod-host");
  });

  it("refuses an allowlist entry for a credential rule that does not narrow the hit, naming the entry", () => {
    const local = joined("postgres", "://", "app:", "hunter2x", "@127.0.0.1:5432/db");
    const allow = [{ file: "src/setup.txt", rule: "database-url-password", reason: "local default" }];
    const w = world({ sourceFiles: { ...SOURCE_FILES, "src/setup.txt": `${local}\n` }, rules: rulesFor({ allow }) });
    const before = snapshot(w.target.dir);
    const result = sync(w, ["--apply"]);
    expectRefused(result, 'entry 1 (rule database-url-password, file "src/setup.txt")');
    expect(result.output).not.toContain("hunter2x");
    expect(snapshot(w.target.dir)).toBe(before);
  });

  it("lets a private path reference through only for the allowed reference", () => {
    const entry = { file: "src/notes.txt", rule: "private-path-reference", reference: ".scratch/", reason: "documented" };
    const both = joined("see ", ".scratch", "/plan.md and ", "CLAUDE", ".md\n");
    const mixed = world({ sourceFiles: { ...SOURCE_FILES, "src/notes.txt": both }, rules: rulesFor({ allow: [entry] }) });
    expectRefused(sync(mixed), "src/notes.txt:1  private-path-reference");
    const only = joined("see ", ".scratch", "/plan.md\n");
    const allowed = world({ sourceFiles: { ...SOURCE_FILES, "src/notes.txt": only }, rules: rulesFor({ allow: [entry] }) });
    expect(sync(allowed).status).toBe(0);
  });

  it("does not scan binary files", () => {
    const result = sync(world());
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1 binary files were not scanned");
  });
});
