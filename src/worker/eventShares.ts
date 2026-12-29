import { SHARE_VIEWS_PER_HOUR, shareLink } from "../shared/invite";
import { getSettings, now } from "./db";
import { directory, type Group } from "./directory";
import type { Env } from "./env";
import { closeExpired, getEvent, setSignup, type EventRow } from "./events";
import { groupEnv } from "./groupEnv";
import { HttpError } from "./http";

/*
 * 分享活动 (Ke Li 2026-12-26): a group's events are seen by its members only, but one event can be
 * passed on to people outside by a link of its own. Whoever has the link sees that event alone (when,
 * the venue's name and address, how many are coming) and can join the group through it, so until the event ends
 * it is an invitation too. It names neither the group nor the event, and from it no other event of the
 * group can be reached. The Owner can turn sharing outside off for the group (设置 › 高级设置), and
 * whoever runs an event can end its link at once.
 */

/** 成员可以把活动分享到群外: on unless the Owner turned it off. */
export async function shareOut(env: Env): Promise<boolean> {
  return (await getSettings(env.DB, ["share_out"])).share_out !== "0";
}

const gone = () => new HttpError(404, "share_gone", "这个链接已经失效");

/** Sign-up is open and the event is not over: the only time an event is passed on. */
const live = (e: EventRow, at: string) => e.status === "open" && e.end_at > at;

export type ShareState =
  /** The link to pass on. */
  | { state: "on"; url: string }
  /** The Owner turned sharing outside off for the group. */
  | { state: "off" }
  /** Whoever runs this event ended its link. */
  | { state: "ended" };

/**
 * The share link of an event of the group `env` is, for someone in it; made now if there is none yet.
 * Null where there are no such links: a website of one group, or an event nobody can sign up for.
 */
export async function shareOf(env: Env, e: EventRow): Promise<ShareState | null> {
  if (!env.SHARE_LINKS || !live(e, now())) return null;
  if (!(await shareOut(env))) return { state: "off" };
  const token = await env.SHARE_LINKS.token(e.id, e.end_at);
  return token ? { state: "on", url: shareLink(new URL(env.SITE_ORIGIN).origin, token) } : { state: "ended" };
}

/** Whether the event's link was ended by whoever runs it (the 管理 page's row). */
export const shareEnded = async (env: Env, eventId: number) => (await env.SHARE_LINKS?.ended(eventId)) ?? false;

/** 让分享链接失效 for one event, or sharing it allowed again (shareLinks.ts). */
export async function setShareEnded(env: Env, e: EventRow, ended: boolean): Promise<void> {
  if (!env.SHARE_LINKS) throw new HttpError(404, "not_found", "找不到这个地址");
  await env.SHARE_LINKS.setEnded(e.id, e.end_at, ended);
}

/**
 * The event a share link leads to, with its group. Every way a link can be dead answers the same, so
 * a link says nothing once it is over: never made, ended, the event past or closed, sharing turned
 * off, the group stopped. `count`: this is someone opening the link, which an hour allows only so often.
 */
export async function sharedEvent(
  site: Env,
  token: string,
  count = true,
): Promise<{ group: Group; env: Env; e: EventRow }> {
  const db = directory(site);
  const group = await db
    .prepare(
      `SELECT g.*, s.event_id AS share_event, s.ended_at AS share_ended
       FROM event_shares s JOIN groups g ON g.id = s.group_id WHERE s.token = ?`,
    )
    .bind(token)
    .first<Group & { share_event: number; share_ended: string | null }>();
  if (!group || group.share_ended || group.suspended_at) throw gone();
  if (count) {
    const n = await db
      .prepare(
        `INSERT INTO event_share_views (token, hour, n) VALUES (?, ?, 1)
         ON CONFLICT (token, hour) DO UPDATE SET n = n + 1 RETURNING n`,
      )
      .bind(token, now().slice(0, 13))
      .first<number>("n");
    if ((n ?? 0) > SHARE_VIEWS_PER_HOUR) throw new HttpError(429, "share_busy", "打开的人太多了，请过一会儿再试");
  }
  const env = await groupEnv(site, group);
  if (!(await shareOut(env))) throw gone();
  await closeExpired(env);
  const e = await getEvent(env, group.share_event).catch(() => null);
  if (!e || !live(e, now())) throw gone();
  return { group, env, e };
}

/** Someone waiting for the group's review asked for this event: they are signed up once approved. */
export async function wishSignup(env: Env, memberId: string, eventId: number): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO signup_wishes (member_id, event_id, made_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
  )
    .bind(memberId, eventId, now())
    .run();
}

/**
 * Just approved: the events they asked for when they applied. Each still open is signed up for now;
 * the rest closed while they waited. Either way the wishes are done with.
 */
export async function grantWishes(env: Env, memberId: string): Promise<{ signed: EventRow[]; missed: EventRow[] }> {
  const { results } = await env.DB.prepare(
    "SELECT e.* FROM signup_wishes w JOIN events e ON e.id = w.event_id WHERE w.member_id = ? ORDER BY e.start_at",
  )
    .bind(memberId)
    .all<EventRow>();
  const out = { signed: [] as EventRow[], missed: [] as EventRow[] };
  if (results.length === 0) return out;
  await closeExpired(env);
  for (const wished of results) {
    const e = await getEvent(env, wished.id);
    if (live(e, now())) {
      await setSignup(env, e.id, memberId, [], false);
      out.signed.push(e);
    } else out.missed.push(e);
  }
  await env.DB.prepare("DELETE FROM signup_wishes WHERE member_id = ?").bind(memberId).run();
  return out;
}
