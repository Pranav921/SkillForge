-- Boss Quest knowledge-part Attempts (history), and the optional reflection on
-- the capstone part's completion. schema.ts mirrors this.

CREATE TABLE boss_attempt (
  id text NOT NULL PRIMARY KEY,
  adventure_id text NOT NULL REFERENCES boss_quest (adventure_id) ON DELETE CASCADE,
  boss_quest_version_id text NOT NULL REFERENCES boss_quest_version (id) ON DELETE CASCADE,
  shown_order text NOT NULL,
  chosen_options text NOT NULL,
  score integer NOT NULL,
  passed integer NOT NULL,
  created_at integer NOT NULL
);
CREATE INDEX boss_attempt_adventure_idx ON boss_attempt (adventure_id);

ALTER TABLE boss_part_completion ADD COLUMN reflection text;
