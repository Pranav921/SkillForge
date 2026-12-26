// The publication scan: what must never reach the public copy.
//
// Pure functions. A hit is `{ file, line, rule }` and nothing else: the matched
// text is never kept, so it cannot be printed.
import { matchesGlob } from "./classify.mjs";

export const PRIVATE_PATH_RULE = "private-path-reference";
export const DATABASE_URL_RULE = "database-url-password";

// Credentials. Each pattern needs enough characters to be a real key, so a
// regular expression that only describes a key (`sk-ant-[A-Za-z0-9_-]{20,}`) is not one.
const CREDENTIAL_RULES = [
  { id: "anthropic-api-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { id: "openai-api-key", pattern: /\bsk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|[A-Za-z0-9]{20,})/ },
  { id: "google-api-key", pattern: /\bAIza[0-9A-Za-z_-]{35}/ },
  { id: "github-token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/ },
  { id: "private-key-block", pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
  { id: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/ },
  {
    id: DATABASE_URL_RULE,
    // Group 1 is the host part (everything up to the path); group 2 is the query string, if any.
    // Both feed the allowlist's `hosts`. The path and query are only looked ahead at, so the
    // match ends at the host and a second URL later on the line is still found on its own.
    pattern:
      /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:/@'"`<>]+:[^\s@/'"`<>]+@([^\s/'"`<>?#]*)(?=(?:\/[^\s'"`<>?#]*)?(?:\?([^\s'"`<>#]*))?)/,
  },
];

const EMAIL_RULE = "email-address";
const PROFILE_PATH_RULE = "user-profile-path";
// A URL with nothing after the `@`: the name an allowlist entry uses for it.
export const NO_HOST = "(none)";

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// Addresses that identify nobody: the GitHub noreply form and reserved example domains.
function isHarmlessEmailDomain(domain) {
  const lower = domain.toLowerCase();
  return (
    lower === "users.noreply.github.com" ||
    lower.endsWith(".users.noreply.github.com") ||
    lower === "example.com" ||
    lower.endsWith(".example.com") ||
    lower === "example.org" ||
    lower.endsWith(".example.org") ||
    lower.endsWith(".test") ||
    lower.endsWith(".invalid") ||
    lower.endsWith(".example")
  );
}

function emailAddresses(line) {
  return [...line.matchAll(EMAIL_PATTERN)].filter((match) => !isHarmlessEmailDomain(match[1])).map((match) => match[0]);
}

const WINDOWS_PROFILE_PATH = /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`<>]+/i;
const UNIX_PROFILE_PATH = /(?:^|[^A-Za-z0-9_.-])\/Users\/[^/\s"'`<>]+/;

function looksBinary(content) {
  return content.subarray(0, 8000).includes(0);
}

function isAllowed(allow, file, rule, reference) {
  return allow.some(
    (entry) =>
      entry.rule === rule &&
      matchesGlob(entry.file, file) &&
      (entry.reference === undefined || entry.reference === reference),
  );
}

function decodePercent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The hosts a query string names: every `host=` and `hostaddr=` value (names
 * in any case, comma-separated lists, percent-decoded). A Unix socket path is
 * its own value. Lower case; `NO_HOST` for an empty value.
 */
function queryHosts(query) {
  const hosts = [];
  // `&amp;` (HTML, Markdown) and `\u0026` (JSON) are also written between query pairs.
  for (const pair of query.split(/&(?:amp;)?|\\u0026/i)) {
    const equals = pair.indexOf("=");
    if (equals < 0) continue;
    const name = decodePercent(pair.slice(0, equals)).toLowerCase();
    if (name !== "host" && name !== "hostaddr") continue;
    for (const value of decodePercent(pair.slice(equals + 1)).split(",")) {
      const host = value.replace(/[.;)]+$/, "");
      hosts.push(host === "" ? NO_HOST : host.toLowerCase());
    }
  }
  return hosts;
}

/**
 * The hosts of a database URL: `token` is what follows the `@` (up to the
 * path) and `query` the query string. Lower case; `NO_HOST` for none.
 */
function urlHosts(token, query = "") {
  const afterAt = token.slice(token.lastIndexOf("@") + 1);
  const fromAuthority = afterAt.split(",").map((part) => {
    let host;
    if (part.startsWith("[")) {
      const end = part.indexOf("]");
      host = end < 0 ? part : part.slice(0, end + 1);
    } else {
      host = part.split(":")[0].replace(/[.;)]+$/, "");
    }
    return host === "" ? NO_HOST : host.toLowerCase();
  });
  return [...fromAuthority, ...queryHosts(query)];
}

const CREDENTIAL_PATTERNS = CREDENTIAL_RULES.map(({ id, pattern }) => ({
  id,
  pattern: new RegExp(pattern.source, `${pattern.flags}g`),
}));

/**
 * What a line matched for one rule: a list of `{ text, hosts }`. The text is
 * only compared with the allowlist, never kept or printed.
 */
function findings(rule, text) {
  if (rule === EMAIL_RULE) return emailAddresses(text).map((found) => ({ text: found }));
  if (rule === PROFILE_PATH_RULE) {
    const found = [];
    for (const match of text.matchAll(new RegExp(WINDOWS_PROFILE_PATH.source, "gi"))) found.push({ text: match[0] });
    for (const match of text.matchAll(new RegExp(UNIX_PROFILE_PATH.source, "g"))) {
      found.push({ text: match[0].slice(match[0].indexOf("/Users/")) });
    }
    return found;
  }
  const { pattern } = CREDENTIAL_PATTERNS.find((candidate) => candidate.id === rule);
  return [...text.matchAll(pattern)].map((match) => ({
    text: match[0],
    hosts: rule === DATABASE_URL_RULE ? urlHosts(match[1] ?? "", match[2] ?? "") : undefined,
  }));
}

// An allowlist entry for these rules never exempts a whole file: it names what
// the hit must match (`hosts` for a database URL, `matches` for the others).
const NARROWED_RULES = [...CREDENTIAL_RULES.map((rule) => rule.id), EMAIL_RULE, PROFILE_PATH_RULE];

function isNarrowedAllowed(allow, file, rule, found) {
  return allow.some((entry) => {
    if (entry.rule !== rule || !matchesGlob(entry.file, file)) return false;
    if (rule === DATABASE_URL_RULE) {
      if (!Array.isArray(entry.hosts)) return false;
      const hosts = entry.hosts.map((host) => String(host).toLowerCase());
      return found.hosts.every((host) => hosts.includes(host));
    }
    if (!Array.isArray(entry.matches)) return false;
    return entry.matches.some((match) => String(match).toLowerCase() === found.text.toLowerCase());
  });
}

function isNonEmptyStringList(value) {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && item !== "");
}

/**
 * Checks the allowlist entries for credential, email and profile-path rules:
 * each must narrow what it allows. Returns a list of problems that name the
 * entry (empty when all are fine).
 */
export function validateAllowNarrowing(allow) {
  const problems = [];
  if (!Array.isArray(allow)) return problems;
  allow.forEach((entry, index) => {
    if (entry === null || typeof entry !== "object" || !NARROWED_RULES.includes(entry.rule)) return;
    const label = `"allow" entry ${index + 1} (rule ${entry.rule}, file ${JSON.stringify(entry.file)})`;
    if (entry.rule === DATABASE_URL_RULE) {
      if (!isNonEmptyStringList(entry.hosts)) {
        problems.push(`${label}: "hosts" must list the URL hosts it allows, such as "127.0.0.1" or "localhost"`);
      }
    } else if (!isNonEmptyStringList(entry.matches)) {
      problems.push(`${label}: "matches" must list the exact texts it allows; it cannot exempt a whole file`);
    }
  });
  return problems;
}

/**
 * Scans one file. `references` are the private paths public files must not
 * mention; `allow` is the rules file's allowlist. Returns
 * `{ hits, skipped }`: `skipped` is true for binary files, which are not scanned.
 */
export function scanFile(file, content, { references, allow = [] }) {
  if (looksBinary(content)) return { hits: [], skipped: true };
  const hits = [];
  const lines = content.toString("utf8").split("\n");
  lines.forEach((text, index) => {
    const found = new Set();
    for (const rule of NARROWED_RULES) {
      const matches = findings(rule, text);
      if (matches.some((match) => !isNarrowedAllowed(allow, file, rule, match))) found.add(rule);
    }
    if (references.some((reference) => text.includes(reference) && !isAllowed(allow, file, PRIVATE_PATH_RULE, reference))) {
      found.add(PRIVATE_PATH_RULE);
    }
    for (const rule of found) hits.push({ file, line: index + 1, rule });
  });
  return { hits, skipped: false };
}

/** Scans many files: `files` is a list of `{ path, content }`. */
export function scanFiles(files, options) {
  const hits = [];
  let skipped = 0;
  for (const { path, content } of files) {
    const result = scanFile(path, content, options);
    hits.push(...result.hits);
    if (result.skipped) skipped += 1;
  }
  return { hits, skipped };
}

/** A hit as one output line: path, line number and rule id only. */
export function formatHit({ file, line, rule }) {
  return `${file}:${line}  ${rule}`;
}
