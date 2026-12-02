import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Mirrors migrations/*.sql. Migrations are hand-written; schema-drift.test.ts
// fails if the two disagree. XP and Level are never stored (computed from
// Completions by the domain rules).

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

export const learner = sqliteTable("learner", {
  id: text("id").primaryKey().notNull(),
  createdAt: timestamp("created_at").notNull(),
});

export const adventure = sqliteTable("adventure", {
  id: text("id").primaryKey().notNull(),
  learnerId: text("learner_id")
    .notNull()
    .references(() => learner.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  goal: text("goal").notNull(),
  startingDifficulty: text("starting_difficulty", {
    enum: ["Beginner", "Intermediate", "Advanced"],
  }).notNull(),
  background: text("background"),
  /** A Starter Tree id, or "generated". */
  source: text("source").notNull(),
  createdAt: timestamp("created_at").notNull(),
  lastPlayedAt: timestamp("last_played_at").notNull(),
});

export const skill = sqliteTable(
  "skill",
  {
    id: text("id").primaryKey().notNull(),
    adventureId: text("adventure_id")
      .notNull()
      .references(() => adventure.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    objectives: text("objectives", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    tier: integer("tier").notNull(),
    questType: text("quest_type", {
      enum: ["knowledge", "practical"],
    }).notNull(),
    contentState: text("content_state", {
      enum: ["not_generated", "generated"],
    }).notNull(),
  },
  (t) => [unique().on(t.adventureId, t.position)],
);

export const prerequisite = sqliteTable(
  "prerequisite",
  {
    skillId: text("skill_id")
      .notNull()
      .references(() => skill.id, { onDelete: "cascade" }),
    prerequisiteSkillId: text("prerequisite_skill_id")
      .notNull()
      .references(() => skill.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.skillId, t.prerequisiteSkillId] })],
);

export const lesson = sqliteTable("lesson", {
  skillId: text("skill_id")
    .primaryKey()
    .notNull()
    .references(() => skill.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  searchPhrases: text("search_phrases", { mode: "json" })
    .$type<string[]>()
    .notNull(),
  links: text("links", { mode: "json" }).$type<
    { title: string; url: string }[]
  >(),
});

export const questVersion = sqliteTable(
  "quest_version",
  {
    id: text("id").primaryKey().notNull(),
    skillId: text("skill_id")
      .notNull()
      .references(() => skill.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: text("content", { mode: "json" }).$type<unknown>().notNull(),
    isCurrent: integer("is_current", { mode: "boolean" }).notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (t) => [
    unique().on(t.skillId, t.version),
    uniqueIndex("quest_version_current_idx")
      .on(t.skillId)
      .where(sql`${t.isCurrent} = 1`),
  ],
);

export const bossQuest = sqliteTable("boss_quest", {
  adventureId: text("adventure_id")
    .primaryKey()
    .notNull()
    .references(() => adventure.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  capstoneTask: text("capstone_task").notNull(),
});

export const bossQuestVersion = sqliteTable(
  "boss_quest_version",
  {
    id: text("id").primaryKey().notNull(),
    adventureId: text("adventure_id")
      .notNull()
      .references(() => bossQuest.adventureId, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: text("content", { mode: "json" }).$type<unknown>().notNull(),
    isCurrent: integer("is_current", { mode: "boolean" }).notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (t) => [
    unique().on(t.adventureId, t.version),
    uniqueIndex("boss_quest_version_current_idx")
      .on(t.adventureId)
      .where(sql`${t.isCurrent} = 1`),
  ],
);

export const attempt = sqliteTable("attempt", {
  id: text("id").primaryKey().notNull(),
  skillId: text("skill_id")
    .notNull()
    .references(() => skill.id, { onDelete: "cascade" }),
  questVersionId: text("quest_version_id")
    .notNull()
    .references(() => questVersion.id, { onDelete: "cascade" }),
  shownOrder: text("shown_order", { mode: "json" }).$type<unknown>().notNull(),
  chosenOptions: text("chosen_options", { mode: "json" })
    .$type<unknown>()
    .notNull(),
  score: integer("score").notNull(),
  passed: integer("passed", { mode: "boolean" }).notNull(),
  createdAt: timestamp("created_at").notNull(),
});

/** An Attempt at the Boss Quest's knowledge part. */
export const bossAttempt = sqliteTable("boss_attempt", {
  id: text("id").primaryKey().notNull(),
  adventureId: text("adventure_id")
    .notNull()
    .references(() => bossQuest.adventureId, { onDelete: "cascade" }),
  bossQuestVersionId: text("boss_quest_version_id")
    .notNull()
    .references(() => bossQuestVersion.id, { onDelete: "cascade" }),
  shownOrder: text("shown_order", { mode: "json" }).$type<unknown>().notNull(),
  chosenOptions: text("chosen_options", { mode: "json" })
    .$type<unknown>()
    .notNull(),
  score: integer("score").notNull(),
  passed: integer("passed", { mode: "boolean" }).notNull(),
  createdAt: timestamp("created_at").notNull(),
});

export const completion = sqliteTable("completion", {
  id: text("id").primaryKey().notNull(),
  skillId: text("skill_id")
    .notNull()
    .unique()
    .references(() => skill.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["verified", "self_reported"] }).notNull(),
  reflection: text("reflection"),
  completedAt: timestamp("completed_at").notNull(),
});

export const bossPartCompletion = sqliteTable(
  "boss_part_completion",
  {
    id: text("id").primaryKey().notNull(),
    adventureId: text("adventure_id")
      .notNull()
      .references(() => bossQuest.adventureId, { onDelete: "cascade" }),
    part: text("part", { enum: ["knowledge", "capstone"] }).notNull(),
    /** Only the capstone part has one. */
    reflection: text("reflection"),
    completedAt: timestamp("completed_at").notNull(),
  },
  (t) => [unique().on(t.adventureId, t.part)],
);

export const aiCallCounter = sqliteTable("ai_call_counter", {
  /** UTC day, YYYY-MM-DD. */
  day: text("day").primaryKey().notNull(),
  calls: integer("calls").notNull(),
});

/**
 * One provider call that returned a response. Numbers and fixed names only:
 * never prompt, response or Learner text.
 */
export const aiUsage = sqliteTable("ai_usage", {
  id: text("id").primaryKey().notNull(),
  createdAt: timestamp("created_at").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  callKind: text("call_kind", {
    enum: ["outline", "skillContent", "bossQuest"],
  }).notNull(),
  /** Null when the provider reported none. */
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  /** Null when no price is configured or the tokens are unknown. */
  estimatedCostUsd: real("estimated_cost_usd"),
});
