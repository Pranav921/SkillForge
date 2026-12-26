"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Message } from "./message";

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
      className="quest-section not-generated"
    >
      <h2 id="not-generated-heading">Not generated yet</h2>
      {aiAvailable ? (
        <>
          <Message
            tone="error"
            live={null}
            title={`The ${what} could not be generated right now`}
            action={
              <button
                type="button"
                className="btn btn-primary mt-3"
                disabled={pending}
                onClick={() => startTransition(() => router.refresh())}
              >
                {pending ? "Trying again…" : "Try again"}
              </button>
            }
          >
            {message}
          </Message>
        </>
      ) : (
        <>
          <Message
            tone="warning"
            title={pausedMessage ? "AI is paused" : "AI is unavailable"}
            action={
              <Link href={`/adventures/${adventureId}`} className="btn btn-primary mt-3">
                Back to the Skill Tree
              </Link>
            }
          >
            {pausedMessage ?? `Generating the ${what} needs an AI provider, and none is set up.`}
          </Message>
        </>
      )}
    </section>
  );
}
