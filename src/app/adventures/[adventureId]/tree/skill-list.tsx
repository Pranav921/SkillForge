"use client";

// The List: the Skill Tree as a path in Prerequisite order, grouped by Skill state. A row
// selects its Skill (the inspector opens); nothing here navigates.
import { BOSS_ID } from "@/domain/graph-layout";
import { groupSkills } from "@/domain/skill-path";
import { StateIcon } from "./state-icon";
import {
  BOSS_REWARD,
  bossStateLine,
  skillStateLine,
  type GraphBoss,
  type GraphSkill,
} from "./view-model";

function Row({
  id,
  title,
  stateLine,
  meta,
  state,
  boss,
  selected,
  onSelect,
  fresh = false,
  next = false,
}: {
  fresh?: boolean;
  /** The Recommended next row. */
  next?: boolean;
  id: string;
  title: string;
  stateLine: string;
  meta: string;
  state: "locked" | "available" | "completed" | "conquered";
  boss?: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`list-row list-row-${state}`}
        data-select-id={id}
        data-testid={boss ? "list-row-boss" : `list-row-${id}`}
        data-new={fresh ? true : undefined}
        data-next={next ? "true" : undefined}
        aria-pressed={selected}
        onClick={() => onSelect(id)}
      >
        <StateIcon state={state} boss={boss} size={20} />
        <span className="list-row-text">
          <span className="list-row-title">{title}</span>
          <span className="list-row-state" data-state={state}>
            {stateLine}
          </span>
        </span>
        <span className="list-row-meta">{meta}</span>
      </button>
    </li>
  );
}

export function SkillList({
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  selectedId,
  onSelect,
  freshIds,
}: {
  freshIds?: ReadonlySet<string>;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  hasNextStep: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const groups = groupSkills(skills, nextSkillId);
  const sections: [string, string, GraphSkill[]][] = [
    ["up-next", "Up next", groups.upNext],
    ["locked", "Locked", groups.locked],
    ["completed", "Completed", groups.completed],
  ];
  const bossRecommended = hasNextStep && nextSkillId === undefined;
  return (
    <>
      {boss.conquered && (
        <section aria-labelledby="group-conquered" data-testid="list-conquered">
          <h2 id="group-conquered" className="list-heading">
            Conquered
          </h2>
          <p className="list-conquered">
            All {skills.length} Skills are Completed and the Boss Quest is Conquered
            ({BOSS_REWARD}).
          </p>
        </section>
      )}
      {sections.map(([key, heading, group]) =>
        group.length === 0 ? null : (
          <section key={key} aria-labelledby={`group-${key}`}>
            <h2 id={`group-${key}`} className="list-heading">
              {heading}{" "}
              <span className="list-count">{group.length}</span>
            </h2>
            <ul className="skill-path">
              {group.map((s) => (
                <Row
                  key={s.id}
                  id={s.id}
                  title={s.name}
                  stateLine={skillStateLine(s, s.id === nextSkillId)}
                  meta={`T${s.tier} · ${s.xp} XP`}
                  state={s.state}
                  selected={selectedId === s.id}
                  onSelect={onSelect}
                  fresh={freshIds?.has(s.id)}
                  next={s.id === nextSkillId}
                />
              ))}
            </ul>
          </section>
        ),
      )}
      <section aria-labelledby="group-boss">
        <h2 id="group-boss" className="list-heading">
          Boss Quest
        </h2>
        <ul className="skill-path">
          <Row
            id={BOSS_ID}
            title={boss.name}
            stateLine={bossStateLine(boss, bossRecommended)}
            meta={BOSS_REWARD}
            state={boss.conquered ? "conquered" : boss.state}
            boss
            next={bossRecommended}
            selected={selectedId === BOSS_ID}
            onSelect={onSelect}
          />
        </ul>
      </section>
    </>
  );
}
