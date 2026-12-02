/**
 * Drafts: unsubmitted quiz selections and unfinished reflections, kept only in
 * browser storage. They never change saved progress and the server never reads
 * them. If storage is unavailable, every function quietly does nothing.
 */

function key(kind: "quiz" | "reflection", skillId: string, questVersionId: string) {
  return `skillforge:draft:${kind}:${skillId}:${questVersionId}`;
}

export function loadDraft(
  kind: "quiz" | "reflection",
  skillId: string,
  questVersionId: string,
): string | null {
  try {
    return window.localStorage.getItem(key(kind, skillId, questVersionId));
  } catch {
    return null;
  }
}

export function saveDraft(
  kind: "quiz" | "reflection",
  skillId: string,
  questVersionId: string,
  value: string,
): void {
  try {
    if (value) window.localStorage.setItem(key(kind, skillId, questVersionId), value);
    else window.localStorage.removeItem(key(kind, skillId, questVersionId));
  } catch {
    // Storage is unavailable or full: carry on without drafts.
  }
}

export function clearDraft(
  kind: "quiz" | "reflection",
  skillId: string,
  questVersionId: string,
): void {
  saveDraft(kind, skillId, questVersionId, "");
}
