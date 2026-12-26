"use client";

import Link from "next/link";
import { useSkillSelected } from "../adventures/[adventureId]/tree/selection-context";

/**
 * One quiet line on every page of the example Adventure: what it is, and how to play. While
 * a Skill is selected the inspector's action is the primary one, so this link is secondary.
 */
export function ReadOnlyNotice() {
  const selected = useSkillSelected();
  return (
    <aside aria-label="About this example" className="demo-notice">
      <p>Example Skill Tree, read-only. Sign in to build your own.</p>
      <Link href="/sign-in" className={`btn ${selected ? "btn-secondary" : "btn-primary"}`}>
        Sign in to play
      </Link>
    </aside>
  );
}
