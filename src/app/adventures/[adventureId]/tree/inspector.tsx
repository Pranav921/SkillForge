"use client";

// The inspector: what a selected Skill (or the Boss Quest) is, its state, what it needs,
// what it unlocks and one action. Beside the canvas on wide screens, over its edge on
// compact ones, a bottom sheet on phones.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { BOSS_ID } from "@/domain/graph-layout";
import { directUnlocks } from "@/domain/skill-path";
import { CompletionKindLabel } from "../../../skill-state";
import { TermTip } from "../../../term-tip";
import { StateIcon } from "./state-icon";
import { useMedia, PHONE_QUERY, WIDE_QUERY } from "./use-media";
import {
  BOSS_REWARD,
  bossStateLine,
  skillActionLabel,
  skillStateLine,
  type GraphBoss,
  type GraphSkill,
} from "./view-model";

export interface InspectorProps {
  selectedId: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  hasNextStep: boolean;
  adventureId: string;
  /** The read-only example: every Skill opens under this path, with no write action. */
  readOnlyBase?: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** A static copy inside a page (the landing's "Reading a Skill"): no focus move, no close. */
  preview?: boolean;
}

function stateOf(skill: GraphSkill) {
  return skill.state;
}

/** A Boss Quest part's state word, as the Boss Quest page names it. */
function bossPartWord(boss: GraphBoss, done: boolean, doneWord: string) {
  if (boss.state === "locked") return "Locked";
  return done ? doneWord : "Available";
}

/** A selectable entry in Needs or Unlocks: state icon, name and state words. */
function Entry({
  id,
  name,
  state,
  words,
  boss,
  onSelect,
  plain,
}: {
  id: string;
  name: string;
  state: "locked" | "available" | "completed" | "conquered";
  words: string;
  boss?: boolean;
  onSelect: (id: string) => void;
  /** The page's still preview: a plain list item, not a button. */
  plain?: boolean;
}) {
  if (plain) {
    return (
      <li className="inspector-entry-plain">
        <StateIcon state={state} boss={boss} />
        <span className="inspector-entry-name">{name}</span>
        <span className="inspector-entry-state">{words}</span>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="inspector-entry" onClick={() => onSelect(id)}>
        <StateIcon state={state} boss={boss} />
        <span className="inspector-entry-name">{name}</span>
        <span className="inspector-entry-state">{words}</span>
      </button>
    </li>
  );
}

export function Inspector({
  selectedId,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  adventureId,
  readOnlyBase,
  onSelect,
  onClose,
  preview = false,
}: InspectorProps) {
  const phone = useMedia(PHONE_QUERY) && !preview;
  const wide = useMedia(WIDE_QUERY) || preview;
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Focus moves in when something is selected, and when another Skill is chosen inside.
  // Not again when a kept-alive page is shown again: the page's own heading has focus then.
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    if (preview || focusedFor.current === selectedId) return;
    focusedFor.current = selectedId;
    headingRef.current?.focus({ preventScroll: true });
  }, [selectedId, preview]);

  const isBoss = selectedId === BOSS_ID;
  const skill = isBoss ? undefined : skills.find((s) => s.id === selectedId);
  if (!isBoss && !skill) return null;

  const byId = new Map(skills.map((s) => [s.id, s]));
  const recommended = skill ? skill.id === nextSkillId : hasNextStep && nextSkillId === undefined;
  const title = isBoss ? `Boss Quest: ${boss.name}` : skill!.name;
  const state = isBoss ? (boss.conquered ? "conquered" : boss.state) : stateOf(skill!);
  // The Verified or Self-reported line below says how a Skill was Completed.
  const stateWords = isBoss
    ? bossStateLine(boss, recommended)
    : skillStateLine({ ...skill!, completionKind: null }, recommended);
  const meta = isBoss ? BOSS_REWARD : `T${skill!.tier} · ${skill!.xp} XP`;

  let action: { label: string; href: string; secondary?: boolean } | null = null;
  if (isBoss) {
    if (!readOnlyBase) {
      const href = `/adventures/${adventureId}/boss`;
      action =
        boss.state === "available"
          ? { label: boss.conquered ? "View the Boss Quest" : "Play the Boss Quest", href }
          : { label: "See what the Boss Quest needs", href, secondary: true };
    }
  } else {
    const label = skillActionLabel(skill!, !!readOnlyBase);
    if (label) {
      action = {
        label,
        href: readOnlyBase
          ? `${readOnlyBase}/${skill!.id}`
          : `/adventures/${adventureId}/skills/${skill!.id}`,
      };
    }
  }

  const needs = isBoss
    ? skills.filter((s) => s.state !== "completed")
    : skill!.prerequisites.flatMap((p) => byId.get(p) ?? []);
  const unlocks = isBoss ? [] : directUnlocks(skills, selectedId);
  const dialog = phone;
  // Inside a page section the preview's title sits one level below the section's heading.
  const Title = preview ? "h3" : "h2";
  const idp = preview ? "inspector-preview" : "inspector";

  return (
    <>
      {phone && (
        <div
          className="sheet-backdrop"
          data-testid="sheet-backdrop"
          aria-hidden="true"
          onClick={onClose}
        />
      )}
    <div
      className="inspector"
      data-testid={preview ? "inspector-preview" : "inspector"}
      data-variant={phone ? "sheet" : wide ? "side" : "overlay"}
      // Over the canvas (not beside it) it covers part of the map: the camera keeps clear.
      data-map-cover={wide ? undefined : ""}
      role={dialog ? "dialog" : "region"}
      aria-label={preview ? "Example Skill details" : "Skill details"}
    >
      {phone && <span className="sheet-handle" aria-hidden="true" />}
      {!preview && (
        <button type="button" className="inspector-close" aria-label="Close details" onClick={onClose}>
          <X aria-hidden="true" size={18} />
        </button>
      )}
      <Title ref={headingRef} tabIndex={-1} className="inspector-title">
        {title}
      </Title>
      <p className="inspector-state">
        <span className="inspector-state-words" data-state={state}>
          <StateIcon state={state} boss={isBoss} />
          {stateWords}
        </span>
        <span className="inspector-meta">
          {meta}
          {!isBoss && !preview && <TermTip term="Tier" />}
        </span>
      </p>
      <p className="inspector-description">{isBoss ? boss.description : skill!.description}</p>

      {action && (
        <Link
          href={action.href}
          className={`btn ${action.secondary ? "btn-secondary" : "btn-primary"} inspector-action`}
        >
          {action.label}
        </Link>
      )}

      {isBoss && (
        <section aria-labelledby={preview ? undefined : `${idp}-parts`}>
          <h3 id={`${idp}-parts`}>Parts</h3>
          <ul className="inspector-list">
            <li className="inspector-part">
              Knowledge part <span>{bossPartWord(boss, boss.knowledgeDone, "Passed")}</span>
            </li>
            <li className="inspector-part">
              Practical part <span>{bossPartWord(boss, boss.capstoneDone, "Reported")}</span>
            </li>
          </ul>
        </section>
      )}

      <section aria-labelledby={preview ? undefined : `${idp}-needs`}>
        <h3 id={`${idp}-needs`}>Needs</h3>
        {needs.length === 0 ? (
          <p className="inspector-none">
            {isBoss ? "Every Skill is Completed." : "Nothing: you can start right away."}
          </p>
        ) : (
          <ul className="inspector-list">
            {needs.map((p) => (
              <Entry
                key={p.id}
                id={p.id}
                name={p.name}
                state={p.state}
                words={skillStateLine(p, false)}
                plain={preview}
                onSelect={onSelect}
              />
            ))}
          </ul>
        )}
      </section>

      {!isBoss && (
        <section aria-labelledby={preview ? undefined : `${idp}-unlocks`}>
          <h3 id={`${idp}-unlocks`}>Unlocks</h3>
          <ul className="inspector-list">
            {unlocks.length === 0 ? (
              <Entry
                id={BOSS_ID}
                name={`Boss Quest: ${boss.name}`}
                state={boss.conquered ? "conquered" : boss.state}
                words={bossStateLine(boss, false)}
                boss
                plain={preview}
                onSelect={onSelect}
              />
            ) : (
              (unlocks as GraphSkill[]).map((u) => (
                <Entry
                  key={u.id}
                  id={u.id}
                  name={u.name}
                  state={u.state}
                  words={skillStateLine(u, false)}
                  plain={preview}
                  onSelect={onSelect}
                />
              ))
            )}
          </ul>
        </section>
      )}

      {skill?.state === "completed" && skill.completionKind && (
        <p className="inspector-kind">
          <CompletionKindLabel kind={skill.completionKind} />
          <TermTip term={skill.completionKind === "verified" ? "Verified" : "Self-reported"} />
        </p>
      )}
    </div>
    </>
  );
}
