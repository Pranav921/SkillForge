import { starterTreeFileSchema, type StarterTreeFile } from "./schemas";
import {
  validateBossQuestContent,
  validateSkillContent,
  validateSkillTree,
  type ValidationResult,
  type Violation,
} from "./validation";

export type StarterTreeLoadResult =
  | { ok: true; tree: StarterTreeFile }
  | { ok: false; violations: Violation[] };

/**
 * Parses a Starter Tree file with the shared schemas, then runs the same
 * validation used for AI output. There is no looser path.
 */
export function loadStarterTree(raw: unknown): StarterTreeLoadResult {
  const parsed = starterTreeFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      violations: parsed.error.issues.map((i) => ({
        code: "schema",
        message: `${i.path.join(".") || "(root)"}: ${i.message}`,
      })),
    };
  }
  const file = parsed.data;
  const violations: Violation[] = [];
  const collect = (r: ValidationResult) => {
    if (!r.ok) violations.push(...r.violations);
  };

  collect(validateSkillTree(file.outline));
  for (const s of file.outline.skills) {
    const content = file.skills[s.id];
    if (!content) {
      violations.push({
        code: "missing_content",
        message: `Skill "${s.id}" has no content.`,
      });
      continue;
    }
    if (content.quest.type !== s.questType) {
      violations.push({
        code: "quest_type_mismatch",
        message: `Skill "${s.id}" outline says ${s.questType} but its content has a ${content.quest.type} Quest.`,
      });
    }
    collect(validateSkillContent(content, `Skill "${s.id}"`));
  }
  collect(validateBossQuestContent(file.bossQuest));

  return violations.length === 0
    ? { ok: true, tree: file }
    : { ok: false, violations };
}
