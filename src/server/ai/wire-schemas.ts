import type { JSONSchema7 } from "ai";
import { z } from "zod";
import {
  bossQuestOutlineSchema,
  goalRefusalSchema,
  lessonSchema,
  outlineSkillSchema,
  questionSchema,
} from "@/domain/content/schemas";
import type { CallKind } from "./config";

// The JSON schemas sent to providers. They use only the subset both Gemini and
// Anthropic accept: plain objects, arrays, strings, numbers, booleans and
// enums. No recursion, no `oneOf`/`anyOf`, no numeric bounds and no length
// constraints. Alternatives (content or a Goal refusal, knowledge or practical
// Quest) are therefore flat objects with optional fields.
//
// These are only a request to the model. The response is always parsed with the
// real schemas in `@/domain/content/schemas` and checked by
// `@/domain/content/validation`, which enforce every rule.

const refusalFields = {
  reason: goalRefusalSchema.shape.reason.optional(),
  message: goalRefusalSchema.shape.message.optional(),
};

const wire = {
  outline: z.object({
    skills: z.array(outlineSkillSchema).optional(),
    bossQuests: z.array(bossQuestOutlineSchema).optional(),
    ...refusalFields,
  }),
  skillContent: z.object({
    lesson: lessonSchema.optional(),
    quest: z
      .object({
        type: z.enum(["knowledge", "practical"]),
        questions: z.array(questionSchema).optional(),
        task: z.string().optional(),
      })
      .optional(),
    ...refusalFields,
  }),
  bossQuest: z.object({
    questions: z.array(questionSchema).optional(),
    capstoneTask: z.string().optional(),
    ...refusalFields,
  }),
} satisfies Record<CallKind, z.ZodType>;

export function providerJsonSchema(kind: CallKind): JSONSchema7 {
  const schema = z.toJSONSchema(wire[kind], { target: "draft-7" }) as Record<
    string,
    unknown
  >;
  delete schema.$schema;
  return schema as JSONSchema7;
}
