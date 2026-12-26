# SkillForge

SkillForge turns something a person wants to learn into a game-like tree of Skills, each with a Lesson and a Quest, where completing Quests earns XP and unlocks further Skills.

## Adventures and trees

**Learner**:
The person using SkillForge, whose XP and Level span all of their Adventures. Each signed-in account is one Learner.
_Avoid_: User, player, account

**Adventure**:
One learning Goal the Learner is pursuing, together with its Starting Difficulty, optional background, Skill Tree and progress.
_Avoid_: Learning path, path, course

**Goal**:
The thing the Learner wants to learn, stated in their own words when starting an Adventure (for example "guitar" or "AI engineering").
_Avoid_: Topic, subject

**Starting Difficulty**:
The level the Learner chooses for an Adventure: Beginner, Intermediate or Advanced.
_Avoid_: Difficulty (on its own), level

**Skill Tree**:
The directed graph of Skills inside one Adventure, connected by Prerequisites. The interface shows it in two views, the Map and the List.
_Avoid_: Graph (on its own), learning path

**Skill**:
One unit of learning in a Skill Tree, with learning objectives, a Lesson, a Quest and a Tier.
_Avoid_: Node, topic, lesson

**Prerequisite**:
A Skill that must be Completed before another Skill becomes Available. A Skill needs all of its Prerequisites; there are no "any one of" choices.
_Avoid_: Dependency, requirement

**Tier**:
A Skill's relative difficulty within its tree, from 1 to 3, which fixes the XP it is worth.
_Avoid_: Difficulty, level

**Lesson**:
The short explanation a Learner reads for a Skill before attempting its Quest, with suggested search phrases for further study.
_Avoid_: Content, guide, article

**Starter Tree**:
A predefined, hand-checked Skill Tree, complete with Lessons and Quests, that an Adventure can be started from without AI.
_Avoid_: Fallback tree, template, preset

## Quests

**Quest**:
The challenge attached to a Skill. Every Skill has exactly one.
_Avoid_: Challenge, exercise, task

**Knowledge Quest**:
A Quest made of a short multiple-choice quiz that is passed by scoring at least the pass mark.
_Avoid_: Quiz (as the name of the Quest), test

**Practical Quest**:
A Quest made of a real-world task that the Learner reports as done, optionally with a reflection.
_Avoid_: Exercise, assignment

**Boss Quest**:
The final Quest of an Adventure, unlocked once every Skill is Completed, combining a cumulative knowledge part and a capstone practical part.
_Avoid_: Final challenge, final exam

**Rationale**:
A one-line explanation attached to each option of a Knowledge Quest question, saying why that option is right or wrong. A wrong option's Rationale never reveals which option is correct.
_Avoid_: Explanation, hint

**Attempt**:
One submitted try at a Knowledge Quest, recording the answers and score against the exact questions that were shown.
_Avoid_: Try, submission

**Regeneration**:
Replacing the Quest of an uncompleted Skill with newly generated questions or tasks. Earlier Attempts stay tied to the Quest they were made against.
_Avoid_: Reroll, refresh

## Progression

**Skill state**:
Whether a Skill is Locked (some Prerequisite not yet Completed), Available (ready to attempt) or Completed.

**Completion**:
The fact that a Skill's Quest has been done, recorded at most once per Skill. A Completion is either **Verified** (a Knowledge Quest was passed) or **Self-reported** (a Practical Quest was reported done).
_Avoid_: Finish, pass (for Practical Quests)

**XP**:
Experience points, earned only through Completions and Conquering. Removing an Adventure removes the XP it earned.
_Avoid_: Points, score

**Level**:
The Learner's rank, determined by their total XP across all Adventures.
_Avoid_: Rank, tier

**Conquered**:
The state of an Adventure whose Boss Quest has been finished in both its parts.
_Avoid_: Completed (for Adventures), finished
