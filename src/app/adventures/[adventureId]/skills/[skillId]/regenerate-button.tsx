"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ConfirmDialog } from "@/app/confirm-dialog";
import { Message } from "@/app/message";

/**
 * Regenerate Quest. The request is abortable, and its signal reaches the
 * provider call. On success the page is re-rendered on the server, which shows
 * the new Quest version; on failure the current Quest stays and the message is
 * shown here.
 */
export function RegenerateButton({
  skillId,
  adventureId,
  replaces,
  questVersionId,
}: {
  skillId: string;
  adventureId: string;
  /** What a new Quest version replaces. */
  replaces: "questions" | "task";
  /** The shown Quest version: it changes once the page shows the new one. */
  questVersionId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [confirming, setConfirming] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  /** The version a successful regeneration replaced. */
  const [replaced, setReplaced] = useState<string | null>(null);
  const ready = replaced !== null && replaced !== questVersionId;
  const status = useRef<HTMLParagraphElement>(null);
  /** Set until focus has moved, so a preserved page never takes it again. */
  const focusPending = useRef(false);

  useEffect(() => {
    if (!ready || !focusPending.current) return;
    focusPending.current = false;
    status.current?.closest("section")?.querySelector("h2")?.focus();
  }, [ready]);

  async function regenerate() {
    const abort = new AbortController();
    controller.current = abort;
    setPending(true);
    setError(null);
    setReplaced(null);
    try {
      const response = await fetch("/api/skills/regenerate-quest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillId, adventureId }),
        signal: abort.signal,
      });
      const data = (await response.json()) as {
        status?: "regenerated" | "failed";
        message?: string;
        error?: { message: string };
      };
      if (data.status === "regenerated") {
        focusPending.current = true;
        setReplaced(questVersionId);
        startTransition(() => router.refresh());
      } else {
        setError(data.message ?? data.error?.message ?? "Try again in a moment.");
      }
    } catch {
      if (!abort.signal.aborted) setError("The connection failed.");
    } finally {
      setPending(false);
    }
  }

  const controls = (
    <div className="flex flex-col gap-2">
      <p className="quest-note">
        Regenerating replaces this Quest&apos;s {replaces}.{" "}
        {/* Only a Knowledge Quest has Attempts. */}
        {replaces === "task" ? "The Lesson stays." : "The Lesson and your Attempt history stay."}
      </p>
      <div className="flex gap-2">
        <button
          ref={opener}
          type="button"
          className="btn btn-secondary"
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          {pending ? "Regenerating…" : "Regenerate Quest"}
        </button>
        {pending && (
          <button type="button" className="btn btn-secondary" onClick={() => controller.current?.abort()}>
            Cancel
          </button>
        )}
      </div>
      {confirming && (
        <ConfirmDialog
          headingId="regenerate-heading"
          heading="Regenerate this Quest?"
          returnFocusRef={opener}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setConfirming(false);
                  void regenerate();
                }}
              >
                Replace {replaces}
              </button>
              <button
                type="button"
                data-autofocus
                className="btn btn-secondary"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
            </>
          }
        >
          <p>
            {replaces === "task"
              ? "A new task replaces the current one."
              : "New questions replace the current ones, and the answers selected here are cleared."}
          </p>
        </ConfirmDialog>
      )}
      {error && (
        <Message tone="error" title="The Quest could not be regenerated, so the current Quest is unchanged">
          {error}
        </Message>
      )}
    </div>
  );

  return (
    <>
      {/* Shown under the Quest's heading, which takes focus. */}
      <p ref={status} role="status" className="quest-status">
        {ready &&
          (replaces === "task" ? "The new task is ready." : "The new questions are ready.")}
      </p>
      {controls}
    </>
  );
}
