"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Shown in place of a Lesson and Quest (or a Boss Quest) whose content could
 * not be generated. Trying again re-renders the page on the server, which
 * attempts the generation once more. Nothing else on the page is affected.
 * Without AI set up there is nothing to retry, so it points to the Skill Tree.
 */
export function NotGenerated({
  what,
  message,
  adventureId,
  aiAvailable,
  pausedMessage,
}: {
  what: string;
  message: string;
  adventureId: string;
  aiAvailable: boolean;
  /** Set when AI is paused by the site owner: shown instead of the "no provider" text. */
  pausedMessage?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <section
      role="alert"
      aria-labelledby="not-generated-heading"
      className="card quest-section"
    >
      <h2 id="not-generated-heading">Not generated yet</h2>
      {aiAvailable ? (
        <>
          <p>
            The {what} could not be generated right now. {message}
          </p>
          <p>You can try again, or go back and open another Skill.</p>
          <button
            type="button"
            className="btn btn-primary self-start"
            disabled={pending}
            onClick={() => startTransition(() => router.refresh())}
          >
            {pending ? "Trying again…" : "Try again"}
          </button>
        </>
      ) : (
        <>
          {pausedMessage ? (
            <p>{pausedMessage}</p>
          ) : (
            <p>
              AI is unavailable: generating the {what} needs an AI provider, and none is set
              up.
            </p>
          )}
          <Link href={`/adventures/${adventureId}`} className="btn btn-primary self-start">
            Back to the Skill Tree
          </Link>
        </>
      )}
    </section>
  );
}
