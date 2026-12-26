import { CircleCheck, CirclePlay, Lock, PenLine, ShieldCheck, Trophy } from "lucide-react";
import type { SkillState } from "@/domain/progression";

/**
 * Locked: lock icon, muted dashed badge. Available: "ready to start" icon (never
 * a lock), accent label. Completed: check icon, green label.
 */
const STATES = {
  locked: { label: "Locked", Icon: Lock, icon: "lock", className: "badge-locked" },
  available: {
    label: "Available",
    Icon: CirclePlay,
    icon: "circle-play",
    className: "badge-available",
  },
  completed: {
    label: "Completed",
    Icon: CircleCheck,
    icon: "circle-check",
    className: "badge-completed",
  },
} as const;

/** Verified and Self-reported Completions differ by icon and by text. */
export function CompletionKindLabel({ kind }: { kind: "verified" | "self_reported" }) {
  const Icon = kind === "verified" ? ShieldCheck : PenLine;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden="true" size={16} />
      {kind === "verified" ? "Verified" : "Self-reported"}
    </span>
  );
}

/** The Boss Quest of a Conquered Adventure. */
export function ConqueredLabel() {
  return (
    <span className="badge badge-completed inline-flex items-center gap-1" data-state="conquered">
      <Trophy aria-hidden="true" size={16} />
      Conquered
    </span>
  );
}

/** Just the state's icon, for a link that names the Skill. */
export function SkillStateIcon({ state }: { state: SkillState }) {
  const { Icon, icon } = STATES[state];
  return <Icon aria-hidden="true" size={14} data-icon={icon} className={`state-icon-${state}`} />;
}

/** Forge's state line: icon and words, with no pill around them. */
export function SkillStateLine({
  state,
  className,
  label: words,
}: {
  state: SkillState;
  className?: string;
  /** Other words for the same state: "Passed", "Reported", "Conquered". */
  label?: string;
}) {
  const { label, Icon, icon } = STATES[state];
  return (
    <span className={`state-line state-line-${state} ${className ?? ""}`} data-state={state}>
      <Icon aria-hidden="true" size={16} data-icon={icon} />
      <span className="state-line-words">{words ?? label}</span>
    </span>
  );
}

/** A state shown as an icon and as text, so colour is never the only cue. */
export function SkillStateLabel({ state }: { state: SkillState }) {
  const { label, Icon, icon, className } = STATES[state];
  return (
    <span className={`badge inline-flex items-center gap-1 ${className}`} data-state={state}>
      <Icon aria-hidden="true" size={16} data-icon={icon} />
      {label}
    </span>
  );
}
