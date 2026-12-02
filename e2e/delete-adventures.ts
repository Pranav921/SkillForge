import { createClient } from "@libsql/client";

/** Removes one Adventure, and with it its Skills and Completions. */
export async function deleteAdventure(adventureId: string) {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    // The deletes cascade only while foreign keys are enforced.
    await client.execute("PRAGMA foreign_keys = ON");
    await client.execute({ sql: "DELETE FROM adventure WHERE id = ?", args: [adventureId] });
  } finally {
    client.close();
  }
}

/**
 * Removes every Adventure, and with it its Skills and Completions, directly from
 * the browser tests' database.
 */
export async function deleteAdventures() {
  const client = createClient({ url: "file:./data/e2e.db" });
  try {
    // Wait for the dev server's write lock instead of failing at once.
    await client.execute("PRAGMA busy_timeout = 10000");
    // The deletes cascade only while foreign keys are enforced.
    await client.execute("PRAGMA foreign_keys = ON");
    await client.execute("DELETE FROM adventure");
  } finally {
    client.close();
  }
}
