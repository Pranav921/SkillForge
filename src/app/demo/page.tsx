import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { prerequisiteOrder } from "@/domain/graph-layout";
import type { SkillState } from "@/domain/progression";
import { pageTitle } from "@/lib/app-info";
import { SkillTreeViews } from "../adventures/[adventureId]/skill-tree-views";
import { BackLink } from "../quest-header";
import { SkillStateLabel } from "../skill-state";
import { DEMO_SKILL_BASE, exampleAdventure } from "./example";
import { ReadOnlyNotice } from "./read-only-notice";

export const metadata: Metadata = { title: pageTitle("Example Adventure") };

const GROUP_ORDER: SkillState[] = ["available", "locked"];

export default function DemoPage() {
  const { name, startingDifficulty, skills, boss, progress, nextSkill } = exampleAdventure();
  const ordered = prerequisiteOrder(skills);
  const nameById = new Map(skills.map((s) => [s.id, s.name]));

  const listView = (
    <>
      {GROUP_ORDER.map((state) => {
        const group = ordered.filter((s) => s.state === state);
        if (group.length === 0) return null;
        return (
          <section key={state} aria-labelledby={`group-${state}`}>
            <h2 id={`group-${state}`} className="mb-3">
              {state[0].toUpperCase() + state.slice(1)}
            </h2>
            <ul className="skill-path">
              {group.map((s) => (
                <li key={s.id} className={`skill-card skill-card-${s.state}`}>
                  <div className="skill-card-title">
                    {/* Locked Skills open too: the example is for reading. */}
                    <Link
                      href={`${DEMO_SKILL_BASE}/${s.id}`}
                      className="skill-card-link font-semibold"
                    >
                      {s.name}
                    </Link>
                    <SkillStateLabel state={s.state} />
                  </div>
                  <p className="skill-card-meta">
                    Tier {s.tier} · {s.xp} XP
                  </p>
                  {s.state === "locked" && (
                    <p className="skill-card-meta">
                      Needs first: {s.prerequisites.map((p) => nameById.get(p)).join(" · ")}
                    </p>
                  )}
                  {s.state === "available" && (
                    <ArrowRight aria-hidden="true" size={20} className="skill-card-go" />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section aria-labelledby="boss-quest" className="boss-card">
        <h2 id="boss-quest" className="inline-flex items-center gap-2">
          <Trophy aria-hidden="true" size={24} />
          Boss Quest
        </h2>
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{boss.name}</span>
          <SkillStateLabel state={boss.state} />
        </p>
        <p>{boss.description}</p>
      </section>
    </>
  );

  return (
    <main className="flex flex-1 flex-col gap-6 p-8 pt-4 max-sm:pt-3">
      <div className="skill-tree-back">
        <BackLink href="/" label="Home" />
      </div>
      <ReadOnlyNotice />
      <section aria-labelledby="adventure-title" className="card adventure-header">
        <div className="adventure-title-row">
          <h1 id="adventure-title">{name}</h1>
          <span className="adventure-difficulty">Starting Difficulty: {startingDifficulty}</span>
        </div>
        <div className="adventure-progress">
          <progress className="meter" aria-label="Adventure progress" value={0} max={100} />
          <p>{`${progress} · 0 XP earned`}</p>
        </div>
      </section>
      <SkillTreeViews
        adventureId="demo"
        readOnlyBase={DEMO_SKILL_BASE}
        adventureName={name}
        progress={progress}
        skills={skills}
        boss={{ name: boss.name, state: boss.state, conquered: false }}
        nextSkillId={nextSkill?.id}
        hasNextStep
        listView={listView}
      />
    </main>
  );
}
