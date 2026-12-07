import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME, pageTitle } from "@/lib/app-info";

export const metadata: Metadata = { title: pageTitle("Privacy notice") };

export default function PrivacyPage() {
  return (
    <main className="quest-page flex flex-1 flex-col gap-6 p-8">
      <h1>Privacy notice</h1>
      <section aria-labelledby="stored-heading" className="quest-section">
        <h2 id="stored-heading">What is stored</h2>
        <p>
          You sign in with Google or GitHub through Supabase Auth. Supabase holds that account: your
          email address, the provider&apos;s id for you and the profile details the provider shares,
          such as your name.
        </p>
        <p>
          {APP_NAME}&apos;s own tables hold only your account id and your learning data: Goals,
          backgrounds, Adventures with their Skill Trees, Lessons and Quests, your Attempts,
          Completions and Reflections, and AI usage counters. They hold no email address or name.
        </p>
      </section>
      <section aria-labelledby="ai-heading" className="quest-section">
        <h2 id="ai-heading">AI</h2>
        <p>
          When you build an Adventure from a Goal, your Goal and background are sent to the AI
          provider configured for this site (Anthropic&apos;s Claude on this site) to generate its
          content. Later Lessons and Quests are generated the
          same way, with the Adventure&apos;s Skill names, descriptions and Lessons. {APP_NAME} uses
          what it sends for nothing else.
        </p>
        <p>
          To enforce limits and track cost, {APP_NAME} counts AI calls per day and records each
          call&apos;s provider, model, kind, token counts and estimated cost.
        </p>
      </section>
      <section aria-labelledby="cookies-heading" className="quest-section">
        <h2 id="cookies-heading">Cookies and browser storage</h2>
        <p>
          Cookies are used only for your sign-in session. There are no analytics or advertising
          cookies. Unsent Quest answers and Reflections are kept as drafts in your own browser&apos;s
          storage.
        </p>
      </section>
      <section aria-labelledby="delete-heading" className="quest-section">
        <h2 id="delete-heading">Deleting your account</h2>
        <p>
          Delete your account on the{" "}
          <Link href="/account" className="underline">
            Account page
          </Link>
          . This removes your Adventures and progress and your sign-in account. AI usage records are
          kept for cost totals, no longer linked to you. Drafts of unsent Quest answers and
          Reflections stay in this browser after deletion; to remove them, clear this site&apos;s
          data in your browser&apos;s settings.
        </p>
      </section>
    </main>
  );
}
