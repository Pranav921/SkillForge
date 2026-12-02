import type { Metadata } from "next";
import Link from "next/link";
import { pageTitle } from "@/lib/app-info";

export const metadata: Metadata = { title: pageTitle("Not found") };

/** An unknown route, or an Adventure or Skill that doesn't exist. */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col gap-6 p-8">
      <section aria-labelledby="not-found-heading" className="card quest-section">
        <h1 id="not-found-heading">Not found</h1>
        <p>This page could not be found.</p>
        <Link href="/" className="btn btn-primary self-start">
          Go to your Adventures
        </Link>
      </section>
    </main>
  );
}
