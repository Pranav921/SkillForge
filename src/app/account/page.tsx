import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { pageTitle } from "@/lib/app-info";
import { signInPath } from "@/server/auth/next-path";
import { getCurrentUser } from "@/server/auth/session";
import { signOutAction } from "../auth-actions";
import { SubmitButton } from "../submit-button";

export const metadata: Metadata = { title: pageTitle("Account") };

export default function AccountPage() {
  return (
    <main className="flex flex-1 flex-col items-start gap-4 p-8">
      <h1>Account</h1>
      <Suspense fallback={<p>Loading your account…</p>}>
        <AccountDetails />
      </Suspense>
    </main>
  );
}

async function AccountDetails() {
  const user = await getCurrentUser();
  if (!user) redirect(signInPath("/account"));
  return (
    <>
      <p>Signed in as {user.name}.</p>
      <form action={signOutAction}>
        <SubmitButton className="btn btn-secondary" pendingLabel="Signing out…">
          Sign out
        </SubmitButton>
      </form>
    </>
  );
}
