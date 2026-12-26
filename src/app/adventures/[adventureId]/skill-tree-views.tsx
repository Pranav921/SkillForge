"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { BOSS_ID } from "@/domain/graph-layout";
import { NEW_AVAILABLE_KEY } from "../../progression-summary";
import { Inspector } from "./tree/inspector";
import { SkillList } from "./tree/skill-list";
import { SkillSelectedProvider } from "./tree/selection-context";
import { useInspectorClose } from "./tree/use-inspector-close";
import { PHONE_QUERY } from "./tree/use-media";
import type { GraphBoss, GraphSkill } from "./tree/view-model";

export type { GraphBoss, GraphSkill } from "./tree/view-model";

// The graph library is only downloaded when the Map is first shown.
export const SkillGraph = dynamic(() => import("./tree/map-canvas"), {
  ssr: false,
  loading: () => <p role="status">Loading the map…</p>,
});

function bossText(boss: GraphBoss) {
  if (boss.conquered) return "Conquered";
  return boss.state === "locked" ? "Locked" : "Available";
}

type View = "map" | "list";

const NO_IDS: ReadonlySet<string> = new Set();

/** Writes one query parameter into the address with no navigation and no request. */
function writeParam(name: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(null, "", url);
}

/**
 * The Skill Tree workspace: a top bar with the Adventure's name, progress and the Map /
 * List switch, below it the map or the List, and the inspector of the selected Skill. The
 * selection lives in `?skill=` and the List in `?view=list`.
 */
export function SkillTreeViews({
  adventureId,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  listHeader,
  startingDifficulty,
  adventureName,
  readOnlyBase,
  notice,
  continueHref,
}: {
  /** Where the Continue link goes (the next step), when there is one. */
  continueHref?: string;
  adventureId: string;
  /** The read-only example: every Skill, Locked too, opens under this path. */
  readOnlyBase?: string;
  adventureName: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  /** The Recommended next Skill, if the next step is a Skill. */
  nextSkillId: string | undefined;
  /** False when nothing is left to do: the Adventure is conquered. */
  hasNextStep: boolean;
  /** The back link and summary above the List's groups. */
  listHeader: ReactNode;
  /** Said once in the List's intro line. */
  startingDifficulty?: string;
  /** Shown under the top bar in both views. */
  notice?: ReactNode;
}) {
  // Both are read from the address after hydration: the server cannot know a phone.
  const [view, setView] = useState<View | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const workspace = useRef<HTMLDivElement>(null);

  // Skills a Completion just unlocked (left by its result): emphasised once, for a moment.
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(NO_IDS);
  useEffect(() => {
    const key = `${NEW_AVAILABLE_KEY}:${adventureId}`;
    let ids: string[] = [];
    try {
      ids = JSON.parse(window.sessionStorage.getItem(key) ?? "[]") as string[];
      window.sessionStorage.removeItem(key);
    } catch {
      ids = [];
    }
    if (ids.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the Completion's note once
    setFreshIds(new Set(ids));
    // Gone once the emphasis has played (or, with no motion, after a while), so showing a
    // kept page again does not play it again.
    const timer = window.setTimeout(() => setFreshIds(NO_IDS), 10_000);
    return () => window.clearTimeout(timer);
  }, [adventureId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const asked = params.get("view");
    const skill = params.get("skill");
    // A kept-alive page that is shown again keeps what it had.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address once, after hydration
    setView(
      (kept) =>
        kept ??
        (asked === "map" || asked === "list"
          ? asked
          : window.matchMedia(PHONE_QUERY).matches
            ? "list"
            : "map"),
    );
    // The address is the one source: a kept-alive page shown again by a link follows it.
    setSelectedId(skill && (skill === BOSS_ID || skills.some((s) => s.id === skill)) ? skill : null);
    // Only the first load reads the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    writeParam("skill", id);
  }, []);

  const clear = useCallback(() => {
    setSelectedId(null);
    writeParam("skill", null);
  }, []);
  const close = useInspectorClose(workspace, selectedId, clear);

  const onSelect = useCallback(
    (id: string | null) => (id === null ? close() : select(id)),
    [close, select],
  );

  const switchView = (next: View) => {
    setView(next);
    writeParam("view", next);
  };

  const done = skills.filter((s) => s.state === "completed").length;
  return (
    <div
      className="tree-workspace"
      ref={workspace}
      onAnimationEnd={(event) => {
        if (event.animationName === "new-border") setFreshIds(NO_IDS);
      }}
    >
      <div className="tree-bar">
        <h1 className="tree-bar-name" title={adventureName}>
          {adventureName}
        </h1>
        <div className="tree-bar-progress">
          <span className="tree-bar-count">
            {done}/{skills.length} Skills
          </span>
          <progress
            className="meter"
            aria-label="Adventure progress"
            value={done}
            max={Math.max(skills.length, 1)}
          />
        </div>
        <span className="tree-bar-boss" title={`Boss Quest: ${bossText(boss)}`}>
          <Trophy aria-hidden="true" size={16} />
          <span className="tree-bar-boss-label">Boss Quest: </span>
          <span className="tree-bar-boss-state">{bossText(boss)}</span>
        </span>
        {continueHref && (
          <Link
            href={continueHref}
            className={`btn ${selectedId ? "btn-secondary" : "btn-primary"} tree-bar-continue`}
          >
            Continue
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
        )}
        <div role="group" aria-label="Skill Tree view" className="view-toggle">
          <button
            type="button"
            aria-pressed={view === "map"}
            onClick={() => switchView("map")}
            className="btn"
          >
            Map
          </button>
          <button
            type="button"
            aria-pressed={view === "list"}
            onClick={() => switchView("list")}
            className="btn"
          >
            List
          </button>
        </div>
      </div>
      <SkillSelectedProvider value={selectedId !== null}>{notice}</SkillSelectedProvider>
      <div className="tree-body" data-inspector={selectedId ? "open" : undefined}>
        {view === "list" ? (
          <div className="tree-list">
            {startingDifficulty && (
              <p className="list-intro">Starting Difficulty: {startingDifficulty}</p>
            )}
            <SkillList
              skills={skills}
              boss={boss}
              nextSkillId={nextSkillId}
              hasNextStep={hasNextStep}
              selectedId={selectedId}
              onSelect={select}
              freshIds={freshIds}
            />
            {listHeader}
          </div>
        ) : view === "map" ? (
          <div className="tree-map">
            <SkillGraph
              adventureId={adventureId}
              readOnlyBase={readOnlyBase}
              skills={skills}
              boss={boss}
              nextSkillId={nextSkillId}
              hasNextStep={hasNextStep}
              selectedId={selectedId}
              onSelect={onSelect}
              freshIds={freshIds}
            />
          </div>
        ) : (
          <div className="tree-map" />
        )}
        {selectedId && (
          <Inspector
            selectedId={selectedId}
            skills={skills}
            boss={boss}
            nextSkillId={nextSkillId}
            hasNextStep={hasNextStep}
            adventureId={adventureId}
            readOnlyBase={readOnlyBase}
            onSelect={select}
            onClose={close}
          />
        )}
      </div>
    </div>
  );
}
