import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { BOSS_ID } from "@/domain/graph-layout";
import { CONQUERED_XP, levelForXp } from "@/domain/progression";
import { pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getSignedInUser, getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure, getDashboard } from "@/server/use-cases/adventures";
import {
  getBossAttemptHistory,
  getBossCompletedResults,
  openBossQuest,
  startBossAttempt,
} from "@/server/use-cases/boss-quest";
import { SkillStateLine } from "../../../skill-state";
import { BossVictory } from "../../../boss-victory";
import { NewResultFocus } from "../../../new-result-focus";
import { BossPartRemaining, CompletionSummary } from "../../../quest-summary";
import { LocalTime } from "../../../local-time";
import { TermTip } from "../../../term-tip";
import { NotGenerated } from "../../../not-generated";
import { SkillTitle, SkillTopBar } from "../../../quest-header";
import { AiContentNotice } from "../../../ai-content-notice";
import { Message } from "../../../message";
import { ReadingSkeleton } from "../../../skeletons";
import { PracticalForm } from "../skills/[skillId]/practical-form";
import { TaskText } from "../skills/[skillId]/lesson-view";
import { QuizForm } from "../skills/[skillId]/quiz-form";

type Props = PageProps<"/adventures/[adventureId]/boss">;

// Opening it may generate content, which can take minutes (Vercel's Hobby maximum).
export const maxDuration = 300;

/** Only reads: opening the Boss Quest, which may generate content, is left to the page. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { adventureId } = await params;
  // Signed out, the page redirects; nothing is read for the title.
  if (!(await getSignedInUser())) return { title: pageTitle("Sign in") };
  const tree = await getAdventure(await getUseCaseContext(), { adventureId });
  return {
    title: tree.ok
      ? pageTitle("Boss Quest", tree.value.adventure.name)
      : pageTitle("Not found"),
  };
}

export default function BossQuestPage({ params }: Props) {
  return (
    <main className="quest-page skill-page boss-page flex flex-1 flex-col gap-6 p-8">
      <Suspense
        fallback={
          <>
            <Message tone="info" live="status" title="Loading this Boss Quest…">
              The first time the Boss Quest of an Adventure built from a Goal is opened, its
              questions and Practical task are written for you, which can take up to a minute.
            </Message>
            <ReadingSkeleton />
          </>
        }
      >
        <BossQuest params={params} />
      </Suspense>
    </main>
  );
}

/** One of the two numbered parts: its number, name, state and its own action. */
function Step({
  number,
  headingId,
  title,
  state,
  stateLabel,
  children,
}: {
  number: number;
  headingId: string;
  title: string;
  state: "locked" | "available" | "completed";
  stateLabel: string;
  children: ReactNode;
}) {
  return (
    <li className="boss-step" data-state={state} data-testid={`boss-step-${number}`}>
      <span className="boss-step-number mono-meta" aria-hidden="true">
        {number}
      </span>
      <div className="boss-step-main">
        <div className="boss-step-head">
          <h2 id={headingId}>{title}</h2>
          <SkillStateLine state={state} label={stateLabel} />
        </div>
        {children}
      </div>
    </li>
  );
}

async function BossQuest({ params }: { params: Props["params"] }) {
  await connection();
  const { adventureId } = await params;
  const ctx = await requirePageContext(`/adventures/${encodeURIComponent(adventureId)}/boss`);
  // Content that exists is only read; an unlocked Boss Quest without content
  // has it generated now.
  const runtime = await getAiRuntime().catch(() => undefined);
  const opened = await openBossQuest(ctx, { adventureId }, { runtime });
  if (!opened.ok) notFound();
  const boss = opened.value;
  const tree = await getAdventure(ctx, { adventureId });
  const adventureName = tree.ok ? tree.value.adventure.name : "Adventure";
  const conquered = boss.state === "conquered";

  // The top bar and the title block, for every state: the back link reopens the map with
  // the Boss Quest selected; the framing line names what it proves and, until the
  // Adventure is Conquered, what finishing it earns (said here once).
  const header = (
    description: string | undefined,
    state: "locked" | "available" | "completed",
    stateLabel?: string,
  ) => (
    <>
      <SkillTopBar
        backHref={`/adventures/${adventureId}?skill=${BOSS_ID}`}
        adventureName={adventureName}
        skillName={`Boss Quest: ${boss.name}`}
        state={state}
        stateLabel={stateLabel}
        meta={`+${CONQUERED_XP} XP`}
      />
      <SkillTitle
        title={`Boss Quest: ${boss.name}`}
        description={description}
        facts={
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            Boss Quest
            <TermTip term="Boss Quest" />
          </span>
        }
      />
      <p data-testid="boss-parts" className="boss-framing">
        The Boss Quest proves you can use this whole Adventure together, not one Skill at a
        time.
        {!conquered &&
          ` Pass the Knowledge part and report the Practical part to conquer the Adventure and earn +${CONQUERED_XP} XP.`}
      </p>
    </>
  );

  if (boss.state === "locked") {
    return (
      <>
        {header(undefined, "locked")}
        <ol className="boss-steps" role="list">
          <Step
            number={1}
            headingId="knowledge-heading"
            title="Knowledge part"
            state="locked"
            stateLabel="Locked"
          >
            <p className="boss-step-note">Questions on the whole Adventure.</p>
          </Step>
          <Step
            number={2}
            headingId="capstone-heading"
            title="Practical part"
            state="locked"
            stateLabel="Locked"
          >
            <p className="boss-step-note">A Practical task you report as done.</p>
          </Step>
        </ol>
        <section aria-labelledby="prerequisites-heading" className="quest-section">
          <h2 id="prerequisites-heading">Prerequisites</h2>
          <p>The Boss Quest is Locked.</p>
          <p>Complete these Skills first:</p>
          <ul className="list-disc pl-5">
            {boss.remainingSkills.map((s) => (
              <li key={s.id}>{s.name}</li>
            ))}
          </ul>
        </section>
      </>
    );
  }

  if (boss.state === "not_generated") {
    return (
      <>
        {header(boss.description, "available")}
        <NotGenerated
          what="Boss Quest"
          message={boss.message}
          adventureId={adventureId}
          aiAvailable={Boolean(runtime?.model)}
          pausedMessage={runtime?.config.settings.disabled ? FAILURE_MESSAGES.ai_paused : undefined}
        />
      </>
    );
  }

  // The presentation is built on the server and carries no answer data.
  const attempt = boss.knowledge.done
    ? null
    : await startBossAttempt(ctx, { adventureId });
  const history = await getBossAttemptHistory(ctx, { adventureId });
  const results = boss.knowledge.done
    ? await getBossCompletedResults(ctx, { adventureId })
    : null;
  // The same total the header shows, for the victory moment's Level.
  const dashboard = await getDashboard(ctx);
  if (!dashboard.ok) throw new Error(dashboard.error.message);
  const { totalXp } = dashboard.value;
  const level = levelForXp(totalXp);

  return (
    <>
      {header(boss.description, conquered ? "completed" : "available", conquered ? "Conquered" : undefined)}
      {tree.ok && tree.value.adventure.source === "generated" && <AiContentNotice />}
      {/* Always rendered, so it sees the Adventure become Conquered on this visit. */}
      <BossVictory
        conquered={conquered}
        bonusXp={CONQUERED_XP}
        level={level}
        totalXp={totalXp}
        bonusReachedLevel={level > levelForXp(totalXp - CONQUERED_XP)}
        adventureId={adventureId}
        adventureName={adventureName}
        skills={tree.ok ? tree.value.skills.map((s) => ({ id: s.id, prerequisites: s.prerequisites })) : []}
      />
      <ol className="boss-steps" role="list">
        <Step
          number={1}
          headingId="knowledge-heading"
          title="Knowledge part"
          state={boss.knowledge.done ? "completed" : "available"}
          stateLabel={boss.knowledge.done ? "Passed" : "Available"}
        >
          {/* Always rendered: after a pass the page refreshes, and keeping the form
              mounted keeps the Learner's feedback on screen. */}
          <QuizForm
            skillId={`boss-${adventureId}`}
            boss={{ adventureId, conquered, bonusXp: CONQUERED_XP }}
            adventureId={adventureId}
            next={
              boss.capstone.done
                ? null
                : { href: "#capstone-heading", label: "the Practical part" }
            }
            completionSummary={
              boss.knowledge.done ? (
                <CompletionSummary
                  testId="knowledge-record"
                  adventureId={adventureId}
                  kind="verified"
                  xp={undefined}
                  note={!conquered && <BossPartRemaining done="knowledge" />}
                  next={{ href: "#capstone-heading", label: "the Practical part" }}
                  actions={!conquered}
                />
              ) : null
            }
            completed={boss.knowledge.done}
            completedResults={results && results.ok ? results.value : null}
            initial={
              attempt && attempt.ok
                ? {
                    questVersionId: attempt.value.questVersionId,
                    presentation: attempt.value.presentation,
                  }
                : null
            }
          />
        </Step>
        <Step
          number={2}
          headingId="capstone-heading"
          title="Practical part"
          state={boss.capstone.done ? "completed" : "available"}
          stateLabel={boss.capstone.done ? "Reported" : "Available"}
        >
          <div className="lesson-prose" data-testid="capstone-task">
            <TaskText task={boss.capstoneTask} />
          </div>
          <NewResultFocus done={boss.capstone.done} conquered={conquered}>
            {boss.capstone.done ? (
              <CompletionSummary
                testId="capstone-record"
                headingId="capstone-result-heading"
                adventureId={adventureId}
                kind="self_reported"
                heading={conquered ? undefined : "Practical part done"}
                reflection={boss.capstone.reflection}
                xp={undefined}
                note={!conquered && <BossPartRemaining done="capstone" />}
                next={
                  boss.knowledge.done
                    ? null
                    : { href: "#knowledge-heading", label: "the Knowledge part" }
                }
                actions={!conquered}
              />
            ) : (
              <PracticalForm
                skillId={`boss-${adventureId}`}
                adventureId={adventureId}
                questVersionId={`v${boss.knowledge.version}`}
                capstone
              />
            )}
          </NewResultFocus>
        </Step>
      </ol>
      <section aria-labelledby="history-heading" className="quest-section">
        <h2 id="history-heading">Attempt history</h2>
        {history.ok && history.value.length > 0 ? (
          <ul className="history-list" data-testid="attempt-history">
            {history.value.map((a) => (
              <li key={a.id}>
                <LocalTime iso={a.date} /> · {a.score.correct} of {a.score.total} correct ·{" "}
                {a.passed ? "Passed" : "Not passed"}
                {a.earlierVersion && " · earlier version"}
              </li>
            ))}
          </ul>
        ) : (
          <p>No Attempts yet.</p>
        )}
      </section>
    </>
  );
}
