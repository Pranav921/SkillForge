import type { Metadata } from "next";
import { pageTitle } from "@/lib/app-info";
import { SkillTreeViews } from "../adventures/[adventureId]/skill-tree-views";
import { BackLink } from "../quest-header";
import { DEMO_SKILL_BASE, exampleAdventure } from "./example";
import { ReadOnlyNotice } from "./read-only-notice";

export const metadata: Metadata = { title: pageTitle("Example Adventure") };

export default function DemoPage() {
  const { name, startingDifficulty, skills, boss, nextSkill } = exampleAdventure();

  const listHeader = (
    <div className="skill-tree-back">
      <BackLink href="/" label="Home" />
    </div>
  );

  return (
    <main className="tree-page">
      <SkillTreeViews
        adventureId="demo"
        readOnlyBase={DEMO_SKILL_BASE}
        adventureName={name}
        notice={<ReadOnlyNotice />}
        skills={skills}
        boss={{
          name: boss.name,
          description: boss.description,
          state: boss.state,
          conquered: false,
          knowledgeDone: false,
          capstoneDone: false,
        }}
        nextSkillId={nextSkill?.id}
        hasNextStep
        listHeader={listHeader}
        startingDifficulty={startingDifficulty}
      />
    </main>
  );
}
