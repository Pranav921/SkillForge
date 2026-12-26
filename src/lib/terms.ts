/** The app's own words, explained where they appear. Meanings follow GLOSSARY.md. */
export const TERMS = {
  Adventure:
    "Something you are learning, laid out as a Skill Tree: connected Skills you work through step by step, with your progress saved.",
  "Starter Tree":
    "A ready-made set of Skills, each with something to read and something to do, that you can start right away without AI.",
  XP: "Experience points you earn by finishing Skills, plus a bonus for finishing a whole Adventure. If you remove an Adventure, its XP goes too.",
  Level:
    "Your overall rank. It goes up as you earn experience points, added together from all your Adventures.",
  "Starting Difficulty":
    "How hard your learning should start: pick Beginner if the topic is new to you, Intermediate if you know the basics, Advanced if experienced.",
  Tier: "How hard a Skill is compared with others in its Skill Tree, from 1 (easiest) to 3. Harder ones earn more experience points.",
  Verified: "You proved this Skill by passing its Quest.",
  "Self-reported":
    "You marked this Skill as done after doing its real-world task. SkillForge takes your word for it.",
  "Boss Quest":
    "An Adventure's grand finale: a Quest across what you learned, plus a bigger real-world task. It opens once you finish every Skill.",
} as const;

export type Term = keyof typeof TERMS;
