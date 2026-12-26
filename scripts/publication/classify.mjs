// Path classification: which committed files are public and which are private.
// Pure functions; no file or git access.

/**
 * Glob syntax (paths are relative to the repository root, `/` separated,
 * case-sensitive, always anchored at the root):
 *   `*`   any characters except `/`
 *   `**`  any characters including `/`; `**` followed by `/` also matches zero
 *         directories (`a/**` + `/b` matches `a/b`)
 *   `?`   one character except `/`
 *   a trailing `/` means everything under that directory (`dir/` is `dir/**`)
 * Everything else is literal.
 */
export function globToRegExp(glob) {
  const pattern = glob.endsWith("/") ? `${glob}**` : glob;
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "*") {
      let end = i;
      while (pattern[end] === "*") end += 1;
      if (end - i >= 2) {
        if (pattern[end] === "/") {
          source += "(?:.*/)?";
          i = end;
        } else {
          source += ".*";
          i = end - 1;
        }
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`, "s");
}

export function matchesGlob(glob, filePath) {
  return globToRegExp(glob).test(filePath);
}

function compile(globs) {
  const expressions = globs.map(globToRegExp);
  return (filePath) => expressions.some((expression) => expression.test(filePath));
}

function problemWithGlob(glob) {
  if (typeof glob !== "string" || glob === "") return "is not a non-empty string";
  if (glob.startsWith("/") || glob.startsWith("!") || glob.includes("\\") || glob.split("/").includes("..")) {
    return "must be a relative path pattern with `/` separators and no `..`, leading `/` or leading `!`";
  }
  return null;
}

/**
 * Checks the shape of the rules file. Returns a list of problems (empty when
 * the rules are usable).
 */
export function validateRules(rules) {
  const problems = [];
  if (rules === null || typeof rules !== "object" || Array.isArray(rules)) {
    return ["the rules file must contain a JSON object"];
  }
  for (const key of ["public", "private"]) {
    if (!Array.isArray(rules[key])) {
      problems.push(`"${key}" must be a list of globs`);
      continue;
    }
    for (const glob of rules[key]) {
      const problem = problemWithGlob(glob);
      if (problem) problems.push(`"${key}" entry ${JSON.stringify(glob)} ${problem}`);
    }
  }
  const allow = rules.allow ?? [];
  if (!Array.isArray(allow)) {
    problems.push(`"allow" must be a list`);
  } else {
    allow.forEach((entry, index) => {
      const label = `"allow" entry ${index + 1}`;
      if (entry === null || typeof entry !== "object") {
        problems.push(`${label} must be an object`);
        return;
      }
      const problem = problemWithGlob(entry.file);
      if (problem) problems.push(`${label}: "file" ${problem}`);
      if (typeof entry.rule !== "string" || entry.rule === "") problems.push(`${label}: "rule" is required`);
      if (typeof entry.reason !== "string" || entry.reason.trim() === "") {
        problems.push(`${label}: "reason" is required`);
      }
      if (entry.reference !== undefined && (typeof entry.reference !== "string" || entry.reference === "")) {
        problems.push(`${label}: "reference" must be a non-empty string`);
      }
    });
  }
  return problems;
}

/**
 * Splits file paths by the rules.
 * Returns `{ published, privateFiles, unclassified, ambiguous }`, each a sorted
 * list of paths. A path in neither list is unclassified; a path in both is
 * ambiguous. Neither is published.
 */
export function classifyPaths(paths, rules) {
  const isPublic = compile(rules.public);
  const isPrivate = compile(rules.private);
  const result = { published: [], privateFiles: [], unclassified: [], ambiguous: [] };
  for (const filePath of paths) {
    const pub = isPublic(filePath);
    const priv = isPrivate(filePath);
    if (pub && priv) result.ambiguous.push(filePath);
    else if (pub) result.published.push(filePath);
    else if (priv) result.privateFiles.push(filePath);
    else result.unclassified.push(filePath);
  }
  for (const list of Object.values(result)) list.sort();
  return result;
}

/**
 * The literal private paths that public files must not mention: a private glob
 * that is a plain path (`CLAUDE.md`) or a directory (`.scratch/**`, `docs/agents/`).
 * Globs with wildcards in other positions give no reference.
 */
export function privateReferences(rules) {
  const references = new Set();
  for (const glob of rules.private) {
    const base = glob.endsWith("/**") ? glob.slice(0, -2) : glob;
    if (/[*?]/.test(base)) continue;
    references.add(base);
  }
  return [...references].sort();
}
