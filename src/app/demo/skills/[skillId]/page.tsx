import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { pageTitle } from "@/lib/app-info";
import { LessonView, TaskText } from "../../../adventures/[adventureId]/skills/[skillId]/lesson-view";
import { BackLink, QuestHeader } from "../../../quest-header";
import { SkillStateLabel } from "../../../skill-state";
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
    <main className="quest-page flex flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Loading this Skill…</p>}>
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
      <BackLink href="/demo" />
      <ReadOnlyNotice />
      <QuestHeader
        title={skill.name}
        description={skill.description}
        badge={<SkillStateLabel state={skill.state} />}
        facts={[questName, `Tier ${skill.tier}`, `${skill.xp} XP reward`]}
      />
      <section aria-labelledby="lesson-heading" className="quest-section">
        <h2 id="lesson-heading">Lesson</h2>
        <LessonView lesson={lesson} />
      </section>
      <section aria-labelledby="quest-heading" className="quest-section">
        <h2 id="quest-heading">{questName}</h2>
        {quest.type === "practical" ? (
          <div className="card lesson-prose" data-testid="quest-task">
            <TaskText task={quest.task} />
          </div>
        ) : (
          // Text only: no inputs, and neither answers nor Rationales.
          <ol className="question-list">
            {quest.questions.map((q) => (
              <li key={q.id} className="card question-card">
                <p className="mb-3 font-semibold">{q.text}</p>
                <ul className="list-disc pl-5">
                  {q.options.map((o) => (
                    <li key={o.id}>{o.text}</li>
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
