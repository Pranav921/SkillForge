import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME, pageTitle } from "@/lib/app-info";

export const metadata: Metadata = { title: pageTitle("Privacy notice") };

/** The date the notice's text last changed. */
const LAST_UPDATED = "2026-12-19";

const SECTIONS = [
  { id: "stored-heading", title: "What is stored" },
  { id: "ai-heading", title: "AI" },
  { id: "cookies-heading", title: "Cookies and browser storage" },
  { id: "delete-heading", title: "Deleting your account" },
];

export default function PrivacyPage() {
  return (
    <main className="flex flex-1 flex-col gap-6 p-8 max-sm:p-4">
      <div className="flex flex-col gap-2">
        <h1 className="t-page">Privacy notice</h1>
        <p className="doc-updated">Last updated {LAST_UPDATED}</p>
      </div>
      <div className="doc-layout">
        <nav aria-labelledby="contents-heading" className="doc-contents">
          <h2 id="contents-heading" className="t-section">
            Contents
          </h2>
          <ol>
            {SECTIONS.map(({ id, title }) => (
              <li key={id}>
                <a href={`#${id}`}>{title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="doc">
          <section aria-labelledby="stored-heading" id="stored">
            <h2 id="stored-heading" className="t-section">
              What is stored
            </h2>
            <p>
              You sign in with Google or GitHub through Supabase Auth. Supabase holds that account:
              your email address, the provider&apos;s id for you and the profile details the
              provider shares, such as your name.
            </p>
            <p>
              {APP_NAME}&apos;s own tables hold only your account id and your learning data: Goals,
              backgrounds, Adventures with their Skill Trees, Lessons and Quests, your Attempts,
              Completions and Reflections, and AI usage counters. They hold no email address or
              name.
            </p>
          </section>
          <section aria-labelledby="ai-heading" id="ai">
            <h2 id="ai-heading" className="t-section">
              AI
            </h2>
            <p>
              When you build an Adventure from a Goal, your Goal and background are sent to the AI
              provider configured for this site (Anthropic&apos;s Claude) to generate its
              content. Later Lessons and Quests are generated the
              same way, with the Adventure&apos;s Skill names, descriptions and Lessons. {APP_NAME}{" "}
              uses what it sends for nothing else.
            </p>
            <p>
              To enforce limits and track cost, {APP_NAME} counts AI calls per day and records each
              call&apos;s provider, model, kind, token counts and estimated cost.
            </p>
          </section>
          <section aria-labelledby="cookies-heading" id="cookies">
            <h2 id="cookies-heading" className="t-section">
              Cookies and browser storage
            </h2>
            <p>
              Cookies are used only for your sign-in session. There are no analytics or advertising
              cookies. Your own browser also keeps drafts of unsent Quest answers and Reflections,
              your theme choice and the sidebar&apos;s state, and, for the current browser session,
              which Skills just became Available. None of this is personal data, and none of it is
              sent to {APP_NAME}&apos;s server.
            </p>
          </section>
          <section aria-labelledby="delete-heading" id="delete">
            <h2 id="delete-heading" className="t-section">
              Deleting your account
            </h2>
            <p>
              Delete your account on the{" "}
              <Link href="/account" className="underline">
                Account page
              </Link>
              . This removes your Adventures and progress and your sign-in account. AI usage records
              are kept for cost totals, no longer linked to you. Drafts of unsent Quest answers and
              Reflections, and the theme and sidebar settings, stay in this browser after deletion;
              to remove them, clear this site&apos;s data in your browser&apos;s settings.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
