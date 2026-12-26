"use client";

import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TreeMiniature } from "./tree-miniature";
import { CountUp } from "./xp-counter";

/**
 * The Conquered Adventure's one victory moment. Its figures come from the server on
 * every render, so they match the header. Keep it mounted while the Boss Quest is not
 * yet Conquered: seeing that change is how it knows the bonus was earned on this
 * visit. Only then does it animate (the miniature's lines fill once) and announce
 * itself in its live region, and only then is there a level-up: this moment says so
 * itself, with no level-up dialog over it.
 */
export function BossVictory({
  conquered,
  bonusXp,
  level,
  totalXp,
  bonusReachedLevel,
  adventureId,
  adventureName,
  skills,
}: {
  conquered: boolean;
  bonusXp: number;
  /** The Learner's Level now, bonus included. */
  level: number;
  /** The Learner's total XP now, bonus included. */
  totalXp: number;
  /** Whether the bonus is what took the Learner to this Level. */
  bonusReachedLevel: boolean;
  adventureId: string;
  adventureName: string;
  /** The real tree, for the miniature. */
  skills: { id: string; prerequisites: string[] }[];
}) {
  const [conqueredOnArrival] = useState(conquered);
  const justConquered = conquered && !conqueredOnArrival;
  // The level-up note is decided once, when the victory is first seen. Later
  // figures (on a return to this preserved page) can't start or restart it.
  const [moment, setMoment] = useState<{ level: number | null } | null>(null);
  if (justConquered && !moment) setMoment({ level: bonusReachedLevel ? level : null });
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The part that conquered the Adventure is further down the page.
  useEffect(() => {
    if (!justConquered) return;
    // "end" scrolls no further than needed, so the header stays in view if it fits.
    section.current?.scrollIntoView({ block: "end" });
    heading.current?.focus({ preventScroll: true });
  }, [justConquered]);

  const reachedLevel = moment?.level ?? null;
  return (
    <>
      {/* Present before the moment, so its text is announced when it arrives. */}
      <p role="status" className="sr-only" data-testid="celebration-status">
        {justConquered
          ? `Conquered! ${adventureName}. ${bonusXp} XP earned. ${totalXp} XP in total, Level ${level}.`
          : ""}
      </p>
      {conquered && (
        <section
          ref={section}
          aria-labelledby="celebration-heading"
          data-testid="celebration"
          className="celebration summary"
        >
          <div className="celebration-head">
            <Trophy aria-hidden="true" size={32} className="celebration-icon" />
            <h2 ref={heading} id="celebration-heading" tabIndex={-1} className="moment-headline">
              Conquered!
            </h2>
          </div>
          <p className="celebration-name">{adventureName}</p>
          <p className="xp-reward" data-testid="celebration-xp">
            +{justConquered ? <CountUp value={bonusXp} className="xp-count" /> : bonusXp} XP
          </p>
          <p data-testid="celebration-level">
            <span className="mono-meta">{totalXp} XP</span> in total ·{" "}
            {reachedLevel !== null && "Level up! "}You are Level {level}.
          </p>
          <TreeMiniature skills={skills} animate={justConquered} />
          <div className="summary-actions">
            <Link href="/" className="btn btn-primary">
              Home
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <Link href={`/adventures/${adventureId}`} className="btn btn-secondary">
              View Skill Tree
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
