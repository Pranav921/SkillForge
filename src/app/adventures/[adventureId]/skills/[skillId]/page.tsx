import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { after, connection } from "next/server";
import { pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure } from "@/server/use-cases/adventures";
import {
  getAttemptHistory,
  getCompletedResults,
  openSkill,
  startAttempt,
} from "@/server/use-cases/knowledge-quest";
import { prefetchNextSkill } from "@/server/use-cases/prefetch-next-skill";
import { LessonView, TaskText } from "./lesson-view";
import { SkillStateLabel } from "../../../../skill-state";
import { CompletionSummary, nextTargetFor } from "../../../../quest-summary";
import { NotGenerated } from "../../../../not-generated";
import { BackLink, QuestHeader } from "../../../../quest-header";
import { SkillEditForm } from "../../../../skill-edit-form";
import { LocalTime } from "../../../../local-time";
import { TermTip } from "../../../../term-tip";
import { AiContentNotice } from "../../../../ai-content-notice";
import { PracticalForm } from "./practical-form";
import { QuizForm } from "./quiz-form";
import { RegenerateButton } from "./regenerate-button";

type Props = PageProps<"/adventures/[adventureId]/skills/[skillId]">;

// Opening it may generate content, which can take minutes (Vercel's Hobby maximum).
export const maxDuration = 300;

/** Only reads: opening the Skill, which may generate content, is left to the page. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { adventureId, skillId } = await params;
  // Signed out, the page redirects; nothing is read for the title.
  if (!(await getCurrentUser())) return { title: pageTitle("Sign in") };
  const tree = await getAdventure(await getUseCaseContext(), { adventureId });
  const skill =tree.ok ? tree.value.skills.find((s) => s.id === skillId) : undefined;
  return {
    title:
      tree.ok && skill
        ? pageTitle(skill.name, tree.value.adventure.name)
        : pageTitle("Not found"),
  };
}

export default function QuestPage({ params }: Props) {
  return (
    <main className="quest-page flex flex-1 flex-col gap-6 p-8">
      <Suspense
        fallback={
          <p role="status" className="text-muted">
            Loading this Skill… The first time a Skill in an Adventure built from a Goal is
            opened, its Lesson and Quest are written for you, which can take up to 30 seconds.
          </p>
        }
      >
        <Quest params={params} />
      </Suspense>
    </main>
  );
}

async function Quest({ params }: { params: Props["params"] }) {
  await connection();
  const { adventureId, skillId } = await params;
  const ctx = await requirePageContext(
    `/adventures/${encodeURIComponent(adventureId)}/skills/${encodeURIComponent(skillId)}`,
  );
  // The Adventure in the URL must own the Skill, or the page is not found.
  // Content that exists is only read. Generation runs only for an Available
  // Skill whose Lesson and Quest are not generated yet.
  const runtime = await getAiRuntime().catch(() => undefined);
  const opened = await openSkill(ctx, { skillId, adventureId }, { runtime });
  if (!opened.ok) notFound();
  const skill = opened.value;
  const back = <BackLink href={`/adventures/${adventureId}`} />;
  // Name, description, Tier and XP for the header, for every state including Locked.
  const tree = await getAdventure(ctx, { adventureId });
  const editable = tree.ok
    ? tree.value.skills.find((s) => s.id === skillId)
    : undefined;
  // The Continue action's target: the next step once this Skill counts as Completed.
  const next = tree.ok
    ? nextTargetFor({
        adventureId,
        skills: tree.value.skills,
        conquered: tree.value.adventure.conquered,
        completingSkillId: skillId,
      })
    : null;
  // One header for every state: name, description, state badge, Tier, XP reward
  // and the small Edit Skill action.
  const header = (
    title: string,
    state: "locked" | "available" | "completed",
    questType: "knowledge" | "practical" | undefined,
    /** Set when this page has a Quest section to jump to. */
    jump = false,
  ) => (
    <QuestHeader
      title={title}
      description={editable?.description || undefined}
      descriptionTestId="skill-description"
      badge={<SkillStateLabel state={state} />}
      facts={[
        ...(questType
          ? [questType === "practical" ? "Practical Quest" : "Knowledge Quest"]
          : []),
        ...(editable
          ? [
              <span key="tier" className="inline-flex items-center gap-1">
                Tier {editable.tier}
                <TermTip term="Tier" />
              </span>,
              `${editable.xp} XP reward`,
            ]
          : []),
        ...(jump
          ? [
              <a key="jump" href="#quest-heading" className="quest-jump">
                Go to the Quest
              </a>,
            ]
          : []),
      ]}
      action={
        editable && (
          <SkillEditForm
            skillId={skillId}
            adventureId={adventureId}
            name={editable.name}
            description={editable.description}
          />
        )
      }
    />
  );

  if (skill.state === "locked") {
    return (
      <>
        {back}
        {header(editable?.name ?? "Locked Skill", "locked", editable?.questType)}
        <section aria-labelledby="prerequisites-heading" className="card quest-section">
          <h2 id="prerequisites-heading">Prerequisites</h2>
          <p>Complete these Prerequisites first:</p>
          <ul className="flex flex-col gap-2">
            {skill.prerequisites.map((p) => (
              <li key={p.id}>
                <Link href={`/adventures/${adventureId}/skills/${p.id}`} className="underline">
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </>
    );
  }

  if (skill.state === "not_generated") {
    return (
      <>
        {back}
        {header(skill.name, "available", editable?.questType)}
        <NotGenerated
          what="Lesson and Quest"
          message={skill.message}
          adventureId={adventureId}
          aiAvailable={Boolean(runtime?.model)}
          pausedMessage={runtime?.config.settings.disabled ? FAILURE_MESSAGES.ai_paused : undefined}
        />
      </>
    );
  }

  // Opt-in prefetching of the recommended next Skill, after the response is
  // sent: it never delays or changes this page, and it does nothing unless
  // SKILLFORGE_AI_PREFETCH is on. Only an Available Skill with generated content.
  if (skill.state === "available") {
    after(() => prefetchNextSkill(ctx, { skillId, adventureId }, { runtime }));
  }

  // The presentation is built on the server and carries no answer data.
  const attempt =
    skill.state === "available" && skill.quest.type === "knowledge"
      ? await startAttempt(ctx, { skillId, adventureId })
      : null;
  const completedResults =
    skill.state === "completed"
      ? await getCompletedResults(ctx, { skillId, adventureId })
      : null;
  // Practical Quests have no Attempts, so they have no history.
  const history =
    skill.quest.type === "knowledge"
      ? await getAttemptHistory(ctx, { skillId, adventureId })
      : null;
  // Regenerate Quest is offered only on an uncompleted Skill while AI is available.
  const canRegenerate = skill.state === "available" && Boolean(runtime?.model);
  // A Starter Tree's first Quest is hand-written; a later version is AI's.
  const aiQuest =
    tree.ok && tree.value.adventure.source !== "generated" && skill.quest.version > 1;
  const regenerate = canRegenerate && (
    <RegenerateButton
      skillId={skill.skillId}
      adventureId={adventureId}
      replaces={skill.quest.type === "practical" ? "task" : "questions"}
      questVersionId={skill.quest.questVersionId}
    />
  );

  return (
    <>
      {back}
      {header(skill.name, skill.state, skill.quest.type, true)}
      <section aria-labelledby="lesson-heading" className="quest-section">
        <h2 id="lesson-heading">Lesson</h2>
        {tree.ok && tree.value.adventure.source === "generated" && <AiContentNotice />}
        <LessonView lesson={skill.lesson} />
      </section>
      <section aria-labelledby="quest-heading" className="quest-section">
        {skill.quest.type === "practical" ? (
          <>
            <h2 id="quest-heading" tabIndex={-1}>
              Practical Quest
            </h2>
            {aiQuest && <AiContentNotice />}
            <div className="card lesson-prose" data-testid="quest-task">
              <TaskText task={skill.quest.task} />
            </div>
            {regenerate}
            <PracticalForm
              skillId={skill.skillId}
              adventureId={adventureId}
              questVersionId={skill.quest.questVersionId}
              next={next}
              completed={skill.state === "completed"}
              completionSummary={
                skill.state === "completed" ? (
                  <CompletionSummary
                    testId="completion-record"
                    adventureId={adventureId}
                    kind={skill.completion?.kind ?? "self_reported"}
                    reflection={skill.completion?.reflection}
                    xp={editable?.xp}
                    next={next}
                  />
                ) : null
              }
            />
          </>
        ) : (
          <>
            <h2 id="quest-heading" tabIndex={-1}>
              Knowledge Quest
            </h2>
            {aiQuest && <AiContentNotice />}
            <QuizForm
              // A new Quest version starts from a clean form.
              key={skill.quest.questVersionId}
              skillId={skill.skillId}
              adventureId={adventureId}
              next={next}
              completionSummary={
                skill.state === "completed" ? (
                  <CompletionSummary
                    testId="completion-record"
                    adventureId={adventureId}
                    kind={skill.completion?.kind ?? "verified"}
                    reflection={skill.completion?.reflection}
                    xp={editable?.xp}
                    next={next}
                  />
                ) : null
              }
              completed={skill.state === "completed"}
              completedResults={
                completedResults && completedResults.ok ? completedResults.value : null
              }
              initial={
                attempt && attempt.ok
                  ? {
                      questVersionId: attempt.value.questVersionId,
                      presentation: attempt.value.presentation,
                    }
                  : null
              }
              xp={editable?.xp}
            />
            {regenerate}
          </>
        )}
      </section>
      {history && (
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
      )}
    </>
  );
}
