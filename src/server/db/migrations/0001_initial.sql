-- Initial schema. Hand-written; src/server/db/schema.ts mirrors it and
-- schema-drift.test.ts fails if the two disagree.
-- XP and Level are never stored: they are computed from Completions.

CREATE TABLE learner (
  id text NOT NULL PRIMARY KEY,
  created_at integer NOT NULL
);

CREATE TABLE adventure (
  id text NOT NULL PRIMARY KEY,
  learner_id text NOT NULL REFERENCES learner (id) ON DELETE CASCADE,
  name text NOT NULL,
  goal text NOT NULL,
  starting_difficulty text NOT NULL
    CHECK (starting_difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  background text,
  source text NOT NULL,
  created_at integer NOT NULL,
  last_played_at integer NOT NULL
);
CREATE INDEX adventure_learner_idx ON adventure (learner_id);

CREATE TABLE skill (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES adventure (id) ON DELETE CASCADE,
  position integer NOT NULL,
  name text NOT NULL,
  description text NOT NULL,
  objectives text NOT NULL,
  tier integer NOT NULL CHECK (tier BETWEEN 1 AND 3),
  quest_type text NOT NULL CHECK (quest_type IN ('knowledge', 'practical')),
  content_state text NOT NULL CHECK (content_state IN ('not_generated', 'generated')),
  UNIQUE (adventure_id, position)
);

CREATE TABLE prerequisite (
  skill_id text NOT NULL REFERENCES skill (id) ON DELETE CASCADE,
  prerequisite_skill_id text NOT NULL REFERENCES skill (id) ON DELETE CASCADE,
  PRIMARY KEY (skill_id, prerequisite_skill_id),
  CHECK (skill_id <> prerequisite_skill_id)
);

CREATE TABLE lesson (
  skill_id text NOT NULL PRIMARY KEY REFERENCES skill (id) ON DELETE CASCADE,
  body text NOT NULL,
  search_phrases text NOT NULL,
  links text
);

CREATE TABLE quest_version (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL REFERENCES skill (id) ON DELETE CASCADE,
  version integer NOT NULL,
  content text NOT NULL,
  is_current integer NOT NULL,
  created_at integer NOT NULL,
  UNIQUE (skill_id, version)
);
CREATE UNIQUE INDEX quest_version_current_idx ON quest_version (skill_id) WHERE is_current = 1;

CREATE TABLE boss_quest (
  adventure_id text NOT NULL PRIMARY KEY REFERENCES adventure (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL,
  capstone_task text NOT NULL
);

CREATE TABLE boss_quest_version (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES boss_quest (adventure_id) ON DELETE CASCADE,
  version integer NOT NULL,
  content text NOT NULL,
  is_current integer NOT NULL,
  created_at integer NOT NULL,
  UNIQUE (adventure_id, version)
);
CREATE UNIQUE INDEX boss_quest_version_current_idx ON boss_quest_version (adventure_id) WHERE is_current = 1;

CREATE TABLE attempt (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL REFERENCES skill (id) ON DELETE CASCADE,
  quest_version_id text NOT NULL REFERENCES quest_version (id) ON DELETE CASCADE,
  shown_order text NOT NULL,
  chosen_options text NOT NULL,
  score integer NOT NULL,
  passed integer NOT NULL,
  created_at integer NOT NULL
);
CREATE INDEX attempt_skill_idx ON attempt (skill_id);

-- At most one Completion per Skill.
CREATE TABLE completion (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL UNIQUE REFERENCES skill (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('verified', 'self_reported')),
  reflection text,
  completed_at integer NOT NULL
);

-- At most one completion per Boss Quest part.
CREATE TABLE boss_part_completion (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES boss_quest (adventure_id) ON DELETE CASCADE,
  part text NOT NULL CHECK (part IN ('knowledge', 'capstone')),
  completed_at integer NOT NULL,
  UNIQUE (adventure_id, part)
);

-- One row per UTC day (YYYY-MM-DD).
CREATE TABLE ai_call_counter (
  day text NOT NULL PRIMARY KEY,
  calls integer NOT NULL
);
