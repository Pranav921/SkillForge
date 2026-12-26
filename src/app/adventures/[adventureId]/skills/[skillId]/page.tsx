import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { after, connection } from "next/server";
import { pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getSignedInUser, getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure } from "@/server/use-cases/adventures";
import {
  getAttemptHistory,
  getCompletedResults,
  openSkill,
  startAttempt,
} from "@/server/use-cases/knowledge-quest";
import { prefetchNextSkill } from "@/server/use-cases/prefetch-next-skill";
import { LessonView, TaskText } from "./lesson-view";
import { TermTip } from "../../../../term-tip";
import { CompletionSummary, nextTargetFor } from "../../../../quest-summary";
import { NotGenerated } from "../../../../not-generated";
import { PrerequisiteLine, SkillTitle, SkillTopBar } from "../../../../quest-header";
import { SkillEditForm } from "../../../../skill-edit-form";
import { LocalTime } from "../../../../local-time";
import { AiContentNotice } from "../../../../ai-content-notice";
import { Message } from "../../../../message";
import { ReadingSkeleton } from "../../../../skeletons";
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
  if (!(await getSignedInUser())) return { title: pageTitle("Sign in") };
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
    <main className="quest-page skill-page flex flex-1 flex-col gap-6 p-8">
      <Suspense
        fallback={
          <>
            <Message tone="info" live="status" title="Loading this Skill…">
              The first time a Skill in an Adventure built from a Goal is opened, its Lesson and
              Quest are written for you, which can take up to 30 seconds.
            </Message>
            <ReadingSkeleton />
          </>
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
  // Name, description, Tier and XP for the header, for every state including Locked.
  const tree = await getAdventure(ctx, { adventureId });
  const editable = tree.ok
    ? tree.value.skills.find((s) => s.id === skillId)
    : undefined;
  const adventureName = tree.ok ? tree.value.adventure.name : "Adventure";
  // The map reopens with this Skill selected.
  const backHref = `/adventures/${adventureId}?skill=${encodeURIComponent(skillId)}`;
  const skillHref = (id: string) => `/adventures/${adventureId}/skills/${id}`;
  const prerequisiteItems = (editable?.prerequisites ?? []).flatMap((id) => {
    const p = tree.ok ? tree.value.skills.find((s) => s.id === id) : undefined;
    return p ? [{ id, name: p.name, href: skillHref(id), state: p.state }] : [];
  });
  // The Continue action's target: the next step once this Skill counts as Completed.
  const next = tree.ok
    ? nextTargetFor({
        adventureId,
        skills: tree.value.skills,
        conquered: tree.value.adventure.conquered,
        completingSkillId: skillId,
      })
    : null;
  // The Adventure's done/total Skills once this Skill counts as Completed (the same
  // whether the page was rendered just before or just after the Completion).
  const adventureProgress = tree.ok
    ? {
        done: tree.value.skills.filter((s) => s.state === "completed" || s.id === skillId).length,
        total: tree.value.skills.length,
      }
    : undefined;
  // The top bar and the title block, for every state: the bar holds the way back, the
  // breadcrumb and the state line; the block holds the name, description, Tier (explained
  // once, here, where it first appears) and the small Edit Skill action.
  const header = (
    title: string,
    state: "locked" | "available" | "completed",
    questType: "knowledge" | "practical" | undefined,
    /** Set when this page has a Quest section to jump to. */
    jump = false,
  ) => (
    <>
      <SkillTopBar
        backHref={backHref}
        adventureName={adventureName}
        skillName={title}
        state={state}
        tier={editable?.tier}
        xp={editable?.xp}
      />
      <SkillTitle
        title={title}
        description={editable?.description || undefined}
        facts={
          <>
            {questType && (questType === "practical" ? "Practical Quest" : "Knowledge Quest")}
            {editable && (
              <>
                {questType && " · "}
                <TermTip term="Tier">Tier</TermTip> {editable.tier} · {editable.xp} XP
              </>
            )}
          </>
        }
        jump={
          jump ? (
            <a href="#quest-heading" className="quest-jump">
              Go to the Quest
            </a>
          ) : undefined
        }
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
    </>
  );

  if (skill.state === "locked") {
    return (
      <>
        {header(editable?.name ?? "Locked Skill", "locked", editable?.questType)}
        <p>Complete these Prerequisites first.</p>
        <PrerequisiteLine
          showState={false}
          items={skill.prerequisites.map((p) => ({
            id: p.id,
            name: p.name,
            href: skillHref(p.id),
            state: tree.ok ? (tree.value.skills.find((s) => s.id === p.id)?.state ?? "locked") : "locked",
          }))}
        />
      </>
    );
  }

  if (skill.state === "not_generated") {
    return (
      <>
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
      {header(skill.name, skill.state, skill.quest.type, true)}
      <PrerequisiteLine items={prerequisiteItems} />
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
            <div className="lesson-prose" data-testid="quest-task">
              <TaskText task={skill.quest.task} />
            </div>
            {regenerate}
            <PracticalForm
              skillId={skill.skillId}
              adventureId={adventureId}
              questVersionId={skill.quest.questVersionId}
              next={next}
              adventureProgress={adventureProgress}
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
              adventureProgress={adventureProgress}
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
                  <span className="mono-meta">
                    <LocalTime iso={a.date} />
                  </span>{" "}
                  · <span className="mono-meta">{a.score.correct} of {a.score.total}</span> correct ·{" "}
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
