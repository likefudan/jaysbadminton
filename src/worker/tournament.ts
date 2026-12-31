import { avatarsById } from "./avatars";
import {
  BYE,
  bracketSides,
  consolationFirst,
  dealGroups,
  ENDED,
  ENDED_ZH,
  type Ended,
  FORMATS,
  type Format,
  type Game,
  formatsFor,
  groupKnockout,
  type Kind,
  KINDS,
  knockoutFirstRound,
  knockoutRounds,
  matchWinner,
  minSides,
  playersPerSide,
  roundRobin,
  SCORINGS,
  type Scoring,
  shuffled,
  standings,
  validPartial,
} from "../shared/tournament";
import { dollars, parseDollars } from "../shared/settle";
import type { TMatch, TSide, Tournament } from "../shared/types";
import { aiEnabled } from "./ai";
import { now } from "./db";
import type { Env } from "./env";
import { type EventRow, liveStatus, roster, setSignup } from "./events";
import { badRequest } from "./http";
import type { MemberRow } from "./members";
import { pushScore } from "./push";

/**
 * 比赛 (Ke Li 2026-12-30): an event with a kind is a competition. People sign up as for any event; in
 * doubles they name a partner (a group member, who is signed up with them and pays for themselves, or
 * a friend by name), or none yet. Once sign-up is closed, whoever runs it confirms the list: players
 * without a partner are paired at random, an odd one comes off, and everyone is told. Then the draw:
 * the sides get a random order and the matches are made. A side records
 * a match's score and one member of the other side confirms it (her rule: 「双方两边各有一队同意就行了」);
 * whoever runs the event records or corrects without that.
 */

export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);
export const isScoring = (v: unknown): v is Scoring => SCORINGS.includes(v as Scoring);
export const DEFAULT_SCORING: Scoring = "1x21";

const MAX_ENTRY_CENTS = 50_000;

/** 比赛报名费 as typed, in cents for each player; left empty it is free. */
export function readEntryFee(raw: unknown): number {
  const typed = String(raw ?? "").trim();
  const cents = typed === "" ? 0 : parseDollars(typed);
  if (cents === null) throw badRequest("请填写每人报名费（美元）");
  if (cents > MAX_ENTRY_CENTS) throw badRequest(`报名费超过 $${dollars(MAX_ENTRY_CENTS)}，请检查是否多打了一个 0`);
  return cents;
}

/** One player of a side: a member, or a friend under the member who brought them. */
interface Player {
  member: string;
  /** Their row on the event's list. */
  row: number;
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
    row: r.id,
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
  grp: number;
  p1_member: string;
  p1_name: string | null;
  p2_member: string | null;
  p2_name: string | null;
  n1: string | null;
  n2: string | null;
}

interface MatchRow {
  id: number;
  stage: "g" | "ko" | "co";
  round: number;
  pos: number;
  a: number | null;
  b: number | null;
  games: string | null;
  winner: 0 | 1 | null;
  ended: Ended | null;
  by_member: string | null;
  by_side: 0 | 1 | null;
  confirmed_at: string | null;
}

async function drawn(env: Env, eventId: number): Promise<{ sides: SideRow[]; matches: MatchRow[] }> {
  const [sides, matches] = await env.DB.batch([
    env.DB.prepare(
      `SELECT s.id, s.pos, s.grp, s.p1_member, s.p1_name, s.p2_member, s.p2_name, m1.username AS n1, m2.username AS n2
       FROM t_sides s LEFT JOIN members m1 ON m1.id = s.p1_member LEFT JOIN members m2 ON m2.id = s.p2_member
       WHERE s.event_id = ? ORDER BY s.pos`,
    ).bind(eventId),
    env.DB.prepare(
      `SELECT id, stage, round, pos, a, b, games, winner, ended, by_member, by_side, confirmed_at FROM t_matches
       WHERE event_id = ? ORDER BY stage, round, pos`,
    ).bind(eventId),
  ]);
  return { sides: sides!.results as unknown as SideRow[], matches: matches!.results as unknown as MatchRow[] };
}

/** A knockout match: its row, and who plays it as far as is known. */
interface Cell {
  row: MatchRow | null;
  a: number | null;
  b: number | null;
}

/**
 * Where the competition stands: each group's table, and the knockout with the sides that got there
 * so far. A knockout match's row holds its sides only once it has a score; before that they follow
 * from the results before it, so that a corrected score needs nothing else changed. Only the first
 * round of a knockout without groups has its sides from the draw on.
 */
function standing(format: Format, sides: SideRow[], matches: MatchRow[]) {
  const inGroups = matches.filter((x) => x.stage === "g");
  const groups = Array.from({ length: Math.max(0, ...sides.map((s) => s.grp)) + 1 }, (_, g) => {
    const own = sides.filter((s) => s.grp === g).map((s) => s.id);
    const theirs = inGroups.filter((x) => own.includes(x.a!) && own.includes(x.b!));
    const table = standings(
      own.length,
      theirs.flatMap((x) =>
        x.confirmed_at && x.games && x.winner !== null
          ? [
              {
                sides: [own.indexOf(x.a!), own.indexOf(x.b!)] as const,
                // Not played to the end: a win, but no points.
                games: x.ended ? [] : (JSON.parse(x.games) as Game[]),
                winner: x.winner,
              },
            ]
          : [],
      ),
    ).map((r) => ({ ...r, side: own[r.side]! }));
    return { table, over: theirs.length > 0 && theirs.every((x) => x.confirmed_at) };
  });
  const at = (stage: "ko" | "co") => {
    const rowAt = (round: number, pos: number) =>
      matches.find((x) => x.stage === stage && x.round === round && x.pos === pos) ?? null;
    const played = (round: number, pos: number) => {
      const row = rowAt(round, pos);
      const winner = row?.confirmed_at ? row.winner : null;
      return row && { sides: [row.a, row.b] as const, winner, absent: row.ended === "wo" };
    };
    const lay = (rounds: (readonly [number | null, number | null])[][]): Cell[][] =>
      rounds.map((round, r) => round.map(([a, b], pos) => ({ row: rowAt(r, pos), a, b })));
    return { rowAt, played, lay };
  };
  let cells: Cell[][] = [];
  let consolation: Cell[][] = [];
  if (format === "groups") {
    const { played, lay } = at("ko");
    const placed = ([g, place]: [number, number]) => (groups[g]?.over ? (groups[g].table[place]?.side ?? null) : null);
    const first = groupKnockout(groups.length > 2 ? 4 : 2).map(([a, b]) => [placed(a), placed(b)] as const);
    cells = lay(bracketSides(first, played));
  } else if (format === "ko") {
    const { rowAt, played, lay } = at("ko");
    // The draw wrote the first round's sides on its rows. A row gone with an erased member: nobody.
    const last = Math.max(0, ...matches.filter((x) => x.stage === "ko").map((x) => x.round));
    const first = Array.from({ length: 2 ** last }, (_, pos) => {
      const row = rowAt(0, pos);
      return [row?.a ?? BYE, row?.b ?? BYE] as const;
    });
    const main = bracketSides(first, played);
    cells = lay(main);
    if (main.length > 1) {
      const co = at("co");
      consolation = co.lay(bracketSides(consolationFirst(main, played), co.played));
    }
  }
  return { groups: format === "ko" ? [] : groups, inGroups, cells, consolation };
}

const membersOf = (s: SideRow) => [s.p1_member, s.p2_member].filter((id): id is string => id !== null);
/** The players' pictures in the order of their names; a friend by name has none, as in 谁会来. */
const facesOf = (s: SideRow, face: Map<string, string | null>) => [
  s.p1_name === null ? (face.get(s.p1_member) ?? null) : null,
  ...(s.p2_member === null ? [] : [s.p2_name === null ? (face.get(s.p2_member) ?? null) : null]),
];
const namesOf = (s: SideRow) => [s.p1_name ?? s.n1 ?? "", ...(s.p2_member === null ? [] : [s.p2_name ?? s.n2 ?? ""])];

const formatOf = (e: EventRow): Format => (FORMATS.includes(e.format as Format) ? (e.format as Format) : "rr");

const keyOf = (member: string, friend: string | null) => `${member}\n${friend ?? ""}`;

/**
 * The sides as 确认名单 left them, before the draw; null when it hasn't been, or when someone came on
 * or off the list since (then it has to be confirmed again).
 */
async function confirmedSides(env: Env, e: EventRow): Promise<SideRow[] | null> {
  const { sides } = await drawn(env, e.id);
  if (sides.length === 0) return null;
  const on = (await roster(env, e.id)).map((r) => keyOf(r.memberId, r.friendIndex === 0 ? null : r.name));
  const inIt = sides.flatMap((s) => [
    keyOf(s.p1_member, s.p1_name),
    ...(s.p2_member === null ? [] : [keyOf(s.p2_member, s.p2_name)]),
  ]);
  return on.sort().join("\0") === inIt.sort().join("\0") ? sides : null;
}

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
  const face = inside ? await avatarsById(env) : new Map<string, string | null>();
  const base = { kind: e.kind, scoring: isScoring(e.scoring) ? e.scoring : DEFAULT_SCORING };
  if (!e.drawn_at) {
    const { sides, solos } = await entries(env, e);
    const settled = await confirmedSides(env, e);
    const mine = sides.find((s) => s.some((p) => p.member === viewer && p.friend === null));
    const partner = mine?.find((p) => !(p.member === viewer && p.friend === null));
    return {
      ...base,
      format: null,
      drawn: false,
      count: settled?.length ?? sides.length + Math.floor(solos.length / 2),
      confirmed: settled !== null,
      canConfirm: manages && settled === null && liveStatus(e) === "closed",
      leftOut: manages && settled === null ? (oddOne(solos)?.label ?? null) : null,
      sides: !inside
        ? []
        : settled
          ? settled.map((s) => ({
              id: s.id,
              names: namesOf(s),
              faces: facesOf(s, face),
              mine: membersOf(s).includes(viewer),
            }))
          : sides.map(
              (s, i): TSide => ({
                id: i,
                names: s.map((p) => p.label),
                faces: s.map((p) => (p.friend === null ? (face.get(p.member) ?? null) : null)),
                mine: s.some((p) => p.member === viewer),
              }),
            ),
      waiting: inside && !settled ? solos.map((p) => p.label) : [],
      tables: [],
      rounds: [],
      knockout: [],
      consolation: [],
      podium: null,
      myPartner: partner ? { id: partner.friend === null ? partner.member : null, name: partner.label } : null,
      canDraw: manages && settled !== null && drawable(e),
      canRedraw: false,
      manages,
    };
  }
  const { sides, matches } = await drawn(env, e.id);
  const format = formatOf(e);
  const { groups, inGroups, cells, consolation } = standing(format, sides, matches);
  const mineIds = new Set(sides.filter((s) => membersOf(s).includes(viewer)).map((s) => s.id));
  const show = (x: MatchRow | null, a: number | null, b: number | null): TMatch => {
    const mineA = a !== null && mineIds.has(a);
    const mineB = b !== null && mineIds.has(b);
    const known = x !== null && a !== null && b !== null && a !== BYE && b !== BYE;
    const state = !x?.games ? "open" : x.confirmed_at ? "done" : "pending";
    // Waiting for the side that did not record it; someone on both sides never has to confirm.
    const toMe = state === "pending" && (x?.by_side === 0 ? mineB : mineA);
    return {
      id: x?.id ?? 0,
      a,
      b,
      games: x?.games ? JSON.parse(x.games) : null,
      winner: x?.winner ?? null,
      ended: x?.ended ?? null,
      state,
      canRecord: known && (manages || (state !== "done" && (mineA || mineB))),
      canConfirm: known && state === "pending" && (manages || toMe),
      mine: mineA || mineB,
    };
  };
  const rounds: TMatch[][] = [];
  for (const x of inGroups) {
    while (rounds.length <= x.round) rounds.push([]);
    rounds[x.round]!.push(show(x, x.a, x.b));
  }
  const final = cells.at(-1)?.[0];
  let podium: [number, number] | null = null;
  if (final) {
    const winner = final.row?.confirmed_at ? final.row.winner : null;
    if (winner !== null && final.a !== null && final.b !== null)
      podium = winner === 0 ? [final.a, final.b] : [final.b, final.a];
  } else if (groups[0]?.over && groups[0].table.length > 1) {
    podium = [groups[0].table[0]!.side, groups[0].table[1]!.side];
  }
  return {
    ...base,
    format,
    drawn: true,
    count: sides.length,
    sides: inside
      ? sides.map((s) => ({ id: s.id, names: namesOf(s), faces: facesOf(s, face), mine: mineIds.has(s.id) }))
      : [],
    waiting: [],
    confirmed: true,
    canConfirm: false,
    leftOut: null,
    tables: inside ? groups.map((g) => g.table) : [],
    rounds: inside ? rounds : [],
    knockout: inside ? cells.map((round) => round.map((c) => show(c.row, c.a, c.b))) : [],
    consolation: inside ? consolation.map((round) => round.map((c) => show(c.row, c.a, c.b))) : [],
    podium: inside ? podium : null,
    myPartner: null,
    canDraw: false,
    canRedraw: manages && drawable(e) && matches.every((x) => x.games === null),
    manages,
    ai: manages && aiEnabled(env),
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

/** Of an odd number of players without a partner, the last to sign up can't play. */
const oddOne = (solos: Player[]): Player | null => (solos.length % 2 === 1 ? solos.at(-1)! : null);

/**
 * 确认名单 (Ke Li 2026-12-30), once sign-up has closed: players without a partner are paired at
 * random, an odd one comes off the list (so they aren't charged), and everyone is told whom they play
 * with. The sides are fixed as long as nobody comes or goes. Answers who came off, and whether a push
 * was queued.
 */
export async function confirmList(
  env: Env,
  e: EventRow,
  random: () => number = Math.random,
): Promise<{ left: string | null; pushed: boolean }> {
  if (!isKind(e.kind)) throw badRequest("这个活动不是比赛");
  if (e.drawn_at) throw badRequest("已经抽签，不用再确认名单");
  if (liveStatus(e) !== "closed") throw badRequest("报名截止后才能确认名单");
  const { sides, solos } = await entries(env, e);
  const left = oddOne(solos);
  const loose = shuffled(
    solos.filter((p) => p !== left),
    random,
  );
  while (loose.length >= 2) sides.push([loose.pop()!, loose.pop()!]);
  if (sides.length < minSides("rr")) throw badRequest(`至少要 ${minSides("rr")} 队才能比赛，现在有 ${sides.length} 队`);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM t_sides WHERE event_id = ?").bind(e.id),
    ...sides.map((s, pos) =>
      env.DB.prepare(
        "INSERT INTO t_sides (event_id, pos, p1_member, p1_name, p2_member, p2_name) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(e.id, pos, s[0]!.member, s[0]!.friend, s[1]?.member ?? null, s[1]?.friend ?? null),
    ),
    // Two members paired here stay partners, also if the list has to be confirmed again.
    ...sides
      .filter((s) => s.length === 2 && s.every((p) => p.friend === null))
      .map((s) =>
        env.DB.prepare("INSERT OR IGNORE INTO t_pairs (event_id, a, b, created_at) VALUES (?, ?, ?, ?)").bind(
          e.id,
          s[0]!.member,
          s[1]!.member,
          now(),
        ),
      ),
    ...(left ? [env.DB.prepare("DELETE FROM registrations WHERE id = ? AND event_id = ?").bind(left.row, e.id)] : []),
  ]);
  const what = `${e.title || e.location} ${e.date}`;
  const tag = `list-${e.id}`;
  const told = new Map<string, { title: string; body: string }>();
  for (const s of sides)
    for (const p of s) {
      const other = s.find((x) => x !== p);
      if (!told.has(p.member))
        told.set(p.member, {
          title: "比赛名单确认了",
          body: `${what}，共 ${sides.length} 队。${other ? `${p.friend ?? "你"} 和 ${other.label} 一队。` : ""}`,
        });
    }
  if (left)
    told.set(left.member, {
      title: "这次比赛没排上",
      body: `${what}：人数是单数，${left.friend ?? "你"} 没有搭档，已经从名单上拿掉，不收费。`,
    });
  const pushed = await Promise.all([...told].map(([id, msg]) => pushScore(env, e, [id], { ...msg, tag })));
  return { left: left?.label ?? null, pushed: pushed.some(Boolean) };
}

/**
 * 随机抽签, once the list is confirmed: gives the sides a random order and makes the matches. `want` is the format picked, the recommended one
 * when left out. Again while no score is in.
 */
export async function draw(env: Env, e: EventRow, want?: unknown, random: () => number = Math.random): Promise<void> {
  if (!isKind(e.kind)) throw badRequest("这个活动不是比赛");
  if (!drawable(e)) throw badRequest("报名截止后才能抽签");
  if (e.drawn_at) {
    const scored = await env.DB.prepare("SELECT 1 FROM t_matches WHERE event_id = ? AND games IS NOT NULL")
      .bind(e.id)
      .first();
    if (scored) throw badRequest("已经有比分了，不能重新抽签");
  }
  // Drawn before: its sides stand, whoever came off the list since.
  const sides = e.drawn_at ? (await drawn(env, e.id)).sides : await confirmedSides(env, e);
  if (!sides) throw badRequest("请先确认名单");
  const possible = formatsFor(sides.length);
  const format = want === undefined ? possible[0]! : possible.find((f) => f === want);
  if (!format) throw badRequest("现在的队数不能用这种赛制");
  const order = shuffled(sides, random);
  // Groups by their places in the draw; without groups, everyone is in one.
  const places = order.map((_, pos) => pos);
  const groups = format === "groups" ? dealGroups(places) : [places];
  // 淘汰赛: who meets first, by place; nobody comes to a bye.
  const opening = format === "ko" ? knockoutFirstRound(order.length) : [];
  const groupOf = (pos: number) => groups.findIndex((g) => g.includes(pos));
  const rounds: [number, number][][] = [];
  for (const g of format === "ko" ? [] : groups)
    for (const [r, round] of roundRobin(g.length).entries()) {
      rounds[r] ??= [];
      rounds[r].push(...round.map(([a, b]): [number, number] => [g[a]!, g[b]!]));
    }
  // Two go on from each group: as many first-round matches as groups.
  const knockout = format === "groups" ? groups.length : opening.length;
  const empty = (stage: "ko" | "co", first: number) =>
    Array.from({ length: knockoutRounds(first) }, (_, r) =>
      Array.from({ length: first / 2 ** r }, (_, pos) =>
        env.DB.prepare("INSERT INTO t_matches (event_id, stage, round, pos) VALUES (?, ?, ?, ?)").bind(
          e.id,
          stage,
          r,
          pos,
        ),
      ),
    ).flat();
  // One batch, so a draw never stands half made: the matches find their sides by place.
  const side = "(SELECT id FROM t_sides WHERE event_id = ?1 AND pos = ";
  await env.DB.batch([
    env.DB.prepare("DELETE FROM t_matches WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM t_sides WHERE event_id = ?").bind(e.id),
    ...order.map((s, pos) =>
      env.DB.prepare(
        "INSERT INTO t_sides (event_id, pos, grp, p1_member, p1_name, p2_member, p2_name) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(e.id, pos, groupOf(pos), s.p1_member, s.p1_name, s.p2_member, s.p2_name),
    ),
    ...rounds.flatMap((round, r) =>
      round.map(([a, b], pos) =>
        env.DB.prepare(
          `INSERT INTO t_matches (event_id, round, pos, a, b) VALUES (?1, ?2, ?3, ${side}?4), ${side}?5))`,
        ).bind(e.id, r, pos, a, b),
      ),
    ),
    ...empty("ko", knockout),
    ...empty("co", opening.length / 2),
    ...opening.map(([a, b], pos) =>
      env.DB.prepare(
        `UPDATE t_matches SET a = ${side}?2), b = ${side}?3) WHERE event_id = ?1 AND stage = 'ko' AND round = 0 AND pos = ?4`,
      ).bind(e.id, a, b, pos),
    ),
    env.DB.prepare("UPDATE events SET format = ?, drawn_at = ? WHERE id = ?").bind(format, now(), e.id),
  ]);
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
  if (!x) throw badRequest("找不到这场比赛");
  const { cells, consolation } = standing(formatOf(e), sides, matches);
  const at = x.stage === "g" ? x : [...cells, ...consolation].flat().find((c) => c.row?.id === x.id);
  const [a, b] = [sides.find((s) => s.id === at?.a), sides.find((s) => s.id === at?.b)];
  if (!a || !b) throw badRequest("这场的对手还没定");
  return { sides, matches, x, a, b, onA: membersOf(a).includes(m.id), onB: membersOf(b).includes(m.id) };
}

/** Whether a scored knockout match was played by others than the ones the results now send there. */
const clash = (matches: MatchRow[], c: Cell) => {
  const was = matches.find((y) => y.id === c.row?.id);
  return was?.a !== c.a || was?.b !== c.b;
};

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
  raw: { games?: unknown; ended?: unknown; winner?: unknown },
  manages: boolean,
): Promise<boolean> {
  const scoring = isScoring(e.scoring) ? e.scoring : DEFAULT_SCORING;
  const { sides, matches, x, a, b, onA, onB } = await matchFor(env, e, m, matchId);
  if (!manages && !onA && !onB) throw badRequest("只有这场比赛的人可以记比分");
  if (!manages && x.confirmed_at) throw badRequest("比分已经确认，要改请找组织者");
  const ended = ENDED.find((x) => x === raw.ended) ?? null;
  // Nobody of theirs is there to confirm it.
  if (ended === "wo" && !manages) throw badRequest("对面没来，请组织者来记");
  const games = ended === "wo" ? [] : readGames(raw.games);
  const winner = ended ? ([0, 1] as const).find((w) => w === raw.winner) : matchWinner(games, scoring);
  if (winner === undefined) throw badRequest(ended === "wo" ? "请选哪一队没来" : "请选哪一队退赛");
  if (ended === "ret" && !validPartial(games, scoring)) throw badRequest("退赛时的比分不对，不记得可以留空");
  if (winner === null) throw badRequest("比分不对，请按这场的计分规则核对");
  // A corrected result may not send others into a knockout match that already has a score.
  if (x.confirmed_at) {
    const next = matches.map((y) => (y.id === x.id ? { ...y, games: JSON.stringify(games), winner, ended } : y));
    // What the draw fixed stays; every other knockout match gets its sides from the results again.
    const fixed = (y: MatchRow) => y.stage === "g" || (e.format === "ko" && y.stage === "ko" && y.round === 0);
    const bare = next.map((y) => (fixed(y) ? y : { ...y, a: null, b: null }));
    const { cells, consolation } = standing(formatOf(e), sides, bare);
    const after = [...cells, ...consolation].flat();
    if (after.some((c) => c.row?.games && clash(matches, c)))
      throw badRequest("后面的比赛已经有比分了，这个改动会换掉对手，不能改");
  }
  const settled = manages || (onA && onB);
  const bySide = onA ? 0 : 1;
  const at = now();
  const res = await env.DB.prepare(
    `UPDATE t_matches SET a = ?, b = ?, games = ?, winner = ?, ended = ?, by_member = ?, by_side = ?, confirmed_at = ?, updated_at = ?
     WHERE id = ?${manages ? "" : " AND confirmed_at IS NULL"}`,
  )
    .bind(
      a.id,
      b.id,
      JSON.stringify(games),
      winner,
      ended,
      m.id,
      settled ? null : bySide,
      settled ? at : null,
      at,
      x.id,
    )
    .run();
  if (!res.meta.changes) throw badRequest("比分刚刚有了变化，请刷新后再看");
  if (settled) return false;
  const other = membersOf(bySide === 0 ? b : a).filter((id) => id !== m.id);
  return pushScore(env, e, other, {
    title: `${m.username} 记了比分，请确认`,
    body: `${namesOf(a).join(" / ")} 对 ${namesOf(b).join(" / ")}  ${[...games.map(([p, q]) => `${p}:${q}`), ended ? `${namesOf(winner === 0 ? b : a).join(" / ")} ${ENDED_ZH[ended]}` : ""].filter(Boolean).join("  ")}`,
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
  seen: { games?: unknown; ended?: unknown; winner?: unknown },
  manages: boolean,
) {
  const { x, onA, onB } = await matchFor(env, e, m, matchId);
  if (x.games === null || x.confirmed_at) throw badRequest("这场比分不用确认了");
  if (!manages && !(x.by_side === 0 ? onB : onA)) throw badRequest("要由对面的人确认");
  const res = await env.DB.prepare(
    "UPDATE t_matches SET confirmed_at = ? WHERE id = ? AND confirmed_at IS NULL AND games = ? AND by_side IS ? AND ended IS ? AND (ended IS NULL OR winner = ?)",
  )
    .bind(now(), x.id, JSON.stringify(seen.games ?? null), x.by_side, seen.ended ?? null, seen.winner ?? null)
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
