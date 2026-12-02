"use client";

import { pageTitle } from "@/lib/app-info";

/**
 * An unexpected error in a page, shown inside the root layout, so the header
 * stays. The error's message is never shown (it may hold a stack trace or SQL):
 * only Next.js's digest, which matches the entry in the server log.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String(error.digest)
      : null;
  return (
    <main className="flex flex-1 flex-col gap-6 p-8">
      {/* A client component can't export metadata. React puts this title first in
          the head while the view is shown. */}
      <title>{pageTitle("Something went wrong")}</title>
      <section role="alert" aria-labelledby="error-heading" className="card quest-section">
        <h1 id="error-heading">Something went wrong</h1>
        <p>This page could not be shown. Try again, or go back to the Dashboard.</p>
        {digest && <p className="text-sm">Error reference: {digest}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            Try again
          </button>
          {/* A full page load: a client-side link to "/" would leave the error
              showing when it happened on the Dashboard. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="btn btn-secondary">
            Go to the Dashboard
          </a>
        </div>
      </section>
    </main>
  );
}
