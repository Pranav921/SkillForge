"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  completeCapstoneAction,
  completePracticalQuestAction,
} from "@/app/actions";
import { ConfirmDialog } from "@/app/confirm-dialog";
import { clearDraft, loadDraft, saveDraft } from "@/app/drafts";
import { Message } from "@/app/message";
import { ProgressionDetails, type AdventureProgress } from "@/app/progression-summary";
import { ResultHeading, SummaryActions, type NextTarget } from "@/app/quest-summary";
import { CompletionKindLabel } from "@/app/skill-state";
import type { Progression } from "@/server/use-cases/knowledge-quest";

const MAX_REFLECTION_LENGTH = 1000;

/**
 * "Mark as done" asks for confirmation first. On success the completion summary
 * replaces this form and stays while the server refreshes the page into the
 * Completed view. The reflection draft lives in this browser only and is
 * cleared only once the server confirms the save.
 *
 * With `capstone` set, this is the Boss Quest's capstone part: the same flow,
 * recorded on the Adventure's Boss Quest, and `skillId` is only the key that
 * scopes the draft.
 */
export function PracticalForm({
  skillId,
  adventureId,
  questVersionId,
  capstone = false,
  next = null,
  completed = false,
  completionSummary,
  adventureProgress,
}: {
  /** The Adventure's done/total Skills once this Skill counts as Completed. */
  adventureProgress?: AdventureProgress;
  skillId: string;
  adventureId: string;
  questVersionId: string;
  capstone?: boolean;
  /** Where Continue goes when no Skill was newly unlocked. */
  next?: NextTarget | null;
  completed?: boolean;
  /** The Completed Skill's summary, shown on a later visit (not right after confirming). */
  completionSummary?: ReactNode;
}) {
  const reflectionRef = useRef<HTMLTextAreaElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  /** Set by a Practical Quest Completion made on this visit. */
  const [done, setDone] = useState<Done | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const saved = loadDraft("reflection", skillId, questVersionId);
    if (saved && reflectionRef.current) reflectionRef.current.value = saved;
  }, [skillId, questVersionId]);

  function confirm() {
    const reflection = reflectionRef.current?.value ?? "";
    startTransition(async () => {
      try {
        const res = capstone
          ? await completeCapstoneAction({ adventureId, confirmed: true, reflection })
          : await completePracticalQuestAction({
              skillId,
              adventureId,
              confirmed: true,
              reflection,
            });
        if (res.ok) {
          // Cleared only now: the reflection is saved with the Completion.
          clearDraft("reflection", skillId, questVersionId);
          // The Boss Quest page shows its own record and celebration.
          if (!capstone) {
            setDone({
              progression: res.value.progression,
              reflection: reflection.trim() ? reflection : null,
            });
          }
          return;
        }
        setError({ title: "Not marked as done", text: res.error.message });
      } catch {
        setError({
          title: "The Completion could not be saved",
          text: "Your reflection is kept, so try again.",
        });
      }
      // Nothing was recorded, so the reflection stays as a draft.
      setConfirming(false);
      saveDraft("reflection", skillId, questVersionId, reflection);
    });
  }

  if (done) {
    return (
      <PracticalDone
        done={done}
        adventureId={adventureId}
        next={next}
        adventureProgress={adventureProgress}
      />
    );
  }
  if (completed) return completionSummary;

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Reflection (optional)</span>
        <textarea
          ref={reflectionRef}
          maxLength={MAX_REFLECTION_LENGTH}
          rows={5}
          onChange={(e) =>
            saveDraft("reflection", skillId, questVersionId, e.currentTarget.value)
          }
          className="field"
        />
      </label>
      {error && (
        <Message tone="error" title={error.title}>
          {error.text}
        </Message>
      )}
      <div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="btn btn-primary"
        >
          Mark as done
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          headingId="confirm-heading"
          heading={
            capstone ? "Mark the Practical part as done?" : "Mark this Practical Quest as done?"
          }
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button
                type="button"
                onClick={confirm}
                disabled={pending}
                className="btn btn-primary"
              >
                Confirm
              </button>
              <button
                type="button"
                data-autofocus
                onClick={() => setConfirming(false)}
                disabled={pending}
                className="btn btn-secondary"
              >
                Cancel
              </button>
            </>
          }
        >
          <p>
            This Completion is Self-reported and permanent. It cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

interface Done {
  progression: Progression;
  reflection: string | null;
}

/** The completion summary right after confirming, shaped like a passed Knowledge Quest's. */
function PracticalDone({
  done: { progression, reflection },
  adventureId,
  next,
  adventureProgress,
}: {
  done: Done;
  adventureId: string;
  next: NextTarget | null;
  adventureProgress?: AdventureProgress;
}) {
  const section = useRef<HTMLElement>(null);
  /** Focus moves to the result once, not again when a preserved page is shown again. */
  const focused = useRef(false);
  // The summary replaces the form, so bring its top into view and focus its
  // heading. An open level-up dialog keeps focus until it closes.
  useEffect(() => {
    section.current?.scrollIntoView({ block: "start" });
    if (focused.current) return;
    focused.current = true;
    section.current?.querySelector<HTMLElement>("#feedback-heading")?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={section}
      aria-labelledby="feedback-heading"
      data-testid="completion-record"
      className="result result-passed flex flex-col gap-3"
    >
      <ResultHeading id="feedback-heading">Quest completed</ResultHeading>
      <p>
        <CompletionKindLabel kind="self_reported" />
      </p>
      <ProgressionDetails
        adventureId={adventureId}
        progression={progression}
        adventureProgress={adventureProgress}
        next={next}
      />
      {reflection && (
        <>
          <h4 className="font-semibold">Your reflection</h4>
          <p className="whitespace-pre-wrap">{reflection}</p>
        </>
      )}
      <SummaryActions adventureId={adventureId} next={next} />
    </section>
  );
}
