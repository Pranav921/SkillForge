import { createClient } from "./db";

/** The id of an Adventure's Skill, by position. A Locked Skill has no link to read it from. */
export async function skillIdAt(adventureId: string, position: number) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    const { rows } = await client.execute({
      sql: "SELECT id FROM skill WHERE adventure_id = ? AND position = ?",
      args: [adventureId, position],
    });
    return String(rows[0].id);
  } finally {
    client.close();
  }
}

/**
 * Raises the browser tests' total XP: adds this many Completed tier-3 Skills (200 XP
 * each) to a throwaway Adventure. Returns a function that deletes that Adventure.
 */
export async function raiseTotalXp(adventureId: string, skillCount: number) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(
      [
        {
          sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
                INSERT INTO skill (id, adventure_id, position, name, description, objectives,
                                   tier, quest_type, content_state)
                SELECT lower(hex(randomblob(16))), ?, 1000 + i, 'Extra ' || i, 'Extra', '[]',
                       3, 'practical', 'generated'
                FROM n`,
          args: [skillCount, adventureId],
        },
        {
          sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
                SELECT lower(hex(randomblob(16))), id, 'verified', ?
                FROM skill WHERE adventure_id = ? AND position >= 1000`,
          args: [Date.now(), adventureId],
        },
      ],
      "write",
    );
  } finally {
    client.close();
  }
  return async () => {
    const cleanup = createClient({ url: "file:./data/e2e.db" });
    try {
      await cleanup.execute("PRAGMA busy_timeout = 10000");
      // The delete cascades only while foreign keys are enforced.
      await cleanup.execute("PRAGMA foreign_keys = ON");
      await cleanup.execute({ sql: "DELETE FROM adventure WHERE id = ?", args: [adventureId] });
    } finally {
      cleanup.close();
    }
  };
}

/** Completes an Adventure's Skills, by position, directly in the browser tests' database. */
export async function completeSkills(
  adventureId: string,
  skills: [position: number, kind: "verified" | "self_reported"][],
  /** The AI project's server has its own database. */
  url = "file:./data/e2e.db",
) {
  const client = createClient({ url });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(
      skills.map(([position, kind]) => ({
        sql: `INSERT INTO completion (id, skill_id, kind, completed_at)
              SELECT lower(hex(randomblob(16))), id, ?, ?
              FROM skill WHERE adventure_id = ? AND position = ?`,
        args: [kind, Date.now(), adventureId, position],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}

/**
 * Conquers an Adventure whose Skills are all Completed: records both Boss Quest parts
 * directly in the browser tests' database.
 */
export async function completeBossQuest(adventureId: string, url = "file:./data/e2e.db") {
  const client = createClient({ url });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    await client.batch(
      ["knowledge", "capstone"].map((part) => ({
        sql: `INSERT INTO boss_part_completion (id, adventure_id, part, completed_at)
              VALUES (lower(hex(randomblob(16))), ?, ?, ?)`,
        args: [adventureId, part, Date.now()],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
