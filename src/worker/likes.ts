import {
  DEFAULT_LIKE_HOURS,
  DEFAULT_LIKE_PCT,
  isLikeTitle,
  LIKE_HOURS_MAX,
  LIKE_TITLES,
  type LikeTitle,
  likeCap,
} from "../shared/rules";
import type { EventLikes, LikeSummary } from "../shared/types";
import { FACE_COLUMNS, type FaceFields, avatarUrls } from "./avatars";
import { getSettings, now } from "./db";
import type { EventRow } from "./events";
import type { Env } from "./env";
import { badRequest } from "./http";
import type { MemberRow } from "./members";

/**
 * 点赞 (Ke Li 2026-11-11): once an event is over, everyone who played may like others who played,
 * one like each, up to a share of the players (15% at first), for some hours (24 at first); both
 * set in 设置 by the Owner and admins. Who played: signed up themselves (not a
 * friend under someone), not marked absent, still an active member. Anonymous: a member only ever
 * sees how many likes they got, never from whom.
 */

/** Who played, for a registration `r` and its member `m`: on the list themselves, not marked absent, an active member. */
export const PLAYED = (r: string, m: string) =>
  `${r}.friend_index = 0 AND ${r}.attended = 1 AND ${m}.status = 'active' AND ${m}.deleted_at IS NULL`;

/** A like that counts: both people played (as PLAYED says), the event not cancelled. */
export const COUNTED_LIKE = `JOIN events le ON le.id = l.event_id AND le.status != 'cancelled'
  JOIN registrations lf ON lf.event_id = l.event_id AND lf.member_id = l.from_member
  JOIN members lfm ON lfm.id = l.from_member
  JOIN registrations lt ON lt.event_id = l.event_id AND lt.member_id = l.to_member
  JOIN members ltm ON ltm.id = l.to_member AND ${PLAYED("lf", "lfm")} AND ${PLAYED("lt", "ltm")}`;

const HOUR = 3600_000;

export interface LikeSettings {
  /** Hours after the end that likes may be given. */
  hours: number;
  /** The share of the players each may like, in %. */
  pct: number;
}

/** 点赞 as set in 设置 (24 hours and 15% until changed). */
export async function likeSettings(env: Env): Promise<LikeSettings> {
  const s = await getSettings(env.DB, ["like_hours", "like_pct"]);
  const hours = Number(s.like_hours);
  const pct = Number(s.like_pct);
  return {
    hours: Number.isInteger(hours) && hours >= 1 && hours <= LIKE_HOURS_MAX ? hours : DEFAULT_LIKE_HOURS,
    pct: Number.isInteger(pct) && pct >= 1 && pct <= 100 ? pct : DEFAULT_LIKE_PCT,
  };
}

/** It ended, less than `hours` hours ago, and wasn't cancelled. */
export function likeOpen(e: Pick<EventRow, "status" | "end_at">, hours: number, at = new Date()): boolean {
  if (e.status === "cancelled") return false;
  const end = Date.parse(e.end_at);
  return at.getTime() >= end && at.getTime() <= end + hours * HOUR;
}

/** Hours after the end that a just-played event stays on top even when 点赞 closes sooner (calories). */
export const JUST_PLAYED_MIN_HOURS = 24;

/**
 * 刚打完 (Ke Li 2026-12-17): an event that ended a little while ago stays with the coming ones,
 * whether paid or not, so 点赞 and 读取卡路里 are at hand: for as long as likes may be given, and
 * at least a day.
 */
export function justPlayed(e: Pick<EventRow, "status" | "end_at">, hours: number, at = new Date()): boolean {
  return likeOpen(e, Math.max(hours, JUST_PLAYED_MIN_HOURS), at);
}

/**
 * 收起 (Ke Li 2026-12-29: 「应该有一个收起、archive之类的按钮让用户可以把它收到历史活动中，就不在顶端显示了。
 * 否则就是保留24小时」): the events a member put away themselves; such a one is no longer 刚打完 for them.
 */
export async function putAwayIds(env: Env, memberId: string): Promise<Set<number>> {
  const { results } = await env.DB.prepare("SELECT event_id FROM put_away WHERE member_id = ?")
    .bind(memberId)
    .all<{ event_id: number }>();
  return new Set(results.map((r) => r.event_id));
}

/** Put a 刚打完 event away (only while it would be on top; a second tap changes nothing). */
export async function putAway(env: Env, m: MemberRow, e: EventRow): Promise<void> {
  const hours = (await likeSettings(env)).hours;
  if (!(m.status === "active" && justPlayed(e, hours) && (await played(env, e.id, m.id))))
    throw badRequest("这场活动已经在历史活动里了");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO put_away (member_id, event_id) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(m.id, e.id),
    // Nothing is kept of a choice that no longer shows: the event's time on top has passed anyway.
    env.DB.prepare(
      "DELETE FROM put_away WHERE member_id = ?1 AND event_id IN (SELECT id FROM events WHERE end_at <= ?2)",
    ).bind(m.id, new Date(Date.now() - Math.max(hours, JUST_PLAYED_MIN_HOURS) * 3600_000).toISOString()),
  ]);
}

/** It is over (likes may have been given), and wasn't cancelled. */
export const likeShown = (e: Pick<EventRow, "status" | "end_at">, at = new Date()) =>
  e.status !== "cancelled" && at.getTime() >= Date.parse(e.end_at);

/**
 * How many likes the member gave and got at each of these events (missing: none either way).
 * Given: every like of theirs, so the cap holds even if someone they liked drops off the list
 * (they can still take that one back). Got: only the ones that count.
 */
export async function likeCounts(
  env: Env,
  memberId: string,
  eventIds?: number[],
): Promise<Map<number, { given: number; received: number }>> {
  const only = (col: string) =>
    eventIds ? ` AND ${col} IN (${eventIds.map((_, i) => `?${i + 2}`).join(",") || "NULL"})` : "";
  const { results } = await env.DB.prepare(
    `SELECT event_id, SUM(given) AS given, SUM(received) AS received FROM (
       SELECT event_id, 1 AS given, 0 AS received FROM likes WHERE from_member = ?1${only("event_id")}
       UNION ALL
       SELECT l.event_id, 0, 1 FROM likes l ${COUNTED_LIKE} WHERE l.to_member = ?1${only("l.event_id")}
     ) GROUP BY event_id`,
  )
    .bind(memberId, ...(eventIds ?? []))
    .all<{ event_id: number; given: number; received: number }>();
  return new Map(results.map((r) => [r.event_id, { given: r.given, received: r.received }]));
}

/** How many likes each player may give at this event. */
async function likeMax(env: Env, eventId: number, pct: number): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM registrations r JOIN members m ON m.id = r.member_id
     WHERE r.event_id = ? AND ${PLAYED("r", "m")}`,
  )
    .bind(eventId)
    .first<{ n: number }>();
  return likeCap(row?.n ?? 0, pct);
}

/** The 称号 the member got at this event, the most given first: only those of likes that count. */
async function likeTitles(env: Env, eventId: number, memberId: string): Promise<LikeSummary["titles"]> {
  const { results } = await env.DB.prepare(
    `SELECT lx.title, COUNT(*) AS n FROM like_titles lx
       JOIN likes l ON l.event_id = lx.event_id AND l.from_member = lx.from_member AND l.to_member = lx.to_member
       ${COUNTED_LIKE}
     WHERE l.event_id = ? AND l.to_member = ? GROUP BY lx.title`,
  )
    .bind(eventId, memberId)
    .all<{ title: string; n: number }>();
  return LIKE_TITLES.map((x) => ({ id: x.id, n: results.find((r) => r.title === x.id)?.n ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
}

/** The card's 点赞 line: for a member who played, once it is over; null otherwise. */
export async function likeSummary(
  env: Env,
  e: Pick<EventRow, "id" | "status" | "end_at">,
  memberId: string,
  played: boolean,
  counts: { given: number; received: number } | undefined,
  cfg: LikeSettings,
): Promise<LikeSummary | null> {
  if (!played || !likeShown(e)) return null;
  const open = likeOpen(e, cfg.hours);
  const [max, titles] = await Promise.all([
    open ? likeMax(env, e.id, cfg.pct) : 0,
    counts?.received ? likeTitles(env, e.id, memberId) : [],
  ]);
  return {
    open,
    // Only needed while likes can still be given.
    max,
    given: counts?.given ?? 0,
    received: counts?.received ?? 0,
    titles,
  };
}

/** Did the member play at this event: on the list themselves and not marked absent. */
export async function played(env: Env, eventId: number, memberId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 FROM registrations r JOIN members m ON m.id = r.member_id
     WHERE r.event_id = ? AND r.member_id = ? AND ${PLAYED("r", "m")}`,
  )
    .bind(eventId, memberId)
    .first();
  return row !== null;
}

function mustPlay(ok: boolean) {
  if (!ok) throw badRequest("只有来打球的人可以点赞");
}

/**
 * 点赞 panel: everyone else who played, in list order, and whom the member liked; someone they
 * liked who has since dropped off the list stays at the end, so the like can be taken back.
 */
export async function eventLikes(env: Env, m: MemberRow, e: EventRow): Promise<EventLikes> {
  mustPlay(m.status === "active" && likeShown(e) && (await played(env, e.id, m.id)));
  const cfg = await likeSettings(env);
  const [people, counts, max, titles] = await Promise.all([
    env.DB.prepare(
      `SELECT m.id, m.username, ${FACE_COLUMNS("m")},
         EXISTS (SELECT 1 FROM likes l WHERE l.event_id = ?1 AND l.from_member = ?2 AND l.to_member = m.id) AS liked,
         (SELECT x.title FROM like_titles x JOIN likes l USING (event_id, from_member, to_member)
           WHERE x.event_id = ?1 AND x.from_member = ?2 AND x.to_member = m.id) AS title
       FROM members m LEFT JOIN registrations r ON r.event_id = ?1 AND r.member_id = m.id AND r.friend_index = 0
       WHERE m.id != ?2 AND ((r.id IS NOT NULL AND ${PLAYED("r", "m")})
         OR m.id IN (SELECT to_member FROM likes WHERE event_id = ?1 AND from_member = ?2))
       ORDER BY r.id IS NULL OR NOT (${PLAYED("r", "m")}), r.created_at, r.id`,
    )
      .bind(e.id, m.id)
      .all<FaceFields & { id: string; username: string; liked: number; title: string | null }>(),
    likeCounts(env, m.id, [e.id]),
    likeMax(env, e.id, cfg.pct),
    likeTitles(env, e.id, m.id),
  ]);
  const c = counts.get(e.id);
  const faces = await avatarUrls(env, people.results);
  return {
    open: likeOpen(e, cfg.hours),
    hours: cfg.hours,
    max,
    given: c?.given ?? 0,
    received: c?.received ?? 0,
    titles,
    people: people.results.map((p, i) => ({
      id: p.id,
      name: p.username,
      avatar: faces[i]!,
      liked: p.liked === 1,
      title: isLikeTitle(p.title) ? p.title : null,
    })),
  };
}

/**
 * Give or take back a like. At most the event's cap, every like of theirs counted (as likeCounts
 * gives them), in the same statement so two taps at once can't pass it. `title` is the 称号 it carries,
 * null for none; left out, one it has stays.
 */
export async function setLike(
  env: Env,
  m: MemberRow,
  e: EventRow,
  to: unknown,
  on: boolean,
  title?: unknown,
): Promise<void> {
  if (title != null && !isLikeTitle(title)) throw badRequest("没有这个称号");
  if (!likeShown(e)) throw badRequest("活动结束后才能点赞");
  const cfg = await likeSettings(env);
  if (!likeOpen(e, cfg.hours)) throw badRequest(`点赞已截止，活动结束后 ${cfg.hours} 小时内可以点赞`);
  mustPlay(m.status === "active" && (await played(env, e.id, m.id)));
  if (typeof to !== "string" || to === m.id) throw badRequest("只能给一起打球的人点赞");
  // Taking one back works even if they have since dropped off the list.
  if (on && !(await played(env, e.id, to))) throw badRequest("只能给一起打球的人点赞");
  if (!on) {
    await env.DB.batch(
      ["like_titles", "likes"].map((table) =>
        env.DB.prepare(`DELETE FROM ${table} WHERE event_id = ? AND from_member = ? AND to_member = ?`).bind(
          e.id,
          m.id,
          to,
        ),
      ),
    );
    return;
  }
  const max = await likeMax(env, e.id, cfg.pct);
  const res = await env.DB.prepare(
    `INSERT INTO likes (event_id, from_member, to_member, created_at)
     SELECT ?1, ?2, ?3, ?4
     WHERE (SELECT COUNT(*) FROM likes WHERE event_id = ?1 AND from_member = ?2) < ?5
     ON CONFLICT DO NOTHING`,
  )
    .bind(e.id, m.id, to, now(), max)
    .run();
  if (!res.meta.changes) {
    const already = await env.DB.prepare("SELECT 1 FROM likes WHERE event_id = ? AND from_member = ? AND to_member = ?")
      .bind(e.id, m.id, to)
      .first();
    if (!already) throw badRequest(`这场最多点 ${max} 个赞`);
  }
  if (title !== undefined) await setTitle(env, e.id, m.id, to, title as LikeTitle | null);
}

/** Give a like its 称号, or take it off with null; nothing without the like. */
async function setTitle(env: Env, eventId: number, from: string, to: string, title: LikeTitle | null): Promise<void> {
  const q = title
    ? env.DB.prepare(
        `INSERT INTO like_titles (event_id, from_member, to_member, title)
         SELECT event_id, from_member, to_member, ?4 FROM likes WHERE event_id = ?1 AND from_member = ?2 AND to_member = ?3
         ON CONFLICT (event_id, from_member, to_member) DO UPDATE SET title = excluded.title`,
      ).bind(eventId, from, to, title)
    : env.DB.prepare("DELETE FROM like_titles WHERE event_id = ? AND from_member = ? AND to_member = ?").bind(
        eventId,
        from,
        to,
      );
  await q.run();
}
