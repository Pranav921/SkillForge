import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { loadAuthConfig } from "@/server/auth/config";
import { safeNextPath } from "@/server/auth/next-path";
import { signInTestUserAction, signInWithProviderAction } from "../auth-actions";
import { Mark } from "../brand";
import { Message } from "../message";
import { SignInSkeleton } from "../skeletons";
import { SubmitButton } from "../submit-button";

export const metadata: Metadata = { title: pageTitle("Sign in") };

/** Fixed messages, chosen by code: nothing from the query is ever shown. */
const TRY_AGAIN = "Please try again.";
const ERRORS: Record<string, { title: string; text: string }> = {
  start: { title: "Sign-in couldn't start", text: TRY_AGAIN },
  callback: { title: "Sign-in didn't finish", text: TRY_AGAIN },
  name: {
    title: "That test name can't be used",
    text: "A test name has 1 to 40 letters, numbers, spaces, hyphens or underscores.",
  },
};
const OTHER_ERROR = { title: "Sign-in didn't work", text: TRY_AGAIN };

const PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
];

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="auth-main">
      <div className="auth-column">
        <div className="auth-head">
          <Mark size={32} />
          <h1 className="t-page">Sign in</h1>
          <p>Your Adventures and progress are kept with your account in {APP_NAME}.</p>
        </div>
        <Suspense fallback={<SignInSkeleton />}>
          <SignInOptions searchParams={searchParams} />
        </Suspense>
      </div>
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
  const shown =
    typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : OTHER_ERROR;

  const links = (
    <p className="auth-links">
      <Link href="/privacy">What is stored when you sign in</Link>
      <Link href="/demo">Explore the demo</Link>
    </p>
  );
  if (config.mode === "unconfigured") {
    return (
      <>
        <Message tone="warning" title="Sign-in isn't available">
          Sign-in isn&apos;t configured on this server yet.
        </Message>
        {links}
      </>
    );
  }
  return (
    <>
      {error !== undefined && (
        <Message tone="error" title={shown.title}>
          {shown.text}
        </Message>
      )}
      <div className="auth-actions">
        {PROVIDERS.map(({ id, label }, index) => (
          <form key={id} action={signInWithProviderAction}>
            <input type="hidden" name="provider" value={id} />
            <input type="hidden" name="next" value={nextPath} />
            {/* One primary button per view: the test form owns it in test mode. */}
            <SubmitButton
              className={`btn ${index === 0 && config.mode !== "test" ? "btn-primary" : "btn-secondary"}`}
              pendingLabel={`Opening ${label}…`}
            >
              Continue with {label}
            </SubmitButton>
          </form>
        ))}
      </div>
      {/* The test provider (never in production) adds its form; the buttons above
          then only return here, and stay so the browser tests see the real page. */}
      {config.mode === "test" && (
        <form action={signInTestUserAction} className="auth-test">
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
      {links}
    </>
  );
}
