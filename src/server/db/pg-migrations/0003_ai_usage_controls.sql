-- AI usage controls (ticket 03): per-Learner and global daily call caps, a
-- global daily estimated-spend total, an emergency disable flag, concurrency
-- slots and per-content leases (distributed single-flight).
--
-- Everything global lives in tables the application role cannot touch. The app
-- reaches them only through the SECURITY DEFINER functions below, which are
-- owned by the migrating (admin) role, have a fixed search_path, qualify every
-- name, and read the Learner from skillforge.current_learner_id() (the
-- transaction-local binding), never from a parameter.
--
-- To pause AI for everyone without a redeploy (Supabase SQL editor, as owner):
--   UPDATE skillforge.ai_control SET disabled = true;    -- pause
--   UPDATE skillforge.ai_control SET disabled = false;   -- resume

-- The day's global totals: attempted calls and estimated spend (USD).
ALTER TABLE skillforge.ai_call_counter
  ADD COLUMN spend_usd numeric NOT NULL DEFAULT 0;

-- The app role no longer reads or writes the global counter directly.
DROP POLICY ai_call_counter_select ON skillforge.ai_call_counter;
DROP POLICY ai_call_counter_insert ON skillforge.ai_call_counter;
DROP POLICY ai_call_counter_update ON skillforge.ai_call_counter;
REVOKE ALL ON skillforge.ai_call_counter FROM skillforge_app;

-- Attempted calls per Learner per UTC day. Learner ids and counts only.
CREATE TABLE skillforge.ai_learner_counter (
  day text NOT NULL,
  learner_id text NOT NULL REFERENCES skillforge.learner (id) ON DELETE CASCADE,
  calls integer NOT NULL,
  PRIMARY KEY (day, learner_id)
);

-- The emergency disable flag: exactly one row.
CREATE TABLE skillforge.ai_control (
  id integer NOT NULL PRIMARY KEY CHECK (id = 1),
  disabled boolean NOT NULL
);
INSERT INTO skillforge.ai_control (id, disabled) VALUES (1, false);

-- Leases with an expiry, so a function that died frees what it held.
--   kind 'slot':    one per running generation (concurrency limits); key slot:<token>
--   kind 'content': one per content being written (single-flight); key skill:<id> / boss:<id>
CREATE TABLE skillforge.ai_lease (
  key text NOT NULL PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('slot', 'content')),
  learner_id text REFERENCES skillforge.learner (id) ON DELETE CASCADE,
  token text NOT NULL,
  valid_until timestamptz NOT NULL
);
CREATE INDEX ai_lease_learner_idx ON skillforge.ai_lease (learner_id);

ALTER TABLE skillforge.ai_learner_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.ai_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE skillforge.ai_lease ENABLE ROW LEVEL SECURITY;
-- No policy and no privilege for the app role on these tables.
REVOKE ALL ON skillforge.ai_learner_counter, skillforge.ai_control, skillforge.ai_lease
  FROM PUBLIC;
REVOKE ALL ON skillforge.ai_learner_counter, skillforge.ai_control, skillforge.ai_lease
  FROM skillforge_app;

-- Takes one provider call, atomically: checks the pause flag, the global call
-- cap, the global estimated spend and the bound Learner's cap, and counts the
-- call only when every check passes. Locking the day's global row serialises
-- reservations, so with a cap of K and more than K simultaneous callers exactly
-- K get 'ok'. Returns 'ok', 'paused', 'global_cap', 'budget', 'learner_cap' or
-- 'no_learner'. Without a bound Learner only the global checks apply.
CREATE FUNCTION skillforge.ai_reserve_call(
  p_day text, p_global_cap integer, p_learner_cap integer, p_budget numeric
) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_learner text := skillforge.current_learner_id();
  v_calls integer;
  v_spend numeric;
  v_learner_calls integer;
BEGIN
  IF EXISTS (SELECT 1 FROM skillforge.ai_control WHERE id = 1 AND disabled) THEN
    RETURN 'paused';
  END IF;
  INSERT INTO skillforge.ai_call_counter (day, calls, spend_usd)
    VALUES (p_day, 0, 0) ON CONFLICT (day) DO NOTHING;
  SELECT c.calls, c.spend_usd INTO v_calls, v_spend
    FROM skillforge.ai_call_counter c WHERE c.day = p_day FOR UPDATE;
  IF v_calls >= p_global_cap THEN RETURN 'global_cap'; END IF;
  IF v_spend >= p_budget THEN RETURN 'budget'; END IF;
  IF v_learner IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM skillforge.learner l WHERE l.id = v_learner) THEN
      RETURN 'no_learner';
    END IF;
    INSERT INTO skillforge.ai_learner_counter (day, learner_id, calls)
      VALUES (p_day, v_learner, 0) ON CONFLICT (day, learner_id) DO NOTHING;
    SELECT lc.calls INTO v_learner_calls FROM skillforge.ai_learner_counter lc
      WHERE lc.day = p_day AND lc.learner_id = v_learner FOR UPDATE;
    IF v_learner_calls >= p_learner_cap THEN RETURN 'learner_cap'; END IF;
    UPDATE skillforge.ai_learner_counter SET calls = calls + 1
      WHERE day = p_day AND learner_id = v_learner;
  END IF;
  UPDATE skillforge.ai_call_counter SET calls = calls + 1 WHERE day = p_day;
  RETURN 'ok';
END
$$;

-- Stores one usage row for the bound Learner (null when none) and adds its
-- estimated cost to the day's global total.
CREATE FUNCTION skillforge.ai_record_usage(
  p_day text, p_created_at timestamptz, p_provider text, p_model text,
  p_call_kind text, p_input_tokens integer, p_output_tokens integer, p_cost numeric
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_learner text := skillforge.current_learner_id();
BEGIN
  IF v_learner IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM skillforge.learner l WHERE l.id = v_learner) THEN
    v_learner := NULL;
  END IF;
  INSERT INTO skillforge.ai_usage
    (id, created_at, provider, model, call_kind, input_tokens, output_tokens,
     estimated_cost_usd, learner_id)
  VALUES
    (gen_random_uuid()::text, p_created_at, p_provider, p_model, p_call_kind,
     p_input_tokens, p_output_tokens, p_cost, v_learner);
  IF p_cost IS NOT NULL AND p_cost > 0 THEN
    INSERT INTO skillforge.ai_call_counter AS c (day, calls, spend_usd)
      VALUES (p_day, 0, p_cost)
      ON CONFLICT (day) DO UPDATE SET spend_usd = c.spend_usd + EXCLUDED.spend_usd;
  END IF;
END
$$;

-- Takes a concurrency slot, or returns NULL when the Learner or the whole site
-- is at its limit. Serialised by an advisory lock so the counts are exact.
CREATE FUNCTION skillforge.ai_acquire_slot(
  p_per_learner integer, p_total integer, p_ttl_seconds integer
) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_learner text := skillforge.current_learner_id();
  v_token text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('skillforge.ai_slot', 0));
  DELETE FROM skillforge.ai_lease WHERE valid_until <= now();
  IF (SELECT count(*) FROM skillforge.ai_lease WHERE kind = 'slot') >= p_total THEN
    RETURN NULL;
  END IF;
  IF v_learner IS NOT NULL AND
     (SELECT count(*) FROM skillforge.ai_lease
       WHERE kind = 'slot' AND learner_id = v_learner) >= p_per_learner THEN
    RETURN NULL;
  END IF;
  IF v_learner IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM skillforge.learner l WHERE l.id = v_learner) THEN
    v_learner := NULL;
  END IF;
  v_token := gen_random_uuid()::text;
  INSERT INTO skillforge.ai_lease (key, kind, learner_id, token, valid_until)
    VALUES ('slot:' || v_token, 'slot', v_learner, v_token,
            now() + make_interval(secs => p_ttl_seconds));
  RETURN v_token;
END
$$;

-- Takes the lease on one piece of content (skill:<id> or boss:<id>), or
-- returns NULL while another holder's unexpired lease exists.
CREATE FUNCTION skillforge.ai_acquire_content_lease(
  p_key text, p_ttl_seconds integer
) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_learner text := skillforge.current_learner_id();
  v_token text := gen_random_uuid()::text;
  v_result text;
BEGIN
  IF p_key !~ '^(skill|boss):.{1,100}$' THEN
    RAISE EXCEPTION 'invalid lease key';
  END IF;
  IF v_learner IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM skillforge.learner l WHERE l.id = v_learner) THEN
    v_learner := NULL;
  END IF;
  INSERT INTO skillforge.ai_lease AS le (key, kind, learner_id, token, valid_until)
    VALUES (p_key, 'content', v_learner, v_token, now() + make_interval(secs => p_ttl_seconds))
    ON CONFLICT (key) DO UPDATE
      SET kind = 'content', learner_id = EXCLUDED.learner_id, token = EXCLUDED.token,
          valid_until = EXCLUDED.valid_until
      WHERE le.valid_until <= now()
    RETURNING le.token INTO v_result;
  RETURN v_result;
END
$$;

-- Releases a lease (slot or content) the caller holds, by key and token.
CREATE FUNCTION skillforge.ai_release_lease(p_key text, p_token text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  DELETE FROM skillforge.ai_lease WHERE key = p_key AND token = p_token;
$$;

REVOKE ALL ON FUNCTION
  skillforge.ai_reserve_call(text, integer, integer, numeric),
  skillforge.ai_record_usage(text, timestamptz, text, text, text, integer, integer, numeric),
  skillforge.ai_acquire_slot(integer, integer, integer),
  skillforge.ai_acquire_content_lease(text, integer),
  skillforge.ai_release_lease(text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  skillforge.ai_reserve_call(text, integer, integer, numeric),
  skillforge.ai_record_usage(text, timestamptz, text, text, text, integer, integer, numeric),
  skillforge.ai_acquire_slot(integer, integer, integer),
  skillforge.ai_acquire_content_lease(text, integer),
  skillforge.ai_release_lease(text, text)
  TO skillforge_app;
