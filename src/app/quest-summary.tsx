import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { nextStepAfterCompleting, type FinishingSkill } from "@/domain/next-step";
import { CompletionKindLabel } from "./skill-state";

/** Where the Continue action goes, and what it leads to (named for screen readers). */
export interface NextTarget {
  href: string;
  label: string;
}

/**
 * The next step after finishing a Skill, from the pure `nextStep` function. The
 * Skill being finished counts as Completed, so the answer is the same whether
 * the page was rendered just before or just after the Completion. Returns null
 * when there is no next step (nothing Available, or the Adventure is Conquered).
 */
export function nextTargetFor(input: {
  adventureId: string;
  skills: (FinishingSkill & { name: string })[];
  conquered: boolean;
  completingSkillId?: string;
}): NextTarget | null {
  const step = nextStepAfterCompleting({
    skills: input.skills,
    completingSkillId: input.completingSkillId,
    conquered: input.conquered,
  });
  if (step.kind === "skill") {
    const skill = input.skills.find((s) => s.id === step.skillId);
    return skill
      ? { href: `/adventures/${input.adventureId}/skills/${skill.id}`, label: skill.name }
      : null;
  }
  if (step.kind === "boss") {
    return { href: `/adventures/${input.adventureId}/boss`, label: "the Boss Quest" };
  }
  return null;
}

/**
 * The primary Continue action, plus a link back to the Skill Tree. With no next
 * step, Continue itself returns to the Skill Tree.
 */
export function SummaryActions({
  adventureId,
  next,
  describedBy,
  newlyAvailable = [],
}: {
  adventureId: string;
  next: NextTarget | null;
  describedBy: string;
  /** The Skills this result unlocked, listed above these actions. */
  newlyAvailable?: { id: string }[];
}) {
  const treeHref = `/adventures/${adventureId}`;
  // Skills were unlocked, yet another one is recommended: say why.
  const explainNext =
    next !== null &&
    newlyAvailable.length > 0 &&
    !newlyAvailable.some((s) => next.href === `${treeHref}/skills/${s.id}`);
  return (
    <div className="summary-actions">
      <Link href={next?.href ?? treeHref} className="btn btn-primary" aria-describedby={describedBy}>
        Continue
        <ArrowRight aria-hidden="true" size={16} />
      </Link>
      {next && (
        <Link href={treeHref} className="btn btn-secondary">
          View Skill Tree
        </Link>
      )}
      <p id={describedBy} className="summary-next">
        {next ? `Recommended next: ${next.label}` : "Back to the Skill Tree"}
      </p>
      {explainNext && (
        <p className="summary-why">
          SkillForge recommends the earliest Available Skill in the tree, so foundations come
          first. You can also open the newly unlocked Skills from their links above.
        </p>
      )}
    </div>
  );
}

/** The heading every result shares: the same icon and shape for each outcome. */
export function ResultHeading({
  id,
  failed = false,
  children,
}: {
  id?: string;
  failed?: boolean;
  children: ReactNode;
}) {
  const Icon = failed ? CircleX : CircleCheck;
  return (
    <h3 id={id} tabIndex={id ? -1 : undefined} className="result-heading">
      <Icon aria-hidden="true" size={28} />
      {children}
    </h3>
  );
}

/**
 * Said in place of an XP line when one Boss Quest part is done: the bonus needs
 * both parts.
 */
export function BossPartRemaining({
  done,
  bonusXp,
}: {
  done: "knowledge" | "capstone";
  bonusXp: number;
}) {
  const remaining = done === "knowledge" ? "capstone" : "knowledge";
  return (
    <p>
      The {done} part is done. The {remaining} part remains: finish it to conquer the
      Adventure and earn the {bonusXp} bonus XP.
    </p>
  );
}

/**
 * Shown on a Completed Skill's page, and on each done Boss Quest part: the
 * Completion, the XP awarded, the reflection if any and the Continue action.
 */
export function CompletionSummary({
  adventureId,
  kind,
  reflection,
  xp,
  next,
  testId,
  actions = true,
  note,
  heading = "Quest completed",
  headingId,
}: {
  /** Makes the heading focusable. */
  headingId?: string;
  adventureId: string;
  kind: "verified" | "self_reported";
  reflection?: string | null;
  xp: number | undefined;
  next: NextTarget | null;
  testId: string;
  /** Off where another summary on the page already offers the next step. */
  actions?: boolean;
  /** Takes the XP line's place where this result earns no XP by itself. */
  note?: ReactNode;
  /** Says what was completed, where it is less than a whole Quest. */
  heading?: string;
}) {
  return (
    <div data-testid={testId} className="card result result-passed summary">
      <ResultHeading id={headingId}>{heading}</ResultHeading>
      <p className="summary-kind">
        <CompletionKindLabel kind={kind} />
      </p>
      {xp !== undefined && <p className="xp-reward">XP earned: {xp}</p>}
      {note}
      {reflection && (
        <>
          <h4 className="font-semibold">Your reflection</h4>
          <p className="whitespace-pre-wrap">{reflection}</p>
        </>
      )}
      {actions && (
        <SummaryActions adventureId={adventureId} next={next} describedBy={`${testId}-next`} />
      )}
    </div>
  );
}
