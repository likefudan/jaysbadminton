// The Owner of a group on the website of all groups gives it another time zone (Ke Li 2026-12-24:
// 每群一个时区，群主可改). What people read stays what it was: every event keeps its date and its clock
// times, so the moments they stand for move; a draw that has not run keeps its clock time too. What
// happened at a moment of its own (a sign-up, a payment, a like) stays at that moment.
import { isZone, localToUtc, toLocal } from "../shared/time";
import { syncDeadline } from "./deadlines";
import type { Env } from "./env";
import { badRequest } from "./http";

/** The moment with the same date and clock time in `to` as `iso` has in `from`. */
export function sameClock(iso: string, from: string, to: string): string {
  const { date, time } = toLocal(iso, from);
  return localToUtc(date, time, to);
}

/**
 * Moves the group's clock from `from` to `to`; answers how many events it moved. The directory is told
 * first (env.ZONE), so a request that comes in between reads moments not yet moved in the new zone,
 * never moved ones in the old; when the group's database then refuses, the directory is told back.
 */
export async function changeZone(env: Env, from: string, to: string): Promise<number> {
  if (!env.ZONE) throw badRequest("这个网站的时区不能改");
  if (!isZone(to)) throw badRequest("请选择时区");
  if (to === from) return 0;
  const { results: events } = await env.DB.prepare("SELECT id, start_at, end_at, deadline_at FROM events").all<{
    id: number;
    start_at: string;
    end_at: string;
    deadline_at: string;
  }>();
  const { results: draws } = await env.DB.prepare("SELECT id, draw_at FROM lotteries WHERE status = 'open'").all<{
    id: number;
    draw_at: string;
  }>();
  const writes = (a: string, b: string) => [
    ...events.map((e) =>
      env.DB.prepare("UPDATE events SET start_at = ?, end_at = ?, deadline_at = ? WHERE id = ?").bind(
        sameClock(e.start_at, a, b),
        sameClock(e.end_at, a, b),
        sameClock(e.deadline_at, a, b),
        e.id,
      ),
    ),
    ...draws.map((d) =>
      env.DB.prepare("UPDATE lotteries SET draw_at = ? WHERE id = ?").bind(sameClock(d.draw_at, a, b), d.id),
    ),
  ];
  await env.ZONE.set(to);
  try {
    // One transaction in the group's own database: every event moves or none does.
    const all = writes(from, to);
    if (all.length) await env.DB.batch(all);
  } catch (e) {
    // Nothing moved: the directory says the old zone again, so that the pages show what they did.
    await env.ZONE.set(from);
    throw e;
  }
  // Each event's alarm is aimed at its deadline: only those still ahead have one to move.
  const now = new Date().toISOString();
  const ahead = events.filter((e) => sameClock(e.end_at, from, to) > now || e.end_at > now);
  await Promise.all(ahead.map((e) => syncDeadline(env, e.id)));
  return events.length;
}
