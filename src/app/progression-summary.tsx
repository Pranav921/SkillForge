"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { levelProgress } from "@/domain/level-progress";
import type { Progression } from "@/server/use-cases/knowledge-quest";
import { LevelRing } from "./brand";
import { SkillStateLabel } from "./skill-state";
import { CountUp } from "./xp-counter";

// What a fresh Completion earned: one presentation for a passed Knowledge Quest
// and a completed Practical Quest.

/** The sessionStorage key (plus `:adventureId`) the newly Available Skill ids are left under. */
export const NEW_AVAILABLE_KEY = "skillforge-new-available";

/** The Adventure's done/total Skills once this Completion counts. */
export interface AdventureProgress {
  done: number;
  total: number;
}

/**
 * XP gained (counting up once), the Adventure's new progress, Level progress, the
 * Level-up moment and the Skills that just became Available (links that select them
 * on the map).
 */
export function ProgressionDetails({
  adventureId,
  progression,
  adventureProgress,
  next,
}: {
  adventureId: string;
  progression: Progression;
  adventureProgress?: AdventureProgress;
  /** Where Continue goes: its Skill leads the Newly available list. */
  next?: { href: string } | null;
}) {
  // The map emphasises these Skills once, when the Learner returns to it.
  const unlockedIds = progression.newlyAvailableSkills.map((s) => s.id).join(",");
  useEffect(() => {
    if (!unlockedIds) return;
    try {
      window.sessionStorage.setItem(
        `${NEW_AVAILABLE_KEY}:${adventureId}`,
        JSON.stringify(unlockedIds.split(",")),
      );
    } catch {
      // No storage: no emphasis.
    }
  }, [adventureId, unlockedIds]);
  const { level, xpIntoLevel, xpForLevel } = levelProgress(progression.totalXp);
  // The Recommended next Skill leads the list when it is one of the new ones.
  const nextHref = next?.href;
  const newly = [...progression.newlyAvailableSkills].sort(
    (a, b) =>
      Number(nextHref === `/adventures/${adventureId}/skills/${b.id}`) -
      Number(nextHref === `/adventures/${adventureId}/skills/${a.id}`),
  );
  return (
    <>
      <p className="xp-reward" data-testid="result-facts">
        <span className="facts-num">
          +<CountUp value={progression.xpGained} className="xp-count" />
        </span>
        {"\u00a0"}XP
        {adventureProgress && (
          <>
            {" · "}
            <span data-testid="adventure-progress">
              <span className="facts-num">{adventureProgress.done}</span> of{" "}
              <span className="facts-num">{adventureProgress.total}</span> Skills
            </span>
          </>
        )}
        {" · "}
        {progression.leveledUp ? (
          <>
            <span>
              Level up! You are Level <span className="facts-num">{level}</span>
            </span>
            ,{" "}
          </>
        ) : (
          <>
            Level <span className="facts-num">{level}</span>,{" "}
          </>
        )}
        <span className="facts-num facts-after-comma">
          {xpIntoLevel} / {xpForLevel}
        </span>
        {"\u00a0"}XP
      </p>
      {progression.leveledUp && (
        <LevelUpDialog
          level={progression.level}
          totalXp={progression.totalXp}
          xpGained={progression.xpGained}
        />
      )}
      {newly.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="font-semibold">Newly available</h4>
          <ul className="newly-available-list">
            {newly.map((s) => (
              <li key={s.id} data-testid="newly-available" className="newly-available">
                <SkillStateLabel state="available" />
                <Link
                  href={`/adventures/${adventureId}?skill=${encodeURIComponent(s.id)}`}
                  className="newly-available-link"
                >
                  {s.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/**
 * A native modal dialog, opened when a Skill Completion reaches a new Level.
 * showModal() moves focus into it. On close, focus goes back to the element that
 * had it; if that was replaced by the result, to the result's heading. Once
 * closed it is gone: a preserved page runs its effects again when it is shown
 * again, and must not reopen it.
 */
function LevelUpDialog({
  level,
  totalXp,
  xpGained,
}: {
  level: number;
  totalXp: number;
  xpGained: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const onClose = () => {
      // The event is queued: one from an effect cleanup can arrive after a reopen.
      if (dialog.open) return;
      if (previous?.isConnected && previous !== document.body) previous.focus();
      // This result's heading: a preserved hidden page can hold one with the same id.
      else dialog.closest("section")?.querySelector<HTMLElement>("#feedback-heading")?.focus();
      setClosed(true);
    };
    dialog.addEventListener("close", onClose);
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.removeEventListener("close", onClose);
      if (dialog.open) dialog.close();
    };
  }, []);
  if (closed) return null;
  // The ring fills once, from where the Learner's XP stood in the Level just finished
  // to full: that is reaching the new Level.
  const before = levelProgress(totalXp - xpGained);
  return (
    <dialog ref={ref} className="level-up" aria-labelledby="level-up-heading">
      <div className="level-up-body">
        <LevelRing
          level={level}
          fraction={1}
          fillFrom={before.xpIntoLevel / before.xpForLevel}
          size={104}
        />
        <h2 id="level-up-heading" className="moment-headline">
          Level {level}!
        </h2>
        <p className="level-up-gained" data-testid="level-up-gained">
          +{xpGained} XP
        </p>
        <p className="mono-meta" data-testid="level-up-xp">
          {totalXp} XP in total
        </p>
        <p className="level-up-note">Levels show your total progress across every Adventure.</p>
        <button type="button" className="btn btn-primary" onClick={() => ref.current?.close()}>
          Continue
        </button>
      </div>
    </dialog>
  );
}
