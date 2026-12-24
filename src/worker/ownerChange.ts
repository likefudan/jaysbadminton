import { MAINTAINER_CONTACT } from "../shared/contact";
import { SPAM_HINT, sendEmail, site } from "./approvalEmail";
import { OWNER } from "./audit";
import { OWNER_PIN } from "./auth";
import { getSettings, now, setSetting } from "./db";
import type { Env } from "./env";
import { HttpError, badRequest } from "./http";
import { organizersEnabled } from "./organizers";

/*
 * 更换群主 (Ke Li 2026-12-24, picked on a card): the Owner hands the group to one of its admins, with
 * the 安全 PIN, and it takes effect only when that admin accepts. The old Owner becomes an admin, and
 * the events and payments they are in charge of stay theirs. When the Owner cannot be reached, the
 * 超级管理员 of the website names an admin (routes/groups.ts), and that takes effect at once.
 *
 * Much of what is the Owner's is kept where no name stands (organizers.ts: their payment settings and
 * Telegram chat in `settings`, the values a new event starts from under the plain `last_…` keys, 'owner'
 * as who did something before they had a member record). So a change moves all of that to the person
 * it belongs to, in one batch with the change itself: either all of it happens or none.
 */

/** An offer not taken is gone after this long. */
export const OFFER_DAYS = 14;

const OFFER = "owner_offer";

interface Offer {
  to: string;
  at: string;
}

interface Person {
  id: string;
  username: string;
  email: string | null;
}

/** Who stands where no name is kept, and what the person taking over has under their own. */
const OWNERS = ["venmo_username", "venmo_email", "zelle_account", "email_last_at"] as const;
const CHAT = ["telegram_chat_id", "telegram_chat_name"] as const;

const ADMIN = "is_owner = 0 AND role = 'admin' AND status = 'active' AND deleted_at IS NULL AND google_sub IS NOT NULL";

function groupsOnly(env: Env): void {
  if (!env.GROUP) throw new HttpError(404, "not_found", "找不到这个地址");
}

async function owner(db: D1Database): Promise<Person> {
  const o = await db
    .prepare("SELECT id, username, COALESCE(google_email, email) AS email FROM members WHERE is_owner = 1")
    .first<Person>();
  if (!o) throw badRequest("这个群还没有群主");
  return o;
}

/** The admins the group can be handed to: only someone who already runs it, and signs in with an account. */
export async function candidates(env: Env): Promise<Person[]> {
  if (!organizersEnabled(env)) return [];
  const { results } = await env.DB.prepare(
    `SELECT id, username, COALESCE(google_email, email) AS email FROM members WHERE ${ADMIN} ORDER BY role_since, id`,
  ).all<Person>();
  return results;
}

async function candidate(env: Env, id: string): Promise<Person> {
  const found = (await candidates(env)).find((m) => m.id === id);
  if (!found) throw badRequest("只能交给这个群现在的管理员");
  return found;
}

/** The offer that waits, if it still stands: not past its days, and to someone who is still an admin. */
async function standing(env: Env): Promise<(Offer & { person: Person; until: string }) | null> {
  const raw = (await getSettings(env.DB, [OFFER]))[OFFER];
  if (!raw) return null;
  let offer: Offer;
  try {
    offer = JSON.parse(raw) as Offer;
  } catch {
    return null;
  }
  const until = new Date(Date.parse(offer.at) + OFFER_DAYS * 86_400_000).toISOString();
  if (until < now()) return null;
  const person = (await candidates(env)).find((m) => m.id === offer.to);
  return person ? { ...offer, person, until } : null;
}

export interface OwnerChangeView {
  admins: { id: string; name: string }[];
  offer: { to: { id: string; name: string }; at: string; until: string } | null;
}

/** For the Owner's page: who it can go to, and whom they have asked. */
export async function ownerChangeView(env: Env): Promise<OwnerChangeView> {
  groupsOnly(env);
  const offer = await standing(env);
  return {
    admins: (await candidates(env)).map((m) => ({ id: m.id, name: m.username })),
    offer: offer && { to: { id: offer.person.id, name: offer.person.username }, at: offer.at, until: offer.until },
  };
}

/** For the pages of the admin who is asked: who asks, and until when. Null for everyone else. */
export async function offerTo(env: Env, memberId: string | null): Promise<{ from: string; until: string } | null> {
  if (!env.GROUP || !memberId) return null;
  const offer = await standing(env);
  if (!offer || offer.to !== memberId) return null;
  return { from: (await owner(env.DB)).username, until: offer.until };
}

const hello = (name: string) => `${name}，你好！\n`;

async function mail(env: Env, to: Person, subject: string, text: string, key: string): Promise<void> {
  if (!to.email) return;
  try {
    await sendEmail(env, { to: to.email, subject, text: `${hello(to.username)}${text}\n\n${SPAM_HINT}`, key });
  } catch (err) {
    console.error("owner change email failed:", err);
  }
}

/** The Owner asks an admin to take the group over. One offer at a time: a new one replaces the old. */
export async function offerOwner(env: Env, toId: string): Promise<OwnerChangeView> {
  groupsOnly(env);
  const from = await owner(env.DB);
  const to = await candidate(env, toId);
  const at = now();
  await setSetting(env.DB, OFFER, JSON.stringify({ to: to.id, at } satisfies Offer)).run();
  const name = env.SITE_NAME ?? "";
  await mail(
    env,
    to,
    `${from.username} 想把「${name}」交给你`,
    `${from.username} 想让你来当「${name}」的群主。\n\n` +
      "接受以后，你就是群主：任命管理员、改时区、清空数据、永久删除这些只有群主能做的事由你来做，网站也会把这个群的事通知你。" +
      `${from.username} 会变成管理员，${from.username} 负责的活动和收的钱不变。你自己的活动、收款设置和 Telegram 也不变。\n\n` +
      `请用你的账号登录，在管理页的「设置」里选接受或不接受（${OFFER_DAYS} 天内有效）：\n${site(env, "/admin/google?tab=settings")}\n\n` +
      "你不点接受，什么都不会变。",
    `owner-offer/${env.GROUP!.id}/${at}`,
  );
  return ownerChangeView(env);
}

/** The Owner takes the offer back, or the admin says no. */
export async function dropOffer(env: Env, by: { declinedBy?: string } = {}): Promise<void> {
  groupsOnly(env);
  const offer = await standing(env);
  if (by.declinedBy !== undefined && offer?.to !== by.declinedBy) throw badRequest("没有等你接受的邀请");
  await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(OFFER).run();
  if (by.declinedBy === undefined || !offer) return;
  const from = await owner(env.DB);
  await mail(
    env,
    from,
    `${offer.person.username} 没有接受当群主`,
    `你请 ${offer.person.username} 来当「${env.SITE_NAME ?? ""}」的群主，对方没有接受。群主还是你，什么都没有变。`,
    `owner-declined/${env.GROUP!.id}/${offer.at}`,
  );
}

/** The admin who was asked accepts: the change happens now. */
export async function acceptOwner(env: Env, memberId: string | null): Promise<{ from: Person; to: Person }> {
  groupsOnly(env);
  const offer = await standing(env);
  if (!offer || !memberId || offer.to !== memberId) throw badRequest("这个邀请已经失效，请让群主再发一次");
  return changeOwner(env, offer.to, "offer");
}

const NOT_NOW = "owner-change-raced";

/**
 * Makes `toId` the Owner and the Owner an admin. `how` only words the emails: "offer" when the admin
 * accepted the Owner's offer, "site" when the 超级管理员 of the website named them.
 */
export async function changeOwner(
  env: Env,
  toId: string,
  how: "offer" | "site",
): Promise<{ from: Person; to: Person }> {
  groupsOnly(env);
  const db = env.DB;
  const from = await owner(db);
  const to = await candidate(env, toId);
  const ts = now();
  const s = await getSettings(db, [...OWNERS, ...CHAT]);
  const theirs = await db
    .prepare(
      "SELECT venmo_username, venmo_email, zelle_account, email_last_at FROM payment_profiles WHERE member_id = ?",
    )
    .bind(to.id)
    .first<{
      venmo_username: string | null;
      venmo_email: string | null;
      zelle_account: string | null;
      email_last_at: string | null;
    }>();
  const chat = await db
    .prepare("SELECT chat_id, chat_name FROM telegram_bindings WHERE member_id = ?")
    .bind(to.id)
    .first<{ chat_id: string | null; chat_name: string | null }>();
  const tail = `:${to.id}`;
  const set = (key: string, value: string | null | undefined) =>
    value ? setSetting(db, key, value) : db.prepare("DELETE FROM settings WHERE key = ?").bind(key);
  try {
    await db.batch([
      // Both as they were read, or nothing happens: json() of this text is an error, raised only when a row comes back.
      db
        .prepare(
          `SELECT json('${NOT_NOW}') WHERE NOT EXISTS (SELECT 1 FROM members WHERE id = ?1 AND is_owner = 1)
             OR NOT EXISTS (SELECT 1 FROM members WHERE id = ?2 AND ${ADMIN})`,
        )
        .bind(from.id, to.id),
      // Where nobody is named it has meant the Owner: from now on it names the person it was.
      db.prepare("UPDATE events SET manager_id = ? WHERE manager_id IS NULL").bind(from.id),
      db.prepare("UPDATE events SET payee_id = ? WHERE payee_id IS NULL").bind(from.id),
      db.prepare("UPDATE inbound_payments SET payee_id = ? WHERE payee_id IS NULL").bind(from.id),
      db.prepare("UPDATE event_audit SET actor_id = ? WHERE actor_id = ?").bind(from.id, OWNER),
      db.prepare("UPDATE group_audit SET actor_id = ? WHERE actor_id = ?").bind(from.id, OWNER),
      db.prepare("UPDATE court_maps SET updated_by = ? WHERE updated_by = ?").bind(from.id, OWNER),
      db.prepare("UPDATE court_map_history SET updated_by = ? WHERE updated_by = ?").bind(from.id, OWNER),
      db.prepare("UPDATE court_map_photos SET member_id = ? WHERE member_id = ?").bind(from.id, OWNER),
      // Payment settings: the Owner's leave `settings` for a row of their own, the new Owner's take their place.
      db.prepare("DELETE FROM payment_profiles WHERE member_id IN (?, ?)").bind(from.id, to.id),
      ...(s.venmo_username || s.zelle_account
        ? [
            db
              .prepare(
                `INSERT INTO payment_profiles (member_id, venmo_username, venmo_email, zelle_account, email_last_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                from.id,
                s.venmo_username || null,
                s.venmo_email || null,
                s.zelle_account || null,
                s.email_last_at || null,
                ts,
              ),
          ]
        : []),
      set("venmo_username", theirs?.venmo_username),
      set("venmo_email", theirs?.venmo_email),
      set("zelle_account", theirs?.zelle_account),
      set("email_last_at", theirs?.email_last_at),
      // Telegram, the same way. A code to connect that was not used yet is no longer good.
      db.prepare("DELETE FROM telegram_bindings WHERE member_id IN (?, ?)").bind(from.id, to.id),
      ...(s.telegram_chat_id
        ? [
            db
              .prepare("INSERT INTO telegram_bindings (member_id, chat_id, chat_name) VALUES (?, ?, ?)")
              .bind(from.id, s.telegram_chat_id, s.telegram_chat_name ?? null),
          ]
        : []),
      set("telegram_chat_id", chat?.chat_id),
      set("telegram_chat_name", chat?.chat_id ? chat.chat_name : null),
      db.prepare("DELETE FROM settings WHERE key IN ('telegram_bind_hash', 'telegram_bind_expires')"),
      // What a new event starts from: the Owner's go under their id, the new Owner's become the plain ones.
      db
        .prepare("DELETE FROM settings WHERE key LIKE 'last\\_%' ESCAPE '\\' AND substr(key, -length(?1)) = ?1")
        .bind(`:${from.id}`),
      db
        .prepare("UPDATE settings SET key = key || ?1 WHERE key LIKE 'last\\_%' ESCAPE '\\' AND instr(key, ':') = 0")
        .bind(`:${from.id}`),
      db
        .prepare(
          `UPDATE settings SET key = substr(key, 1, length(key) - length(?1))
           WHERE key LIKE 'last\\_%' ESCAPE '\\' AND substr(key, -length(?1)) = ?1`,
        )
        .bind(tail),
      // The 安全 PIN was the old Owner's: the new one sets their own, with a code sent to their email.
      db.prepare(
        `DELETE FROM settings WHERE key IN ('admin_password_hash', 'admin_password_key_enc', 'admin_login_failures',
           'admin_login_locked_until', 'admin_reset_hash', 'admin_reset_until', 'admin_reset_tries', 'admin_reset_sent')`,
      ),
      // "none", also in a group that moved here with its 群主密码: nobody signs in with a password any more.
      setSetting(db, OWNER_PIN, "none"),
      db.prepare("DELETE FROM admin_sessions"),
      db.prepare("DELETE FROM settings WHERE key = ?").bind(OFFER),
      db.prepare("UPDATE members SET is_owner = 0, role = 'admin', role_since = ? WHERE id = ?").bind(ts, from.id),
      db.prepare("UPDATE members SET is_owner = 1, role = 'member', role_since = NULL WHERE id = ?").bind(to.id),
      db
        .prepare(
          "INSERT INTO group_audit (actor_id, target_id, action, detail, at) VALUES (?, ?, 'owner_change', ?, ?)",
        )
        .bind(
          how === "site" ? "system" : to.id,
          to.id,
          how === "site"
            ? `网站把群主从 ${from.username} 换成了 ${to.username}，${from.username} 成为管理员`
            : `${to.username} 接受了 ${from.username} 的邀请，成为群主；${from.username} 成为管理员`,
          ts,
        ),
    ]);
  } catch (err) {
    if (String(err).includes("malformed JSON") || String(err).includes(NOT_NOW))
      throw badRequest("刚才有别的操作改了群主或管理员，请刷新页面后再试");
    throw err;
  }
  const name = env.SITE_NAME ?? "";
  const pin = `请先在管理页「设置 › 账号与安全」里设一个安全 PIN（验证码会发到这个邮箱），改收款账户、永久删除这些操作要用它确认。原来的 PIN 已经作废。`;
  await mail(
    env,
    to,
    `你现在是「${name}」的群主`,
    (how === "site"
      ? `网站的管理员把「${name}」的群主换成了你，原来的群主 ${from.username} 成为管理员。`
      : `你接受了 ${from.username} 的邀请，现在是「${name}」的群主，${from.username} 成为管理员。`) +
      `\n\n${from.username} 负责的活动和收的钱不变；你的活动、收款设置和 Telegram 也不变。\n${pin}\n\n管理页：\n${site(env, "/admin/google")}`,
    `owner-new/${env.GROUP!.id}/${ts}`,
  );
  await mail(
    env,
    from,
    `「${name}」的群主换成了 ${to.username}`,
    (how === "site"
      ? `网站的管理员把「${name}」的群主换成了 ${to.username}。`
      : `${to.username} 接受了你的邀请，现在是「${name}」的群主。`) +
      "你现在是这个群的管理员：你负责的活动、你收的钱、你的收款设置和 Telegram 都不变，只是任命管理员、清空数据、永久删除这些只有群主能做的事，以后由新群主来做。" +
      (how === "site" ? `\n\n如果这不对，请联系网站维护者：${MAINTAINER_CONTACT}` : ""),
    `owner-old/${env.GROUP!.id}/${ts}`,
  );
  return { from, to };
}
