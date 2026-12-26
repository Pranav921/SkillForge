import Link from "next/link";
import { BookOpen, GitBranch, LockOpen, Star } from "lucide-react";
import { directUnlocks } from "@/domain/skill-path";
import { ACCOUNT_DELETED_MESSAGE } from "@/lib/account";
import { skillActionLabel, skillStateLine } from "./adventures/[adventureId]/tree/view-model";
import { StateIcon } from "./adventures/[adventureId]/tree/state-icon";
import { exampleAdventure } from "./demo/example";
import { Message } from "./message";
import { LandingTree } from "./landing-tree";
import { ReadingSkill } from "./reading-skill";

const REPOSITORY_URL = "https://github.com/Pranav921/SkillForge";

const STEPS = [
  ["Set a Goal", "Say what you want to learn, or pick a hand-written Starter Tree."],
  ["Follow the Skill Tree", "Skills unlock in Prerequisite order as you Complete the ones before."],
  ["Complete Quests", "Each Skill has a Lesson and a Quest. Passing awards XP, and XP adds up to Levels."],
];

/** `/` for a signed-out visitor. Static: no session, database or AI. */
export function Landing({ deleted }: { deleted: boolean }) {
  const example = exampleAdventure();
  const boss = {
    name: example.boss.name,
    description: example.boss.description,
    state: example.boss.state,
    conquered: false,
    knowledgeDone: false,
    capstoneDone: false,
  };
  // A real Skill that has Prerequisites, so every label below has something to say.
  const sample = example.skills.find((s) => s.prerequisites.length > 0) ?? example.skills[0];
  const needs = sample.prerequisites
    .map((id) => example.skills.find((s) => s.id === id)?.name)
    .filter(Boolean)
    .join(", ");
  const unlockNames = directUnlocks(example.skills, sample.id).map((s) => s.name);
  const unlocks =
    unlockNames.length > 1
      ? `${unlockNames.slice(0, -1).join(", ")} and ${unlockNames[unlockNames.length - 1]}`
      : unlockNames.join("");

  return (
    <div className="landing">
      {deleted && (
        <Message tone="info" live="status" title="Account deleted">
          {ACCOUNT_DELETED_MESSAGE}
        </Message>
      )}
      <section aria-label="What SkillForge does" className="landing-hero">
        <h1 className="landing-title text-balance">
          Turn a Goal into a Skill{"\u00a0"}Tree of Lessons and Quests
        </h1>
        <p className="landing-lede">
          Say what you want to learn and SkillForge lays it out as Skills that unlock in order, each
          with a Lesson to read and a Quest to pass.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/sign-in" className="btn btn-primary">
            Sign in to start
          </Link>
          <Link href="/demo" className="btn btn-secondary">
            Explore the demo
          </Link>
        </div>
      </section>

      <section aria-labelledby="example-heading" className="landing-example">
        <div className="landing-example-head">
          <h2 id="example-heading">Example Skill Tree: {example.name}</h2>
          <p className="text-muted">Read-only. Select a Skill to look inside.</p>
        </div>
        <LandingTree skills={example.skills} boss={boss} nextSkillId={example.nextSkill?.id} />
      </section>

      <section aria-labelledby="how-heading" className="landing-section">
        <h2 id="how-heading">How it works</h2>
        <ol className="landing-steps">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <h3>
                {i + 1}. {title}
              </h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p className="landing-measure">
          Every Adventure ends in a Boss Quest. Beat it and the Adventure is Conquered.
        </p>
      </section>

      <section aria-labelledby="read-heading" className="landing-section">
        <h2 id="read-heading">Reading a Skill</h2>
        <ReadingSkill
          skills={example.skills}
          boss={boss}
          nextSkillId={example.nextSkill?.id}
          sampleId={sample.id}
          nodeLabels={
            <>
              <li>
                <StateIcon state={sample.state} />
                <span>
                  <strong>{skillStateLine(sample, false)}.</strong> A Skill unlocks when the Skills
                  it needs are Completed.
                </span>
              </li>
              <li>
                <Star aria-hidden="true" size={16} />
                <span>
                  <strong>
                    Tier {sample.tier} · {sample.xp} XP.
                  </strong>{" "}
                  Higher Tiers are harder and award more XP.
                </span>
              </li>
            </>
          }
          inspectorLabels={
            <>
              <li data-part="action">
                <BookOpen aria-hidden="true" size={16} />
                <span>
                  <strong>{skillActionLabel(sample, true)}</strong> opens its Lesson and Quest.
                </span>
              </li>
              <li data-part="needs">
                <GitBranch aria-hidden="true" size={16} />
                <span>
                  <strong>Needs:</strong> {needs}.
                </span>
              </li>
              <li data-part="unlocks">
                <LockOpen aria-hidden="true" size={16} />
                <span>
                  <strong>Unlocks:</strong> {unlocks}.
                </span>
              </li>
            </>
          }
        />
      </section>

      <div className="landing-closing">
      <section aria-labelledby="chatbot-heading" className="landing-section">
        <h2 id="chatbot-heading">Why it isn&apos;t a chatbot</h2>
        <p>
          The AI fills a structure. The code owns the rules: what unlocks, how Quests are graded and
          how much XP you earn.
        </p>
        <p>Content is validated before it is saved.</p>
      </section>

      <section aria-labelledby="limits-heading" className="landing-section">
        <h2 id="limits-heading">AI content has limits</h2>
        <p>
          For your own Goal, AI writes the Skill Tree, then each Lesson and Quest as you reach it,
          shaped by your background and Starting Difficulty.
        </p>
        <p>
          AI-written content can contain mistakes, so check important facts against a trusted
          source. Starter Trees are hand-written.
        </p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          <li>
            <Link href="/demo" className="underline">
              Example Adventure
            </Link>
          </li>
          <li>
            <Link href="/privacy" className="underline">
              How your data is handled
            </Link>
          </li>
          <li>
            <a href={REPOSITORY_URL} className="underline">
              Source code on GitHub
            </a>
          </li>
        </ul>
      </section>
      </div>
    </div>
  );
}
