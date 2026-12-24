// node --test scripts/*.test.mjs : what a move takes along (move-group.mjs), from a database with every migration.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { decrypt, dumpOf, encrypt } from "./move-group.mjs";

const migrations = readdirSync("migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort();
const schema = [
  "CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT DEFAULT CURRENT_TIMESTAMP);",
  ...migrations.map(
    (f) => `${readFileSync(`migrations/${f}`, "utf8")};\nINSERT INTO d1_migrations (name) VALUES ('${f}');`,
  ),
].join("\n");

const rowsOf = (dump, name) => {
  const t = dump.tables.find((x) => x.table === name);
  return t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
};

test("everything comes along, its secrets under the new key", async () => {
  const link = encrypt("link", "old");
  const { dump, lost } = await dumpOf(
    `${schema}
     INSERT INTO members (id, username, wechat_nickname, token_hash, token_enc, status, requested_at)
       VALUES ('a', 'Ann', '微信', 'h', '${link}', 'active', 'x'), ('b', 'Bo', '微信', 'i', 'broken', 'active', 'x');
     INSERT INTO member_avatars (id, member_id, image, created_at) VALUES ('p', 'a', x'00ff07', 'x');
     INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES ('s', '1', 'a@x.co', 'y');
     INSERT INTO email_log (outcome, received_at) VALUES ('ok', 'x'), ('ok', 'x');
     DELETE FROM email_log WHERE id = 2;
     INSERT OR REPLACE INTO settings (key, value) VALUES ('site_title', '群'), ('admin_token_enc', '${link}'),
       ('admin_password_hash', 'z'), ('moved_to', 'closing'), ('relay_key', 'r');`,
    "old",
    "new",
  );
  assert.equal(lost, 1);
  assert.deepEqual(
    dump.migrations.map((m) => m.name),
    migrations,
  );
  const [ann, bo] = rowsOf(dump, "members");
  assert.equal(decrypt(ann.token_enc, "new"), "link");
  assert.equal(bo.token_enc, null);
  assert.deepEqual(rowsOf(dump, "member_avatars")[0].image, { base64: "AP8H" });
  assert.deepEqual(rowsOf(dump, "member_sessions"), []);
  assert.equal(dump.counters.find((c) => c.name === "email_log").seq, 2);
  const settings = Object.fromEntries(rowsOf(dump, "settings").map((s) => [s.key, s.value]));
  assert.equal(settings.site_title, "群");
  assert.equal(settings.relay_key, "r");
  assert.equal(decrypt(settings.admin_token_enc, "new"), "link");
  assert.ok(!("moved_to" in settings) && !("admin_password_hash" in settings));
});

test("a bot that was a GitHub secret becomes the group's own", async () => {
  const { dump } = await dumpOf(schema, "old", "new", "123:token");
  const own = rowsOf(dump, "settings").filter((s) => s.key === "telegram_bot_token_enc");
  assert.equal(own.length, 1);
  assert.equal(decrypt(own[0].value, "new"), "123:token");
});

test("a secret this script doesn't know stops the move", async () => {
  await assert.rejects(
    dumpOf(`${schema}\nINSERT INTO settings (key, value) VALUES ('new_enc', 'x');`, "a", "b"),
    /new_enc/,
  );
  await assert.rejects(dumpOf(`${schema}\nCREATE TABLE t (thing_enc TEXT);`, "a", "b"), /thing_enc/);
});
