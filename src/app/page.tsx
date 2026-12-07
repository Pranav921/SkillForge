import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { progressText } from "@/domain/progress-text";
import { ACCOUNT_DELETED_MESSAGE } from "@/lib/account";
import { APP_NAME, pageTitle } from "@/lib/app-info";
import { getAiRuntime } from "@/server/ai/instance";
import { FAILURE_MESSAGES } from "@/server/ai/pipeline";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext } from "@/server/context";
import { getDashboard, type DashboardNextStep } from "@/server/use-cases/adventures";
import {
  listStarterTrees,
  type StarterTreeSummary,
} from "@/server/use-cases/starter-trees";
import { startAdventureAction } from "./actions";
import { AdventureControls } from "./adventure-controls";
import { AdventuresSection } from "./adventures-section";
import { GoalForm } from "./goal-form";
import { LocalDate, LocalTime } from "./local-time";
import { StartButton } from "./start-button";
import { TermTip } from "./term-tip";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return { title: (await getCurrentUser()) ? pageTitle("Your Adventures") : APP_NAME };
}

/** A Conquered Adventure has nothing to continue. */
const REVIEW_LABEL = "Review the Skill Tree";

function nextStepText(next: DashboardNextStep): string {
  switch (next.kind) {
    case "skill":
      return `Recommended next: ${next.skillName}`;
    case "boss":
      return "Recommended next: the Boss Quest";
    case "conquered":
      return "You conquered this Adventure.";
    case "none":
      return "";
  }
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex flex-1 flex-col gap-8 p-8">
      <Suspense fallback={<p>Loading…</p>}>
        <HomeBySignIn searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** The Dashboard for a signed-in Learner; otherwise a short public page. */
async function HomeBySignIn({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  if (!(await getCurrentUser())) {
    const deleted = (await searchParams).account === "deleted";
    return (
      <>
        {deleted && (
          <p role="status" className="card">
            {ACCOUNT_DELETED_MESSAGE}
          </p>
        )}
        <h1>{APP_NAME}</h1>
        <p className="-mt-4">
          Turn something you want to learn into an Adventure: a Skill Tree of Quests.
        </p>
        <Link href="/sign-in" className="btn btn-primary self-start">
          Sign in
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-balance">Learn one Quest at a time</h1>
      <Suspense fallback={<p>Loading Adventures…</p>}>
        <AdventuresDashboard />
      </Suspense>
    </>
  );
}

async function AdventuresDashboard() {
  await connection();
  const ctx = await getUseCaseContext();
  const [dashboard, trees] = await Promise.all([
    getDashboard(ctx),
    listStarterTrees(ctx),
  ]);
  if (!dashboard.ok) throw new Error(dashboard.error.message);
  if (!trees.ok) throw new Error(trees.error.message);
  const aiRuntime = await getAiRuntime();
  const aiAvailable = aiRuntime.status.available;
  const pausedMessage = aiRuntime.config.settings.disabled ? FAILURE_MESSAGES.ai_paused : undefined;
  const firstVisit = dashboard.value.adventures.length === 0;

  const goalSection = (
    <section
      aria-labelledby="goal-heading"
      className={`card flex flex-col ${aiAvailable ? "gap-4" : "gap-3"}`}
    >
      <h2 id="goal-heading">Build an Adventure from a Goal</h2>
      <GoalForm
        aiAvailable={aiAvailable}
        pausedMessage={pausedMessage}
        adventures={dashboard.value.adventures.map(({ id, name }) => ({ id, name }))}
      />
    </section>
  );

  return (
    <>
      {/* Pulled up under the h1, which it explains. */}
      {firstVisit ? (
        <Welcome aiAvailable={aiAvailable} />
      ) : (
        <p className="-mt-6 text-muted">
          Work through an Adventure&apos;s Skill Tree, earn XP and beat its Boss Quest.
        </p>
      )}
      {/* On a first visit there is nothing to list, and the welcome says where to start. */}
      <AdventuresSection empty={firstVisit}>
        {!firstVisit && (
          // Each card keeps its own height, so opening Rename leaves its neighbour as it is.
          <ul className="grid items-start gap-4 md:grid-cols-2">
            {dashboard.value.adventures.map((a) => (
              <li key={a.id} className="card flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/adventures/${a.id}`} className="text-lg font-semibold underline">
                    {a.name}
                  </Link>
                  {a.conquered && (
                    <span
                      data-testid="conquered-badge"
                      className="badge badge-completed"
                    >
                      <Trophy aria-hidden="true" size={16} />
                      Conquered
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <progress
                    className="meter"
                    aria-label={`Completion of ${a.name}`}
                    value={a.completionPercentage}
                    max={100}
                  />
                  <p className="text-sm">
                    {progressText(a)}
                  </p>
                </div>
                <p className="text-sm text-muted">
                  Started <LocalDate iso={a.startedAt} />
                </p>
                <p className="text-sm text-muted" data-testid="last-played">
                  Last played <LocalTime iso={a.lastPlayedAt} />
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-3">
                  <Link
                    href={`/adventures/${a.id}`}
                    className="btn btn-primary"
                    aria-label={
                      a.conquered ? `${REVIEW_LABEL}: ${a.name}` : `Continue ${a.name}`
                    }
                    aria-describedby={`next-${a.id}`}
                  >
                    {a.conquered ? REVIEW_LABEL : "Continue"}
                    <ArrowRight aria-hidden="true" size={16} />
                  </Link>
                  <p id={`next-${a.id}`} className="min-w-0 flex-1 basis-40">
                    {nextStepText(a.next)}
                  </p>
                </div>
                <AdventureControls adventureId={a.id} name={a.name} />
              </li>
            ))}
          </ul>
        )}
      </AdventuresSection>
      {aiAvailable && goalSection}
      <section aria-labelledby="starter-trees-heading" className="flex flex-col gap-4">
        <h2 id="starter-trees-heading">Starter Trees</h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {trees.value.map((t, index) => (
            <StarterTreeCard
              key={t.id}
              tree={t}
              explain={index === 0}
              primary={firstVisit}
              conquered={dashboard.value.adventures.some(
                (a) => a.conquered && a.id === t.existingAdventure?.id,
              )}
            />
          ))}
        </ul>
      </section>
      {/* Without AI, the working path comes first. */}
      {!aiAvailable && goalSection}
    </>
  );
}

/** Shown while the Learner has no Adventures: what this is and how it works. */
function Welcome({ aiAvailable }: { aiAvailable: boolean }) {
  return (
    // Tighter on a phone, so the first Start button fits in the window.
    <section aria-label="Welcome" className="welcome card -mt-4 flex flex-col gap-3 max-sm:-mt-5 max-sm:gap-2">
      <p className="text-lg">
        {APP_NAME} turns something you want to learn into an{" "}
        {/* The help button follows the punctuation, so none of it wraps alone. */}
        <span className="whitespace-nowrap">
          Adventure:
          <TermTip term="Adventure" />
        </span>{" "}
        a Skill Tree that you unlock as you go.
      </p>
      <ol className="grid list-decimal gap-2 pl-5 md:grid-cols-3 md:gap-8">
        <li>
          Choose a{" "}
          <span className="whitespace-nowrap">
            Starter Tree{!aiAvailable && "."}
            <TermTip term="Starter Tree" />
          </span>{" "}
          {aiAvailable
            ? "or describe a Goal."
            : "Building from a Goal needs AI, which is unavailable."}
        </li>
        <li>
          Each Skill has a Lesson and a Quest. Passing earns{" "}
          <span className="whitespace-nowrap">
            XP
            <TermTip term="XP" />
          </span>{" "}
          and unlocks the next Skills.
        </li>
        <li>
          Beat the{" "}
          <span className="whitespace-nowrap">
            Boss Quest
            <TermTip term="Boss Quest" />
          </span>{" "}
          to conquer the Adventure.
        </li>
      </ol>
    </section>
  );
}

function StarterTreeCard({
  tree,
  primary,
  conquered,
  explain,
}: {
  tree: StarterTreeSummary;
  /** Whether this card explains Starting Difficulty: one card does it for all. */
  explain: boolean;
  /** Whether the Learner's existing Adventure from this tree is Conquered. */
  conquered: boolean;
  /** False once the Learner has Adventures: their Continue is the strongest action. */
  primary: boolean;
}) {
  const existing = tree.existingAdventure;
  return (
    <li className="card">
      <form action={startAdventureAction} className="flex h-full flex-col gap-3">
        <input type="hidden" name="starterTreeId" value={tree.id} />
        <h3>{tree.title}</h3>
        <p>{tree.description}</p>
        <p className="text-sm text-muted">
          <span className="starter-term whitespace-nowrap">
            Starting Difficulty
            {explain && <TermTip term="Starting Difficulty" />}:
          </span>{" "}
          {tree.startingDifficulty} · {tree.skillCount} Skills
        </p>
        {existing && (
          <p id={`owned-${tree.id}`} className="text-sm font-semibold">
            You already have this: {existing.name}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-3">
          {existing && (
            <Link
              href={`/adventures/${existing.id}`}
              className="btn btn-secondary"
              aria-label={
                conquered ? `${REVIEW_LABEL}: ${existing.name}` : `Continue ${existing.name}`
              }
              aria-describedby={`owned-${tree.id}`}
            >
              {conquered ? REVIEW_LABEL : "Continue"}
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          )}
          <StartButton className={primary ? "btn btn-primary" : "btn btn-secondary"}>
            Start {tree.title}
            {existing ? " again" : ""}
          </StartButton>
        </div>
      </form>
    </li>
  );
}
