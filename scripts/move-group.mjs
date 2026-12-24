// Moves a website of one group (its own Worker and D1 database) to /g/<slug> on the website of all groups.
// From the workflow Move group. The old website keeps its data as it was; it only leads to the new
// address (src/worker/moved.ts), so a move can be undone. Jay's and those with "keepsAddress" in sites.json
// (Ke Li 2026-12-24) stay open at the old address: the website of all groups answers there too, with the same
// group (scripts/worker-routes.mjs). Icons on home screens go on working, and who was signed in or got pushes
// there still is and does. Were that route gone, the old website would lead to the new address like the others.
//   node scripts/move-group.mjs <site> check   reads the database and makes the file, changes nothing
//   node scripts/move-group.mjs <site> move    closes the old website, copies, then points it to the new one
//   node scripts/move-group.mjs <site> finish  the last step of a move once more
//   node scripts/move-group.mjs <site> undo    opens the old website again as it was when it was closed, and
//                                              takes the group out: what was changed there since is lost,
//                                              but for a last backup
// <site>: jays, sbbc, bewithyou, coco, or staging: a rehearsal, the test site's old D1 database (made-up
// data) to /g/rehearsal there, with nothing closed, and staging-old.llmat.dev as its old address.
// This log is public: it says how many rows, never what is in them.
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { signed } from "./group-ops.mjs";
import { groupBackupKey } from "./open-group-backup.mjs";
import { closeAddress, openAddress } from "./worker-routes.mjs";

// As src/worker/lib/crypto.ts: every key is the SHA-256 of a secret, a value is base64url(iv || AES-GCM).
const keyOf = (secret) => createHash("sha256").update(secret).digest();
export function encrypt(text, secret) {
  const iv = randomBytes(12);
  const aes = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  return Buffer.concat([iv, aes.update(text, "utf8"), aes.final(), aes.getAuthTag()]).toString("base64url");
}
export function decrypt(value, secret) {
  const bytes = Buffer.from(value, "base64url");
  const aes = createDecipheriv("aes-256-gcm", keyOf(secret), bytes.subarray(0, 12));
  aes.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([aes.update(bytes.subarray(12, -16)), aes.final()]).toString("utf8");
}

/** As a website stores what it gave a browser to be known by (sha256() in src/worker/lib/crypto.ts). */
export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** An extra site's TOKEN_KEY (sync-secrets.mjs), and that of one group on such a website (groupEnv.ts). */
export const siteKey = (sitesKey, id) => createHmac("sha256", sitesKey).update(`site:${id}`).digest("base64url");
export const groupKey = (tokenKey, group) =>
  createHmac("sha256", keyOf(tokenKey)).update(`group:${group}`).digest("hex");

/** Not in the file: who is signed in and gets pushes comes with the old address (atOldAddress), the rest is over. */
const LEFT = ["member_sessions", "admin_sessions", "oauth_states", "push_subscriptions", "push_outbox"];
/** What browsers keep per address: the columns, in the order OldAddress in src/worker/newGroup.ts has them. */
const KEPT = {
  sessions: ["member_sessions", "id_hash, google_sub, email, expires_at, picture"],
  admins: ["admin_sessions", "id_hash, created_at, expires_at"],
  pushes: ["push_subscriptions", "endpoint, member_id, p256dh, auth, created_at"],
};
const LEFT_SETTINGS = [
  "moved_to",
  "admin_password_hash",
  "admin_password_env_fp",
  "admin_login_failures",
  "admin_login_locked_until",
  "directory_noted",
];
/** What is encrypted, by table and column; in settings by key. */
const SECRET = { members: ["token_enc"], apple_tokens: ["refresh_enc"] };
const SECRET_SETTINGS = ["admin_token_enc", "export_key_enc", "telegram_bot_token_enc"];

/**
 * The backup (src/worker/groupBackup.ts, Dump) of an exported database, its secrets encrypted with the new
 * key. A secret the old key doesn't open was lost there already (test/tokenKeyLoss.test.ts): kept as it
 * is, and counted. `botToken`: the bot of a website that had it as a secret, now kept in its settings.
 */
export async function dumpOf(sql, oldKey, newKey, botToken) {
  const { DatabaseSync } = await import("node:sqlite"); // here, as the tests load this file in the Worker
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  db.exec(sql);
  const quoted = (name) => `"${name}"`;
  let lost = 0;
  const again = (value) => {
    if (value === null || value === "") return value;
    let text;
    try {
      text = decrypt(value, oldKey);
    } catch {
      lost++;
      return null;
    }
    return encrypt(text, newKey);
  };
  const names = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY rowid")
    .all()
    .map((t) => t.name)
    .filter((n) => !/^(sqlite_|_cf_|d1_)/.test(n));
  // Another table with encrypted values has to be added to SECRET above.
  for (const table of names)
    for (const { name } of db.prepare(`PRAGMA table_info(${quoted(table)})`).all())
      if (name.endsWith("_enc") && !SECRET[table]?.includes(name))
        throw new Error(`${table}.${name} is not known here`);
  const tables = names.map((table) => {
    const columns = db
      .prepare(`PRAGMA table_info(${quoted(table)})`)
      .all()
      .map((c) => c.name);
    if (LEFT.includes(table)) return { table, columns, rows: [] };
    let rows = db
      .prepare(`SELECT ${columns.map(quoted).join(", ")} FROM ${quoted(table)} ORDER BY rowid`)
      .all()
      .map((r) => columns.map((c) => (SECRET[table]?.includes(c) ? again(r[c]) : r[c])));
    if (table === "apple_tokens") rows = rows.filter((r) => r[columns.indexOf("refresh_enc")] !== null);
    if (table === "settings") {
      const [k, v] = [columns.indexOf("key"), columns.indexOf("value")];
      for (const r of rows) {
        if (SECRET_SETTINGS.includes(r[k])) r[v] = again(r[v]);
        else if (r[k].endsWith("_enc")) throw new Error(`the setting ${r[k]} is not known here`);
      }
      rows = rows.filter((r) => !LEFT_SETTINGS.includes(r[k]) && r[v] !== null);
      if (botToken) {
        rows = rows.filter((r) => r[k] !== "telegram_bot_token_enc");
        const own = { key: "telegram_bot_token_enc", value: encrypt(botToken, newKey) };
        rows.push(columns.map((c) => own[c] ?? null));
      }
    }
    return {
      table,
      columns,
      rows: rows.map((r) =>
        r.map((v) => (v instanceof Uint8Array ? { base64: Buffer.from(v).toString("base64") } : v)),
      ),
    };
  });
  const dump = {
    migrations: db
      .prepare("SELECT name, applied_at FROM d1_migrations ORDER BY id")
      .all()
      .map((m) => ({ ...m })),
    tables,
    counters: db
      .prepare("SELECT name, seq FROM sqlite_sequence WHERE name NOT LIKE 'd1\\_%' ESCAPE '\\' ORDER BY name")
      .all()
      .map((c) => ({ ...c })),
  };
  db.close();
  return { dump, lost };
}

/** The file as the website of all groups keeps it (seal() in src/worker/groupBackup.ts). */
export function sealed(dump, name, key) {
  const iv = randomBytes(12);
  const aes = createCipheriv("aes-256-gcm", createHash("sha256").update(`file:${key}`).digest(), iv);
  aes.setAAD(Buffer.from(name));
  const zipped = gzipSync(Buffer.from(JSON.stringify(dump)));
  return Buffer.concat([iv, aes.update(zipped), aes.final(), aes.getAuthTag()]);
}

const extraSites = () =>
  Object.fromEntries(
    JSON.parse(readFileSync(new URL("../sites.json", import.meta.url), "utf8"))
      .filter((s) => !s.groups)
      .map((s) => [
        s.id,
        {
          database: `jaysbadminton-${s.id}`,
          origin: `https://${s.domain}`,
          name: s.name,
          icon: s.icon,
          keeps: !!s.keepsAddress,
        },
      ]),
  );
const SITES = {
  jays: {
    database: "jaysbadminton-wnam",
    origin: "https://jaysbadminton.llmat.dev",
    name: "Jay's 羽毛球",
    keeps: true,
  },
  staging: {
    database: "jaysbadminton-staging-wnam",
    origin: "https://staging-old.llmat.dev",
    name: "搬家演练",
    keeps: true,
    slug: "rehearsal",
  },
};

async function main(id, mode) {
  const site = { ...extraSites(), ...SITES }[id];
  if (!site || !["check", "move", "finish", "undo"].includes(mode))
    throw new Error("usage: move-group.mjs <site> check|move|finish|undo");
  const { SITES_KEY, LINK_ENCRYPTION_KEY, LINK_ENCRYPTION_KEY_STAGING, BACKUP_KEY } = process.env;
  const rehearsal = id === "staging";
  const need = rehearsal ? { LINK_ENCRYPTION_KEY_STAGING, BACKUP_KEY } : { SITES_KEY, LINK_ENCRYPTION_KEY, BACKUP_KEY };
  for (const [name, value] of Object.entries(need)) if (!value) throw new Error(`${name} is not set`);

  // Jay's site has its bot from a GitHub secret, the others from their settings.
  const botToken = id === "jays" ? process.env.TELEGRAM_BOT_TOKEN : undefined;
  if (id === "jays" && !botToken) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const slug = site.slug ?? id;
  const group = `moved-${slug}`;
  const to = rehearsal ? "https://staging.jaysbadminton.llmat.dev" : "https://badminton.llmat.dev";
  const worker = "jaysbadminton-groups";
  const host = new URL(site.origin).hostname;
  const bucket = rehearsal ? "jaysbadminton-staging-groups" : "jaysbadminton-groups";
  const fileKey = groupBackupKey(BACKUP_KEY, rehearsal ? "staging" : "groups");
  const oldKey = rehearsal ? LINK_ENCRYPTION_KEY_STAGING : id === "jays" ? LINK_ENCRYPTION_KEY : siteKey(SITES_KEY, id);
  const newKey = groupKey(rehearsal ? LINK_ENCRYPTION_KEY_STAGING : siteKey(SITES_KEY, "groups"), group);

  // Run from an empty folder, away from wrangler.jsonc (see move-d1.mjs).
  const away = mkdtempSync(join(tmpdir(), "move-group-"));
  const bin = resolve("node_modules/.bin/wrangler");
  const wrangler = (...args) =>
    execFileSync(bin, args, {
      cwd: away,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const relayKey = randomBytes(32).toString("base64url");
  const onOld = (sql) => {
    try {
      return wrangler("d1", "execute", site.database, "--remote", "--json", "--command", sql);
    } catch (err) {
      // The error quotes the command, and this log is public.
      throw new Error(`${site.database}: ${`${err.stderr}${err.stdout}`.replaceAll(relayKey, "…").slice(0, 2000)}`);
    }
  };
  const ops = async (ask) => {
    const res = await fetch(`${to}/api/ops/groups`, { method: "POST", ...signed({ group, ...ask }, fileKey) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${ask.action}: HTTP ${res.status} ${text}`);
    return JSON.parse(text);
  };
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  /** What the old website answers to a request that would change something. */
  const answer = async () => {
    const res = await fetch(`${site.origin}/api/release-notice`, { method: "POST", headers: { Origin: site.origin } });
    await res.body?.cancel();
    return res.status;
  };
  const answers = async (status) => {
    // Each of its Workers goes by what it read for up to 15 seconds.
    for (let i = 0; i < 6; i++) {
      await wait(10_000);
      if (i >= 2 && (await answer()) === status) return true;
    }
    return false;
  };
  const read = async () => {
    const file = join(away, "old.sql");
    wrangler("d1", "export", site.database, "--remote", "--output", file);
    const { dump, lost } = await dumpOf(readFileSync(file, "utf8"), oldKey, newKey, botToken);
    rmSync(file);
    const rows = dump.tables.reduce((n, t) => n + t.rows.length, 0);
    const count = (table) => dump.tables.find((t) => t.table === table)?.rows.length ?? 0;
    console.log(`read ${rows} rows: ${count("members")} members, ${count("events")} events`);
    if (lost) console.log(`::warning::${lost} links or tokens did not open with the old key and are left out`);
    return { dump, rows };
  };

  /** Who is signed in and gets pushes at the old address. In a rehearsal also a made-up visitor, to check with. */
  const atOldAddress = () => {
    const old = { host };
    for (const [key, [table, columns]] of Object.entries(KEPT))
      old[key] = JSON.parse(onOld(`SELECT ${columns} FROM ${table}`))[0].results.map((r) =>
        columns.split(", ").map((c) => r[c]),
      );
    if (!rehearsal) return { old };
    const [member] = JSON.parse(
      onOld("SELECT google_sub FROM members WHERE google_sub IS NOT NULL AND deleted_at IS NULL LIMIT 1"),
    )[0].results;
    const raw = randomBytes(32).toString("base64url");
    const until = new Date(Date.now() + 10 * 60_000).toISOString();
    old.sessions = [[sha256(raw), member?.google_sub ?? "rehearsal", "rehearsal@example.com", until, null]];
    return { old, raw };
  };

  /** The old address shows the group itself, not the way to the new one, and knows who was signed in there. */
  const checkOldAddress = async (raw) => {
    const get = (path, headers = {}) => fetch(site.origin + path, { redirect: "manual", headers });
    let status;
    for (let i = 0; i < 12; i++) {
      const res = await get("/api/public/site").catch(() => null);
      status = res?.status;
      const body = status === 200 ? await res.json() : void (await res?.body?.cancel());
      // The old website never says so of itself, and the new one only below /g/.
      if (body && !body.groups && (await get("/")).status === 200) break;
      if (i === 11) throw new Error(`${site.origin} does not show the group: HTTP ${status}`);
      await wait(5_000);
    }
    const google = (await get("/api/auth/google")).headers.get("location") ?? "";
    if (!google.includes(encodeURIComponent(`${site.origin}/api/auth/google/callback`)))
      throw new Error(`signing in at ${site.origin} would not come back there`);
    if (raw) {
      const session = await (await get("/api/auth/session", { Cookie: `jb_member=${raw}` })).json();
      if (session.signedIn !== true) throw new Error("who was signed in there is not any more");
    }
  };

  /**
   * What needs the group at its new address: its bot, its icon, and the password as the old website had it. Then
   * the old address is the group's too, if it keeps it.
   */
  const finish = async () => {
    const { old, raw } = site.keeps ? atOldAddress() : {};
    const [{ results }] = JSON.parse(onOld("SELECT value FROM settings WHERE key = 'admin_password_hash'"));
    const hash = results[0]?.value;
    const done = await ops({
      action: "finish",
      ...(site.icon && { icon: site.icon }),
      ...(hash && { hash, key: encrypt(oldKey, newKey) }),
      ...(old && { old }),
    });
    console.log("its own Telegram bot:", done.bot ? "answers there now" : "none");
    console.log("the 群主密码:", done.password ? "the same as before" : "one was set there already, or there was none");
    if (!site.keeps) {
      if (!(await answers(410))) throw new Error(`${site.origin} does not lead to the new address yet`);
      return;
    }
    console.log(`brought along: ${done.signedIn} browsers signed in, ${done.pushes} that get pushes`);
    if (!rehearsal) {
      await openAddress(host, worker);
      // The old website's Workers go by what they read for up to 15 seconds; after that they don't answer like this.
      await wait(20_000);
    }
    await checkOldAddress(raw);
    console.log(`${site.origin} shows the group too`);
  };

  try {
    if (mode === "finish") return void (await finish());
    if (mode === "check") return void (await read());
    if (mode === "undo") {
      // The old website first, so that there is always one. Its cron points its own bot back at it.
      if (!rehearsal) {
        await closeAddress(host, worker);
        onOld("DELETE FROM settings WHERE key IN ('moved_to', 'relay_key', 'telegram_webhook_secret')");
        console.log(`${site.origin} is open again`);
      }
      return void console.log(
        "taken out of the website of all groups:",
        JSON.stringify(await ops({ action: "disown" })),
      );
    }

    // Both websites must know how to do this before anything is closed.
    const known = await ops({ action: "finish" }).then(
      () => "it is there already",
      (err) => (/no group that moved here/.test(err.message) ? null : err.message),
    );
    if (known) throw new Error(`${to}/g/${slug}: ${known}`);
    let closed = false;
    try {
      if (!rehearsal) {
        closed = true;
        onOld(
          `INSERT INTO settings (key, value) VALUES ('relay_key', '${relayKey}'), ('moved_to', 'closing') ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        );
        if (!(await answers(503))) throw new Error(`${site.origin} did not close: release this version there first`);
        console.log(`${site.origin} takes no changes any more`);
      }
      const { dump, rows } = await read();
      const name = `${group}/${new Date().toISOString().replace(/[-:]/g, "")}.json.gz.enc`;
      writeFileSync(join(away, "file.enc"), sealed(dump, name, fileKey));
      wrangler("r2", "object", "put", `${bucket}/${name}`, "--file", join(away, "file.enc"), "--remote");
      const done = await ops({ action: "adopt", slug, title: site.name, name });
      if (done.rows !== rows) throw new Error(`${done.rows} of ${rows} rows arrived`);
      console.log(`${to}/g/${slug}: ${done.rows} rows, ${done.members} members who sign in`);
      if (!done.owner) console.log("the Owner has no Google or Apple account there: only the 群主密码 lets them in");
      if (!rehearsal) onOld(`UPDATE settings SET value = '${to}/g/${slug}' WHERE key = 'moved_to'`);
      closed = false;
    } catch (err) {
      if (closed) {
        onOld("DELETE FROM settings WHERE key IN ('moved_to', 'relay_key')");
        console.log(`::error::not moved; ${site.origin} is open again`);
      }
      await ops({ action: "disown" }).catch(() => {}); // when it got that far
      throw err;
    }
    // It has moved. What follows can be done again without undoing it.
    await finish();
  } finally {
    rmSync(away, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv[2], process.argv[3]);
