import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { groupDb, type GroupStore } from "../src/worker/groupDb";

const d1 = env.MIGRATION_DB;
let n = 0;
const fresh = () => {
  const id = `copy-${++n}`;
  return { db: groupDb(env.GROUPS, id), stub: env.GROUPS.get(env.GROUPS.idFromName(id)) };
};
const copy = (stub: DurableObjectStub<GroupStore>) =>
  runInDurableObject(stub, (store) => (store as GroupStore).copyFrom(d1));

beforeAll(async () => {
  for (const m of env.TEST_MIGRATIONS) await d1.batch(m.queries.map((q) => d1.prepare(q)));
  const member = d1.prepare(
    "INSERT INTO members (id, username, wechat_nickname, token_hash, token_enc, status, requested_at) VALUES (?, ?, ?, ?, 'x', 'active', '2026-12-01T00:00:00.000Z')",
  );
  // More than two pages.
  await d1.batch(Array.from({ length: 120 }, (_, i) => member.bind(`m${i}`, `user${i}`, `微信${i}`, `hash${i}`)));
  await d1.batch([
    d1.prepare("INSERT INTO settings (key, value) VALUES ('site_name', '周末''羽毛球')"),
    d1
      .prepare("INSERT INTO member_avatars (id, member_id, image, created_at) VALUES ('a', 'm5', ?, 'now')")
      .bind(new Uint8Array([0, 255, 7])),
    ...[1, 2, 3].map(() => d1.prepare("INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'now')")),
    d1.prepare("DELETE FROM email_log WHERE id = 3"),
  ]);
});

describe("moving a site from D1 into its object", () => {
  it("takes every row of every table, and goes on counting from where D1 was", async () => {
    const { db, stub } = fresh();
    await copy(stub);
    const { results: tables } = await d1
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all<{ name: string }>();
    let rows = 0;
    for (const { name } of tables.filter((t) => !/^(sqlite_|_cf_|d1_)/.test(t.name))) {
      const all = async (from: D1Database) =>
        (await from.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()).results;
      const there = await all(d1);
      expect(await all(db), name).toEqual(there);
      rows += there.length;
    }
    expect(rows).toBeGreaterThan(123);
    const next = await db.prepare("INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'now')").run();
    expect(next.meta.last_row_id).toBe(4);
  });

  it("changes nothing when D1 was written to meanwhile", async () => {
    const { db, stub } = fresh();
    await db.prepare("INSERT INTO settings (key, value) VALUES ('mine', '1')").run();
    const busy = {
      prepare: (sql: string) =>
        sql.startsWith("SELECT COUNT(*)") && sql.includes('"members"') ? { first: async () => 121 } : d1.prepare(sql),
    } as unknown as D1Database;
    await expect(runInDurableObject(stub, (store) => (store as GroupStore).copyFrom(busy))).rejects.toThrow(
      "members has 121 rows",
    );
    expect(await db.prepare("SELECT value FROM settings WHERE key = 'mine'").first("value")).toBe("1");
    expect(await db.prepare("SELECT COUNT(*) AS n FROM members").first("n")).toBe(0);
  });
});
