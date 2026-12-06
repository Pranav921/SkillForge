-- PostgreSQL baseline. It consolidates the SQLite migrations 0001-0003 (which
-- stay in ../migrations for the SQLite app until ticket 02) and adds Learner
-- ownership, the least-privileged application role and row-level security.
-- Hand-written; run by `npm run db:migrate` as the owner/admin role, never at
-- request time and never by the application.
--
-- Changes from the SQLite schema, and only these:
--   * everything lives in the dedicated schema `skillforge`
--   * ids stay text (UUID strings); timestamps are timestamptz; JSON columns are
--     jsonb; booleans are boolean; ai_usage.estimated_cost_usd is numeric
--   * the partial unique indexes use `WHERE is_current`
--   * boss_part_completion.seq (identity) replaces SQLite's rowid ordering
--   * learner.id holds the Supabase Auth user id; learner stores no personal data
--   * ai_usage.learner_id (nullable, ON DELETE SET NULL) for global accounting
--   * indexes on the foreign-key columns that ownership checks use
--
-- XP and Level are never stored: they are computed from Completions.

CREATE SCHEMA IF NOT EXISTS skillforge;

CREATE TABLE skillforge.learner (
  id text NOT NULL PRIMARY KEY,
  created_at timestamptz NOT NULL
);

CREATE TABLE skillforge.adventure (
  id text NOT NULL PRIMARY KEY,
  learner_id text NOT NULL REFERENCES skillforge.learner (id) ON DELETE CASCADE,
  name text NOT NULL,
  goal text NOT NULL,
  starting_difficulty text NOT NULL
    CHECK (starting_difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  background text,
  source text NOT NULL,
  created_at timestamptz NOT NULL,
  last_played_at timestamptz NOT NULL
);
CREATE INDEX adventure_learner_idx ON skillforge.adventure (learner_id);

CREATE TABLE skillforge.skill (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES skillforge.adventure (id) ON DELETE CASCADE,
  position integer NOT NULL,
  name text NOT NULL,
  description text NOT NULL,
  objectives jsonb NOT NULL,
  tier integer NOT NULL CHECK (tier BETWEEN 1 AND 3),
  quest_type text NOT NULL CHECK (quest_type IN ('knowledge', 'practical')),
  content_state text NOT NULL CHECK (content_state IN ('not_generated', 'generated')),
  UNIQUE (adventure_id, position)
);

CREATE TABLE skillforge.prerequisite (
  skill_id text NOT NULL REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  prerequisite_skill_id text NOT NULL REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  PRIMARY KEY (skill_id, prerequisite_skill_id),
  CHECK (skill_id <> prerequisite_skill_id)
);
CREATE INDEX prerequisite_prerequisite_skill_idx
  ON skillforge.prerequisite (prerequisite_skill_id);

CREATE TABLE skillforge.lesson (
  skill_id text NOT NULL PRIMARY KEY REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  body text NOT NULL,
  search_phrases jsonb NOT NULL,
  links jsonb
);

CREATE TABLE skillforge.quest_version (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  version integer NOT NULL,
  content jsonb NOT NULL,
  is_current boolean NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (skill_id, version)
);
-- One current Quest version per Skill.
CREATE UNIQUE INDEX quest_version_current_idx
  ON skillforge.quest_version (skill_id) WHERE is_current;

CREATE TABLE skillforge.boss_quest (
  adventure_id text NOT NULL PRIMARY KEY REFERENCES skillforge.adventure (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL,
  capstone_task text NOT NULL
);

CREATE TABLE skillforge.boss_quest_version (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES skillforge.boss_quest (adventure_id) ON DELETE CASCADE,
  version integer NOT NULL,
  content jsonb NOT NULL,
  is_current boolean NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (adventure_id, version)
);
-- One current Boss Quest version per Adventure.
CREATE UNIQUE INDEX boss_quest_version_current_idx
  ON skillforge.boss_quest_version (adventure_id) WHERE is_current;

CREATE TABLE skillforge.attempt (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  quest_version_id text NOT NULL REFERENCES skillforge.quest_version (id) ON DELETE CASCADE,
  shown_order jsonb NOT NULL,
  chosen_options jsonb NOT NULL,
  score integer NOT NULL,
  passed boolean NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX attempt_skill_idx ON skillforge.attempt (skill_id);
CREATE INDEX attempt_quest_version_idx ON skillforge.attempt (quest_version_id);

-- At most one Completion per Skill.
CREATE TABLE skillforge.completion (
  id text NOT NULL PRIMARY KEY,
  skill_id text NOT NULL UNIQUE REFERENCES skillforge.skill (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('verified', 'self_reported')),
  reflection text,
  completed_at timestamptz NOT NULL
);

-- At most one completion per Boss Quest part. `seq` orders completions in the
-- order they were recorded (SQLite used rowid for this).
CREATE TABLE skillforge.boss_part_completion (
  id text NOT NULL PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  adventure_id text NOT NULL REFERENCES skillforge.boss_quest (adventure_id) ON DELETE CASCADE,
  part text NOT NULL CHECK (part IN ('knowledge', 'capstone')),
  completed_at timestamptz NOT NULL,
  reflection text,
  UNIQUE (adventure_id, part)
);

-- Boss Quest knowledge-part Attempts (history).
CREATE TABLE skillforge.boss_attempt (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES skillforge.boss_quest (adventure_id) ON DELETE CASCADE,
  boss_quest_version_id text NOT NULL REFERENCES skillforge.boss_quest_version (id) ON DELETE CASCADE,
  shown_order jsonb NOT NULL,
  chosen_options jsonb NOT NULL,
  score integer NOT NULL,
  passed boolean NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX boss_attempt_adventure_idx ON skillforge.boss_attempt (adventure_id);
CREATE INDEX boss_attempt_boss_quest_version_idx
  ON skillforge.boss_attempt (boss_quest_version_id);

-- Global accounting, one row per UTC day (YYYY-MM-DD). No Learner content.
CREATE TABLE skillforge.ai_call_counter (
  day text NOT NULL PRIMARY KEY,
  calls integer NOT NULL
);

-- One row per AI provider call that returned a response: provider-reported
-- tokens and an estimated cost. No prompt or response text. learner_id is
-- optional attribution; deleting a Learner keeps the row (global accounting
-- survives an account deletion) and clears the reference.
CREATE TABLE skillforge.ai_usage (
  id text NOT NULL PRIMARY KEY,
  created_at timestamptz NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  call_kind text NOT NULL CHECK (call_kind IN ('outline', 'skillContent', 'bossQuest')),
  input_tokens integer,
  output_tokens integer,
  estimated_cost_usd numeric,
  learner_id text REFERENCES skillforge.learner (id) ON DELETE SET NULL
);
CREATE INDEX ai_usage_learner_idx ON skillforge.ai_usage (learner_id);

-- Records which migration files have been applied (see scripts/lib/pg-migrate.mjs).
-- The runner creates it before the first file; this is a no-op then. The
-- application role gets no privilege on it.
CREATE TABLE IF NOT EXISTS skillforge._migration (
  name text NOT NULL PRIMARY KEY,
  applied_at timestamptz NOT NULL
);

-- ---------------------------------------------------------------------------
-- Application role. Roles are cluster-wide, so creation is idempotent and
-- tolerates a concurrent migration of another database creating it first.
-- It is created NOLOGIN with no password: `npm run db:setup-app-role` (or the
-- test setup) enables LOGIN and sets the password; it is never in a migration.
-- It owns nothing: every object above is owned by the migrating role.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'skillforge_app') THEN
    BEGIN
      CREATE ROLE skillforge_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB
        NOCREATEROLE NOREPLICATION NOINHERIT;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN
      NULL;
    END;
  END IF;
  -- A pre-existing role must not hold stronger attributes than the app needs.
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'skillforge_app'
      AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
  ) THEN
    ALTER ROLE skillforge_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
      NOREPLICATION;
  END IF;
END
$$;

-- The Learner the current transaction is bound to, or NULL (fails closed).
-- Callers bind with set_config('skillforge.learner_id', <id>, true), which is
-- transaction-local, so it never leaks to the next user of a pooled connection.
CREATE FUNCTION skillforge.current_learner_id() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('skillforge.learner_id', true), '') $$;

-- ---------------------------------------------------------------------------
-- Privileges. Nothing is granted to PUBLIC, anon or authenticated.
-- ---------------------------------------------------------------------------
REVOKE ALL ON SCHEMA skillforge FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA skillforge FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA skillforge FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA skillforge FROM PUBLIC;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA skillforge FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA skillforge FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA skillforge FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA skillforge FROM %I', r);
    END IF;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA skillforge TO skillforge_app;
GRANT EXECUTE ON FUNCTION skillforge.current_learner_id() TO skillforge_app;

-- Learner data: full CRUD, narrowed by the policies below. `learner` has no
-- UPDATE policy (the row holds only its id and creation time).
GRANT SELECT, INSERT, UPDATE, DELETE ON
  skillforge.adventure, skillforge.skill, skillforge.prerequisite,
  skillforge.lesson, skillforge.quest_version, skillforge.boss_quest,
  skillforge.boss_quest_version, skillforge.attempt, skillforge.boss_attempt,
  skillforge.completion, skillforge.boss_part_completion
  TO skillforge_app;
GRANT SELECT, INSERT, DELETE ON skillforge.learner TO skillforge_app;

-- Global accounting, exactly what the current code does: upsert the day's call
-- counter, insert usage rows. Nothing else.
GRANT SELECT, INSERT, UPDATE ON skillforge.ai_call_counter TO skillforge_app;
GRANT INSERT ON skillforge.ai_usage TO skillforge_app;

-- ---------------------------------------------------------------------------
-- Row-level security. Enabled on every table. The owner bypasses RLS (it does
-- not use FORCE), so the owner/admin connection must never be the runtime
-- connection. Policies apply only to skillforge_app.
-- ---------------------------------------------------------------------------
ALTER TABLE skillforge.learner ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.adventure ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.skill ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.prerequisite ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.lesson ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.quest_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.boss_quest ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.boss_quest_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.boss_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.completion ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.boss_part_completion ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.ai_call_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.ai_usage ENABLE ROW LEVEL SECURITY;
-- No policy and no privilege for the app role: only the owner (the runner) uses it.
ALTER TABLE skillforge._migration ENABLE ROW LEVEL SECURITY;

-- A Learner sees, creates and deletes only their own row.
CREATE POLICY learner_select ON skillforge.learner FOR SELECT TO skillforge_app
  USING (id = skillforge.current_learner_id());
CREATE POLICY learner_insert ON skillforge.learner FOR INSERT TO skillforge_app
  WITH CHECK (id = skillforge.current_learner_id());
CREATE POLICY learner_delete ON skillforge.learner FOR DELETE TO skillforge_app
  USING (id = skillforge.current_learner_id());

CREATE POLICY adventure_owner ON skillforge.adventure FOR ALL TO skillforge_app
  USING (learner_id = skillforge.current_learner_id())
  WITH CHECK (learner_id = skillforge.current_learner_id());

-- Tables below an Adventure: only through an owned parent, for reads (USING)
-- and writes (WITH CHECK). Foreign-key checks bypass RLS, so each WITH CHECK
-- also verifies every referenced parent is owned.
CREATE POLICY skill_owner ON skillforge.skill FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = skill.adventure_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = skill.adventure_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY prerequisite_owner ON skillforge.prerequisite FOR ALL TO skillforge_app
  USING (
    EXISTS (
      SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE s.id = prerequisite.skill_id AND a.learner_id = skillforge.current_learner_id())
    AND EXISTS (
      SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE s.id = prerequisite.prerequisite_skill_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE s.id = prerequisite.skill_id AND a.learner_id = skillforge.current_learner_id())
    AND EXISTS (
      SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE s.id = prerequisite.prerequisite_skill_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY lesson_owner ON skillforge.lesson FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = lesson.skill_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = lesson.skill_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY quest_version_owner ON skillforge.quest_version FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = quest_version.skill_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = quest_version.skill_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY boss_quest_owner ON skillforge.boss_quest FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_quest.adventure_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_quest.adventure_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY boss_quest_version_owner ON skillforge.boss_quest_version FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_quest_version.adventure_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_quest_version.adventure_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY attempt_owner ON skillforge.attempt FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = attempt.skill_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE s.id = attempt.skill_id AND a.learner_id = skillforge.current_learner_id())
    AND EXISTS (
      SELECT 1 FROM skillforge.quest_version q
      JOIN skillforge.skill s ON s.id = q.skill_id
      JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE q.id = attempt.quest_version_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY boss_attempt_owner ON skillforge.boss_attempt FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_attempt.adventure_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM skillforge.adventure a
      WHERE a.id = boss_attempt.adventure_id AND a.learner_id = skillforge.current_learner_id())
    AND EXISTS (
      SELECT 1 FROM skillforge.boss_quest_version v
      JOIN skillforge.adventure a ON a.id = v.adventure_id
      WHERE v.id = boss_attempt.boss_quest_version_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY completion_owner ON skillforge.completion FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = completion.skill_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE s.id = completion.skill_id AND a.learner_id = skillforge.current_learner_id()));

CREATE POLICY boss_part_completion_owner ON skillforge.boss_part_completion FOR ALL TO skillforge_app
  USING (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_part_completion.adventure_id AND a.learner_id = skillforge.current_learner_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM skillforge.adventure a
    WHERE a.id = boss_part_completion.adventure_id AND a.learner_id = skillforge.current_learner_id()));

-- Global accounting tables hold no Learner content, so no Learner binding is
-- needed. The app role may read, insert and update the day's counter (upsert)
-- and insert usage rows, and nothing more; ai_usage cannot be read, updated or
-- deleted by the app role. A usage row may be attributed only to the bound
-- Learner (or to nobody).
CREATE POLICY ai_call_counter_select ON skillforge.ai_call_counter FOR SELECT TO skillforge_app
  USING (true);
CREATE POLICY ai_call_counter_insert ON skillforge.ai_call_counter FOR INSERT TO skillforge_app
  WITH CHECK (true);
CREATE POLICY ai_call_counter_update ON skillforge.ai_call_counter FOR UPDATE TO skillforge_app
  USING (true) WITH CHECK (true);
CREATE POLICY ai_usage_insert ON skillforge.ai_usage FOR INSERT TO skillforge_app
  WITH CHECK (learner_id IS NULL OR learner_id = skillforge.current_learner_id());
