import { createClient } from "@libsql/client";

/** Long names by Skill position: 70–90 characters, and one very long unbroken word. */
const LONG_SKILL_NAMES: Record<number, string> = {
  0: "Running Python Scripts From the Terminal, the Interactive Prompt and Your Editor",
  1: "Variables and Basic Types: Naming, Storing, Converting and Printing Values Clearly",
  5: "Loops: Repeating Work With for and while, break, continue and Accumulator Patterns",
  8: "Files and Exceptions: Reading, Writing and Recovering Gracefully When Things Go Wrong",
  9: "Modules, Packages and VirtualEnvironmentsWithAVeryLongUnbrokenIdentifier",
};

const LONG_BOSS_NAME =
  "The Python Apprentice's Trial: Build, Test and Explain a Small Program That Solves a Real Problem";

/** Renames an Adventure in the browser tests' database. Returns the rows changed. */
export async function renameAdventure(adventureId: string, name: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    const result = await client.execute({
      sql: "UPDATE adventure SET name = ? WHERE id = ?",
      args: [name, adventureId],
    });
    return result.rowsAffected;
  } finally {
    client.close();
  }
}

/**
 * Gives some of an Adventure's Skills, and its Boss Quest, long names, directly in
 * the browser tests' database. Returns how many rows were changed.
 */
export async function makeLongNames(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    await client.execute("PRAGMA busy_timeout = 10000");
    const results = await client.batch(
      [
        ...Object.entries(LONG_SKILL_NAMES).map(([position, name]) => ({
          sql: "UPDATE skill SET name = ? WHERE adventure_id = ? AND position = ?",
          args: [name, adventureId, Number(position)],
        })),
        {
          sql: "UPDATE boss_quest SET name = ? WHERE adventure_id = ?",
          args: [LONG_BOSS_NAME, adventureId],
        },
      ],
      "write",
    );
    return results.reduce((sum, result) => sum + result.rowsAffected, 0);
  } finally {
    client.close();
  }
}
