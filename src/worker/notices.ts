import {
  NOTICE_BODY_MAX,
  NOTICE_KEEP_DAYS,
  NOTICE_PICTURES_MAX,
  NOTICE_PICTURE_BYTES,
  NOTICE_SHOW_DAYS_MAX,
  NOTICE_TITLE_MAX,
  noticePlain,
  titleLength,
} from "../shared/notice";
import { isDate, isTime, localToUtc } from "../shared/time";
import type { Notice, NoticeSummary } from "../shared/types";
import type { Actor } from "./access";
import { now } from "./db";
import type { Env } from "./env";
import { HttpError, badRequest, jpegBytes, str } from "./http";
import { randomToken } from "./lib/crypto";
import { payeeName } from "./payees";
import type { PushMessage } from "./push";
import { zoneNow, zoneOf } from "./zone";

/*
 * 群通知 (Ke Li 2026-12-31: 「群主要通知大家一件事情，举个例子，抽奖活动、比赛穿什么衣服」): the Owner or an
 * admin writes a title, a text and up to four pictures, and until when it stands on top of everyone's
 * 今天 and 活动. Whoever read it puts it away on their own phone; past its time it is among 历史活动 for
 * everyone, and NOTICE_KEEP_DAYS later it is deleted with its pictures.
 *
 * Only for the group's members in good standing (Ke Li: 「只有这个群里面处于正常状态的账号才能看到，被停用、
 * 被删除的都应该是看不到的，群外的人更看不到了」): every way to read one, its pictures too, asks for the
 * member first (routes/member.ts).
 *
 * The pictures are files in the website's bucket, never rows: a backup of a group holds every row in
 * memory several times over (groupBackup.ts). A site without the bucket takes notices without pictures.
 */

/** Where a group's pictures are kept: the website's bucket under a name of the group's own. */
export interface NoticeFiles {
  put(name: string, bytes: Uint8Array): Promise<void>;
  get(name: string): Promise<ArrayBuffer | null>;
  drop(names: string[]): Promise<void>;
}
export const noticeFilesAt = (bucket: R2Bucket, prefix: string): NoticeFiles => ({
  put: async (name, bytes) => {
    await bucket.put(prefix + name, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  },
  get: async (name) => (await (await bucket.get(prefix + name))?.arrayBuffer()) ?? null,
  drop: async (names) => {
    if (names.length) await bucket.delete(names.map((n) => prefix + n));
  },
});
/** Every picture of a group that is being deleted (groupEnd.ts). */
export async function dropGroupNoticeFiles(bucket: R2Bucket, groupId: string): Promise<void> {
  for (let cursor: string | undefined; ; ) {
    const page = await bucket.list({ prefix: groupPrefix(groupId), cursor });
    if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
    if (!page.truncated) break;
    cursor = page.cursor;
  }
}
export const groupPrefix = (groupId: string) => `notices/${groupId}/`;
const files = (env: Env): NoticeFiles | null =>
  env.NOTICE_FILES ?? (env.PICTURES && !env.GROUP ? noticeFilesAt(env.PICTURES, "notices/site/") : null);
export const noticePicturesOn = (env: Env) => !!files(env);

interface Row {
  id: number;
  title: string;
  body: string;
  pictures: string;
  show_until: string;
  created_by: string | null;
  created_at: string;
  by_name?: string | null;
}
const names = (r: Pick<Row, "pictures">): string[] => {
  try {
    const list = JSON.parse(r.pictures) as unknown;
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === "string") : [];
  } catch {
    return [];
  }
};
const summary = (r: Row, zone: string): NoticeSummary => ({
  id: r.id,
  title: r.title,
  by: r.by_name ?? "",
  at: r.created_at,
  until: r.show_until,
  zone,
  pictures: names(r).length,
});
const WITH_NAME = `SELECT n.*, (SELECT m.username FROM members m
  WHERE m.id = n.created_by AND m.deleted_at IS NULL) AS by_name FROM notices n`;

/** Those still on top, the newest first: for a member's 今天 and 活动. */
export async function noticesOnTop(env: Env, at = new Date()): Promise<NoticeSummary[]> {
  const { results } = await env.DB.prepare(`${WITH_NAME} WHERE n.show_until > ? ORDER BY n.id DESC LIMIT 20`)
    .bind(at.toISOString())
    .all<Row>();
  return results.map((r) => summary(r, zoneOf(env)));
}

/** Every one the group still keeps, the newest first: 历史活动, and the list of whoever sends them. */
export async function noticesKept(env: Env): Promise<NoticeSummary[]> {
  const { results } = await env.DB.prepare(`${WITH_NAME} ORDER BY n.id DESC LIMIT 200`).all<Row>();
  return results.map((r) => summary(r, zoneOf(env)));
}

const gone = () => new HttpError(404, "not_found", "这条通知已经不在了");
const idOf = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw gone();
  return n;
};

export async function noticeOf(env: Env, id: unknown): Promise<Notice> {
  const r = await env.DB.prepare(`${WITH_NAME} WHERE n.id = ?`).bind(idOf(id)).first<Row>();
  if (!r) throw gone();
  return { ...summary(r, zoneOf(env)), body: r.body };
}

/** One picture's bytes, by its place in the notice (0 is the first). */
export async function noticePicture(env: Env, id: unknown, index: unknown): Promise<ArrayBuffer> {
  const r = await env.DB.prepare("SELECT pictures FROM notices WHERE id = ?")
    .bind(idOf(id))
    .first<Pick<Row, "pictures">>();
  const name = r && names(r)[Number(index)];
  const bytes = name ? await files(env)?.get(name) : null;
  if (!bytes) throw new HttpError(404, "not_found", "找不到这张图片");
  return bytes;
}

/** What the form sent, checked; `until` is the moment the group's own clock shows that day and time. */
async function checked(env: Env, body: Record<string, unknown>, at: Date) {
  const title = str(body.title).replace(/\s+/g, " ").trim();
  if (!title) throw badRequest("请写标题");
  if (titleLength(title) > NOTICE_TITLE_MAX) throw badRequest(`标题最多 ${NOTICE_TITLE_MAX} 个字`);
  const text = str(body.body).replace(/\r\n?/g, "\n").trim();
  if (!text) throw badRequest("请写详情");
  if (text.length > NOTICE_BODY_MAX) throw badRequest(`详情最多 ${NOTICE_BODY_MAX} 个字`);
  const date = str(body.untilDate);
  const time = str(body.untilTime);
  if (!isDate(date) || !isTime(time)) throw badRequest("请选择显示到哪天几点");
  const until = localToUtc(date, time, await zoneNow(env));
  if (Date.parse(until) <= at.getTime()) throw badRequest("「显示到」的时间已经过了");
  if (Date.parse(until) > at.getTime() + NOTICE_SHOW_DAYS_MAX * 86_400_000)
    throw badRequest(`最多显示 ${NOTICE_SHOW_DAYS_MAX} 天`);
  const sent = body.pictures === undefined ? [] : body.pictures;
  if (!Array.isArray(sent) || sent.length > NOTICE_PICTURES_MAX)
    throw badRequest(`最多附 ${NOTICE_PICTURES_MAX} 张图片`);
  if (sent.length > 0 && !files(env)) throw badRequest("这个网站的通知还不能附图片");
  const pictures = sent.map((p) => jpegBytes(p, NOTICE_PICTURE_BYTES, false));
  return { title, text, until, pictures };
}

/** Sends one: written down, its pictures filed, and (where asked) a push queued for everyone else. */
export async function sendNotice(
  env: Env,
  actor: Pick<Actor, "memberId">,
  body: Record<string, unknown>,
  at = new Date(),
): Promise<{ notice: NoticeSummary; pushed: boolean }> {
  const { title, text, until, pictures } = await checked(env, body, at);
  const store = files(env);
  const filed: string[] = [];
  // The files first: a notice never names a picture that is not there. One that fails takes the others back.
  try {
    for (const bytes of pictures) {
      const name = randomToken();
      await store!.put(name, bytes);
      filed.push(name);
    }
  } catch (err) {
    await store?.drop(filed).catch(() => undefined);
    throw err;
  }
  const row = await env.DB.prepare(
    `INSERT INTO notices (title, body, pictures, show_until, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *`,
  )
    .bind(title, text, JSON.stringify(filed), until, actor.memberId, now())
    .first<Row>();
  const by = actor.memberId ? await payeeName(env.DB, actor.memberId) : "";
  const pushed = body.push === true && (await pushNotice(env, row!, by, actor.memberId));
  return { notice: { ...summary(row!, zoneOf(env)), by }, pushed };
}

/** 群通知 as a push: to every member in good standing but whoever sent it, who turned the kind off aside (push.ts). */
async function pushNotice(env: Env, r: Row, by: string, senderId: string | null): Promise<boolean> {
  try {
    const plain = noticePlain(r.body);
    const msg: PushMessage = {
      title: by ? `${by}：${r.title}` : r.title,
      body: plain.length > 120 ? `${plain.slice(0, 119)}…` : plain,
      url: `/n/${r.id}`,
      tag: `notice-${r.id}`,
    };
    const res = await env.DB.prepare(
      `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
       SELECT s.endpoint, s.member_id, 'notice', NULL, ?1, ?2 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
       WHERE m.status = 'active' AND m.deleted_at IS NULL AND m.id IS NOT ?3`,
    )
      .bind(JSON.stringify(msg), now(), senderId)
      .run();
    return res.meta.changes > 0;
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

async function dropRows(env: Env, rows: Pick<Row, "id" | "pictures">[]): Promise<void> {
  if (rows.length === 0) return;
  // The rows first: a picture nobody can ask for any more may wait for the next turn, a row without its pictures not.
  await env.DB.batch(rows.map((r) => env.DB.prepare("DELETE FROM notices WHERE id = ?").bind(r.id)));
  try {
    await files(env)?.drop(rows.flatMap(names));
  } catch (err) {
    console.error("a notice's pictures were not deleted:", err);
  }
}

/** 删除: gone for everyone at once, its pictures with it. Answers its title, for 群操作记录. */
export async function deleteNotice(env: Env, id: unknown): Promise<string> {
  const r = await env.DB.prepare("SELECT id, title, pictures FROM notices WHERE id = ?").bind(idOf(id)).first<Row>();
  if (!r) throw gone();
  await dropRows(env, [r]);
  return r.title;
}

/** From the group's cron: those that left the top NOTICE_KEEP_DAYS ago. */
export async function tidyNotices(env: Env, at = new Date()): Promise<void> {
  const { results } = await env.DB.prepare("SELECT id, pictures FROM notices WHERE show_until < ? LIMIT 50")
    .bind(new Date(at.getTime() - NOTICE_KEEP_DAYS * 86_400_000).toISOString())
    .all<Row>();
  await dropRows(env, results);
}
