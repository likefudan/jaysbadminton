import { type AiMonth, cityOf, FIGURE_MONTHS, FIGURE_WEEKS, type Figures, type FigureUse } from "../shared/figures";
import { weekOf } from "../shared/streak";
import { localToUtc, toLocal } from "../shared/time";
import { aiDailyCap, aiPrices } from "./ai";
import { daysBefore } from "./attendance";
import { now } from "./db";
import { directory } from "./directory";
import type { Env } from "./env";
import { SITE_TZ, zoneOf } from "./zone";

/** 群概况 out of a group's own database (shared/figures.ts). Events count as in 出勤统计 (attendance.ts). */
export async function groupFigures(env: Env, at = new Date()): Promise<Figures> {
  const today = toLocal(at, zoneOf(env)).date;
  const recent = daysBefore(today, 29);
  // The Monday the first of the weeks begins on.
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weeksFrom = daysBefore(today, weekday + (FIGURE_WEEKS - 1) * 7);
  // The AI's months are the website's (shared/figures.ts): its budget is counted by them.
  const months = lastMonths(toLocal(at, SITE_TZ).date);
  // Which of the months a time is in, without a row per call.
  const bounds = months.map((m) => localToUtc(`${m}-01`, "00:00", SITE_TZ));
  const monthOf = `(${bounds.map((_, i) => `(u.created_at >= ?${i + 1})`).join(" + ")} - 1)`;
  const [facts, held, tokens, photos, cap] = await Promise.all([
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM members WHERE status = 'active' AND deleted_at IS NULL) AS members,
         (SELECT COUNT(DISTINCT r.member_id) FROM registrations r JOIN events e ON e.id = r.event_id
            WHERE r.friend_index = 0 AND r.attended = 1 AND e.status != 'cancelled' AND e.start_at <= ?1 AND e.date >= ?2) AS came,
         (SELECT MAX(date) FROM events WHERE status != 'cancelled' AND start_at <= ?1) AS last,
         (SELECT MIN(date) FROM events WHERE status != 'cancelled' AND start_at > ?1) AS next,
         (SELECT COUNT(*) FROM events WHERE status IN ('open', 'closed', 'finalized')) AS going,
         (SELECT COUNT(*) FROM payments p JOIN events e ON e.id = p.event_id
            WHERE e.status = 'finalized' AND p.status != 'paid' AND p.amount_due_cents > COALESCE(p.amount_paid_cents, 0)) AS unpaid`,
    )
      .bind(at.toISOString(), recent)
      .first<Pick<Figures, "members" | "came" | "last" | "next" | "going" | "unpaid">>(),
    env.DB.prepare(
      `SELECT date, location, address,
         (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.attended = 1) AS people
       FROM events e WHERE status != 'cancelled' AND start_at <= ? AND date >= ? ORDER BY date DESC, id DESC`,
    )
      .bind(at.toISOString(), weeksFrom)
      .all<{ date: string; location: string; address: string; people: number }>(),
    env.DB.prepare(
      `SELECT ${monthOf} AS month, u.model, SUM(u.input_tokens) AS input, SUM(u.output_tokens) AS output,
         CASE WHEN u.use = 'notes' THEN 'notes' WHEN u.request IN (SELECT request FROM court_map_photos) THEN 'map' ELSE 'photo' END AS kind
       FROM ai_usage u WHERE u.created_at >= ?1 GROUP BY month, kind, u.model ORDER BY month, kind, u.model`,
    )
      .bind(...bounds)
      .all<{ month: number; kind: FigureUse; model: string; input: number; output: number }>(),
    env.DB.prepare(
      `SELECT ${monthOf} AS month, COUNT(DISTINCT u.request) AS n
       FROM ai_usage u WHERE u.created_at >= ?1 AND u.use = 'photo' GROUP BY month`,
    )
      .bind(...bounds)
      .all<{ month: number; n: number }>(),
    aiDailyCap(env),
  ]);
  const weeks = Array<number>(FIGURE_WEEKS).fill(0);
  const venues = new Map<string, Figures["venues"][number]>();
  let events = 0;
  let people = 0;
  for (const e of held.results) {
    const i = FIGURE_WEEKS - 1 - (weekOf(today) - weekOf(e.date));
    // One added after it was played may carry any date, but not a coming week's.
    if (i < FIGURE_WEEKS) weeks[i]! += 1;
    if (e.date >= recent) {
      events++;
      people += e.people;
    }
    const name = e.location.trim();
    const v = venues.get(name.toLowerCase()) ?? { name, city: "", n: 0 };
    v.n++;
    v.city ||= cityOf(e.address);
    venues.set(name.toLowerCase(), v);
  }
  return {
    ...facts!,
    events,
    average: events ? Math.round(people / events) : 0,
    weeks,
    venues: [...venues.values()].sort((a, b) => b.n - a.n).slice(0, 5),
    ai: months.map(
      (month, i): AiMonth => ({
        month,
        photos: photos.results.find((p) => p.month === i)?.n ?? 0,
        used: tokens.results
          .filter((r) => r.month === i)
          .map((r) => ({ use: r.kind, model: r.model, input: r.input, output: r.output })),
      }),
    ),
    cap,
  };
}

/** For its own 设置: also since when it has had members, as a new group has not had time for events. */
export async function ownFigures(env: Env) {
  const [figures, since] = await Promise.all([
    groupFigures(env),
    env.DB.prepare("SELECT MIN(COALESCE(approved_at, requested_at)) AS at FROM members").first<string>("at"),
  ]);
  const prices = await aiPrices(env);
  return { figures: prices ? { ...figures, prices } : figures, since: toLocal(since ?? now(), zoneOf(env)).date };
}

/** "2026-07" … "2026-12", this month last. */
function lastMonths(today: string): string[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: FIGURE_MONTHS }, (_, i) =>
    new Date(Date.UTC(y, m - FIGURE_MONTHS + i, 1)).toISOString().slice(0, 7),
  );
}

/** Tells the directory, from the group's regular jobs; nothing is written while nothing changed. */
export async function noteFigures(site: Env, env: Env): Promise<void> {
  const figures = JSON.stringify(await groupFigures(env));
  await directory(site)
    .prepare("UPDATE groups SET figures = ?1, figures_at = ?2 WHERE id = ?3 AND figures IS NOT ?1")
    .bind(figures, now(), env.GROUP!.id)
    .run();
}
