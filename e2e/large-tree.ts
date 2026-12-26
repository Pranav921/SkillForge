import { createClient } from "./db";

/**
 * Grows a 10-Skill tree to 15 Skills, directly in the browser tests' database: the extra
 * Skills (positions 10 to 14) each need one of the Skills at positions 1 to 5. Returns
 * how many Skills were added.
 */
export async function makeLarge(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    const [added] = await client.batch(
      [
        {
          sql: `INSERT INTO skill (id, adventure_id, position, name, description, objectives,
                                   tier, quest_type, content_state)
                SELECT md5(random()::text || g::text), ?,
                       (SELECT max(position) FROM skill WHERE adventure_id = ?) + g,
                       'Extra Skill ' || g, 'An extra Skill.', '[]'::jsonb, 3, 'knowledge',
                       'not_generated'
                FROM generate_series(1, 15 - (SELECT count(*) FROM skill WHERE adventure_id = ?)) g`,
          args: [adventureId, adventureId, adventureId],
        },
        {
          sql: `INSERT INTO prerequisite (skill_id, prerequisite_skill_id)
                SELECT s.id, p.id FROM skill s
                JOIN skill p ON p.adventure_id = s.adventure_id AND p.position = s.position - 9
                WHERE s.adventure_id = ? AND s.name LIKE 'Extra Skill %'`,
          args: [adventureId],
        },
      ],
      "write",
    );
    return added.rowsAffected;
  } finally {
    client.close();
  }
}
