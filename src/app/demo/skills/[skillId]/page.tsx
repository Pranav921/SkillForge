import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { pageTitle } from "@/lib/app-info";
import { LessonView, TaskText } from "../../../adventures/[adventureId]/skills/[skillId]/lesson-view";
import { TermTip } from "../../../term-tip";
import { SkillTitle, SkillTopBar } from "../../../quest-header";
import { InlineCode } from "../../../inline-code";
import { ReadingSkeleton } from "../../../skeletons";
import { exampleSkill } from "../../example";
import { ReadOnlyNotice } from "../../read-only-notice";

type Props = PageProps<"/demo/skills/[skillId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const found = exampleSkill((await params).skillId);
  return {
    title: found ? pageTitle(found.skill.name, "Example Adventure") : pageTitle("Not found"),
  };
}

export default function DemoSkillPage({ params }: Props) {
  return (
    <main className="quest-page skill-page flex flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<ReadingSkeleton label="Loading this Skill" />}>
        <DemoSkill params={params} />
      </Suspense>
    </main>
  );
}

async function DemoSkill({ params }: { params: Props["params"] }) {
  await connection();
  const found = exampleSkill((await params).skillId);
  if (!found) notFound();
  const { skill, lesson, quest } = found;
  const questName = quest.type === "practical" ? "Practical Quest" : "Knowledge Quest";
  return (
    <>
      <SkillTopBar
        backHref={`/demo?skill=${encodeURIComponent(skill.id)}`}
        adventureName="Example Adventure"
        skillName={skill.name}
        state={skill.state}
        tier={skill.tier}
        xp={skill.xp}
      />
      <ReadOnlyNotice />
      <SkillTitle
        title={skill.name}
        description={skill.description}
        facts={
          <>
            {questName} · <TermTip term="Tier">Tier</TermTip> {skill.tier} · {skill.xp} XP
          </>
        }
      />
      <section aria-labelledby="lesson-heading" className="quest-section">
        <h2 id="lesson-heading">Lesson</h2>
        <LessonView lesson={lesson} />
      </section>
      <section aria-labelledby="quest-heading" className="quest-section">
        <h2 id="quest-heading">{questName}</h2>
        {quest.type === "practical" ? (
          <div className="lesson-prose" data-testid="quest-task">
            <TaskText task={quest.task} />
          </div>
        ) : (
          // Text only: no inputs, and neither answers nor Rationales.
          <ol className="question-list">
            {quest.questions.map((q) => (
              <li key={q.id} className="question-card">
                <p className="mb-3 font-semibold">
                  <InlineCode text={q.text} />
                </p>
                <ul className="list-disc pl-5">
                  {q.options.map((o) => (
                    <li key={o.id}>
                      <InlineCode text={o.text} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
