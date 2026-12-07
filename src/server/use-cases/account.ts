import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE, DELETE_CONFIRMATION_WORD } from "@/lib/account";
import { adventure, learner } from "../db/schema";
import { fail, ok, parseInput, type Result, type UseCaseContext } from "./result";

/** What `/account` says is stored for this Learner. */
export async function getAccountSummary(
  ctx: UseCaseContext,
): Promise<Result<{ adventureCount: number }>> {
  const [row] = await ctx.tx((tx) =>
    tx
      .select({ adventureCount: count() })
      .from(adventure)
      .where(eq(adventure.learnerId, ctx.learner.id)),
  );
  return ok({ adventureCount: row.adventureCount });
}

const deleteInput = z.strictObject({ confirmation: z.literal(DELETE_CONFIRMATION_WORD) });

/**
 * Deletes the Learner row, which cascades to everything the Learner owns (AI
 * usage rows keep their numbers with the Learner cleared), then the Auth user.
 * If the second step fails the data stays deleted, and running this again
 * completes it.
 */
export async function deleteAccount(
  ctx: UseCaseContext,
  input: unknown,
  deps: { deleteAuthUser: (userId: string) => Promise<boolean> },
): Promise<Result<null>> {
  const parsed = parseInput(deleteInput, input);
  if (!parsed.ok) return parsed;
  await ctx.tx((tx) => tx.delete(learner).where(eq(learner.id, ctx.learner.id)));
  // Outside the transaction: no provider is called while one is open.
  if (!(await deps.deleteAuthUser(ctx.learner.id))) {
    return fail("account_removal_incomplete", ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE);
  }
  return ok(null);
}
