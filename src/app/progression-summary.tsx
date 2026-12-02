"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { levelProgress } from "@/domain/level-progress";
import type { Progression } from "@/server/use-cases/knowledge-quest";
import { SkillStateLabel } from "./skill-state";

// What a fresh Completion earned: one presentation for a passed Knowledge Quest
// and a completed Practical Quest.

/** XP gained, Level progress, the level-up moment and the newly Available Skills. */
export function ProgressionDetails({
  adventureId,
  progression,
}: {
  adventureId: string;
  progression: Progression;
}) {
  return (
    <>
      <p className="xp-reward">
        XP gained: <span className="xp-gain">{progression.xpGained}</span>
      </p>
      <LevelBar totalXp={progression.totalXp} />
      {progression.leveledUp && (
        <>
          <p>Level up! You are Level {progression.level}.</p>
          <LevelUpDialog level={progression.level} />
        </>
      )}
      {progression.newlyAvailableSkills.length > 0 && (
        <div className="flex flex-col gap-2">
          <p>Newly Available Skills:</p>
          <ul className="flex flex-col gap-2">
            {progression.newlyAvailableSkills.map((s) => (
              <li key={s.id} data-testid="newly-available" className="newly-available">
                <SkillStateLabel state="available" />{" "}
                <Link
                  href={`/adventures/${adventureId}/skills/${s.id}`}
                  className="font-semibold underline"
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
function LevelUpDialog({ level }: { level: number }) {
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
  return (
    <dialog ref={ref} className="level-up" aria-labelledby="level-up-heading">
      <h2 id="level-up-heading" className="text-2xl font-semibold">
        Level {level} reached
      </h2>
      <p className="my-3">Levels show your total progress across every Adventure.</p>
      <button type="button" className="btn btn-primary" onClick={() => ref.current?.close()}>
        Close
      </button>
    </dialog>
  );
}

/** The Learner's Level and how far through it their XP is (the bar grows once). */
function LevelBar({ totalXp }: { totalXp: number }) {
  const { level, xpIntoLevel, xpForLevel } = levelProgress(totalXp);
  return (
    <div className="flex flex-col gap-1">
      <p>
        Level {level} · {xpIntoLevel} of {xpForLevel} XP to Level {level + 1}
      </p>
      <progress
        className="meter level-bar"
        aria-label="Level progress"
        value={xpIntoLevel}
        max={xpForLevel}
      />
    </div>
  );
}
