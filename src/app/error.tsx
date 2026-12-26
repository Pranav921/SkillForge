"use client";

import { AlertCircle } from "lucide-react";
import { pageTitle } from "@/lib/app-info";

/**
 * An unexpected error in a page, shown inside the root layout, so the navigation stays. The
 * error itself is never shown (its message may hold a stack trace or SQL), and neither is
 * its digest.
 */
export default function PageError({ retry }: { error?: unknown; retry: () => void }) {
  return (
    <main className="state-page">
      {/* A client component can't export metadata. React puts this title first in
          the head while the view is shown. */}
      <title>{pageTitle("Something went wrong")}</title>
      <section role="alert" aria-labelledby="error-heading" className="state-column">
        <AlertCircle aria-hidden="true" size={24} className="text-danger" />
        <h1 id="error-heading" className="t-page">
          Something went wrong
        </h1>
        <p>This page could not be shown.</p>
        <div className="state-actions">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            Try again
          </button>
          {/* A full page load: a client-side link to "/" would leave the error
              showing when it happened on Home. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="btn btn-secondary">
            Go to Home
          </a>
        </div>
      </section>
    </main>
  );
}
