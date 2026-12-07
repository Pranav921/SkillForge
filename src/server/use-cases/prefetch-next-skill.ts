import { eq } from "drizzle-orm";
import { nextStepAfterCompleting } from "@/domain/next-step";
import type { AiLogger } from "../ai/config";
import { consoleLogger } from "../ai/config";
import type { FailureType } from "../ai/pipeline";
import type { AiRuntime } from "../ai/runtime";
import { skill } from "../db/schema";
import { getAdventure } from "./adventures";
import { DELETED, generateSkillContent, skillHasContent } from "./content-generation";
import { loadOwnedSkill } from "./knowledge-quest";
import type { UseCaseContext } from "./result";

// Opt-in prefetching (SKILLFORGE_AI_PREFETCH=next-skill): while the Learner
// studies a Skill, the Lesson and Quest of the one Skill recommended next are
// written in the background. It is speculative, paid generation, so it does
// nothing unless every condition below holds, never throws, and changes no
// progression state: it only saves content, as a first open would.

export interface PrefetchOptions {
  /** Built from server configuration. Without one, AI counts as unavailable. */
  runtime?: AiRuntime;
  logger?: AiLogger;
}

/** Reasons a prefetch stops that are not worth a log line. */
const EXPECTED_STOPS: ReadonlySet<FailureType> = new Set([
  "daily_cap_reached",
  "learner_cap_reached",
  "ai_paused",
  "busy",
  "still_writing",
  // The request that held the lease already reported its own failure.
  "not_written",
]);

/** Nothing the provider or database said reaches this line. */
const FAILURE_LINE = "prefetch of the next Skill's content did not complete";

/** The Skill to prefetch, or null when the conditions are not all met. */
async function findNextSkill(
  ctx: UseCaseContext,
  skillId: string,
  adventureId: string,
): Promise<typeof skill.$inferSelect | null> {
  const owned = await loadOwnedSkill(ctx, skillId, adventureId);
  if (!owned || owned.state !== "available") return null;
  if (owned.row.contentState !== "generated" || !(await skillHasContent(ctx, skillId))) {
    return null;
  }
  const tree = await getAdventure(ctx, { adventureId });
  if (!tree.ok) return null;
  const step = nextStepAfterCompleting({
    skills: tree.value.skills,
    completingSkillId: skillId,
    conquered: tree.value.adventure.conquered,
  });
  if (step.kind !== "skill" || step.skillId === skillId) return null;
  const [next] = await ctx.tx((tx) =>
    tx.select().from(skill).where(eq(skill.id, step.skillId)),
  );
  if (!next || next.adventureId !== adventureId) return null;
  if (next.contentState === "generated" || (await skillHasContent(ctx, next.id))) return null;
  return next;
}

/**
 * Writes the content of the Skill recommended after `skillId`, when prefetching
 * is on and all of its conditions hold. Never throws; a failure logs one fixed
 * line and saves nothing partial.
 */
export async function prefetchNextSkill(
  ctx: UseCaseContext,
  input: { skillId: string; adventureId: string },
  options: PrefetchOptions = {},
): Promise<void> {
  const { runtime } = options;
  if (!runtime?.config.available || !runtime.config.settings.prefetchNextSkill) return;
  const logger = options.logger ?? consoleLogger;
  try {
    const next = await findNextSkill(ctx, input.skillId, input.adventureId);
    if (!next) return;
    // The pipeline's own log line is silenced so a failure logs one line only.
    // The same reservation, concurrency slot and database content lease apply as
    // for a first open; prefetch never waits for another run of the same content.
    const failed = await generateSkillContent(ctx, next, {
      runtime,
      logger: { warn: () => undefined },
      wait: { maxMs: 0, pollMs: 0 },
    });
    // A limit being reached, AI being busy or paused, or the content being
    // written already is expected: quietly do nothing.
    if (failed && (failed === DELETED || !EXPECTED_STOPS.has(failed.failureType))) {
      logger.warn(FAILURE_LINE);
    }
  } catch {
    logger.warn(FAILURE_LINE);
  }
}
