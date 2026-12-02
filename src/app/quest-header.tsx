import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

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
