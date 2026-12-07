import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Trophy } from "lucide-react";
import { connection } from "next/server";
import { CONQUERED_XP, levelForXp } from "@/domain/progression";
import { pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure, getDashboard } from "@/server/use-cases/adventures";
import {
  getBossAttemptHistory,
  getBossCompletedResults,
  openBossQuest,
  startBossAttempt,
} from "@/server/use-cases/boss-quest";
import { SkillStateLabel } from "../../../skill-state";
import { BossVictory } from "../../../boss-victory";
import { NewResultFocus } from "../../../new-result-focus";
import { BossPartRemaining, CompletionSummary } from "../../../quest-summary";
import { LocalTime } from "../../../local-time";
import { TermTip } from "../../../term-tip";
import { NotGenerated } from "../../../not-generated";
import { BackLink, QuestHeader } from "../../../quest-header";
import { AiContentNotice } from "../../../ai-content-notice";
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
  if (!(await getCurrentUser())) return { title: pageTitle("Sign in") };
  const tree = await getAdventure(await getUseCaseContext(), { adventureId });
  return {
    title: tree.ok
      ? pageTitle("Boss Quest", tree.value.adventure.name)
      : pageTitle("Not found"),
  };
}

export default function BossQuestPage({ params }: Props) {
  return (
    <main className="quest-page flex flex-1 flex-col gap-6 p-8">
      <Suspense
        fallback={
          <p role="status" className="text-muted">
            Loading this Boss Quest… The first time the Boss Quest of an Adventure built from a
            Goal is opened, its questions and capstone task are written for you, which can take
            up to a minute.
          </p>
        }
      >
        <BossQuest params={params} />
      </Suspense>
    </main>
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
  const back = <BackLink href={`/adventures/${adventureId}`} />;
  const header = (
    description: string | undefined,
    badge: ReactNode,
  ) => (
    <QuestHeader
      title={`Boss Quest: ${boss.name}`}
      description={description}
      badge={badge}
      facts={[
        <span key="term" className="inline-flex items-center gap-1 whitespace-nowrap">
          Boss Quest
          <TermTip term="Boss Quest" />
        </span>,
        `${CONQUERED_XP} bonus XP`,
      ]}
    />
  );

  const bothParts = (
    <p data-testid="boss-parts">
      You must do both parts, the knowledge part and the capstone part, to conquer the
      Adventure and earn the {CONQUERED_XP} bonus XP.
    </p>
  );

  if (boss.state === "locked") {
    return (
      <>
        {back}
        {header(undefined, <SkillStateLabel state="locked" />)}
        {bothParts}
        <section aria-labelledby="prerequisites-heading" className="card quest-section">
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
        {back}
        {header(boss.description, <SkillStateLabel state="available" />)}
        {bothParts}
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
  // The same total the header shows, for the victory summary's Level.
  const dashboard = await getDashboard(ctx);
  if (!dashboard.ok) throw new Error(dashboard.error.message);
  const { totalXp } = dashboard.value;
  const level = levelForXp(totalXp);
  const conquered = boss.state === "conquered";
  const tree = await getAdventure(ctx, { adventureId });

  return (
    <>
      {back}
      {header(
        boss.description,
        boss.state === "conquered" ? (
          <span className="badge badge-completed">
            <Trophy aria-hidden="true" size={16} />
            Conquered
          </span>
        ) : (
          <SkillStateLabel state="available" />
        ),
      )}
      {tree.ok && tree.value.adventure.source === "generated" && <AiContentNotice />}
      {!boss.knowledge.done && !boss.capstone.done && bothParts}
      {/* Always rendered, so it sees the Adventure become Conquered on this visit. */}
      <BossVictory
        conquered={conquered}
        bonusXp={CONQUERED_XP}
        level={level}
        bonusReachedLevel={level > levelForXp(totalXp - CONQUERED_XP)}
      />
      <section aria-labelledby="knowledge-heading" className="quest-section">
        <h2 id="knowledge-heading">Knowledge part</h2>
        {/* Always rendered: after a pass the page refreshes, and keeping the form
            mounted keeps the Learner's feedback on screen. */}
        <QuizForm
          skillId={`boss-${adventureId}`}
          boss={{ adventureId, conquered, bonusXp: CONQUERED_XP }}
          adventureId={adventureId}
          next={
            boss.capstone.done
              ? null
              : { href: "#capstone-heading", label: "the capstone part" }
          }
          completionSummary={
            boss.knowledge.done ? (
              <CompletionSummary
                testId="knowledge-record"
                adventureId={adventureId}
                kind="verified"
                xp={undefined}
                note={
                  !conquered && (
                    <BossPartRemaining done="knowledge" bonusXp={CONQUERED_XP} />
                  )
                }
                next={{ href: "#capstone-heading", label: "the capstone part" }}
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
      </section>
      <section aria-labelledby="capstone-heading" className="quest-section">
        <h2 id="capstone-heading">Capstone part</h2>
        <div className="card lesson-prose" data-testid="capstone-task">
          <TaskText task={boss.capstoneTask} />
        </div>
        <NewResultFocus done={boss.capstone.done} conquered={conquered}>
          {boss.capstone.done ? (
            <CompletionSummary
              testId="capstone-record"
              headingId="capstone-result-heading"
              adventureId={adventureId}
              kind="self_reported"
              heading={conquered ? undefined : "Capstone part done"}
              reflection={boss.capstone.reflection}
              xp={undefined}
              note={
                !conquered && <BossPartRemaining done="capstone" bonusXp={CONQUERED_XP} />
              }
              next={
                boss.knowledge.done
                  ? null
                  : { href: "#knowledge-heading", label: "the knowledge part" }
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
      </section>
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
