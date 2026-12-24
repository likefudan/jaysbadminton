import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { getSettings, setSetting } from "../src/worker/db";
import { groupDb } from "../src/worker/groupDb";
import { DIRECTORY_MIGRATIONS, MIGRATIONS } from "../src/worker/groupMigrations";

const FILES = import.meta.glob("../migrations/*.sql", { query: "?raw", import: "default", eager: true });
const DIRECTORY = import.meta.glob("../migrations-directory/*.sql", { query: "?raw", import: "default", eager: true });

let n = 0;
const fresh = () => {
  const id = `test-${++n}`;
  return { db: groupDb(env.GROUPS, id), stub: env.GROUPS.get(env.GROUPS.idFromName(id)) };
};
// The same table on both stores, to compare their answers.
const both = async () => {
  const dbs = { d1: env.MIGRATION_DB, group: fresh().db };
  for (const db of Object.values(dbs))
    await db.batch([
      db.prepare("DROP TABLE IF EXISTS t"),
      db.prepare("CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, n INTEGER, b BLOB)"),
    ]);
  return dbs;
};
const message = (p: Promise<unknown>) =>
  p.then(
    () => "no error",
    (e: Error) => e.message,
  );

describe("a group's own database", () => {
  it("lists every migration, in order", () => {
    // Fails after adding a migration: run node scripts/group-migrations.mjs
    const listed = (files: Record<string, unknown>) =>
      Object.entries(files)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([path, text]) => [path.split("/").pop(), text]);
    expect(MIGRATIONS).toEqual(listed(FILES));
    expect(DIRECTORY_MIGRATIONS).toEqual(listed(DIRECTORY));
  });

  it("makes its tables on first use, the same as D1's, and does not run a migration twice", async () => {
    const { db, stub } = fresh();
    const SCHEMA =
      "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE '%cf_%' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations' ORDER BY name";
    const d1 = env.MIGRATION_DB_EMPTY;
    for (const m of env.TEST_MIGRATIONS) await d1.batch(m.queries.map((q) => d1.prepare(q)));
    // Wrangler drops comments between statements, so only the spacing and comments may differ.
    const plain = (rows: unknown[]) =>
      JSON.parse(
        JSON.stringify(rows)
          .replace(/--.*?(?=\\n)/g, "")
          .replace(/(\\n|\s)+/g, " "),
      );
    const made = await db.prepare(SCHEMA).all();
    expect(made.results.length).toBeGreaterThan(50);
    expect(plain(made.results)).toEqual(plain((await d1.prepare(SCHEMA).all()).results));

    await runInDurableObject(stub, (store) => (store as unknown as { migrate(): void }).migrate());
    expect(await db.prepare("SELECT COUNT(*) FROM d1_migrations").first("COUNT(*)")).toBe(MIGRATIONS.length);
  });

  it("reads the settings once for a request, and again after that request writes", async () => {
    const { db, stub } = fresh();
    await setSetting(db, "theme", "a").run();
    await setSetting(db, "greeting", "big").run();
    expect(await getSettings(db, ["theme", "missing"])).toEqual({ theme: "a" });
    // Changed by someone else meanwhile: this request goes by what it read.
    await runInDurableObject(stub, async (_o, state) => {
      state.storage.sql.exec("UPDATE settings SET value = 'b' WHERE key = 'theme'");
    });
    expect(await getSettings(db, ["theme", "greeting"])).toEqual({ theme: "a", greeting: "big" });
    // Its own write, by whatever statement: asked again.
    await db.prepare("DELETE FROM settings WHERE key = 'greeting'").run();
    expect(await getSettings(db, ["theme", "greeting"])).toEqual({ theme: "b" });
    // Another request's database starts afresh, and what it writes is seen here too.
    await runInDurableObject(stub, async (_o, state) => {
      state.storage.sql.exec("UPDATE settings SET value = 'c' WHERE key = 'theme'");
    });
    const other = groupDb(env.GROUPS, `test-${n}`);
    expect(await getSettings(other, ["theme"])).toEqual({ theme: "c" });
    expect(await getSettings(db, ["theme"])).toEqual({ theme: "b" });
    await setSetting(other, "theme", "d").run();
    expect(await getSettings(db, ["theme"])).toEqual({ theme: "d" });
  });

  it("keeps groups apart", async () => {
    const [a, b] = [fresh().db, fresh().db];
    await a.prepare("INSERT INTO settings (key, value) VALUES ('site_name', 'A')").run();
    expect(await a.prepare("SELECT value FROM settings WHERE key = 'site_name'").first("value")).toBe("A");
    expect(await b.prepare("SELECT value FROM settings WHERE key = 'site_name'").first()).toBeNull();
  });

  it("answers as D1 does", async () => {
    const seen: Record<string, unknown> = {};
    for (const [store, db] of Object.entries(await both())) {
      const insert = db.prepare("INSERT INTO t (name, n, b) VALUES (?, ?, ?)");
      const added = await insert.bind("a", true, new Uint8Array([9, 1, 2, 255]).subarray(1)).run();
      const batch = await db.batch([
        insert.bind("b", 2.5, null),
        db.prepare("UPDATE t SET n = n + 1"),
        db.prepare("UPDATE t SET n = 0 WHERE name = 'nobody'"),
        db.prepare("SELECT * FROM t WHERE name = ?2 OR name = ?1").bind("a", "b"),
      ]);
      seen[store] = {
        added: [added.success, added.results, added.meta.changes, added.meta.last_row_id],
        batch: batch.map((r) => [r.results, r.meta.changes]),
        row: await db.prepare("SELECT * FROM t WHERE id = 1").first(),
        column: await db.prepare("SELECT name FROM t WHERE id = 2").first("name"),
        none: await db.prepare("SELECT name FROM t WHERE id = 3").first(),
        unique: await message(insert.bind("a", 1, null).run()),
        syntax: await message(db.prepare("SELEKT 1").all()),
        noColumn: await message(db.prepare("SELECT name FROM t").first("nope")),
        undefined: await message((async () => insert.bind(undefined, 1, null).run())()),
      };
    }
    expect(seen.group).toEqual(seen.d1);
    expect(seen.group).toMatchObject({ unique: expect.stringContaining("UNIQUE") });
  });

  it("undoes the whole batch when one part fails, and goes on working", async () => {
    for (const db of Object.values(await both())) {
      const insert = db.prepare("INSERT INTO t (name) VALUES (?)");
      expect(await message(db.batch([insert.bind("x"), insert.bind("y"), insert.bind("x")]))).toContain("UNIQUE");
      expect(await db.prepare("SELECT COUNT(*) AS n FROM t").first("n")).toBe(0);
    }
  });
});
