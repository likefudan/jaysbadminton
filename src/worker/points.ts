import {
  type LevelMatch,
  newHighs,
  noCounts,
  POINTS_DEFAULTS,
  POINTS_KEYS,
  type PointsEntry,
  type PointsKey,
  type PointsPage,
  type PointsPreview,
  type PointsRules,
  type PointsSettings,
  type PointsTotal,
  checkPoints,
  pointsLimits,
  pointsWarning,
  skillOn,
  totalPoints,
  type WeekCounts,
  weekPoints,
} from "../shared/points";
import { weekOf } from "../shared/streak";
import { toLocal } from "../shared/time";
import { avatarsById } from "./avatars";
import { getSettings, setSetting } from "./db";
import type { Env } from "./env";
import { badRequest } from "./http";
import { COUNTED_LIKE } from "./likes";
import type { MemberRow } from "./members";
import { matchStatus } from "./scores";
import { zoneOf } from "./zone";

/**
 * 群积分 (Ke Li 2026-12-30), worked out from what the group already keeps each time it is asked for:
 * no points are stored, so a corrected attendance or a changed rule needs nothing recounted. Like the
 * other boards it counts settled-up events only (stats.ts).
 */
const COUNTED = "e.status IN ('finalized', 'settled')";
const SETTING = "points";
/** How many places the ranking shows; one's own is told beside it. */
const SHOWN = 30;
const PREVIEW = 10;

interface Saved extends PointsSettings {
  changed: string | null;
}

export async function pointsSettings(env: Env): Promise<Saved> {
  const raw = (await getSettings(env.DB, [SETTING]))[SETTING];
  if (!raw) return { on: false, rules: { ...POINTS_DEFAULTS }, changed: null };
  const o = JSON.parse(raw) as Partial<Saved>;
  // A number added to the rules after this was saved starts from its default.
  const rules = checkPoints({ ...POINTS_DEFAULTS, ...o.rules });
  return {
    on: o.on === true,
    rules: typeof rules === "string" ? { ...POINTS_DEFAULTS } : rules,
    changed: o.changed ?? null,
  };
}

/** Each number's name in the 操作记录 and in the errors. */
const NAMES: Record<PointsKey, string> = {
  weeks: "看最近几周",
  best: "取最好几周",
  visit1: "每周第 1 次来",
  visit2: "每周第 2 次来",
  visit3: "每周第 3 次来",
  visitMore: "第 4 次起每次",
  run: "开活动",
  queue: "帮忙排队",
  friend: "带朋友",
  liked: "收到赞",
  helpCap: "贡献每周封顶",
  match: "打一场记分的球",
  win: "赢了再加",
  matchCap: "记分的球每周封顶",
  high: "水平新高",
};

function readRules(v: unknown): PointsRules {
  const rules = checkPoints(v);
  if (typeof rules !== "string") return rules;
  const n = (v as Record<string, unknown> | null)?.[rules];
  const [min, max] = pointsLimits(rules);
  if (rules === "best" && Number.isInteger(n) && (n as number) >= min && (n as number) <= max)
    throw badRequest("取最好的周数不能比看的周数多");
  throw badRequest(rules === "weeks" || rules === "best" ? `周数请填 ${min}–${max} 的整数` : "分数请填 0–100 的整数");
}

/** What there is to write, and what to say of it in the 操作记录. */
export async function savePoints(env: Env, body: Record<string, unknown>): Promise<string[]> {
  const was = await pointsSettings(env);
  const on = body.on === undefined ? was.on : body.on === true;
  const rules = body.rules === undefined ? was.rules : readRules(body.rules);
  const said = POINTS_KEYS.filter((k) => rules[k] !== was.rules[k]).map(
    (k) => `${NAMES[k]} ${was.rules[k]}→${rules[k]}`,
  );
  const changed = said.length ? toLocal(new Date(), zoneOf(env)).date : was.changed;
  if (on !== was.on) said.unshift(on ? "开" : "关");
  const writes = [setSetting(env.DB, SETTING, JSON.stringify({ on, rules, changed }))];
  // Matches can't earn anything while they can't be recorded.
  if (on && skillOn(rules) && (!was.on || !skillOn(was.rules))) {
    writes.push(setSetting(env.DB, "scores_on", "1"));
    if ((await getSettings(env.DB, ["scores_on"])).scores_on !== "1") said.push("比分记录 开");
  }
  await env.DB.batch(writes);
  return said;
}

/** All that points come from, for the group's last `weeks` weeks with an event. */
interface Counted {
  /** The group's weeks, newest first. */
  weeks: number[];
  members: Map<string, Map<number, WeekCounts>>;
  highs: Map<string, string[]>;
}

async function count(env: Env, weeks: number): Promise<Counted> {
  const { results: days } = await env.DB.prepare(
    `SELECT DISTINCT e.date FROM events e WHERE ${COUNTED} ORDER BY e.date DESC`,
  ).all<{ date: string }>();
  const all = [...new Set(days.map((d) => weekOf(d.date)))].slice(0, weeks);
  const members: Counted["members"] = new Map();
  if (!all.length) return { weeks: all, members, highs: new Map() };
  const window = new Set(all);
  const since = days.filter((d) => window.has(weekOf(d.date))).at(-1)!.date;

  const [came, ran, queued, liked, players, drawn] = await env.DB.batch([
    env.DB.prepare(
      `SELECT r.member_id AS id, e.date, MAX(r.friend_index = 0) AS self, MAX(r.friend_index > 0) AS friend
       FROM registrations r JOIN events e ON e.id = r.event_id
       WHERE ${COUNTED} AND r.attended = 1 AND e.date >= ? GROUP BY e.id, r.member_id`,
    ).bind(since),
    // Run by whoever it is under (the Owner when nobody is noted), once settled up rather than put
    // away unsettled, and only if someone else came too.
    env.DB.prepare(
      `SELECT COALESCE(e.manager_id, (SELECT id FROM members WHERE is_owner = 1)) AS id, e.date FROM events e
       WHERE ${COUNTED} AND e.unsettled = 0 AND e.date >= ?
         AND (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.friend_index = 0 AND r.attended = 1) > 1`,
    ).bind(since),
    env.DB.prepare(
      `SELECT DISTINCT q.member_id AS id, e.id AS event, e.date FROM queue_credits q JOIN events e ON e.id = q.event_id
       WHERE ${COUNTED} AND e.date >= ?`,
    ).bind(since),
    env.DB.prepare(
      `SELECT DISTINCT l.to_member AS id, le.id AS event, le.date FROM likes l ${COUNTED_LIKE}
       WHERE le.status IN ('finalized', 'settled') AND le.date >= ?`,
    ).bind(since),
    // Every match there is: a level is made of all of them.
    env.DB.prepare(
      `SELECT x.id, x.games, x.created_at, e.date, p.side, p.member_id, p.answer
       FROM matches x JOIN events e ON e.id = x.event_id JOIN match_players p ON p.match_id = x.id
       WHERE ${COUNTED} ORDER BY e.start_at, x.created_at, x.id, p.side, p.slot`,
    ),
    // 比赛: matches played to the end (not a 没来 or 中途退赛) and confirmed.
    env.DB.prepare(
      `SELECT x.winner, e.date, a.p1_member AS a1, a.p1_name AS a1n, a.p2_member AS a2, a.p2_name AS a2n,
         b.p1_member AS b1, b.p1_name AS b1n, b.p2_member AS b2, b.p2_name AS b2n
       FROM t_matches x JOIN events e ON e.id = x.event_id JOIN t_sides a ON a.id = x.a JOIN t_sides b ON b.id = x.b
       WHERE ${COUNTED} AND x.confirmed_at IS NOT NULL AND x.winner IS NOT NULL AND x.games IS NOT NULL AND x.ended IS NULL
       ORDER BY e.start_at, x.round, x.id`,
    ),
  ]);

  const at = (id: string | null, date: string): WeekCounts | null => {
    const w = weekOf(date);
    if (!id || !window.has(w)) return null;
    let mine = members.get(id);
    if (!mine) {
      mine = new Map();
      members.set(id, mine);
    }
    let c = mine.get(w);
    if (!c) {
      c = noCounts();
      mine.set(w, c);
    }
    return c;
  };
  const one = (id: string | null, date: string, what: keyof WeekCounts) => {
    const c = at(id, date);
    if (c) c[what]++;
  };
  for (const r of came!.results as { id: string; date: string; self: number; friend: number }[]) {
    if (r.self) one(r.id, r.date, "visits");
    if (r.friend) one(r.id, r.date, "friend");
  }
  type Did = { id: string | null; date: string }[];
  for (const r of ran!.results as Did) one(r.id, r.date, "run");
  for (const r of queued!.results as Did) one(r.id, r.date, "queue");
  for (const r of liked!.results as Did) one(r.id, r.date, "liked");

  const level: LevelMatch[] = [];
  /** `sides`: null where somebody without a level of their own stood. */
  const match = (date: string, sides: [(string | null)[], (string | null)[]], won: 0 | 1 | null) => {
    for (const side of [0, 1] as const)
      for (const id of sides[side]) {
        one(id, date, "matches");
        if (won === side) one(id, date, "wins");
      }
    if (sides.flat().every((id) => id !== null)) level.push({ date, sides: sides as [string[], string[]], won });
  };
  type P = {
    id: number;
    games: string;
    created_at: string;
    date: string;
    side: 0 | 1;
    member_id: string | null;
    answer: "ok" | "no" | null;
  };
  const byMatch = new Map<number, P[]>();
  for (const p of players!.results as P[]) byMatch.set(p.id, [...(byMatch.get(p.id) ?? []), p]);
  for (const ps of byMatch.values()) {
    const first = ps[0]!;
    if (matchStatus(ps, first.created_at) !== "confirmed") continue;
    const games = JSON.parse(first.games) as [number, number][];
    const lead = games.reduce((n, [a, b]) => n + Math.sign(a - b), 0);
    const side = (n: 0 | 1) => ps.filter((p) => p.side === n).map((p) => p.member_id);
    match(first.date, [side(0), side(1)], lead > 0 ? 0 : lead < 0 ? 1 : null);
  }
  type T = { winner: 0 | 1; date: string } & Record<"a1" | "b1", string> &
    Record<"a1n" | "a2" | "a2n" | "b1n" | "b2" | "b2n", string | null>;
  for (const x of drawn!.results as T[]) {
    // A friend plays under the member who brought them, but it isn't that member's match.
    const side = (p1: string, n1: string | null, p2: string | null, n2: string | null) => [
      n1 === null ? p1 : null,
      ...(p2 ? [n2 === null ? p2 : null] : []),
    ];
    match(x.date, [side(x.a1, x.a1n, x.a2, x.a2n), side(x.b1, x.b1n, x.b2, x.b2n)], x.winner);
  }
  level.sort((a, b) => a.date.localeCompare(b.date));
  return { weeks: all, members, highs: newHighs(level) };
}

/** Everyone's points under `rules`, from a count that goes back at least as far. */
function totals(c: Counted, rules: PointsRules): Map<string, PointsTotal> {
  const window = new Set(c.weeks.slice(0, rules.weeks));
  const out = new Map<string, PointsTotal>();
  for (const id of new Set([...c.members.keys(), ...c.highs.keys()]))
    out.set(id, totalPoints(rules, c.members.get(id) ?? new Map(), c.highs.get(id) ?? [], window));
  return out;
}

/** The ranking: active members who take part, those with the same points sharing a place. */
async function people(env: Env): Promise<Map<string, string>> {
  const { results } = await env.DB.prepare(
    `SELECT id, username FROM members WHERE status = 'active'
       AND id NOT IN (SELECT member_id FROM board_optouts WHERE board = 'points')`,
  ).all<{ id: string; username: string }>();
  return new Map(results.map((m) => [m.id, m.username]));
}

function ranked(all: Map<string, PointsTotal>, names: Map<string, string>): (PointsEntry & { id: string })[] {
  const list = [...all]
    .filter(([id, x]) => x.total > 0 && names.has(id))
    .map(([id, { play, help, skill, total }]) => ({ id, rank: 0, name: names.get(id)!, play, help, skill, total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  for (const [i, e] of list.entries()) e.rank = list[i - 1]?.total === e.total ? list[i - 1]!.rank : i + 1;
  return list;
}

/** The Monday a week (weekOf) starts on. */
const monday = (w: number) => new Date((w * 7 - 3) * 86_400_000).toISOString().slice(0, 10);

export async function pointsPage(env: Env, m: Pick<MemberRow, "id">): Promise<PointsPage> {
  const s = await pointsSettings(env);
  if (!s.on) return { on: false };
  const [c, names, faces] = await Promise.all([count(env, s.rules.weeks), people(env), avatarsById(env)]);
  const all = totals(c, s.rules);
  const list = ranked(all, names);
  const mine = all.get(m.id);
  const window = new Set(c.weeks);
  return {
    on: true,
    rules: s.rules,
    changed: s.changed,
    top: list
      .filter((e) => e.rank <= SHOWN)
      .map(({ id, ...e }) => ({ ...e, avatar: faces.get(id) ?? null, ...(id === m.id && { me: true }) })),
    mine: {
      play: mine?.play ?? 0,
      help: mine?.help ?? 0,
      skill: mine?.skill ?? 0,
      total: mine?.total ?? 0,
      rank: list.find((e) => e.id === m.id)?.rank ?? null,
      weeks: [...(c.members.get(m.id) ?? [])]
        .sort(([a], [b]) => b - a)
        .map(([w, counts]) => ({
          from: monday(w),
          counts,
          ...weekPoints(s.rules, counts),
          used: !!mine?.used.has(w),
        })),
      highs: s.rules.high ? (c.highs.get(m.id) ?? []).filter((d) => window.has(weekOf(d))).reverse() : [],
    },
  };
}

/** The ranking under rules not saved yet, with each one's place under the ones in use (none while it is off). */
export async function previewPoints(env: Env, body: Record<string, unknown>): Promise<PointsPreview> {
  const rules = readRules(body.rules);
  const s = await pointsSettings(env);
  const [c, names] = await Promise.all([count(env, Math.max(rules.weeks, s.rules.weeks)), people(env)]);
  const was = s.on ? new Map(ranked(totals(c, s.rules), names).map((e) => [e.id, e.rank])) : new Map();
  return {
    top: ranked(totals(c, rules), names)
      .slice(0, PREVIEW)
      .map(({ id, ...e }) => ({ ...e, was: was.get(id) ?? null })),
    warning: pointsWarning(rules),
  };
}
