"use client";

import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * The Conquered Adventure's one victory summary. Its figures come from the
 * server on every render, so they match the header. Keep it mounted while the
 * Boss Quest is not yet Conquered: seeing that change is how it knows the bonus
 * was earned on this visit, and only then is there a level-up moment: this
 * summary says so itself, with no level-up dialog over it.
 */
export function BossVictory({
  conquered,
  bonusXp,
  level,
  bonusReachedLevel,
}: {
  conquered: boolean;
  bonusXp: number;
  /** The Learner's Level now, bonus included. */
  level: number;
  /** Whether the bonus is what took the Learner to this Level. */
  bonusReachedLevel: boolean;
}) {
  const [conqueredOnArrival] = useState(conquered);
  const justConquered = conquered && !conqueredOnArrival;
  // The level-up moment is decided once, when the victory is first seen. Later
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

  if (!conquered) return null;
  const reachedLevel = moment?.level ?? null;
  return (
    <section
      ref={section}
      aria-labelledby="celebration-heading"
      data-testid="celebration"
      className="celebration summary"
    >
      <h2
        ref={heading}
        id="celebration-heading"
        tabIndex={-1}
        className="inline-flex items-center gap-2 text-2xl font-semibold"
      >
        <Trophy aria-hidden="true" size={24} />
        Adventure Conquered!
      </h2>
      <p>You finished both parts of the Boss Quest.</p>
      <p className="xp-reward">Bonus XP gained: {bonusXp}</p>
      <p>
        {reachedLevel !== null && "Level up! "}You are Level {level}.
      </p>
      <div>
        <Link href="/" className="btn btn-primary">
          Back to your Adventures
          <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </div>
    </section>
  );
}
