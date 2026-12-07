import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, Trophy } from "lucide-react";
import { prerequisiteOrder } from "@/domain/graph-layout";
import { nextStep } from "@/domain/next-step";
import type { SkillState } from "@/domain/progression";
import { progressText } from "@/domain/progress-text";
import { pageTitle } from "@/lib/app-info";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure } from "@/server/use-cases/adventures";
import { BackLink } from "../../quest-header";
import { CompletionKindLabel, ConqueredLabel, SkillStateLabel } from "../../skill-state";
import { SkillTreeViews } from "./skill-tree-views";

export async function generateMetadata({
  params,
}: PageProps<"/adventures/[adventureId]">): Promise<Metadata> {
  await connection();
  const { adventureId } = await params;
  // Signed out, the page redirects; nothing is read for the title.
  if (!(await getCurrentUser())) return { title: pageTitle("Sign in") };
  const result = await getAdventure(await getUseCaseContext(), { adventureId });
  return {
    title: result.ok ? pageTitle(result.value.adventure.name) : pageTitle("Not found"),
  };
}

export default function AdventurePage({
  params,
}: PageProps<"/adventures/[adventureId]">) {
  return (
    <main className="flex flex-1 flex-col gap-6 p-8 pt-4 max-sm:pt-3">
      <Suspense fallback={<p>Loading Skill Tree…</p>}>
        <SkillTreeList params={params} />
      </Suspense>
    </main>
  );
}

const GROUP_ORDER: SkillState[] = ["available", "locked", "completed"];

async function SkillTreeList({
  params,
}: {
  params: PageProps<"/adventures/[adventureId]">["params"];
}) {
  await connection();
  const { adventureId } = await params;
  const ctx = await requirePageContext(`/adventures/${encodeURIComponent(adventureId)}`);
  const result = await getAdventure(ctx, { adventureId });
  if (!result.ok) notFound();
  const { adventure, skills, bossQuest } = result.value;
  const ordered = prerequisiteOrder(skills);
  const nameById = new Map(skills.map((s) => [s.id, s.name]));
  const stateById = new Map(skills.map((s) => [s.id, s.state]));
  const step = nextStep({
    skills,
    bossState: bossQuest.state,
    conquered: adventure.conquered,
  });
  const nextSkill = step.kind === "skill" ? skills.find((s) => s.id === step.skillId) : undefined;
  const bossHref = `/adventures/${adventure.id}/boss`;
  const progress = progressText({
    completionPercentage: adventure.completionPercentage,
    completedSkills: skills.filter((s) => s.state === "completed").length,
    skillCount: skills.length,
    conquered: adventure.conquered,
  });

  const bossCard = (
    <section aria-labelledby="boss-quest" className="boss-card">
      <h2 id="boss-quest" className="inline-flex items-center gap-2">
        <Trophy aria-hidden="true" size={24} />
        Boss Quest
      </h2>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{bossQuest.name}</span>
        {adventure.conquered ? (
          <ConqueredLabel />
        ) : (
          <SkillStateLabel state={bossQuest.state} />
        )}
      </p>
      <p>{bossQuest.description}</p>
      {bossQuest.state === "available" && (
        <p>
          <Link
            href={bossHref}
            className={adventure.conquered ? "btn btn-secondary" : "btn btn-primary"}
          >
            {adventure.conquered ? "View the Boss Quest" : "Play the Boss Quest"}
          </Link>
        </p>
      )}
      {bossQuest.state === "locked" && (
        <p>
          <Link href={bossHref} className="btn btn-secondary">
            See what the Boss Quest needs
          </Link>
        </p>
      )}
    </section>
  );
  // An Available Boss Quest leaves only Completed Skills, and comes before them.
  const bossFirst = bossQuest.state === "available";

  return (
    <>
      <div className="skill-tree-back">
        <BackLink href="/" label="Your Adventures" />
      </div>
      <section aria-labelledby="adventure-title" className="card adventure-header">
        <div className="adventure-title-row">
          <h1 id="adventure-title">{adventure.name}</h1>
          <span className="adventure-difficulty">
            Starting Difficulty: {adventure.startingDifficulty}
          </span>
          {adventure.conquered && (
            <span className="badge badge-completed">
              <Trophy aria-hidden="true" size={16} />
              Conquered
            </span>
          )}
        </div>
        <div className="adventure-progress">
          <progress
            className="meter"
            aria-label="Adventure progress"
            value={adventure.completionPercentage}
            max={100}
          />
          <p>
            {`${progress} · ${adventure.xp} XP earned`}
          </p>
        </div>
        {step.kind === "skill" && nextSkill && (
          <div className="adventure-next">
            <Link
              href={`/adventures/${adventure.id}/skills/${nextSkill.id}`}
              className="btn btn-primary"
              aria-describedby="next-step"
            >
              Continue
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <p id="next-step">Recommended next: {nextSkill.name}</p>
          </div>
        )}
        {step.kind === "boss" && (
          <div className="adventure-next">
            <Link href={bossHref} className="btn btn-primary" aria-describedby="next-step">
              Continue
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <p id="next-step">Recommended next: the Boss Quest</p>
          </div>
        )}
        {step.kind === "conquered" && (
          <div className="adventure-next">
            <p>You conquered this Adventure.</p>
          </div>
        )}
      </section>
      <SkillTreeViews
        adventureId={adventure.id}
        adventureName={adventure.name}
        progress={progress}
        skills={skills}
        boss={{
          name: bossQuest.name,
          state: bossQuest.state,
          conquered: adventure.conquered,
          href: bossQuest.state === "available" ? bossHref : undefined,
        }}
        nextSkillId={nextSkill?.id}
        hasNextStep={step.kind === "skill" || step.kind === "boss"}
        listView={
          <>
            {bossFirst && bossCard}
            {GROUP_ORDER.map((state) => {
              // Prerequisite order: by Prerequisite depth, not Tier (Tiers can be equal).
              const group = ordered.filter((s) => s.state === state);
              if (group.length === 0) return null;
              return (
                <section key={state} aria-labelledby={`group-${state}`}>
                  <h2 id={`group-${state}`} className="mb-3">
                    {state[0].toUpperCase() + state.slice(1)}
                  </h2>
                  <ul className="skill-path">
                    {group.map((s) => {
                      const remaining = s.prerequisites
                        .filter((p) => stateById.get(p) !== "completed")
                        .map((p) => nameById.get(p) ?? p);
                      return (
                        <li key={s.id} className={`skill-card skill-card-${s.state}`}>
                          <div className="skill-card-title">
                            {s.state === "locked" ? (
                              <span className="font-semibold">{s.name}</span>
                            ) : (
                              <Link
                                href={`/adventures/${adventure.id}/skills/${s.id}`}
                                className="skill-card-link font-semibold"
                              >
                                {s.name}
                              </Link>
                            )}
                            <SkillStateLabel state={s.state} />
                          </div>
                          <p className="skill-card-meta">
                            Tier {s.tier} · {s.xp} XP
                            {s.completionKind && (
                              <>
                                {" "}
                                · <CompletionKindLabel kind={s.completionKind} />
                              </>
                            )}
                          </p>
                          {s.state === "locked" && (
                            <p className="skill-card-meta">Needs first: {remaining.join(" · ")}</p>
                          )}
                          {s.state === "available" && (
                            <ArrowRight aria-hidden="true" size={20} className="skill-card-go" />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {!bossFirst && bossCard}
          </>
        }
      />
    </>
  );
}
