import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import type { SkillState } from "@/domain/progression";
import { SkillStateIcon, SkillStateLine } from "./skill-state";

/** The link back up a level, near the top of a screen: by default to the Skill Tree. */
export function BackLink({
  href,
  label = "Back to Skill Tree",
}: {
  href: string;
  label?: string;
}) {
  return (
    <Link href={href} className="back-link">
      <ArrowLeft aria-hidden="true" size={18} />
      {label}
    </Link>
  );
}

/**
 * A Skill page's 52 px top bar: the way back to the Skill Tree (which reopens with
 * this Skill selected), the Adventure and Skill names as a breadcrumb, and the
 * state line with `T{n} · {xp} XP` in mono. The Adventure name truncates first.
 */
export function SkillTopBar({
  backHref,
  adventureName,
  skillName,
  state,
  tier,
  xp,
  stateLabel,
  meta,
}: {
  backHref: string;
  adventureName: string;
  skillName: string;
  state: SkillState;
  tier?: number;
  xp?: number;
  /** Other words for the state (the Boss Quest says "Conquered"). */
  stateLabel?: string;
  /** The mono line when there is no Tier · XP (the Boss Quest's reward). */
  meta?: string;
}) {
  return (
    <div className="skill-bar" data-testid="skill-bar">
      <Link href={backHref} className="skill-bar-back">
        <ArrowLeft aria-hidden="true" size={18} />
        <span className="sr-only">Back to </span>
        <span>Skill Tree</span>
      </Link>
      <nav aria-label="Breadcrumb" className="skill-bar-crumbs">
        <ol>
          <li className="skill-bar-adventure" title={adventureName}>
            {adventureName}
          </li>
          <li className="skill-bar-skill" aria-current="page" title={skillName}>
            {skillName}
          </li>
        </ol>
      </nav>
      <div className="skill-bar-meta">
        <SkillStateLine state={state} label={stateLabel} />
        {tier !== undefined && xp !== undefined && (
          <span className="mono-meta">{`T${tier} · ${xp} XP`}</span>
        )}
        {meta && <span className="mono-meta">{meta}</span>}
      </div>
    </div>
  );
}

/** The title block under the bar: name, description, an action, and a line of facts. */
export function SkillTitle({
  title,
  description,
  action,
  facts,
  jump,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  facts?: ReactNode;
  /** The "Go to the Quest" link: it shares a row with the action, under the facts. */
  jump?: ReactNode;
}) {
  return (
    <div className="skill-title">
      <h1>{title}</h1>
      {description && <p data-testid="skill-description">{description}</p>}
      {facts && <p className="skill-facts">{facts}</p>}
      {(jump || action) && (
        <div className="skill-actions">
          {jump}
          {action}
        </div>
      )}
    </div>
  );
}

/**
 * Prerequisites as one short line of links, each with its state icon: not a card.
 * `showState` adds the state in words for screen readers.
 */
export function PrerequisiteLine({
  items,
  showState = true,
}: {
  items: { id: string; name: string; href: string; state: SkillState }[];
  showState?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="prerequisites-heading" className="prereq-line">
      <h2 id="prerequisites-heading">Prerequisites</h2>
      <ul>
        {items.map((p) => (
          <li key={p.id}>
            <Link href={p.href}>
              <SkillStateIcon state={p.state} />
              {p.name}
              {showState && <span className="sr-only">{` (${p.state})`}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The header card shared by the Skill page, the Boss Quest page and their Locked
 * and not-generated states: title, description, a state badge, a few facts (Tier,
 * XP reward) and an optional small secondary action such as Edit Skill.
 * (A div, not a <header>, so the page keeps a single banner.)
 */
export function QuestHeader({
  title,
  description,
  descriptionTestId,
  badge,
  facts,
  action,
}: {
  title: ReactNode;
  description?: string;
  descriptionTestId?: string;
  badge?: ReactNode;
  facts?: ReactNode[];
  action?: ReactNode;
}) {
  return (
    <div className="card quest-header">
      <div className="quest-header-top">
        <div className="quest-header-title">
          <h1>{title}</h1>
          {description && <p data-testid={descriptionTestId}>{description}</p>}
        </div>
        {action}
      </div>
      {(badge || (facts && facts.length > 0)) && (
        <div className="quest-facts">
          {badge}
          {facts?.map((fact, i) => (
            <span key={i} className="quest-fact">
              {fact}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
