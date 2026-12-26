"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  adventureNameForGoal,
  BACKGROUND_MAX_LENGTH,
  GOAL_MAX_LENGTH,
  STARTING_DIFFICULTIES,
} from "@/domain/goal";
import { Message } from "./message";
import { TermTip } from "./term-tip";

type Screen =
  | { name: "form"; errors?: FieldErrors }
  | { name: "generating" }
  | { name: "opening" }
  | { name: "refusal"; message: string }
  | { name: "failure"; message: string; failureType?: string };

/** An Adventure the Dashboard lists. */
interface ListedAdventure {
  id: string;
  name: string;
}

/** A build's Goal, and the Adventures that existed before it began. */
interface Build {
  goal: string;
  knownIds: string[];
}

interface Values {
  goal: string;
  startingDifficulty: string;
  background: string;
}

/** Background is optional and capped by its field, so it can't be wrong here. */
type FieldErrors = Partial<Record<"goal" | "startingDifficulty", string>>;

/** One field's error, directly under it. The field points here with aria-describedby. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="field-error">
      {message}
    </p>
  );
}

/**
 * The attributes that mark a field as wrong and link it to its message, and to
 * anything else that describes it.
 */
function invalidProps(id: string, message?: string, describedBy?: string) {
  const ids = [message ? id : undefined, describedBy].filter(Boolean).join(" ");
  return {
    "aria-invalid": message ? true : undefined,
    "aria-describedby": ids || undefined,
  };
}

/**
 * How much of a field's limit is used. The field is described by the count. Only
 * coming within 10% of the limit, and reaching it, are announced: the live text
 * changes at those two points and not with each keystroke.
 */
function CharacterCount({ id, length, max }: { id: string; length: number; max: number }) {
  let announcement = "";
  if (length >= max) announcement = `You reached the limit of ${max} characters.`;
  else if (length >= max * 0.9) announcement = `You are close to the limit of ${max} characters.`;
  return (
    <>
      <p id={id} className="text-sm text-muted">
        {length} of {max} characters
      </p>
      {/* Taken out of the flow by sr-only, so it adds no space. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </>
  );
}

type GenerateResponse =
  | { status: "created"; adventureId: string }
  | { status: "refusal"; message: string }
  | { status: "failure"; message: string; failureType?: string };

function readResponse(body: unknown): GenerateResponse | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.status === "created" && typeof b.adventureId === "string") {
    return { status: "created", adventureId: b.adventureId };
  }
  if ((b.status === "refusal" || b.status === "failure") && typeof b.message === "string") {
    const failureType = typeof b.failureType === "string" ? b.failureType : undefined;
    return { status: b.status, message: b.message, failureType };
  }
  const error = (b.error ?? {}) as Record<string, unknown>;
  return {
    error: typeof error.message === "string" ? error.message : "Something went wrong.",
  };
}

/** Failures where a changed Goal is a better next step than the same one again. */
const EDIT_FIRST_FAILURES = new Set(["invalid_output", "provider_refusal"]);

const STARTER_TREES_LINK = (
  <a href="#starter-trees-heading" className="underline">
    Start from a Starter Tree
  </a>
);

/**
 * The Goal form, its progress screen and its refusal and failure screens. The
 * server validates every field again; the limits here only save a round trip.
 * Generation is a fetch the Learner can abort. If the Adventure was saved before
 * the abort took effect, the refreshed list holds it and the form says so.
 */
export function GoalForm({
  aiAvailable,
  pausedMessage,
  adventures,
  secondarySubmit = false,
}: {
  /** True when a Continue panel above already holds the view's one primary button. */
  secondarySubmit?: boolean;
  aiAvailable: boolean;
  /** Set when AI is paused by the site owner: shown instead of the "no provider" text. */
  pausedMessage?: string;
  adventures: ListedAdventure[];
}) {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>({ name: "form" });
  const [values, setValues] = useState<Values>({
    goal: "",
    startingDifficulty: "",
    background: "",
  });
  const [cancelled, setCancelled] = useState<Build | null>(null);
  const controller = useRef<AbortController | null>(null);
  /** The latest build, kept in case it is cancelled. */
  const latestBuild = useRef<Build | null>(null);
  const goalField = useRef<HTMLInputElement>(null);
  const difficultyField = useRef<HTMLSelectElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  /** What takes focus once the next screen is shown. */
  const focusNext = useRef<RefObject<HTMLElement | null> | null>(null);

  useEffect(() => {
    focusNext.current?.current?.focus();
    focusNext.current = null;
  }, [screen]);

  // Leaving the page ends the wait too, and a preserved page comes back to the form.
  useEffect(
    () => () => {
      controller.current?.abort();
      setScreen((s) =>
        s.name === "generating" || s.name === "opening" ? { name: "form" } : s,
      );
    },
    [],
  );

  async function generate(current: Values) {
    if (!aiAvailable) return;
    const abort = new AbortController();
    controller.current = abort;
    focusNext.current = cancelButton;
    latestBuild.current = { goal: current.goal.trim(), knownIds: adventures.map((a) => a.id) };
    setCancelled(null);
    setScreen({ name: "generating" });
    try {
      const response = await fetch("/api/adventures/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: current.goal,
          startingDifficulty: current.startingDifficulty,
          ...(current.background.trim() ? { background: current.background } : {}),
        }),
        signal: abort.signal,
      });
      const result = readResponse(await response.json().catch(() => null));
      if (abort.signal.aborted) return;
      if ("error" in result) {
        setScreen({ name: "failure", message: result.error });
      } else if (result.status === "created") {
        // Too late to cancel from here, so Cancel goes away before the page opens.
        setScreen({ name: "opening" });
        router.push(`/adventures/${result.adventureId}`);
        // The sidebar lists the Adventures, so it is refreshed with the new one.
        router.refresh();
      } else if (result.status === "refusal") {
        setScreen({ name: "refusal", message: result.message });
      } else {
        const { message, failureType } = result;
        setScreen({ name: "failure", message, failureType });
      }
    } catch {
      if (abort.signal.aborted) return;
      setScreen({ name: "failure", message: "Could not reach the server." });
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: FieldErrors = {};
    if (!values.goal.trim()) errors.goal = "Enter a Goal.";
    if (!values.startingDifficulty) {
      errors.startingDifficulty = "Choose a Starting Difficulty.";
    }
    if (Object.keys(errors).length > 0) {
      // The first invalid field, in the form's order.
      focusNext.current = errors.goal ? goalField : difficultyField;
      setScreen({ name: "form", errors });
      return;
    }
    void generate(values);
  }

  /** From the refusal or failure screen, back to change what was typed. */
  function editGoal() {
    focusNext.current = goalField;
    setScreen({ name: "form" });
  }

  /** Records what was typed; that field's error no longer applies. */
  function change(field: keyof Values, value: string) {
    setValues({ ...values, [field]: value });
    if (screen.name === "form" && screen.errors) {
      setScreen({ name: "form", errors: { ...screen.errors, [field]: undefined } });
    }
  }

  function cancel() {
    controller.current?.abort();
    focusNext.current = submitButton;
    setCancelled(latestBuild.current);
    setScreen({ name: "form" });
    // The Adventure may have been saved just before the abort: show what exists.
    router.refresh();
  }

  if (screen.name === "generating") {
    return (
      <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3">
        <LoaderCircle
          aria-hidden="true"
          data-testid="progress-indicator"
          size={24}
          className="shrink-0 text-accent motion-safe:animate-spin"
        />
        <p>Building your Adventure… It usually takes under a minute.</p>
        <button ref={cancelButton} type="button" className="btn btn-secondary" onClick={cancel}>
          Cancel
        </button>
        <p className="w-full break-words text-muted">Your Goal: {values.goal.trim()}</p>
      </div>
    );
  }

  if (screen.name === "opening") {
    return <p role="status">Your Adventure is ready. Opening it…</p>;
  }

  /** The ways on from a refusal or failure, the primary button first. */
  function nextSteps(editFirst: boolean) {
    const tryAgain = (
      <button
        key="retry"
        type="button"
        className={editFirst ? "btn btn-secondary" : "btn btn-primary"}
        onClick={() => void generate(values)}
      >
        Try again
      </button>
    );
    const edit = (
      <button
        key="edit"
        type="button"
        className={editFirst ? "btn btn-primary" : "btn btn-secondary"}
        onClick={editGoal}
      >
        Edit the Goal
      </button>
    );
    return (
      <div className="flex flex-wrap items-center gap-3">
        {editFirst ? [edit, tryAgain] : [tryAgain, edit]}
        {STARTER_TREES_LINK}
      </div>
    );
  }

  if (screen.name === "refusal") {
    return (
      <Message
        tone="warning"
        live="alert"
        title="This Goal can't be made into an Adventure."
        action={<div className="mt-3">{nextSteps(true)}</div>}
      >
        {screen.message}
      </Message>
    );
  }

  if (screen.name === "failure") {
    return (
      <Message
        tone="error"
        live="alert"
        title="The Adventure could not be built."
        action={<div className="mt-3">{nextSteps(EDIT_FIRST_FAILURES.has(screen.failureType ?? ""))}</div>}
      >
        {screen.message}
      </Message>
    );
  }

  const errors = screen.errors ?? {};
  // A new Adventure named for the cancelled Goal: it was saved before the abort.
  const builtAnyway =
    cancelled &&
    adventures.find(
      (a) =>
        a.name === adventureNameForGoal(cancelled.goal) && !cancelled.knownIds.includes(a.id),
    );

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className={aiAvailable ? "flex flex-col gap-4" : "flex flex-col gap-3"}
    >
      {aiAvailable && (
        <p className="text-sm text-muted">
          AI writes the Skills, Lessons and Quests, and it can make factual mistakes.
        </p>
      )}
      {!aiAvailable && (
        <div role="note">
          <Message
            tone="warning"
            title={pausedMessage ? "AI is paused" : "AI is unavailable"}
            action={
              <a href="#starter-trees-heading" className="underline">
                Start from a Starter Tree
              </a>
            }
          >
            {pausedMessage ??
              "Building an Adventure from a Goal needs an AI provider, and none is set up."}
          </Message>
        </div>
      )}
      {/* Present from the moment of cancelling, so what appears in it is announced. */}
      {cancelled && (
        <div role="status" className={builtAnyway ? undefined : "sr-only"}>
          {builtAnyway && (
            <p className="break-words">
              It finished building before you cancelled.{" "}
              <Link href={`/adventures/${builtAnyway.id}`} className="font-semibold underline">
                Open {builtAnyway.name}
              </Link>
            </p>
          )}
        </div>
      )}
      {/* Each control is disabled itself: a disabled fieldset would also disable the
          explanation of Starting Difficulty. */}
      <fieldset
        data-disabled={aiAvailable ? undefined : true}
        // Without AI the fields can't be used, so they take less room: two columns.
        className={
          aiAvailable
            ? "goal-fields flex min-w-0 flex-col gap-4"
            : "goal-fields grid min-w-0 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
        }
      >
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Goal
            <input
              ref={goalField}
              name="goal"
              required
              disabled={!aiAvailable}
              maxLength={GOAL_MAX_LENGTH}
              className="field"
              placeholder="e.g. Bake sourdough bread at home"
              value={values.goal}
              onChange={(e) => change("goal", e.target.value)}
              {...invalidProps("goal-error", errors.goal, aiAvailable ? "goal-count" : undefined)}
            />
          </label>
          <FieldError id="goal-error" message={errors.goal} />
          {aiAvailable && (
            <CharacterCount id="goal-count" length={values.goal.length} max={GOAL_MAX_LENGTH} />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <label htmlFor="starting-difficulty">Starting Difficulty</label>
            <TermTip term="Starting Difficulty" />
          </div>
          <select
            id="starting-difficulty"
            ref={difficultyField}
            name="startingDifficulty"
            required
            disabled={!aiAvailable}
            className="field"
            value={values.startingDifficulty}
            onChange={(e) => change("startingDifficulty", e.target.value)}
            {...invalidProps("difficulty-error", errors.startingDifficulty)}
          >
            <option value="">Choose…</option>
            {STARTING_DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <FieldError id="difficulty-error" message={errors.startingDifficulty} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            Background (optional)
            <textarea
              name="background"
              disabled={!aiAvailable}
              maxLength={BACKGROUND_MAX_LENGTH}
              rows={aiAvailable ? 3 : 1}
              className="field"
              value={values.background}
              onChange={(e) => change("background", e.target.value)}
              aria-describedby={aiAvailable ? "background-hint background-count" : undefined}
            />
          </label>
          {/* Without AI the fields can't be used, so they carry no guidance. */}
          {aiAvailable && (
            <>
              <p id="background-hint" className="text-sm text-muted">
                What you already know, or what you want to focus on.
              </p>
              <CharacterCount
                id="background-count"
                length={values.background.length}
                max={BACKGROUND_MAX_LENGTH}
              />
            </>
          )}
        </div>
        <div className={aiAvailable ? undefined : "self-end"}>
          <button
            ref={submitButton}
            type="submit"
            disabled={!aiAvailable}
            className={secondarySubmit ? "btn btn-secondary" : "btn btn-primary"}
          >
            Build my Adventure
          </button>
        </div>
      </fieldset>
    </form>
  );
}
