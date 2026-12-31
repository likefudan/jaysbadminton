import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain script, without types
import { signed } from "../scripts/group-ops.mjs";
// @ts-expect-error a plain script, without types
import { groupBackupKey, openGroupBackup } from "../scripts/open-group-backup.mjs";
import type { Dump } from "../src/worker/groupBackup";
import { type BackupEnv, drill, saveDump, unseal } from "../src/worker/groupBackup";
import { type GroupStore, groupDb } from "../src/worker/groupDb";

const site = env as unknown as BackupEnv;
const KEY = site.GROUP_BACKUP_KEY;
let n = 0;

async function group() {
  const id = `backup-${++n}`;
  const db = groupDb(site.GROUPS, id);
  const member = db.prepare(
    "INSERT INTO members (id, username, wechat_nickname, token_hash, token_enc, status, requested_at) VALUES (?, ?, ?, ?, 'x', 'active', 'now')",
  );
  await db.batch([
    ...["a", "b"].map((m) => member.bind(m, `user-${m}`, "微信", `hash-${m}`)),
    db
      .prepare("INSERT INTO member_avatars (id, member_id, image, created_at) VALUES ('p', 'a', ?, 'now')")
      .bind(new Uint8Array([0, 255, 7])),
    ...[1, 2].map(() => db.prepare("INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'now')")),
    db.prepare("DELETE FROM email_log WHERE id = 2"),
  ]);
  const stub = () => site.GROUPS.get(site.GROUPS.idFromName(id));
  return { id, db, stub };
}
const members = (db: D1Database) => db.prepare("SELECT COUNT(*) AS n FROM members").first("n");

describe("backups of a group's object", () => {
  it("bring everything back: rows, photos, and the numbers given out", async () => {
    const { id, db, stub } = await group();
    const name = await stub().backup(id);
    const before = await stub().digest();
    await db.batch([
      db.prepare("DELETE FROM member_avatars"),
      db.prepare("DELETE FROM members WHERE id = 'a'"),
      db.prepare("INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'later')"),
    ]);
    expect(await stub().digest()).not.toBe(before);
    expect(await stub().restore(name)).toBeGreaterThanOrEqual(4);
    expect(await stub().digest()).toBe(before);
    expect(await db.prepare("SELECT image FROM member_avatars").first("image")).toEqual([0, 255, 7]);
    const next = await db.prepare("INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'now')").run();
    expect(next.meta.last_row_id).toBe(3);
  });

  it("from an older release get the later migrations", async () => {
    const { id, db, stub } = await group();
    const name = await stub().backup(id);
    const file = new Uint8Array(await (await site.BACKUPS.get(name))!.arrayBuffer());
    const dump = await unseal(file, name, KEY);
    // As if it were taken when only the first migration existed.
    const first = env.TEST_MIGRATIONS[0]!.name;
    const old: Dump = { migrations: [{ name: first, applied_at: "2026-10-01 00:00:00" }], counters: [], tables: [] };
    const oldName = await saveDump(site, id, {
      ...old,
      tables: [{ table: "settings", columns: ["key", "value"], rows: [["site_name", "旧"]] }],
    });
    await stub().restore(oldName);
    expect(await members(db)).toBe(0);
    expect(await db.prepare("SELECT value FROM settings WHERE key = 'site_name'").first("value")).toBe("旧");
    const { results } = await db.prepare("SELECT name, applied_at FROM d1_migrations ORDER BY id").all<{
      name: string;
      applied_at: string;
    }>();
    expect(results.map((r) => r.name)).toEqual(dump.migrations.map((m) => m.name));
    expect(results[0]!.applied_at).toBe("2026-10-01 00:00:00");
  });

  it("change nothing when the file is from a newer release, is another group's renamed, or is missing", async () => {
    const { id, db, stub } = await group();
    const newer = await saveDump(site, id, {
      migrations: [{ name: "9999_future.sql", applied_at: "now" }],
      tables: [],
      counters: [],
    });
    const renamed = `${id}/renamed.json.gz.enc`;
    await site.BACKUPS.put(renamed, await (await site.BACKUPS.get(newer))!.arrayBuffer());
    for (const [name, message] of [
      [newer, /newer release/],
      [renamed, /./],
      [`${id}/none`, /no backup/],
    ] as const)
      await runInDurableObject(stub(), (store) => expect((store as GroupStore).restore(name)).rejects.toThrow(message));
    expect(await members(db)).toBe(2);
  });

  it("are made every week without being asked", async () => {
    const { id, stub } = await group();
    await stub().backup(id);
    expect(await stub().backupStatus()).toEqual({ at: null });
    expect(await runDurableObjectAlarm(stub())).toBe(true);
    expect((await stub().backupStatus()).at).toBeTruthy();
    expect((await site.BACKUPS.list({ prefix: `${id}/` })).objects).toHaveLength(2);
    const next = await runInDurableObject(stub(), (_, ctx) => ctx.storage.getAlarm());
    expect(next! - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000);
  });

  it("open without the Worker", async () => {
    const { id, stub } = await group();
    const name = await stub().backup(id);
    const file = Buffer.from(await (await site.BACKUPS.get(name))!.arrayBuffer());
    const dump = JSON.parse(openGroupBackup(file, name, KEY)) as Dump;
    expect(dump.tables.find((t) => t.table === "members")!.rows).toHaveLength(2);
    expect(() => openGroupBackup(file, name, "another key")).toThrow();
    expect(groupBackupKey("k", "staging")).not.toBe(groupBackupKey("k", "production"));
  });

  it("are rehearsed on a copy", async () => {
    const { id, db, stub } = await group();
    const before = await stub().digest();
    // Going back in time only exists at Cloudflare: the workflow Group backups rehearses it there.
    expect(await drill(site, id, false)).toMatchObject({ timeTravel: false, weekly: null });
    expect(await stub().digest()).toBe(before);
    expect(await members(db)).toBe(2);
    expect(await members(groupDb(site.GROUPS, "drill"))).toBe(0);
  });

  it("cover the directory of all groups, which is kept apart from them", async () => {
    const db = groupDb(site.DIRECTORY!, "directory");
    await db
      .prepare("INSERT INTO groups (id, slug, name, theme, created_at) VALUES ('g1', 'sv', 'SV', 'coral', 'now')")
      .run();
    // A street map's drawing is made again when it is missing: the backup keeps its row without it.
    await db
      .prepare(
        "INSERT INTO venue_maps (address, id, svg, next_at, asked_on) VALUES ('9 map st', 'm1', '<svg/>', '2026-01-01T00:00:00.000Z', '2026-12-30')",
      )
      .run();
    const { name } = await drill(site, "directory", false);
    const dump = JSON.parse(
      openGroupBackup(Buffer.from(await (await site.BACKUPS.get(name))!.arrayBuffer()), name, KEY),
    ) as Dump;
    expect(dump.tables.find((t) => t.table === "groups")!.rows).toHaveLength(1);
    const maps = dump.tables.find((t) => t.table === "venue_maps")!;
    const kept = Object.fromEntries(maps.columns.map((c, i) => [c, maps.rows[0]![i]]));
    expect(maps.rows).toHaveLength(1);
    expect(kept).toMatchObject({ address: "9 map st", id: "m1", svg: null });
    // Here it is still drawn; brought back from the file it waits for the next turn of the jobs.
    expect(await db.prepare("SELECT svg FROM venue_maps").first("svg")).toBe("<svg/>");
    const store0 = site.DIRECTORY!.get(site.DIRECTORY!.idFromName("directory"));
    await store0.restore(name);
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM venue_maps WHERE svg IS NULL AND next_at <= '2026-12-31'").first("n"),
    ).toBe(1);
    expect(await db.prepare("SELECT slug FROM groups").first("slug")).toBe("sv");
    const store = site.DIRECTORY!.get(site.DIRECTORY!.idFromName("directory"));
    expect(await runDurableObjectAlarm(store)).toBe(true);
    expect((await store.backupStatus()).at).toBeTruthy();
    expect((await site.BACKUPS.list({ prefix: "directory/" })).objects).toHaveLength(2);
  });

  it("leave the drill's own object without a weekly backup, among the groups and beside the directory", async () => {
    const { id } = await group();
    await drill(site, id, false);
    await drill(site, "directory", false);
    for (const objects of [site.GROUPS, site.DIRECTORY!]) {
      const copy = objects.get(objects.idFromName("drill"));
      // Asking it anything starts it again: still no alarm of its own.
      await copy.digest();
      expect(await runInDurableObject(copy, (_, ctx) => ctx.storage.getAlarm())).toBeNull();
      // One set by an earlier release ends without a file under the object's id.
      await runInDurableObject(copy, (_, ctx) => ctx.storage.setAlarm(Date.now() + 1000));
      expect(await runDurableObjectAlarm(copy)).toBe(true);
      expect(await runInDurableObject(copy, (_, ctx) => ctx.storage.getAlarm())).toBeNull();
      expect((await site.BACKUPS.list({ prefix: `${copy.id.toString()}/` })).objects).toHaveLength(0);
    }
  });
});

describe("asking for one from CI", () => {
  const ask = (init: { body: string; headers: Record<string, string> }) =>
    exports.default.fetch(new Request("https://x.test/api/ops/groups", { method: "POST", ...init }));

  it("takes only a fresh request signed with the key", async () => {
    const { id, db } = await group();
    const good = signed({ action: "backup", group: id }, KEY);
    const res = await ask(good);
    expect(res.status).toBe(200);
    const { name } = await res.json<{ name: string }>();
    expect(name.startsWith(`${id}/`)).toBe(true);

    expect((await ask({ ...good, headers: {} })).status).toBe(403);
    expect((await ask({ ...good, body: good.body.replace("backup", "drill") })).status).toBe(403);
    expect((await ask(signed({ action: "backup", group: id }, "wrong"))).status).toBe(403);
    expect((await ask(signed({ action: "backup", group: id }, KEY, Date.now() - 5 * 60_000))).status).toBe(403);
    expect((await ask(signed({ action: "backup", group: "drill" }, KEY))).status).toBe(400);

    await db.prepare("DELETE FROM members WHERE id = 'b'").run();
    const back = await ask(signed({ action: "restore", group: id, name }, KEY));
    expect(back.status).toBe(200);
    expect(await members(db)).toBe(2);
    expect((await back.json<{ before: string }>()).before).not.toBe(name);
  });
});
