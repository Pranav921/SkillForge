// Drift detection and the sync plan. Pure functions over git tree listings:
// a tree is a Map from path to an entry `{ oid, mode }`. Nothing here knows the
// classification rules, so changing them can never invent or hide drift.

/**
 * The `Synced-From:` trailer of a commit message: the full commit id the sync
 * published, or null. Only the last paragraph (the trailer block) counts.
 */
export function parseSyncedFrom(message) {
  const paragraphs = message.replace(/\r\n/g, "\n").trim().split(/\n\n+/);
  if (paragraphs.length < 2) return null;
  for (const line of paragraphs[paragraphs.length - 1].split("\n")) {
    const match = /^Synced-From:[ \t]*([0-9a-f]{7,64})[ \t]*$/.exec(line);
    if (match) return match[1];
  }
  return null;
}

/** Two tree entries differ when their content or their mode (for example the executable bit) differs. */
function differs(a, b) {
  return a.oid !== b.oid || a.mode !== b.mode;
}

/**
 * Files changed in the public copy since the last sync point whose content in
 * the public base differs from the source's, or that exist on one side only.
 * A public change that was already imported (same content) is not drift.
 * `changedPaths` are the paths that differ between the sync point and the base.
 */
export function findDrift(changedPaths, baseTree, sourceTree) {
  const drift = [];
  for (const filePath of changedPaths) {
    const inBase = baseTree.get(filePath);
    const inSource = sourceTree.get(filePath);
    if (inBase === undefined && inSource === undefined) continue;
    if (inBase === undefined || inSource === undefined || differs(inBase, inSource)) drift.push(filePath);
  }
  return drift.sort();
}

/**
 * What the sync would do to the public base: `published` (path -> entry) are
 * the files the source publishes, `baseTree` is everything tracked in the base.
 */
export function buildPlan(published, baseTree) {
  const plan = { add: [], change: [], remove: [], unchanged: 0 };
  for (const [filePath, entry] of published) {
    const current = baseTree.get(filePath);
    if (current === undefined) plan.add.push(filePath);
    else if (differs(current, entry)) plan.change.push(filePath);
    else plan.unchanged += 1;
  }
  for (const filePath of baseTree.keys()) {
    if (!published.has(filePath)) plan.remove.push(filePath);
  }
  plan.add.sort();
  plan.change.sort();
  plan.remove.sort();
  return plan;
}
