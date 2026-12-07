"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import type { BossQuestState, SkillState } from "@/domain/progression";
import { TermTip } from "../../term-tip";

export interface GraphSkill {
  id: string;
  name: string;
  state: SkillState;
  tier: number;
  xp: number;
  prerequisites: string[];
  completionKind: "verified" | "self_reported" | null;
}

export interface GraphBoss {
  name: string;
  state: BossQuestState;
  conquered: boolean;
  /** Set once the Boss Quest is not Locked. */
  href?: string;
}

// The graph library is only downloaded when the Graph view is first shown.
export const SkillGraph = dynamic(() => import("./skill-graph"), {
  ssr: false,
  loading: () => <p role="status">Loading the graph…</p>,
});

/** The graph / List view toggle. The List view is server-rendered and passed in. */
export function SkillTreeViews({
  adventureId,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  listView,
  adventureName,
  progress,
  readOnlyBase,
}: {
  adventureId: string;
  /** The read-only example: every Skill, Locked too, opens under this path. */
  readOnlyBase?: string;
  adventureName: string;
  /** The Adventure's progress text, as the header words it. */
  progress: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  /** The first Available Skill in Prerequisite order, if any. */
  nextSkillId: string | undefined;
  /** False when nothing is left to do: the Adventure is conquered. */
  hasNextStep: boolean;
  listView: ReactNode;
}) {
  const [view, setView] = useState<"list" | "graph">("list");
  const [legendSlot, setLegendSlot] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div className="view-row">
        <div role="group" aria-label="Skill Tree view" className="view-toggle">
          <button
            type="button"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            className="btn"
          >
            List view
          </button>
          <button
            type="button"
            aria-pressed={view === "graph"}
            onClick={() => setView("graph")}
            className="btn"
          >
            Graph view
          </button>
        </div>
        {view === "graph" ? (
          <div ref={setLegendSlot} />
        ) : (
          // The Graph view's legend explains these words; the List view does it here.
          <ul className="term-list" aria-label="Explanations">
            {(["Tier", "Verified", "Self-reported"] as const).map((term) => (
              <li key={term}>
                <TermTip term={term} className="term-chip">
                  {term}
                </TermTip>
              </li>
            ))}
          </ul>
        )}
      </div>
      {view === "list" ? (
        listView
      ) : (
        <SkillGraph
          adventureId={adventureId}
          readOnlyBase={readOnlyBase}
          adventureName={adventureName}
          progress={progress}
          skills={skills}
          boss={boss}
          nextSkillId={nextSkillId}
          hasNextStep={hasNextStep}
          legendSlot={legendSlot}
        />
      )}
    </>
  );
}
