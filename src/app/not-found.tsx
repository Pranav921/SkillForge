import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FileQuestion } from "lucide-react";
import { pageTitle } from "@/lib/app-info";
import { getSignedInUser } from "@/server/context";

export const metadata: Metadata = { title: pageTitle("Page not found") };

/** An unknown route, or an Adventure or Skill that doesn't exist. */
export default function NotFound() {
  return (
    <main className="state-page">
      <section aria-labelledby="not-found-heading" className="state-column">
        <FileQuestion aria-hidden="true" size={24} className="text-muted" />
        <h1 id="not-found-heading" className="t-page">
          Page not found
        </h1>
        <p>This page doesn&apos;t exist, or it isn&apos;t yours to open.</p>
        <div className="state-actions">
          {/* The way back depends on the session, so it waits for it in its own place. */}
          <Suspense fallback={<span className="sk" aria-hidden="true" />}>
            <WayBack />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function WayBack() {
  await connection();
  const signedIn = (await getSignedInUser()) !== null;
  return signedIn ? (
    <Link href="/" className="btn btn-primary">
      Go to Home
    </Link>
  ) : (
    <Link href="/demo" className="btn btn-primary">
      Explore the demo
    </Link>
  );
}
