import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { loadAuthConfig } from "@/server/auth/config";
import { safeNextPath } from "@/server/auth/next-path";
import { signInTestUserAction, signInWithProviderAction } from "../auth-actions";
import { SubmitButton } from "../submit-button";

export const metadata: Metadata = { title: pageTitle("Sign in") };

/** Fixed messages, chosen by code: nothing from the query is ever shown. */
const ERRORS: Record<string, string> = {
  start: "Sign-in couldn't start. Please try again.",
  callback: "Sign-in didn't finish. Please try again.",
  name: "A test name has 1 to 40 letters, numbers, spaces, hyphens or underscores.",
};
const OTHER_ERROR = "Sign-in didn't work. Please try again.";

const PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
];

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex flex-1 flex-col items-start gap-4 p-8">
      <h1>Sign in</h1>
      <Suspense fallback={<p>Loading sign-in…</p>}>
        <SignInOptions searchParams={searchParams} />
      </Suspense>
      <Link href="/privacy" className="text-sm underline">
        What is stored when you sign in
      </Link>
    </main>
  );
}

async function SignInOptions({
  searchParams,
}: {
  searchParams: PageProps<"/sign-in">["searchParams"];
}) {
  await connection();
  const { next, error } = await searchParams;
  const nextPath = safeNextPath(next);
  const config = loadAuthConfig();

  if (config.mode === "unconfigured") {
    return <p>Sign-in isn&apos;t configured on this server yet.</p>;
  }
  return (
    <>
      {error !== undefined && (
        <p role="alert" className="notice-error">
          {typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : OTHER_ERROR}
        </p>
      )}
      <p>Your Adventures and progress are kept with your account in {APP_NAME}.</p>
      <div className="flex flex-wrap gap-3">
        {PROVIDERS.map(({ id, label }) => (
          <form key={id} action={signInWithProviderAction}>
            <input type="hidden" name="provider" value={id} />
            <input type="hidden" name="next" value={nextPath} />
            <SubmitButton className="btn btn-primary" pendingLabel={`Opening ${label}…`}>
              Continue with {label}
            </SubmitButton>
          </form>
        ))}
      </div>
      {/* The test provider (never in production) adds its form; the buttons above
          then only return here, and stay so the browser tests see the real page. */}
      {config.mode === "test" && (
        <form action={signInTestUserAction} className="card flex flex-col items-start gap-3">
          <input type="hidden" name="next" value={nextPath} />
          <label className="flex flex-col gap-1">
            Test user name
            <input name="name" className="field" required maxLength={40} autoComplete="off" />
          </label>
          <SubmitButton className="btn btn-primary" pendingLabel="Signing in…">
            Sign in as test user
          </SubmitButton>
        </form>
      )}
    </>
  );
}
