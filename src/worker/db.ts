export const now = () => new Date().toISOString();

/**
 * On a database made by groupDb(): how many writes this isolate has sent to that group's database. Such a
 * database is made for one request (or one run of a job), so what that request read of the settings
 * holds until something here writes to the group.
 */
export const WRITES = Symbol("writes");
/** A job runs longer than a request: what it read is asked for again after this long. */
const KEPT_MS = 5000;
const kept = new WeakMap<D1Database, { writes: number; at: number; all: Promise<Record<string, string>> }>();

/**
 * A request asks for settings many times over (the theme, the title, each switch), and every question
 * is a trip to the group's database: there all of them are read once, and the answers come from that.
 */
function allSettings(db: D1Database, writes: number): Promise<Record<string, string>> {
  const hit = kept.get(db);
  if (hit && hit.writes === writes && Date.now() - hit.at < KEPT_MS) return hit.all;
  const all = db
    .prepare("SELECT key, value FROM settings")
    .all<{ key: string; value: string }>()
    .then(({ results }) => Object.fromEntries(results.map((r) => [r.key, r.value])));
  kept.set(db, { writes, at: Date.now(), all });
  // One that failed is not kept: the next question asks again.
  all.catch(() => kept.get(db)?.all === all && kept.delete(db));
  return all;
}

export async function getSettings(db: D1Database, keys: string[]): Promise<Record<string, string>> {
  const writes = (db as { [WRITES]?: number })[WRITES];
  if (writes !== undefined) {
    const all = await allSettings(db, writes);
    return Object.fromEntries(keys.filter((k) => Object.hasOwn(all, k)).map((k) => [k, all[k]!]));
  }
  const placeholders = keys.map(() => "?").join(",");
  const { results } = await db
    .prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

export function setSetting(db: D1Database, key: string, value: string): D1PreparedStatement {
  return db
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
    .bind(key, value);
}
