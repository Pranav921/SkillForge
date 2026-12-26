import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { nextStep } from "@/domain/next-step";
import type { AdventureView, DashboardAdventure } from "@/server/use-cases/adventures";
import { TreeMiniature } from "./tree-miniature";
import { canDrawMiniature } from "./miniature-limit";
import { goalRepeatsName } from "./goal-line";

/**
 * Where the Learner left off: the most recently played Adventure that is not yet Conquered,
 * its real Skill Tree in miniature, its progress, and the one thing to do next.
 */
export function ContinuePanel({
  adventure,
  view,
}: {
  adventure: DashboardAdventure;
  view: AdventureView;
}) {
  const step = nextStep({
    skills: view.skills,
    bossState: view.bossQuest.state,
    conquered: view.adventure.conquered,
  });
  const skill = step.kind === "skill" ? view.skills.find((s) => s.id === step.skillId) : undefined;
  const base = `/adventures/${adventure.id}`;
  let action: { label: string; href: string; next: string };
  if (step.kind === "boss") {
    action = {
      label: "Play the Boss Quest",
      href: `${base}/boss`,
      next: "Recommended next: the Boss Quest",
    };
  } else if (skill) {
    action = {
      label: `Continue: ${skill.name}`,
      href: `${base}?skill=${encodeURIComponent(skill.id)}`,
      next: `Recommended next: ${skill.name}`,
    };
  } else {
    action = { label: "Open the Skill Tree", href: base, next: "" };
  }
  const states = Object.fromEntries(view.skills.map((s) => [s.id, s.state]));
  return (
    <section aria-label="Continue" className="card continue-panel" data-testid="continue-panel">
      <div className="continue-text">
        <p className="continue-eyebrow">Where you left off</p>
        <h2 className="break-words">{adventure.name}</h2>
        {!goalRepeatsName(adventure.name, adventure.goal) && (
          <p className="continue-goal">{adventure.goal}</p>
        )}
        <div className="flex flex-col gap-1">
          <progress
            className="meter"
            aria-label={`Completion of ${adventure.name}`}
            value={adventure.completionPercentage}
            max={100}
          />
          <p className="mono text-sm">
            {adventure.completedSkills}/{adventure.skillCount} Skills
            <span className="sr-only"> ({adventure.completionPercentage}% complete)</span>
          </p>
        </div>
        {action.next && (
          <p id="continue-next" className="text-sm text-muted">
            {action.next}
          </p>
        )}
        <div>
          <Link
            href={action.href}
            className="btn btn-primary"
            aria-describedby={action.next ? "continue-next" : undefined}
          >
            {action.label}
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
      </div>
      {canDrawMiniature(view.skills.length) && (
        <TreeMiniature
          skills={view.skills}
          states={states}
          bossState={view.bossQuest.state}
          label={`Skill Tree of ${adventure.name}: ${adventure.completedSkills} of ${adventure.skillCount} Skills Completed`}
        />
      )}
    </section>
  );
}

/** Every Adventure is Conquered: say so and point to a new one. */
export function AllConqueredPanel({ aiAvailable = true }: { aiAvailable?: boolean }) {
  return (
    <section aria-label="Continue" className="card flex flex-col gap-3" data-testid="continue-panel">
      <h2 className="flex items-center gap-2">
        <Trophy aria-hidden="true" size={20} />
        Every Adventure is Conquered
      </h2>
      <p className="text-muted">
        {aiAvailable
          ? "Build a new one from a Goal, or start a Starter Tree, below."
          : "Start a Starter Tree, below."}
      </p>
      <div>
        <a
          href={aiAvailable ? "#new-adventure" : "#starter-trees-heading"}
          className="btn btn-primary"
        >
          New Adventure
          <ArrowRight aria-hidden="true" size={16} />
        </a>
      </div>
    </section>
  );
}
