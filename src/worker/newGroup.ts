import { checkPassword as checkPasswordRule } from "../shared/rules";
import { isGroupTag } from "../shared/groupTags";
import { isTheme, normalizeSiteTheme } from "../shared/themes";
import { issueAdminToken, OWNER_PIN, setPassword, syncEnvPassword, takePassword } from "./auth";
import { APPLE_PREFIX } from "./appleTokens";
import { getSettings, now, setSetting } from "./db";
import {
  type Account,
  type Application,
  apply,
  approveAndPlace,
  claim,
  createGroup,
  directory,
  type Group,
  groupBySlug,
  type GroupMember,
  mayCreate,
  noteMembers,
  unclaim,
} from "./directory";
import type { Env } from "./env";
import type { BackupEnv } from "./groupBackup";
import { groupEnv } from "./groupEnv";
import { badRequest, str } from "./http";
import { decryptToken, sha256 } from "./lib/crypto";
import { createMember, validateNames } from "./members";
import { allSiteSettings, newGroupSettings } from "./siteSettings";
import { moveWebhook } from "./telegram";

/*
 * Making a group (the 建群 page, routes/groups.ts), and keeping the directory's copy of who is in it.
 */

/** The Owner's name in the group, as both ways of making a group check it. */
function ownerName(body: Record<string, unknown>): string {
  const username = str(body.username).trim();
  validateNames(username, username);
  return username;
}

/**
 * A group's own database, with its settings and its Owner. With no `password` the group has no 安全 PIN
 * yet: its Owner sets one, with a code sent to their email, when something first asks for it
 * (passwordReset.ts).
 */
async function stock(
  site: Env,
  id: string,
  is: { slug: string; name: string; theme: string | null; approval: boolean; username: string },
  owner: Pick<Account, "provider" | "sub" | "email">,
  password: string | null,
): Promise<void> {
  const store = site.GROUPS!.get(site.GROUPS!.idFromName(id), { locationHint: "wnam" });
  const env = await groupEnv(site, { id, slug: is.slug, name: "" });
  // What the website gives every new group to start with (全站设置 › 新群默认设置).
  const start = newGroupSettings(await allSiteSettings(directory(site)));
  await env.DB.batch([
    ...Object.entries(start).map(([key, value]) => setSetting(env.DB, key, value)),
    setSetting(env.DB, "site_title", is.name.replace(/\s+/g, " ").trim()),
    setSetting(env.DB, "theme", isTheme(is.theme) ? is.theme : ""),
    setSetting(env.DB, "auto_join", is.approval ? "0" : "1"),
  ]);
  await createMember(env, {
    username: is.username,
    wechatNickname: is.username,
    status: "active",
    isOwner: true,
    googleSub: owner.provider === "apple" ? APPLE_PREFIX + owner.sub : owner.sub,
    googleEmail: owner.email,
  });
  await syncEnvPassword(env); // first, or it would put its own over the Owner's later
  if (password === null) await setSetting(env.DB, OWNER_PIN, "none").run();
  else await setPassword(env, password);
  await issueAdminToken(env); // the first-time setup page is not for this group
  await store.nameIt(id);
}
const wipe = (site: Env, id: string) =>
  site
    .GROUPS!.get(site.GROUPS!.idFromName(id), { locationHint: "wnam" })
    .wipe()
    .catch((e) => console.error("removing a half-made group failed:", e));

/** 建群 in one step (Ke Li 2026-12-24): the application says all that making the group takes. */
export const applyForGroup = (
  site: Env,
  account: Account,
  body: Record<string, unknown>,
  replace = false,
): Promise<Application> => apply(directory(site), account.id, body, ownerName(body), replace);

/**
 * Approves an application and makes its group at once: the group's database first, with its Owner, then
 * its place in the directory, which is what gives it an address and its number. When that fails the
 * database nobody can reach is removed again, and the application waits as before.
 */
export async function approveGroup(
  site: Env,
  application: number,
  by: string,
  note: string | null,
): Promise<{ application: Application; group: Group }> {
  const db = directory(site);
  const a = await claim(db, application);
  if (!a) throw badRequest("这个申请已经处理过了，或者别人正在处理，请刷新页面");
  const id = crypto.randomUUID();
  try {
    const owner = await db
      .prepare("SELECT provider, sub, email FROM accounts WHERE id = ?")
      .bind(a.account_id)
      .first<Pick<Account, "provider" | "sub" | "email">>();
    if (!owner || !a.slug || !a.username) throw badRequest("这个申请不完整，不能建群");
    await stock(
      site,
      id,
      { slug: a.slug, name: a.group_name, theme: a.theme, approval: a.approval !== 0, username: a.username },
      owner,
      null,
    );
    const done = await approveAndPlace(db, a, id, by, note);
    if (!done) throw badRequest("这个申请已经处理过了，请刷新页面");
    return done;
  } catch (err) {
    await wipe(site, id);
    await unclaim(db, application);
    throw err;
  }
}

/**
 * Makes the group an approval from before allows (an application that said only what was asked then):
 * its database first, with its Owner, and then its place in the directory. When that fails (the 群号 was
 * just taken) the database nobody can reach is removed again.
 */
export async function makeGroup(site: Env, account: Account, body: Record<string, unknown>): Promise<Group> {
  const db = directory(site);
  const username = ownerName(body);
  const password = str(body.password);
  const weak = checkPasswordRule(password);
  if (weak) throw badRequest(weak);
  await mayCreate(db, account.id, body);
  const id = crypto.randomUUID();
  try {
    await stock(
      site,
      id,
      {
        slug: str(body.slug).trim(),
        name: str(body.name),
        theme: null,
        approval: body.approval !== false,
        username,
      },
      account,
      password,
    );
    return await createGroup(db, account.id, body, id);
  } catch (err) {
    await wipe(site, id);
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
     FROM members WHERE google_sub IS NOT NULL AND deleted_at IS NULL
       AND (status IN ('active', 'pending') OR left_at IS NOT NULL) ORDER BY id`,
  ).all<{
    sub: string;
    apple: string | null;
    email: string | null;
    name: string;
    status: string;
    role: GroupMember["role"];
  }>();
  const s = await getSettings(env.DB, ["site_title", "theme", "group_tag", "directory_noted"]);
  const now = {
    name: s.site_title || env.SITE_NAME || "",
    theme: normalizeSiteTheme(s.theme),
    tag: isGroupTag(s.group_tag) ? s.group_tag : null,
    members: results,
  };
  // `v`: what the directory is told changed (an Apple ID bound here is a way in, not an account), so
  // every group tells it once more.
  const digest = await sha256(JSON.stringify({ ...now, v: 2 }));
  if (digest === s.directory_noted) return;
  await noteMembers(directory(site), env.GROUP!.id, {
    ...now,
    members: results.map((m): GroupMember => {
      const is = {
        email: (m.email ?? "").toLowerCase(),
        name: m.name,
        role: m.role,
        pending: m.status === "pending" ? 1 : 0,
        // 退群: listed until the group lets go of them, for what they may still owe (hub.ts leftAnswer).
        ...(m.status === "inactive" && { left: 1 }),
      };
      if (m.sub.startsWith(APPLE_PREFIX)) return { ...is, provider: "apple", sub: m.sub.slice(APPLE_PREFIX.length) };
      // The Apple ID they bound here is another way in to the same account (logins.ts).
      return { ...is, provider: "google", sub: m.sub, ...(m.apple && { apple: m.apple }) };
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
    // Its number: the one kept for it (0 to 3 are the four first groups', and one that left and comes back
    // has its own still), or the next.
    const at = now();
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO group_numbers (group_id, given_at) VALUES (?, ?)").bind(is.id, at),
      db
        .prepare(
          `INSERT INTO groups (id, slug, number, name, theme, owner_id, created_at)
           VALUES (?, ?, (SELECT number FROM group_numbers WHERE group_id = ?), ?, ?, NULL, ?)`,
        )
        .bind(is.id, is.slug, is.id, s.site_title || is.name, normalizeSiteTheme(s.theme), at),
    ]);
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
