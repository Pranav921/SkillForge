import Image from "next/image";
import Link from "next/link";
import { ACCOUNT_DELETED_MESSAGE } from "@/lib/account";
import { APP_NAME } from "@/lib/app-info";
import aiLesson from "../../docs/screenshots/ai-lesson.png";
import bossVictory from "../../docs/screenshots/boss-victory.png";
import quizResult from "../../docs/screenshots/quiz-result.png";
import skillTreeGraph from "../../docs/screenshots/skill-tree-graph.png";
import { SkillGraph } from "./adventures/[adventureId]/skill-tree-views";
import { DEMO_SKILL_BASE, exampleAdventure } from "./demo/example";

const REPOSITORY_URL = "https://github.com/Pranav921/SkillForge";

const STEPS = [
  ["Goal", "Say what you want to learn, or pick a hand-written Starter Tree."],
  ["Skill Tree", "You get an Adventure: Skills that unlock in Prerequisite order."],
  ["Lessons and Quests", "Each Skill teaches with a Lesson and checks you with a Quest."],
  ["XP, Levels, Boss Quest", "Earn XP, level up, then beat the Boss Quest to conquer it."],
];

/** Each is cropped to its content (in screenshot pixels, 4:3), so its text stays readable. */
const SCREENSHOTS = [
  {
    image: skillTreeGraph,
    alt: "A Python Basics Skill Tree with one Available Skill above Locked Skills",
    caption: "Skills unlock in Prerequisite order",
    crop: { x: 336, y: 320, width: 768 },
  },
  {
    image: aiLesson,
    alt: "An AI-written Lesson with its learning objectives and a notice about mistakes",
    caption: "An AI-written Lesson",
    crop: { x: 432, y: 416, width: 576 },
  },
  {
    image: quizResult,
    alt: "A Knowledge Quest result explaining why each chosen answer was incorrect",
    caption: "A Knowledge Quest explains wrong answers",
    crop: { x: 432, y: 24, width: 576 },
  },
  {
    image: bossVictory,
    alt: "A conquered Boss Quest awarding bonus XP and a new Level",
    caption: "Conquering the Boss Quest",
    crop: { x: 432, y: 372, width: 576 },
  },
];

/** `/` for a signed-out visitor. Static: no session, database or AI. */
export function Landing({ deleted }: { deleted: boolean }) {
  const example = exampleAdventure();
  return (
    <>
      {deleted && (
        <p role="status" className="card">
          {ACCOUNT_DELETED_MESSAGE}
        </p>
      )}
      <div className="landing-hero">
        <div className="flex flex-col items-start gap-4">
          <h1 className="landing-title">{APP_NAME}</h1>
          <p className="text-xl text-balance">
            {APP_NAME} turns something you want to learn into an RPG-style Skill Tree of Lessons and
            Quests that you unlock as you go.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-in" className="btn btn-primary">
              Sign in to start
            </Link>
            <Link href="/demo" className="btn btn-secondary">
              Explore an example
            </Link>
          </div>
        </div>
        <section aria-labelledby="example-heading" className="card landing-graph">
          <h2 id="example-heading">Example Skill Tree: {example.name}</h2>
          <div className="landing-graph-slot">
            <SkillGraph
              embedded
              adventureId="demo"
              readOnlyBase={DEMO_SKILL_BASE}
              adventureName={example.name}
              progress={example.progress}
              skills={example.skills}
              boss={{ name: example.boss.name, state: example.boss.state, conquered: false }}
              nextSkillId={example.nextSkill?.id}
              hasNextStep
              legendSlot={null}
            />
          </div>
        </section>
      </div>

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading">How a personalized Skill Tree works</h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="card flex flex-col gap-2">
              <h3>
                {i + 1}. {title}
              </h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <section aria-labelledby="progression-heading" className="card flex flex-col gap-2">
          <h2 id="progression-heading">RPG-style progression</h2>
          <p>
            Passing a Quest Completes its Skill, awards XP and unlocks what comes next. Your XP adds
            up to a Level, and every Adventure ends in a Boss Quest.
          </p>
        </section>
        <section aria-labelledby="written-heading" className="card flex flex-col gap-2">
          <h2 id="written-heading">AI-written Lessons and Quests</h2>
          <p>
            For your own Goal, AI writes the Skill Tree, then each Lesson and Quest as you reach it,
            shaped by your background and Starting Difficulty.
          </p>
        </section>
        <section aria-labelledby="chatbot-heading" className="card flex flex-col gap-2">
          <h2 id="chatbot-heading">Why it isn&apos;t a chatbot</h2>
          <p>
            The AI fills a structure. The code owns the rules: what unlocks, how Quests are graded
            and how much XP you earn. Content is validated before it is saved.
          </p>
        </section>
      </div>

      <section aria-labelledby="screens-heading" className="flex flex-col gap-4">
        <h2 id="screens-heading">A look inside</h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {SCREENSHOTS.map(({ image, alt, caption, crop }) => (
            <li key={alt}>
              <figure className="flex flex-col gap-2">
                <div className="landing-shot-frame">
                  <Image
                    src={image}
                    alt={alt}
                    // Every screenshot is this size; unit tests import them as bare paths.
                    width={1440}
                    height={900}
                    sizes="(min-width: 48rem) 90rem, 250vw"
                    className="landing-shot"
                    style={{
                      width: `${(1440 / crop.width) * 100}%`,
                      left: `${(-crop.x / crop.width) * 100}%`,
                      top: `${(-crop.y / (crop.width * 0.75)) * 100}%`,
                    }}
                  />
                </div>
                <figcaption>{caption}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="limits-heading" className="flex flex-col gap-3">
        <h2 id="limits-heading">AI content has limits</h2>
        <p>
          AI-written content can contain mistakes, so check important facts against a trusted source.
          Starter Trees are hand-written.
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
    </>
  );
}
