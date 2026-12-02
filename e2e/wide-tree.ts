import { createClient } from "@libsql/client";

/**
 * Makes an Adventure's tree wide, directly in the browser tests' database: every
 * Skill except the first has the first as its only Prerequisite. Returns how many
 * Skills got that Prerequisite.
 */
export async function makeWide(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    const [, inserted] = await client.batch(
      [
        {
          sql: `DELETE FROM prerequisite
                WHERE skill_id IN (SELECT id FROM skill WHERE adventure_id = ?)`,
          args: [adventureId],
        },
        {
          sql: `INSERT INTO prerequisite (skill_id, prerequisite_skill_id)
                SELECT s.id, first.id FROM skill s
                JOIN skill first ON first.adventure_id = s.adventure_id AND first.position = 0
                WHERE s.adventure_id = ? AND s.position <> 0`,
          args: [adventureId],
        },
      ],
      "write",
    );
    return inserted.rowsAffected;
  } finally {
    client.close();
  }
}
