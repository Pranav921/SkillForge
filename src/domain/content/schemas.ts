import { z } from "zod";

// One schema family for AI output and Starter Tree files (ADR-0003: the outline
// and the Skill content are separate shapes). Schemas check shape only; ranges and
// counts (Tier 1-3, question counts, ...) are enforced by validation.ts so that
// every violation can be reported with a code.

export const goalRefusalSchema = z.object({
  reason: z.enum(["too_vague", "not_learnable", "unsafe"]),
  message: z.string(),
});

export const outlineSkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  learningObjectives: z.array(z.string()),
  tier: z.number(),
  questType: z.string(),
  prerequisites: z.array(z.string()),
});

export const bossQuestOutlineSchema = z.object({
  name: z.string(),
  description: z.string(),
});

export const skillTreeOutlineSchema = z.object({
  skills: z.array(outlineSkillSchema),
  bossQuests: z.array(bossQuestOutlineSchema),
});

export const lessonSchema = z.object({
  body: z.string(),
  learningObjectives: z.array(z.string()),
  searchPhrases: z.array(z.string()),
});

export const optionSchema = z.object({
  id: z.string(),
  text: z.string(),
  correct: z.boolean(),
  rationale: z.string(),
});

export const questionSchema = z.object({
  id: z.string(),
  text: z.string(),
  options: z.array(optionSchema),
});

export const knowledgeQuestSchema = z.object({
  type: z.literal("knowledge"),
  questions: z.array(questionSchema),
});

export const practicalQuestSchema = z.object({
  type: z.literal("practical"),
  task: z.string(),
});

export const skillContentSchema = z.object({
  lesson: lessonSchema,
  quest: z.discriminatedUnion("type", [
    knowledgeQuestSchema,
    practicalQuestSchema,
  ]),
});

export const bossQuestContentSchema = z.object({
  questions: z.array(questionSchema),
  capstoneTask: z.string(),
});

export const starterTreeFileSchema = z.object({
  outline: skillTreeOutlineSchema,
  skills: z.record(z.string(), skillContentSchema),
  bossQuest: bossQuestContentSchema,
  // Hand-checked links per Lesson, keyed by Skill id. The only place URLs are allowed.
  links: z
    .record(
      z.string(),
      z.array(z.object({ title: z.string(), url: z.string() })),
    )
    .optional(),
});

export type GoalRefusal = z.infer<typeof goalRefusalSchema>;
export type OutlineSkill = z.infer<typeof outlineSkillSchema>;
export type SkillTreeOutline = z.infer<typeof skillTreeOutlineSchema>;
export type Lesson = z.infer<typeof lessonSchema>;
export type Question = z.infer<typeof questionSchema>;
export type SkillContent = z.infer<typeof skillContentSchema>;
export type BossQuestContent = z.infer<typeof bossQuestContentSchema>;
export type StarterTreeFile = z.infer<typeof starterTreeFileSchema>;
