import type { Metadata } from "next";
import Link from "next/link";
import { HomeSkeleton, NeutralLoading } from "./skeletons";
import { Trophy } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { progressText } from "@/domain/progress-text";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getSignedInUser, getUseCaseContext } from "@/server/context";
import { getRequestDashboard } from "@/server/dashboard";
import { getAdventure } from "@/server/use-cases/adventures";
import {
  listStarterTrees,
  type StarterTreeSummary,
} from "@/server/use-cases/starter-trees";
import { startAdventureAction } from "./actions";
import { AdventureControls } from "./adventure-controls";
import { AdventuresSection } from "./adventures-section";
import { AllConqueredPanel, ContinuePanel } from "./continue-panel";
import { chooseContinuePanel } from "./continue-choice";
import { GoalForm } from "./goal-form";
import { goalRepeatsName } from "./goal-line";
import { Landing } from "./landing";
import { LocalTime } from "./local-time";
import { StartButton } from "./start-button";
import { TermTip } from "./term-tip";

const LANDING_TITLE = "Turn a Goal into a Skill Tree of Lessons and Quests";
const LANDING_DESCRIPTION =
  "Say what you want to learn and SkillForge lays it out as Skills that unlock in order, each with a Lesson to read and a Quest to pass.";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  if (await getSignedInUser()) return { title: pageTitle("Home") };
  return {
    title: `${APP_NAME}: turn a Goal into a Skill Tree of Lessons and Quests`,
    description: LANDING_DESCRIPTION,
    openGraph: { title: LANDING_TITLE, description: LANDING_DESCRIPTION },
  };
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex flex-1 flex-col gap-8 p-8 max-sm:p-4">
      <Suspense fallback={<NeutralLoading />}>
        <HomeBySignIn searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** Home for a signed-in Learner; otherwise the public landing page. */
async function HomeBySignIn({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  if (!(await getSignedInUser())) {
    return <Landing deleted={(await searchParams).account === "deleted"} />;
  }
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <AdventuresDashboard />
    </Suspense>
  );
}

async function AdventuresDashboard() {
  await connection();
  const ctx = await getUseCaseContext();
  const [dashboard, trees] = await Promise.all([
    getRequestDashboard(),
    listStarterTrees(ctx),
  ]);
  if (!dashboard.ok) throw new Error(dashboard.error.message);
  if (!trees.ok) throw new Error(trees.error.message);
  const aiRuntime = await getAiRuntime();
  const aiAvailable = aiRuntime.status.available;
  const pausedMessage = aiRuntime.config.settings.disabled ? FAILURE_MESSAGES.ai_paused : undefined;
  const adventures = dashboard.value.adventures;
  const firstVisit = adventures.length === 0;

  // The most recently played Adventure that is not yet Conquered (the list is newest first).
  const resumable = adventures.find((a) => !a.conquered);
  const view = resumable ? await getAdventure(ctx, { adventureId: resumable.id }) : null;
  const choice = chooseContinuePanel(view);

  const goalSection = (
    <section
      id="new-adventure"
      aria-labelledby="goal-heading"
      className="home-section"
    >
      <h2 id="goal-heading">Build an Adventure from a Goal</h2>
      {aiAvailable ? (
        <GoalForm
          aiAvailable
          pausedMessage={pausedMessage}
          secondarySubmit={choice.kind !== "none" && !firstVisit}
          adventures={adventures.map(({ id, name }) => ({ id, name }))}
        />
      ) : (
        <p data-testid="goal-unavailable">
          Building an Adventure from a Goal needs AI, which is unavailable.{" "}
          <a href="#starter-trees-heading" className="underline">
            Start from a Starter Tree
          </a>
        </p>
      )}
    </section>
  );
  const treeList = trees.value;
  const sharedDifficulty = treeList.every((t) => t.startingDifficulty === treeList[0]?.startingDifficulty);
  const sharedCount = treeList.every((t) => t.skillCount === treeList[0]?.skillCount);
  const shared = sharedDifficulty && sharedCount && treeList.length > 0;

  return (
    <div className="home">
      {firstVisit ? (
        <FirstVisit aiAvailable={aiAvailable} />
      ) : (
        <>
          <h1 className="sr-only">Home</h1>
          {choice.kind === "continue" && resumable ? (
            <ContinuePanel adventure={resumable} view={choice.view} />
          ) : choice.kind === "all-conquered" ? (
            <AllConqueredPanel aiAvailable={aiAvailable} />
          ) : null}
        </>
      )}
      {/* On a first visit there is nothing to list, and the explanation says where to start. */}
      <AdventuresSection empty={firstVisit}>
        {!firstVisit && (
          <ul className="adv-list">
            {adventures.map((a) => (
              <li key={a.id} className="adv-row">
                <div className="adv-row-main">
                  <Link
                    href={`/adventures/${a.id}`}
                    className="adv-row-name underline"
                    aria-describedby={`progress-${a.id}`}
                  >
                    {a.name}
                  </Link>
                  {!goalRepeatsName(a.name, a.goal) && (
                    <p className="adv-row-goal" title={a.goal}>
                      {a.goal}
                    </p>
                  )}
                </div>
                <div className="adv-row-progress">
                  <progress
                    className="meter"
                    aria-label={`Completion of ${a.name}`}
                    value={a.completionPercentage}
                    max={100}
                  />
                  <span id={`progress-${a.id}`} className="mono">
                    <span aria-hidden="true">
                      {a.completedSkills}/{a.skillCount} Skills
                    </span>
                    <span className="sr-only">{progressText(a)}</span>
                  </span>
                </div>
                <div className="adv-row-meta">
                  {a.conquered && (
                    <span className="badge badge-completed" data-testid="conquered-badge">
                      <Trophy aria-hidden="true" size={16} />
                      Conquered
                    </span>
                  )}
                  <span data-testid="last-played">
                    Last played{" "}
                    <span className="adv-row-time">
                      <LocalTime iso={a.lastPlayedAt} />
                    </span>
                  </span>
                </div>
                <AdventureControls adventureId={a.id} name={a.name} />
              </li>
            ))}
          </ul>
        )}
      </AdventuresSection>
      {aiAvailable && goalSection}
      <section aria-labelledby="starter-trees-heading" className="home-section">
        <h2 id="starter-trees-heading">Starter Trees</h2>
        {shared ? (
          <p className="text-muted">
            Each tree has{" "}
            <span className="whitespace-nowrap">
              <span className="mono">{treeList[0].skillCount}</span> Skills
            </span>{" "}
            and starts at{" "}
            <span className="whitespace-nowrap">
              Starting Difficulty
              <TermTip term="Starting Difficulty" />
            </span>{" "}
            {treeList[0].startingDifficulty}.
          </p>
        ) : null}
        <ul className="starter-list">
          {treeList.map((t) => (
            <StarterTreeCard
              key={t.id}
              tree={t}
              showDetails={!shared}
            />
          ))}
        </ul>
      </section>
      {/* Without AI, the working path comes first. */}
      {!aiAvailable && goalSection}
    </div>
  );
}

/** Shown while the Learner has no Adventures: what this is and how it works. */
function FirstVisit({ aiAvailable }: { aiAvailable: boolean }) {
  const steps = [
    aiAvailable
      ? "Set a Goal, or pick a Starter Tree. Either gives you an Adventure: a Skill Tree of Skills to learn."
      : "Pick a Starter Tree to get an Adventure: a Skill Tree of Skills to learn. Building from a Goal needs AI, which is unavailable.",
    "Follow the Skill Tree. A Skill unlocks when the Skills it builds on are Completed.",
    "Complete Quests to earn XP, then beat the Boss Quest to conquer the Adventure.",
  ];
  return (
    <section aria-label="Welcome" className="home-section">
      <h1 className="text-balance">{APP_NAME} turns a Goal into a Skill Tree you work through</h1>
      <ol className="home-steps">
        {steps.map((text, i) => (
          <li key={text} className="home-step">
            <span className="home-step-number" aria-hidden="true">
              {i + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StarterTreeCard({
  tree,
  showDetails,
}: {
  tree: StarterTreeSummary;
  /** Whether the row says its own Starting Difficulty and Skill count (they differ between trees). */
  showDetails: boolean;
}) {
  const existing = tree.existingAdventure;
  return (
    <li className="starter-row">
      <form action={startAdventureAction} className="starter-row-form">
        <input type="hidden" name="starterTreeId" value={tree.id} />
        <div className="starter-row-main">
          <h3>{tree.title}</h3>
          <p className="text-sm text-muted">{tree.description}</p>
          {showDetails && (
            <p className="text-sm text-muted">
              Starting Difficulty: {tree.startingDifficulty} ·{" "}
              <span className="whitespace-nowrap">
                <span className="mono">{tree.skillCount}</span> Skills
              </span>
            </p>
          )}
        </div>
        {existing && <p className="text-sm text-muted">You have this tree</p>}
        <StartButton
          className="btn btn-secondary"
          label={existing ? `Start again ${tree.title}` : `Start ${tree.title}`}
        >
          {existing ? "Start again" : "Start"}
        </StartButton>
      </form>
    </li>
  );
}
