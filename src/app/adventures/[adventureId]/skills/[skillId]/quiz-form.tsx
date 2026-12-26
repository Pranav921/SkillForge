"use client";

import { Check, CircleDot, X } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { Message } from "@/app/message";
import { ProgressionDetails, type AdventureProgress } from "@/app/progression-summary";
import {
  BossPartRemaining,
  ResultHeading,
  SummaryActions,
  type NextTarget,
} from "@/app/quest-summary";
import { clearDraft, loadDraft, saveDraft } from "@/app/drafts";
import { InlineCode } from "@/app/inline-code";
import { passingCount, type QuizPresentation } from "@/domain/quiz";
import type {
  CompletedResults,
  SubmittedAttempt,
} from "@/server/use-cases/knowledge-quest";
import {
  startAttemptAction,
  startBossAttemptAction,
  submitAttemptAction,
  submitBossAttemptAction,
} from "@/app/actions";

interface Shown {
  questVersionId: string;
  presentation: QuizPresentation;
}

interface BossPart {
  adventureId: string;
  conquered: boolean;
  bonusXp: number;
}

/**
 * One Attempt at a time. The presentation and the result both live in state:
 * a new Attempt replaces both, and the form is keyed so no old answer stays
 * selected. The server re-renders this page after a pass (to update the header);
 * the state is kept, so the result stays on screen.
 *
 * With `boss` set, this is the Boss Quest's knowledge part: the same flow, but
 * Attempts go to the Boss Quest of that Adventure and `skillId` is only the key
 * that scopes drafts. Passing it earns no XP by itself, so the result names the
 * remaining part instead of showing XP and Level figures; once the Adventure is
 * Conquered, the page's victory summary takes over.
 */
export function QuizForm({
  skillId,
  adventureId,
  next,
  completionSummary,
  completed,
  completedResults,
  initial,
  xp,
  boss,
  adventureProgress,
}: {
  skillId: string;
  adventureId: string;
  /** The Adventure's done/total Skills once this Skill counts as Completed. */
  adventureProgress?: AdventureProgress;
  /** Where Continue goes when no Skill was newly unlocked. */
  next: NextTarget | null;
  /** The Completed Skill's summary, shown on a fresh visit (not after a pass). */
  completionSummary: ReactNode;
  completed: boolean;
  /** Present only for a Completed Skill. */
  completedResults: CompletedResults | null;
  initial: Shown | null;
  /** The XP the Skill awards; unset for the Boss Quest, whose bonus needs both parts. */
  xp?: number;
  boss?: BossPart;
}) {
  const [shown, setShown] = useState<Shown | null>(initial);
  const [result, setResult] = useState<SubmittedAttempt | null>(null);
  /** The submitted answers behind `result`: question id to option id. */
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [attemptNumber, setAttemptNumber] = useState(1);
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  /** Set by a submit with unanswered questions; shown on the first of them. */
  const [unanswered, setUnanswered] = useState<{ firstId: string; count: number } | null>(null);
  const unansweredId = `unanswered-${skillId}`;
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const draftVersion = shown?.questVersionId;

  // Restore the selections kept in this browser for this Skill and Quest version.
  useEffect(() => {
    const form = formRef.current;
    if (!form || !draftVersion) return;
    const raw = loadDraft("quiz", skillId, draftVersion);
    if (!raw) return;
    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof saved !== "object" || saved === null) return;
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
      if ((saved as Record<string, unknown>)[radio.name] === radio.value) {
        radio.checked = true;
      }
    }
  }, [skillId, draftVersion, attemptNumber]);

  // Runs once the message is on the page, so it and its question come into view.
  useEffect(() => {
    if (!unanswered) return;
    const radio = formRef.current?.querySelector<HTMLInputElement>(
      `input[name="${CSS.escape(unanswered.firstId)}"]`,
    );
    radio?.focus({ preventScroll: true });
    radio?.closest("li")?.scrollIntoView({ block: "center" });
  }, [unanswered]);

  function saveSelections(form: HTMLFormElement) {
    if (!draftVersion) return;
    const picked: Record<string, string> = {};
    for (const [name, value] of new FormData(form)) picked[name] = String(value);
    saveDraft("quiz", skillId, draftVersion, Object.keys(picked).length ? JSON.stringify(picked) : "");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shown) return;
    const data = new FormData(event.currentTarget);
    const answers = shown.presentation.questions.map((q) => ({
      questionId: q.id,
      optionId: String(data.get(q.id) ?? ""),
    }));
    const missing = answers.filter((a) => !a.optionId);
    if (missing.length > 0) {
      setError(null);
      setUnanswered({ firstId: missing[0].questionId, count: missing.length });
      return;
    }
    setUnanswered(null);
    const draftQuestVersionId = shown.questVersionId;
    startTransition(async () => {
      const payload = {
        questVersionId: shown.questVersionId,
        shownOrder: shown.presentation.questions.map((q) => ({
          questionId: q.id,
          optionIds: q.options.map((o) => o.id),
        })),
        answers,
      };
      try {
        const res = boss
          ? await submitBossAttemptAction({ adventureId: boss.adventureId, ...payload })
          : await submitAttemptAction({ skillId, ...payload });
        if (res.ok) {
          // Cleared only now: the answers live on the server as an Attempt.
          clearDraft("quiz", skillId, draftQuestVersionId);
          setError(null);
          setChosen(Object.fromEntries(answers.map((a) => [a.questionId, a.optionId])));
          setResult(res.value);
        } else {
          setError({ title: "Your answers weren't submitted", text: res.error.message });
        }
      } catch {
        // The request failed or threw: nothing was saved, so the draft stays.
        setError({
          title: "The Attempt could not be submitted",
          text: "Your answers are kept, so try again.",
        });
      }
    });
  }

  function newAttempt() {
    startTransition(async () => {
      const res = boss
        ? await startBossAttemptAction(boss.adventureId)
        : await startAttemptAction(skillId);
      if (res.ok) {
        setError(null);
        setResult(null);
        setShown({
          questVersionId: res.value.questVersionId,
          presentation: res.value.presentation,
        });
        setAttemptNumber((n) => n + 1);
      } else {
        setError({ title: "A new Attempt could not start", text: res.error.message });
      }
    });
  }

  if (result && shown) {
    return (
      <Feedback
        result={result}
        presentation={shown.presentation}
        chosen={chosen}
        adventureId={adventureId}
        next={next}
        boss={boss}
        adventureProgress={adventureProgress}
        retry={
          <div className="summary-actions">
            <button
              type="button"
              onClick={newAttempt}
              disabled={pending}
              className="btn btn-primary"
            >
              Try again
            </button>
            <Link href={`/adventures/${adventureId}`} className="btn btn-secondary">
              View Skill Tree
            </Link>
          </div>
        }
      />
    );
  }

  if (!shown) {
    if (completed) {
      return (
        <div className="flex flex-col gap-3">
          <p>{boss ? "Knowledge part done." : "You have already Completed this Skill."}</p>
          {completionSummary}
          {completedResults && <CompletedReview results={completedResults} />}
        </div>
      );
    }
    return <p>This Quest cannot be attempted right now.</p>;
  }

  return (
    <form
      key={attemptNumber}
      ref={formRef}
      onSubmit={submit}
      onChange={(e) => {
        setUnanswered(null);
        saveSelections(e.currentTarget);
      }}
      // The app names unanswered questions itself, in place of the browser's bubble.
      noValidate
      className="flex flex-col gap-4"
    >
      <ul className="quest-rules" data-testid="quest-rules">
        <li>
          Pass mark: {passingCount(shown.presentation.questions.length)} of{" "}
          {shown.presentation.questions.length} correct
        </li>
        <li>Unlimited retries</li>
        {xp !== undefined && <li>Awards {xp} XP</li>}
      </ul>
      <ol className="question-list">
        {shown.presentation.questions.map((q) => (
          <li key={q.id} className="question-card">
            <fieldset aria-describedby={unanswered?.firstId === q.id ? unansweredId : undefined}>
              <legend>
                <InlineCode text={q.text} />
              </legend>
              <div className="options">
                {q.options.map((o) => (
                  <label key={o.id} className="option">
                    <input type="radio" name={q.id} value={o.id} required />
                    <span>
                      <InlineCode text={o.text} />
                    </span>
                  </label>
                ))}
              </div>
              {unanswered?.firstId === q.id && (
                <p id={unansweredId} role="alert" className="notice-error mt-3">
                  {unanswered.count === 1
                    ? "1 question is unanswered. Answer it, then submit again."
                    : `${unanswered.count} questions are unanswered. Answer them all, then submit again.`}
                </p>
              )}
            </fieldset>
          </li>
        ))}
      </ol>
      {error && (
        <Message tone="error" title={error.title}>
          {error.text}
        </Message>
      )}
      <div>
        <button type="submit" disabled={pending} className="btn btn-primary">
          Submit answers
        </button>
      </div>
    </form>
  );
}

/** Read-only results of a Completed Skill: no form, no way to submit. */
function CompletedReview({ results }: { results: CompletedResults }) {
  return (
    <section aria-labelledby="results-heading" className="flex flex-col gap-3">
      <h3 id="results-heading" className="text-lg font-semibold">
        Review your answers
      </h3>
      <p>
        Passing Attempt score: {results.score.correct} of {results.score.total}
      </p>
      <AnswerReview questions={results.questions} />
    </section>
  );
}

type ReviewedQuestion = CompletedResults["questions"][number];

/**
 * The review of a passing Attempt, right after it and on later visits: one
 * collapsed section per question, with the correct and chosen options marked.
 */
function AnswerReview({ questions }: { questions: ReviewedQuestion[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {questions.map((q) => (
        <li key={q.id}>
          <details className="review-item">
            <summary>
              <InlineCode text={q.text} />
              {q.options.some((o) => o.chosen && o.correct) ? (
                <span className="review-verdict mark-correct">
                  <Check aria-hidden="true" size={16} />
                  Correct
                </span>
              ) : (
                <span className="review-verdict mark-incorrect">
                  <X aria-hidden="true" size={16} />
                  Incorrect
                </span>
              )}
            </summary>
            <p>
              Correct answer: <InlineCode text={q.options.find((o) => o.correct)?.text ?? ""} />
            </p>
            <ul className="review-options">
              {q.options.map((o) => (
                <li
                  key={o.id}
                  className="review-option"
                  data-correct={o.correct || undefined}
                  data-chosen={o.chosen || undefined}
                >
                  {(o.correct || o.chosen) && (
                    <span className="review-marks">
                      {o.correct && (
                        <span className="mark mark-correct">
                          <Check aria-hidden="true" size={16} />
                          Correct
                        </span>
                      )}
                      {o.chosen && (
                        <span className="mark mark-chosen">
                          <CircleDot aria-hidden="true" size={16} />
                          Your answer
                        </span>
                      )}
                    </span>
                  )}
                  <span>
                    <InlineCode text={o.text} />: <InlineCode text={o.rationale} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

function Feedback({
  result,
  presentation,
  chosen,
  adventureId,
  next,
  boss,
  adventureProgress,
  retry,
}: {
  adventureProgress?: AdventureProgress;
  result: SubmittedAttempt;
  presentation: QuizPresentation;
  chosen: Record<string, string>;
  adventureId: string;
  next: NextTarget | null;
  boss?: BossPart;
  /** A failed result's actions. */
  retry: ReactNode;
}) {
  const questions = new Map(presentation.questions.map((q) => [q.id, q]));
  const optionText = (questionId: string, optionId: string) =>
    questions.get(questionId)?.options.find((o) => o.id === optionId)?.text;
  const { feedback, progression } = result;
  const section = useRef<HTMLElement>(null);
  // Either this pass or the refreshed page can be first to report Conquered.
  const conquered = Boolean(boss && (boss.conquered || progression?.conquered));
  /** Focus moves to a result once, not again when a preserved page is shown again. */
  const focused = useRef(false);
  // The result replaces a long form, so bring its top into view and focus its
  // heading (a victory summary does both for itself instead). An open level-up
  // dialog keeps focus, and gives it to the heading when it closes.
  useEffect(() => {
    if (conquered) return;
    section.current?.scrollIntoView({ block: "start" });
    if (focused.current) return;
    focused.current = true;
    section.current?.querySelector<HTMLElement>("#feedback-heading")?.focus({ preventScroll: true });
  }, [conquered]);
  // The review keeps the order the Learner just saw.
  const reviewed: ReviewedQuestion[] = feedback.passed
    ? presentation.questions.flatMap((q) => {
        const r = feedback.review.find((x) => x.questionId === q.id);
        if (!r) return [];
        const options = q.options.map((o) => ({
          ...o,
          correct: o.id === r.correctOptionId,
          chosen: chosen[q.id] === o.id,
          rationale: r.rationales.find((x) => x.optionId === o.id)?.rationale ?? "",
        }));
        return [{ id: q.id, text: q.text, options }];
      })
    : [];
  return (
    <section
      ref={section}
      aria-labelledby="feedback-heading"
      className={`result flex flex-col gap-3 ${feedback.passed ? "result-passed" : "result-failed"}`}
    >
      <ResultHeading
        id="feedback-heading"
        failed={!feedback.passed}
        score={
          feedback.passed
            ? `${feedback.score.correct} of ${feedback.score.total}`
            : `${feedback.score.correct} of ${feedback.score.total} correct`
        }
      >
        {feedback.passed ? "Quest passed" : "Quest not passed"}
      </ResultHeading>
      {feedback.passed ? (
        <>
          {boss && !conquered && (
            <BossPartRemaining done="knowledge" />
          )}
          {!boss && progression && (
            <ProgressionDetails
              adventureId={adventureId}
              progression={progression}
              adventureProgress={adventureProgress}
              next={next}
            />
          )}
          {!conquered && <SummaryActions adventureId={adventureId} next={next} />}
          <h4 className="font-semibold">Review your answers</h4>
          <AnswerReview questions={reviewed} />
        </>
      ) : (
        <>
          <ol className="missed-list">
            {feedback.wrong.map((w) => (
              <li key={w.questionId} data-testid="wrong-question">
                <p className="missed-question">
                  <InlineCode text={questions.get(w.questionId)?.text ?? ""} />
                </p>
                <p>
                  Your answer: <InlineCode text={optionText(w.questionId, w.chosenOptionId) ?? ""} />
                </p>
                <p className="missed-rationale"><InlineCode text={w.rationale} /></p>
              </li>
            ))}
          </ol>
          {retry}
        </>
      )}
    </section>
  );
}
