-- One row per AI provider call that returned a response: the tokens the
-- provider reported and an estimated cost. No prompt or response text and
-- nothing about the Learner. schema.ts mirrors this.

CREATE TABLE ai_usage (
  id text NOT NULL PRIMARY KEY,
  created_at integer NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  call_kind text NOT NULL CHECK (call_kind IN ('outline', 'skillContent', 'bossQuest')),
  input_tokens integer,
  output_tokens integer,
  estimated_cost_usd real
);
