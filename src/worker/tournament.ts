import {
  type Format,
  type Game,
  type Kind,
  KINDS,
  matchWinner,
  minSides,
  playersPerSide,
  roundRobin,
  SCORINGS,
  type Scoring,
  shuffled,
  standings,
} from "../shared/tournament";
import type { TMatch, TSide, Tournament } from "../shared/types";
import { now } from "./db";
import type { Env } from "./env";
import { type EventRow, liveStatus, roster, setSignup } from "./events";
import { badRequest } from "./http";
import type { MemberRow } from "./members";
import { pushScore } from "./push";

/**
 * 比赛 (Ke Li 2026-12-30): an event with a kind is a competition. People sign up as for any event; in
 * doubles they name a partner (a group member, who is signed up with them and pays for themselves, or
 * a friend by name), or none yet. Once sign-up is closed, whoever runs it draws: players without a
 * partner are paired at random, the sides get a random order and the matches are made. A side records
 * a match's score and one member of the other side confirms it (her rule: 「双方两边各有一队同意就行了」);
 * whoever runs the event records or corrects without that.
 */

export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);
export const isScoring = (v: unknown): v is Scoring => SCORINGS.includes(v as Scoring);
export const DEFAULT_SCORING: Scoring = "1x21";

/** One player of a side: a member, or a friend under the member who brought them. */
interface Player {
  member: string;
  /** A friend's name as the list shows it; null for the member themselves. */
  friend: string | null;
  label: string;
}

type Entry = Player[];

/**
 * Who is in, from the event's list as it stands (before the draw fixes it): the sides, and in doubles
 * the players still without a partner. A pair counts while both are on the list; a member without one
 * plays with the first friend under them.
 */
async function entries(env: Env, e: EventRow): Promise<{ sides: Entry[]; solos: Player[] }> {
  const people = await roster(env, e.id);
  const players: Player[] = people.map((r) => ({
    member: r.memberId,
    friend: r.friendIndex === 0 ? null : r.name,
    label: r.name,
  }));
  if (playersPerSide(e.kind as Kind) === 1) return { sides: players.map((p) => [p]), solos: [] };
  const { results: pairs } = await env.DB.prepare("SELECT a, b FROM t_pairs WHERE event_id = ?")
    .bind(e.id)
    .all<{ a: string; b: string }>();
  const own = new Map(players.filter((p) => p.friend === null).map((p) => [p.member, p]));
  const used = new Set<Player>();
  const sides: Entry[] = [];
  for (const { a, b } of pairs) {
    const [x, y] = [own.get(a), own.get(b)];
    if (!x || !y || used.has(x) || used.has(y)) continue;
    sides.push([x, y]);
    used.add(x).add(y);
  }
  for (const p of players) {
    if (p.friend !== null || used.has(p)) continue;
    const friend = players.find((f) => f.member === p.member && f.friend !== null && !used.has(f));
    if (!friend) continue;
    sides.push([p, friend]);
    used.add(p).add(friend);
  }
  return { sides, solos: players.filter((p) => !used.has(p)) };
}

interface SideRow {
  id: number;
  pos: number;
  p1_member: string;
  p1_name: string | null;
  p2_member: string | null;
  p2_name: string | null;
  n1: string | null;
  n2: string | null;
}

interface MatchRow {
  id: number;
  round: number;
  pos: number;
  a: number;
  b: number;
  games: string | null;
  winner: 0 | 1 | null;
  by_member: string | null;
  by_side: 0 | 1 | null;
  confirmed_at: string | null;
}

async function drawn(env: Env, eventId: number): Promise<{ sides: SideRow[]; matches: MatchRow[] }> {
  const [sides, matches] = await env.DB.batch([
    env.DB.prepare(
      `SELECT s.id, s.pos, s.p1_member, s.p1_name, s.p2_member, s.p2_name, m1.username AS n1, m2.username AS n2
       FROM t_sides s LEFT JOIN members m1 ON m1.id = s.p1_member LEFT JOIN members m2 ON m2.id = s.p2_member
       WHERE s.event_id = ? ORDER BY s.pos`,
    ).bind(eventId),
    env.DB.prepare(
      "SELECT id, round, pos, a, b, games, winner, by_member, by_side, confirmed_at FROM t_matches WHERE event_id = ? ORDER BY round, pos",
    ).bind(eventId),
  ]);
  return { sides: sides!.results as unknown as SideRow[], matches: matches!.results as unknown as MatchRow[] };
}

const membersOf = (s: SideRow) => [s.p1_member, s.p2_member].filter((id): id is string => id !== null);
const namesOf = (s: SideRow) => [s.p1_name ?? s.n1 ?? "", ...(s.p2_member === null ? [] : [s.p2_name ?? s.n2 ?? ""])];

/** Whether sign-up is over and the event stands, so that it can be drawn. */
const drawable = (e: EventRow) => {
  const status = liveStatus(e);
  return status !== "open" && status !== "cancelled";
};

/**
 * The competition as `viewer` sees it. `inside`: on the event's list or running it, who see the sides
 * and scores like they see the list; anyone else gets what the card says and how many sides there are.
 */
export async function tournamentOf(
  env: Env,
  e: EventRow,
  viewer: string,
  inside: boolean,
  manages: boolean,
): Promise<Tournament | null> {
  if (!isKind(e.kind)) return null;
  const base = { kind: e.kind, scoring: isScoring(e.scoring) ? e.scoring : DEFAULT_SCORING };
  if (!e.drawn_at) {
    const { sides, solos } = await entries(env, e);
    const mine = sides.find((s) => s.some((p) => p.member === viewer && p.friend === null));
    const partner = mine?.find((p) => !(p.member === viewer && p.friend === null));
    return {
      ...base,
      format: null,
      drawn: false,
      count: sides.length + Math.floor(solos.length / 2),
      sides: inside
        ? sides.map(
            (s, i): TSide => ({ id: i, names: s.map((p) => p.label), mine: s.some((p) => p.member === viewer) }),
          )
        : [],
      waiting: inside ? solos.map((p) => p.label) : [],
      table: [],
      rounds: [],
      myPartner: partner ? { id: partner.friend === null ? partner.member : null, name: partner.label } : null,
      canDraw: manages && drawable(e),
      canRedraw: false,
      manages,
    };
  }
  const { sides, matches } = await drawn(env, e.id);
  const at = new Map(sides.map((s, i) => [s.id, i]));
  const sideOf = (id: number) => sides[at.get(id) ?? -1];
  const onSide = (id: number) => sideOf(id)?.p1_member === viewer || sideOf(id)?.p2_member === viewer;
  const table = standings(
    sides.length,
    matches.flatMap((x) =>
      x.confirmed_at && x.games && x.winner !== null && at.has(x.a) && at.has(x.b)
        ? [{ sides: [at.get(x.a)!, at.get(x.b)!] as const, games: JSON.parse(x.games) as Game[], winner: x.winner }]
        : [],
    ),
  ).map((r) => ({ ...r, side: sides[r.side]!.id }));
  const rounds: TMatch[][] = [];
  for (const x of matches) {
    const mineA = onSide(x.a);
    const mineB = onSide(x.b);
    const state = x.games === null ? "open" : x.confirmed_at ? "done" : "pending";
    // Waiting for the side that did not record it; someone on both sides never has to confirm.
    const toMe = state === "pending" && (x.by_side === 0 ? mineB : mineA);
    while (rounds.length <= x.round) rounds.push([]);
    rounds[x.round]!.push({
      id: x.id,
      a: x.a,
      b: x.b,
      games: x.games ? JSON.parse(x.games) : null,
      winner: x.winner,
      state,
      canRecord: manages || (state !== "done" && (mineA || mineB)),
      canConfirm: state === "pending" && (manages || toMe),
      mine: mineA || mineB,
    });
  }
  return {
    ...base,
    format: (e.format as Format | null) ?? "rr",
    drawn: true,
    count: sides.length,
    sides: inside ? sides.map((s) => ({ id: s.id, names: namesOf(s), mine: membersOf(s).includes(viewer) })) : [],
    waiting: [],
    table: inside ? table : [],
    rounds: inside ? rounds : [],
    myPartner: null,
    canDraw: false,
    canRedraw: manages && drawable(e) && matches.every((x) => x.games === null),
    manages,
  };
}

/** Members who may be picked as a partner: active, not the picker, not in a pair with someone else. */
export async function partnerChoices(env: Env, e: EventRow, m: MemberRow): Promise<{ id: string; name: string }[]> {
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.username AS name FROM members m
     WHERE m.status = 'active' AND m.deleted_at IS NULL AND m.id != ?2
       AND NOT EXISTS (SELECT 1 FROM t_pairs p WHERE p.event_id = ?1 AND (p.a = m.id OR p.b = m.id) AND ?2 NOT IN (p.a, p.b)
         AND 2 = (SELECT COUNT(*) FROM registrations r WHERE r.event_id = ?1 AND r.friend_index = 0 AND r.member_id IN (p.a, p.b)))
     ORDER BY m.username COLLATE NOCASE`,
  )
    .bind(e.id, m.id)
    .all<{ id: string; name: string }>();
  return results;
}

/** The pair a member is in, taken apart: they took another partner, or came off the list. */
export const unpair = (env: Env, eventId: number, memberId: string) =>
  env.DB.prepare("DELETE FROM t_pairs WHERE event_id = ?1 AND (a = ?2 OR b = ?2)").bind(eventId, memberId);

/**
 * Sets or clears a member's partner in a doubles competition, while sign-up is open. The partner is
 * put on the list if they aren't (paying for themselves, free to take themselves off) and told.
 * Answers whether a push was queued.
 */
export async function setPartner(env: Env, m: MemberRow, e: EventRow, partnerId: string | null): Promise<boolean> {
  if (!isKind(e.kind) || playersPerSide(e.kind) !== 2) throw badRequest("这个活动不用选搭档");
  if (e.drawn_at) throw badRequest("已经抽签，不能再换搭档");
  const onList = (id: string) =>
    env.DB.prepare("SELECT 1 FROM registrations WHERE event_id = ? AND member_id = ? AND friend_index = 0")
      .bind(e.id, id)
      .first();
  if (!(await onList(m.id))) throw badRequest("请先报名");
  if (partnerId === null) {
    await unpair(env, e.id, m.id).run();
    return false;
  }
  if (partnerId === m.id) throw badRequest("搭档不能是自己");
  const already = await env.DB.prepare(
    "SELECT 1 FROM t_pairs WHERE event_id = ?1 AND ((a = ?2 AND b = ?3) OR (a = ?3 AND b = ?2))",
  )
    .bind(e.id, m.id, partnerId)
    .first();
  if (already) return false;
  if (!(await partnerChoices(env, e, m)).some((p) => p.id === partnerId))
    throw badRequest("这位群友已经有搭档了，或者不能报名");
  if (!(await onList(partnerId))) {
    // Friends already under them stay as they are.
    const { results } = await env.DB.prepare(
      "SELECT friend_name FROM registrations WHERE event_id = ? AND member_id = ? AND friend_index > 0 ORDER BY friend_index",
    )
      .bind(e.id, partnerId)
      .all<{ friend_name: string | null }>();
    await setSignup(
      env,
      e.id,
      partnerId,
      results.map((r) => r.friend_name ?? ""),
      false,
    );
  }
  await env.DB.batch([
    unpair(env, e.id, m.id),
    unpair(env, e.id, partnerId),
    env.DB.prepare("INSERT INTO t_pairs (event_id, a, b, created_at) VALUES (?, ?, ?, ?)").bind(
      e.id,
      m.id,
      partnerId,
      now(),
    ),
  ]);
  return pushScore(env, e, [partnerId], {
    title: `${m.username} 选你做搭档`,
    body: `${e.title || e.location} ${e.date}。你已经在名单上；不想打可以自己取消报名。`,
    tag: `partner-${e.id}`,
  });
}

/**
 * 随机抽签: fixes the sides (players without a partner are paired at random; an odd one is left out),
 * gives them a random order and makes the matches. Again while no score is in. Answers the names left out.
 */
export async function draw(env: Env, e: EventRow, random: () => number = Math.random): Promise<string[]> {
  if (!isKind(e.kind)) throw badRequest("这个活动不是比赛");
  if (!drawable(e)) throw badRequest("报名截止后才能抽签");
  if (e.drawn_at) {
    const scored = await env.DB.prepare("SELECT 1 FROM t_matches WHERE event_id = ? AND games IS NOT NULL")
      .bind(e.id)
      .first();
    if (scored) throw badRequest("已经有比分了，不能重新抽签");
  }
  const { sides, solos } = await entries(env, e);
  const loose = shuffled(solos, random);
  while (loose.length >= 2) sides.push([loose.pop()!, loose.pop()!]);
  const format: Format = "rr";
  if (sides.length < minSides(format))
    throw badRequest(`至少要 ${minSides(format)} 队才能抽签，现在有 ${sides.length} 队`);
  const order = shuffled(sides, random);
  // One batch, so a draw never stands half made: the matches find their sides by place.
  const side = "(SELECT id FROM t_sides WHERE event_id = ?1 AND pos = ";
  await env.DB.batch([
    env.DB.prepare("DELETE FROM t_matches WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM t_sides WHERE event_id = ?").bind(e.id),
    ...order.map((s, pos) =>
      env.DB.prepare(
        "INSERT INTO t_sides (event_id, pos, p1_member, p1_name, p2_member, p2_name) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(e.id, pos, s[0]!.member, s[0]!.friend, s[1]?.member ?? null, s[1]?.friend ?? null),
    ),
    ...roundRobin(order.length).flatMap((round, r) =>
      round.map(([a, b], pos) =>
        env.DB.prepare(
          `INSERT INTO t_matches (event_id, round, pos, a, b) VALUES (?1, ?2, ?3, ${side}?4), ${side}?5))`,
        ).bind(e.id, r, pos, a, b),
      ),
    ),
    env.DB.prepare("UPDATE events SET format = ?, drawn_at = ? WHERE id = ?").bind(format, now(), e.id),
  ]);
  return loose.map((p) => p.label);
}

function readGames(raw: unknown): Game[] {
  if (!Array.isArray(raw)) throw badRequest("请填比分");
  return raw.map((g) => {
    if (!Array.isArray(g) || g.length !== 2) throw badRequest("请填比分");
    return [Number(g[0]), Number(g[1])] as const;
  });
}

async function matchFor(env: Env, e: EventRow, m: MemberRow, matchId: number) {
  if (e.status === "cancelled") throw badRequest("活动已取消");
  const { sides, matches } = await drawn(env, e.id);
  const x = matches.find((x) => x.id === matchId);
  const [a, b] = [sides.find((s) => s.id === x?.a), sides.find((s) => s.id === x?.b)];
  if (!x || !a || !b) throw badRequest("找不到这场比赛");
  return { x, a, b, onA: membersOf(a).includes(m.id), onB: membersOf(b).includes(m.id) };
}

/**
 * Records a match's score. Whoever runs the event: it counts at once, and they may correct one that
 * counts. A player: it waits for the other side; recording over a waiting score is how the other side
 * says it's wrong, and then the first side confirms. Answers whether a push was queued.
 */
export async function recordScore(
  env: Env,
  m: MemberRow,
  e: EventRow,
  matchId: number,
  raw: unknown,
  manages: boolean,
): Promise<boolean> {
  const scoring = isScoring(e.scoring) ? e.scoring : DEFAULT_SCORING;
  const { x, a, b, onA, onB } = await matchFor(env, e, m, matchId);
  if (!manages && !onA && !onB) throw badRequest("只有这场比赛的人可以记比分");
  if (!manages && x.confirmed_at) throw badRequest("比分已经确认，要改请找组织者");
  const games = readGames(raw);
  const winner = matchWinner(games, scoring);
  if (winner === null) throw badRequest("比分不对，请按这场的计分规则核对");
  const settled = manages || (onA && onB);
  const bySide = onA ? 0 : 1;
  const at = now();
  const res = await env.DB.prepare(
    `UPDATE t_matches SET games = ?, winner = ?, by_member = ?, by_side = ?, confirmed_at = ?, updated_at = ?
     WHERE id = ?${manages ? "" : " AND confirmed_at IS NULL"}`,
  )
    .bind(JSON.stringify(games), winner, m.id, settled ? null : bySide, settled ? at : null, at, x.id)
    .run();
  if (!res.meta.changes) throw badRequest("比分刚刚有了变化，请刷新后再看");
  if (settled) return false;
  const other = membersOf(bySide === 0 ? b : a).filter((id) => id !== m.id);
  return pushScore(env, e, other, {
    title: `${m.username} 记了比分，请确认`,
    body: `${namesOf(a).join(" / ")} 对 ${namesOf(b).join(" / ")}  ${games.map(([p, q]) => `${p}:${q}`).join("  ")}`,
    tag: `t-match-${x.id}`,
  });
}

/**
 * A member of the side that did not record the score (or whoever runs the event) says it's right.
 * `seen` is the score their page showed: one changed since is not confirmed unseen.
 */
export async function confirmScore(
  env: Env,
  m: MemberRow,
  e: EventRow,
  matchId: number,
  seen: unknown,
  manages: boolean,
) {
  const { x, onA, onB } = await matchFor(env, e, m, matchId);
  if (x.games === null || x.confirmed_at) throw badRequest("这场比分不用确认了");
  if (!manages && !(x.by_side === 0 ? onB : onA)) throw badRequest("要由对面的人确认");
  const res = await env.DB.prepare(
    "UPDATE t_matches SET confirmed_at = ? WHERE id = ? AND confirmed_at IS NULL AND games = ? AND by_side IS ?",
  )
    .bind(now(), x.id, JSON.stringify(seen), x.by_side)
    .run();
  if (!res.meta.changes) throw badRequest("比分刚刚有了变化，请刷新后再看");
}

/** A competition's rows go with its event. */
export const deleteTournament = (env: Env, eventId: number) => [
  env.DB.prepare("DELETE FROM t_matches WHERE event_id = ?").bind(eventId),
  env.DB.prepare("DELETE FROM t_sides WHERE event_id = ?").bind(eventId),
  env.DB.prepare("DELETE FROM t_pairs WHERE event_id = ?").bind(eventId),
];

/**
 * A member erased for good: the pairs they are in go, and so do the sides they play in or brought a
 * friend to, with those sides' matches (a match without one of its sides means nothing).
 */
export const eraseFromTournaments = (env: Env, memberId: string) => {
  const theirs = "SELECT id FROM t_sides WHERE p1_member = ?1 OR p2_member = ?1";
  return [
    env.DB.prepare("UPDATE t_matches SET by_member = NULL WHERE by_member = ?1").bind(memberId),
    env.DB.prepare(`DELETE FROM t_matches WHERE a IN (${theirs}) OR b IN (${theirs})`).bind(memberId),
    env.DB.prepare("DELETE FROM t_sides WHERE p1_member = ?1 OR p2_member = ?1").bind(memberId),
    env.DB.prepare("DELETE FROM t_pairs WHERE a = ?1 OR b = ?1").bind(memberId),
  ];
};
