import { z } from "zod";
import type { RandomSource } from "@/domain/quiz";
import type { Tx } from "../db/client";
import type { Learner } from "../learner";

export type UseCaseErrorCode =
  | "unauthenticated"
  | "invalid_input"
  | "not_found"
  | "starter_tree_invalid"
  | "skill_locked"
  | "skill_completed"
  | "quest_superseded"
  | "ai_unavailable"
  | "boss_quest_locked"
  | "boss_part_completed"
  | "account_removal_incomplete";

export interface UseCaseError {
  code: UseCaseErrorCode;
  message: string;
}

/** Expected failures are returned, never thrown at the UI. */
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: UseCaseError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const fail = (code: UseCaseErrorCode, message: string): Result<never> => ({
  ok: false,
  error: { code, message },
});

/**
 * What every operation receives. The Learner is resolved by the server
 * (see learner.ts), never taken from client input. The database is reachable
 * only through `tx`: a short transaction that first binds this Learner for
 * row-level security. Never call an AI provider inside the callback.
 */
export interface UseCaseContext {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  learner: Learner;
  now?: () => Date;
  /** Shuffle source for Quest presentation; tests inject a seeded one. */
  random?: RandomSource;
}

export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
): Result<z.output<S>> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return ok(parsed.data);
  return fail(
    "invalid_input",
    parsed.error.issues
      .map((i) => `${i.path.join(".") || "(input)"}: ${i.message}`)
      .join("; "),
  );
}

/** Ids are opaque strings; the cap keeps hostile input out of queries. */
export const idSchema = z.string().min(1).max(100);
