import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE } from "@/lib/account";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { loadAuthConfig } from "@/server/auth/config";
import { signInPath } from "@/server/auth/next-path";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext } from "@/server/context";
import { requireRuntimeConfig } from "@/server/runtime-config";
import { getAccountSummary } from "@/server/use-cases/account";
import { SignOutForm } from "../sign-out-form";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: pageTitle("Account") };

const PROVIDER_NAMES: Record<string, string> = { google: "Google", github: "GitHub" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <main className="flex flex-1 flex-col items-start gap-4 p-8">
      <h1>Account</h1>
      <Suspense fallback={<p>Loading your account…</p>}>
        <AccountDetails searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function AccountDetails({
  searchParams,
}: {
  searchParams: PageProps<"/account">["searchParams"];
}) {
  const user = await getCurrentUser();
  requireRuntimeConfig();
  if (!user) redirect(signInPath("/account"));
  const { error } = await searchParams;
  const summary = await getAccountSummary(await getUseCaseContext());
  if (!summary.ok) throw new Error(summary.error.message);
  const provider =
    loadAuthConfig().mode === "test"
      ? "Test sign-in"
      : user.provider && Object.hasOwn(PROVIDER_NAMES, user.provider)
        ? PROVIDER_NAMES[user.provider]
        : "Unknown";
  return (
    <>
      {error === "removal" && <p role="alert">{ACCOUNT_REMOVAL_INCOMPLETE_MESSAGE}</p>}
      <p>Signed in as {user.name}.</p>
      <SignOutForm className="btn btn-secondary" />
      <section aria-labelledby="stored-heading" className="card flex flex-col gap-3">
        <h2 id="stored-heading">What {APP_NAME} stores</h2>
        <dl className="grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-1">
          <dt className="text-muted">Adventures</dt>
          <dd data-testid="stored-adventures">{summary.value.adventureCount}</dd>
          <dt className="text-muted">Sign-in provider</dt>
          <dd data-testid="stored-provider">{provider}</dd>
        </dl>
        <p className="text-sm text-muted">
          With each Adventure: its Skill Tree, Quests, your Attempts and your Completions.
        </p>
      </section>
      <DeleteAccount />
    </>
  );
}
