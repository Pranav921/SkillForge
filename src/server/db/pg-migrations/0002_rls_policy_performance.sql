-- Same ownership rules as 0001, written so PostgreSQL evaluates the ownership
-- lookup once per query instead of once per row. The old EXISTS subqueries
-- were correlated with the row (a join over `adventure` per row, thousands of
-- times for one page); an uncorrelated `IN (SELECT ...)` becomes a hashed
-- subplan, and `(SELECT current_learner_id())` an init plan evaluated once.
-- Every WITH CHECK still verifies each parent the row references, because
-- foreign-key checks bypass RLS.

DROP POLICY learner_select ON skillforge.learner;
DROP POLICY learner_insert ON skillforge.learner;
DROP POLICY learner_delete ON skillforge.learner;
DROP POLICY adventure_owner ON skillforge.adventure;
DROP POLICY skill_owner ON skillforge.skill;
DROP POLICY prerequisite_owner ON skillforge.prerequisite;
DROP POLICY lesson_owner ON skillforge.lesson;
DROP POLICY quest_version_owner ON skillforge.quest_version;
DROP POLICY boss_quest_owner ON skillforge.boss_quest;
DROP POLICY boss_quest_version_owner ON skillforge.boss_quest_version;
DROP POLICY attempt_owner ON skillforge.attempt;
DROP POLICY boss_attempt_owner ON skillforge.boss_attempt;
DROP POLICY completion_owner ON skillforge.completion;
DROP POLICY boss_part_completion_owner ON skillforge.boss_part_completion;
DROP POLICY ai_usage_insert ON skillforge.ai_usage;

CREATE POLICY learner_select ON skillforge.learner FOR SELECT TO skillforge_app
  USING (id = (SELECT skillforge.current_learner_id()));
CREATE POLICY learner_insert ON skillforge.learner FOR INSERT TO skillforge_app
  WITH CHECK (id = (SELECT skillforge.current_learner_id()));
CREATE POLICY learner_delete ON skillforge.learner FOR DELETE TO skillforge_app
  USING (id = (SELECT skillforge.current_learner_id()));

CREATE POLICY adventure_owner ON skillforge.adventure FOR ALL TO skillforge_app
  USING (learner_id = (SELECT skillforge.current_learner_id()))
  WITH CHECK (learner_id = (SELECT skillforge.current_learner_id()));

CREATE POLICY skill_owner ON skillforge.skill FOR ALL TO skillforge_app
  USING (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY prerequisite_owner ON skillforge.prerequisite FOR ALL TO skillforge_app
  USING (
    skill_id IN (
      SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id()))
    AND prerequisite_skill_id IN (
      SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (
    skill_id IN (
      SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id()))
    AND prerequisite_skill_id IN (
      SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY lesson_owner ON skillforge.lesson FOR ALL TO skillforge_app
  USING (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY quest_version_owner ON skillforge.quest_version FOR ALL TO skillforge_app
  USING (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY boss_quest_owner ON skillforge.boss_quest FOR ALL TO skillforge_app
  USING (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY boss_quest_version_owner ON skillforge.boss_quest_version FOR ALL TO skillforge_app
  USING (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY attempt_owner ON skillforge.attempt FOR ALL TO skillforge_app
  USING (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (
    skill_id IN (
      SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id()))
    AND quest_version_id IN (
      SELECT q.id FROM skillforge.quest_version q
      JOIN skillforge.skill s ON s.id = q.skill_id
      JOIN skillforge.adventure a ON a.id = s.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY boss_attempt_owner ON skillforge.boss_attempt FOR ALL TO skillforge_app
  USING (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (
    adventure_id IN (
      SELECT a.id FROM skillforge.adventure a
      WHERE a.learner_id = (SELECT skillforge.current_learner_id()))
    AND boss_quest_version_id IN (
      SELECT v.id FROM skillforge.boss_quest_version v
      JOIN skillforge.adventure a ON a.id = v.adventure_id
      WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY completion_owner ON skillforge.completion FOR ALL TO skillforge_app
  USING (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (skill_id IN (
    SELECT s.id FROM skillforge.skill s JOIN skillforge.adventure a ON a.id = s.adventure_id
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY boss_part_completion_owner ON skillforge.boss_part_completion FOR ALL TO skillforge_app
  USING (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())))
  WITH CHECK (adventure_id IN (
    SELECT a.id FROM skillforge.adventure a
    WHERE a.learner_id = (SELECT skillforge.current_learner_id())));

CREATE POLICY ai_usage_insert ON skillforge.ai_usage FOR INSERT TO skillforge_app
  WITH CHECK (learner_id IS NULL OR learner_id = (SELECT skillforge.current_learner_id()));
