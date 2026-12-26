import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { loadAuthConfig } from "@/server/auth/config";
import { signInPath } from "@/server/auth/next-path";
import { getSignedInUser, getUseCaseContext } from "@/server/context";
import { requireRuntimeConfig } from "@/server/runtime-config";
import { getAccountSummary } from "@/server/use-cases/account";
import { Message } from "../message";
import { SignOutForm } from "../sign-out-form";
import { AccountSkeleton } from "../skeletons";
import { ThemeSwitch } from "../theme-switch";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: pageTitle("Account") };

const PROVIDER_NAMES: Record<string, string> = { google: "Google", github: "GitHub" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <main className="page-narrow flex flex-1 flex-col items-start gap-8 p-8 max-sm:p-4">
      <Suspense fallback={<AccountSkeleton />}>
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
  const user = await getSignedInUser();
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
      <div className="page-section">
        <h1 className="t-page">Account</h1>
        {error === "removal" && (
          <Message tone="error" title="Your sign-in account wasn't removed">
            Your learning data is gone; choose Delete account again to finish.
          </Message>
        )}
        <p>Signed in as {user.name}.</p>
        <SignOutForm className="btn btn-secondary" />
      </div>
      <section aria-labelledby="appearance-heading" className="page-section">
        <h2 id="appearance-heading" className="t-section">
          Appearance
        </h2>
        <p className="text-muted">System follows your device. Light and Dark stay in this browser.</p>
        <ThemeSwitch labelledBy="appearance-heading" />
      </section>
      <section aria-labelledby="stored-heading" className="page-section">
        <h2 id="stored-heading" className="t-section">
          Your data
        </h2>
        <p className="text-muted">What {APP_NAME} stores for your account.</p>
        <dl className="stored-list">
          <dt className="text-muted">Adventures</dt>
          <dd data-testid="stored-adventures">{summary.value.adventureCount}</dd>
          <dt className="text-muted">Sign-in provider</dt>
          <dd data-testid="stored-provider">{provider}</dd>
        </dl>
        <p className="text-muted">
          With each Adventure: its Skill Tree, Quests, your Attempts and your Completions.
        </p>
      </section>
      <section aria-labelledby="delete-heading" className="page-section">
        <h2 id="delete-heading" className="t-section">
          Delete account
        </h2>
        <p className="danger-note">
          This removes your Adventures, Attempts, Completions and XP, and your sign-in account. It
          can&apos;t be undone.
        </p>
        <DeleteAccount />
      </section>
    </>
  );
}
