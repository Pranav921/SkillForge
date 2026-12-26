import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { nextStep } from "@/domain/next-step";
import { pageTitle } from "@/lib/app-info";
import { getSignedInUser, getUseCaseContext, requirePageContext } from "@/server/context";
import { getAdventure } from "@/server/use-cases/adventures";
import { BackLink } from "../../quest-header";
import { TreeSkeleton } from "../../skeletons";
import { SkillTreeViews } from "./skill-tree-views";

export async function generateMetadata({
  params,
}: PageProps<"/adventures/[adventureId]">): Promise<Metadata> {
  await connection();
  const { adventureId } = await params;
  // Signed out, the page redirects; nothing is read for the title.
  if (!(await getSignedInUser())) return { title: pageTitle("Sign in") };
  const result = await getAdventure(await getUseCaseContext(), { adventureId });
  return {
    title: result.ok ? pageTitle(result.value.adventure.name) : pageTitle("Not found"),
  };
}

export default function AdventurePage({
  params,
}: PageProps<"/adventures/[adventureId]">) {
  return (
    <main className="tree-page">
      <Suspense fallback={<TreeSkeleton />}>
        <SkillTreeList params={params} />
      </Suspense>
    </main>
  );
}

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
  const step = nextStep({
    skills,
    bossState: bossQuest.state,
    conquered: adventure.conquered,
  });
  const nextSkill = step.kind === "skill" ? skills.find((s) => s.id === step.skillId) : undefined;
  const bossHref = `/adventures/${adventure.id}/boss`;
  const continueHref =
    step.kind === "skill" && nextSkill
      ? `/adventures/${adventure.id}/skills/${nextSkill.id}`
      : step.kind === "boss"
        ? bossHref
        : undefined;

  return (
    <SkillTreeViews
      adventureId={adventure.id}
      adventureName={adventure.name}
      continueHref={continueHref}
      skills={skills}
      boss={{
        name: bossQuest.name,
        description: bossQuest.description,
        state: bossQuest.state,
        conquered: adventure.conquered,
        knowledgeDone: bossQuest.knowledgeDone,
        capstoneDone: bossQuest.capstoneDone,
        href: bossQuest.state === "available" ? bossHref : undefined,
      }}
      nextSkillId={nextSkill?.id}
      hasNextStep={step.kind === "skill" || step.kind === "boss"}
      startingDifficulty={adventure.startingDifficulty}
      listHeader={
        <div className="skill-tree-back">
          <BackLink href="/" label="Your Adventures" />
        </div>
      }
    />
  );
}
