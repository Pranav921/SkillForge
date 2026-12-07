import { signInPath } from "@/server/auth/next-path";
import { deleteAuthUser } from "@/server/auth/admin";
import { endSession } from "@/server/auth/sign-out";
import { UnauthenticatedError } from "@/server/auth/unauthenticated";
import { getUseCaseContext } from "@/server/context";
import { guardFormRequest, seeOther } from "@/server/request-guard";
import { deleteAccount } from "@/server/use-cases/account";
import type { UseCaseContext } from "@/server/use-cases/result";

// A route handler, like sign-out, so the answer loads a new document. The Learner
// to delete is the verified session's; nothing in the request can name one.

export async function POST(request: Request) {
  const guarded = await guardFormRequest(request);
  if (!guarded.ok) return guarded.response;

  let ctx: UseCaseContext;
  try {
    ctx = await getUseCaseContext();
  } catch (error) {
    if (error instanceof UnauthenticatedError) return seeOther(signInPath("/account"));
    throw error;
  }

  const result = await deleteAccount(
    ctx,
    { confirmation: guarded.form.get("confirmation") ?? "" },
    { deleteAuthUser },
  );
  if (!result.ok) {
    // Still signed in, so the person can try again.
    const incomplete = result.error.code === "account_removal_incomplete";
    return seeOther(incomplete ? "/account?error=removal" : "/account");
  }
  await endSession();
  return seeOther("/?account=deleted");
}
