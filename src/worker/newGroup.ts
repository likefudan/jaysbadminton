import { checkPassword as checkPasswordRule } from "../shared/rules";
import { isTheme, normalizeTheme } from "../shared/themes";
import { issueAdminToken, setPassword, syncEnvPassword, takePassword } from "./auth";
import { APPLE_PREFIX } from "./appleTokens";
import { getSettings, now, setSetting } from "./db";
import {
  type Account,
  createGroup,
  directory,
  type Group,
  groupBySlug,
  type GroupMember,
  mayCreate,
  noteMembers,
} from "./directory";
import type { Env } from "./env";
import type { BackupEnv } from "./groupBackup";
import { groupEnv } from "./groupEnv";
import { badRequest, str } from "./http";
import { decryptToken, sha256 } from "./lib/crypto";
import { createMember, validateNames } from "./members";
import { moveWebhook } from "./telegram";

/*
 * Making a group (the 建群 page, routes/groups.ts), and keeping the directory's copy of who is in it.
 */

/**
 * Makes the group an approval allows: its database first, with its Owner, and then its place in the
 * directory, which is what gives it an address. When that fails (the address was just taken) the
 * database nobody can reach is removed again.
 */
export async function makeGroup(site: Env, account: Account, body: Record<string, unknown>): Promise<Group> {
  const db = directory(site);
  const username = str(body.username).trim();
  const password = str(body.password);
  const weak = checkPasswordRule(password);
  await mayCreate(db, account.id, body);
  validateNames(username, username);
  if (weak) throw badRequest(weak);

  const id = crypto.randomUUID();
  const store = site.GROUPS!.get(site.GROUPS!.idFromName(id), { locationHint: "wnam" });
  try {
    const env = await groupEnv(site, { id, slug: str(body.slug).trim(), name: "" });
    await env.DB.batch([
      setSetting(env.DB, "site_title", str(body.name).replace(/\s+/g, " ").trim()),
      setSetting(env.DB, "theme", isTheme(body.theme) ? body.theme : ""),
      setSetting(env.DB, "auto_join", body.approval === false ? "1" : "0"),
    ]);
    await createMember(env, {
      username,
      wechatNickname: username,
      status: "active",
      isOwner: true,
      googleSub: account.provider === "apple" ? APPLE_PREFIX + account.sub : account.sub,
      googleEmail: account.email,
    });
    await syncEnvPassword(env); // first, or it would put its own over the Owner's later
    await setPassword(env, password);
    await issueAdminToken(env); // the first-time setup page is not for this group
    await store.nameIt(id);
    return await createGroup(db, account.id, body, id);
  } catch (err) {
    await store.wipe().catch((e) => console.error("removing a half-made group failed:", e));
    throw err;
  }
}

/**
 * Tells the directory who is in the group now, and its name and colours, when that has changed since
 * the last time. Run after every change made in a group (index.ts), so nothing that changes a member
 * has to think of it, and one that failed is made up for by the next.
 */
export async function noteGroup(site: Env, env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT google_sub AS sub, apple_sub AS apple, google_email AS email, username AS name, status,
       CASE WHEN is_owner = 1 THEN 'owner' ELSE role END AS role
     FROM members WHERE google_sub IS NOT NULL AND deleted_at IS NULL AND status IN ('active', 'pending') ORDER BY id`,
  ).all<{
    sub: string;
    apple: string | null;
    email: string | null;
    name: string;
    status: string;
    role: GroupMember["role"];
  }>();
  const s = await getSettings(env.DB, ["site_title", "theme", "directory_noted"]);
  const now = { name: s.site_title || env.SITE_NAME || "", theme: normalizeTheme(s.theme), members: results };
  const digest = await sha256(JSON.stringify(now));
  if (digest === s.directory_noted) return;
  await noteMembers(directory(site), env.GROUP!.id, {
    ...now,
    members: results.flatMap((m) => {
      const is = {
        email: (m.email ?? "").toLowerCase(),
        name: m.name,
        role: m.role,
        pending: m.status === "pending" ? 1 : 0,
      };
      if (m.sub.startsWith(APPLE_PREFIX))
        return [{ ...is, provider: "apple" as const, sub: m.sub.slice(APPLE_PREFIX.length) }];
      const google = { ...is, provider: "google" as const, sub: m.sub };
      // Signed in to the app with the Apple ID they bound here: the same groups.
      return m.apple ? [google, { ...is, provider: "apple" as const, sub: m.apple }] : [google];
    }),
  });
  await setSetting(env.DB, "directory_noted", digest).run();
}

/*
 * A website of one group moves here (scripts/move-group.mjs): its data comes as a backup file, already
 * encrypted for this group's own key, and it gets its place in the directory with no application. Such a
 * group's id starts with "moved-", and only such a group can be sent back out again.
 */
const ADOPTED = /^moved-[a-z0-9-]+$/;

export async function adoptGroup(
  site: BackupEnv,
  is: { id: string; slug: string; name: string; file: string },
): Promise<{ rows: number; members: number; owner: boolean; ownBot: boolean }> {
  const db = directory(site);
  if (!ADOPTED.test(is.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(is.slug) || is.slug.length > 30)
    throw new Error("bad id or address");
  if (await db.prepare("SELECT 1 FROM groups WHERE id = ? OR slug = ?").bind(is.id, is.slug).first())
    throw new Error(`/g/${is.slug} is taken`);
  const store = site.GROUPS.get(site.GROUPS.idFromName(is.id), { locationHint: "wnam" });
  try {
    const rows = await store.restore(is.file);
    await store.nameIt(is.id);
    const env = await groupEnv(site, is);
    const s = await getSettings(env.DB, ["admin_token_enc", "telegram_bot_token_enc", "site_title", "theme"]);
    // Whatever was encrypted opens with this group's key, or links and the bot would be lost unnoticed.
    const { results: links } = await env.DB.prepare(
      "SELECT token_enc AS enc FROM members WHERE token_enc IS NOT NULL",
    ).all<{ enc: string }>();
    for (const enc of [s.admin_token_enc, s.telegram_bot_token_enc, ...links.map((l) => l.enc)])
      if (enc) await decryptToken(enc, env.TOKEN_KEY);
    await syncEnvPassword(env);
    await db
      .prepare("INSERT INTO groups (id, slug, name, theme, owner_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)")
      .bind(is.id, is.slug, s.site_title || is.name, normalizeTheme(s.theme), now())
      .run();
    await noteGroup(site, env);
    const { members } = (await db
      .prepare("SELECT COUNT(*) AS members FROM memberships WHERE group_id = ?")
      .bind(is.id)
      .first<{ members: number }>())!;
    const group = await groupBySlug(db, is.slug);
    return { rows, members, owner: !!group?.owner_id, ownBot: !!s.telegram_bot_token_enc };
  } catch (err) {
    await db.prepare("DELETE FROM groups WHERE id = ?").bind(is.id).run();
    await emptied(site, is.id).catch((e) => console.error("removing a half-moved group failed:", e));
    throw err;
  }
}

/** Nothing left under this id, and ready to be used again: the object starts afresh with its tables. */
async function emptied(site: BackupEnv, id: string): Promise<void> {
  const store = () => site.GROUPS.get(site.GROUPS.idFromName(id), { locationHint: "wnam" });
  await store().wipe();
  await store()
    .restart()
    .catch(() => {}); // always fails, as the object is gone
}

async function adopted(site: BackupEnv, id: string): Promise<Group> {
  const group = ADOPTED.test(id)
    ? await directory(site).prepare("SELECT * FROM groups WHERE id = ?").bind(id).first<Group>()
    : null;
  if (!group) throw new Error("no group that moved here has this id");
  return group;
}

/** What browsers keep per address, from the old website's database: rows of these columns, as listed. */
export interface OldAddress {
  host: string;
  /** id_hash, google_sub, email, expires_at, picture */
  sessions: (string | null)[][];
  /** id_hash, created_at, expires_at */
  admins: string[][];
  /** endpoint, member_id, p256dh, auth, created_at */
  pushes: string[][];
}

const cells = (n: number) => Array.from({ length: n }, (_, i) => `json_extract(value, '$[${i}]')`).join(", ");

/**
 * The group is open at its old address too (groupEnv.ts). Who was signed in or got pushes there still is and
 * does. Only the first time: later they may have signed out, or turned them off.
 */
async function openOldAddress(
  site: BackupEnv,
  env: Env,
  group: Group,
  old: OldAddress,
): Promise<{ signedIn: number; pushes: number }> {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(old.host) || old.host === new URL(site.SITE_ORIGIN).hostname)
    throw new Error("bad old address");
  if (group.old_host === old.host) return { signedIn: 0, pushes: 0 };
  const at = now();
  const signedIn = await env
    .SESSIONS!.prepare(
      `INSERT OR IGNORE INTO member_sessions (id_hash, google_sub, email, expires_at, picture)
       SELECT ${cells(5)} FROM json_each(?1) WHERE json_extract(value, '$[3]') > ?2`,
    )
    .bind(JSON.stringify(old.sessions), at)
    .run();
  // Someone who turned pushes on at the new address already doesn't get each of them twice.
  const mine = `SELECT ${cells(5)} FROM json_each(?1)
     WHERE json_extract(value, '$[1]') IN (SELECT id FROM members WHERE deleted_at IS NULL)
       AND (json_extract(value, '$[0]') LIKE 'fcm:%' OR json_extract(value, '$[1]') NOT IN
         (SELECT member_id FROM push_subscriptions WHERE endpoint NOT LIKE 'fcm:%'))`;
  const [, pushes] = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO admin_sessions (id_hash, created_at, expires_at)
       SELECT ${cells(3)} FROM json_each(?1) WHERE json_extract(value, '$[2]') > ?2`,
    ).bind(JSON.stringify(old.admins), at),
    env.DB.prepare(
      `INSERT OR IGNORE INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) ${mine}`,
    ).bind(JSON.stringify(old.pushes)),
    env.DB.prepare(
      `INSERT OR IGNORE INTO push_old_address (endpoint)
       SELECT endpoint FROM push_subscriptions WHERE endpoint NOT LIKE 'fcm:%'
         AND endpoint IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))`,
    ).bind(JSON.stringify(old.pushes)),
  ]);
  await directory(site).prepare("UPDATE groups SET old_host = ? WHERE id = ?").bind(old.host, group.id).run();
  return { signedIn: signedIn.meta.changes, pushes: pushes!.meta.changes };
}

/**
 * Once the old website leads here: the group's own bot answers here, its icon keeps its colour, and the
 * Owner's password works here. Can be done again: a password set here since stays.
 */
export async function finishAdopted(
  site: BackupEnv,
  id: string,
  is: { icon?: string; hash?: string; key?: string; old?: OldAddress },
): Promise<{ bot: boolean; password: boolean; signedIn?: number; pushes?: number }> {
  const group = await adopted(site, id);
  const env = await groupEnv(site, group);
  await directory(site)
    .prepare("UPDATE groups SET icon = ? WHERE id = ?")
    .bind(is.icon ?? null, id)
    .run();
  const password = !!(is.hash && is.key) && (await takePassword(env, is.hash, is.key));
  const open = is.old && (await openOldAddress(site, env, group, is.old));
  return { password, bot: await moveWebhook(env), ...open };
}

/** Takes it out again, after a last backup. The old website still has its data as it was. */
export async function disownGroup(site: BackupEnv, id: string): Promise<{ before: string }> {
  await adopted(site, id);
  const store = site.GROUPS.get(site.GROUPS.idFromName(id), { locationHint: "wnam" });
  const before = await store.backup(id);
  const db = directory(site);
  // First everyone's place in it, so that who is in no other group is forgotten here again.
  await noteMembers(db, id, { name: "", theme: "", members: [] });
  await db.prepare("DELETE FROM groups WHERE id = ?").bind(id).run();
  await emptied(site, id);
  return { before };
}
