/**
 * 比赛 (Ke Li 2026-12-30): the rules of a competition that don't depend on how it is stored or
 * shown. One competition has one kind (男单 … 混双), one format and one way of scoring.
 */

/** 男单, 女单, 男双, 女双, 混双. Nobody's gender is stored: the kind only says who may enter. */
export const KINDS = ["MS", "WS", "MD", "WD", "XD"] as const;
export type Kind = (typeof KINDS)[number];

export function playersPerSide(kind: Kind): 1 | 2 {
  return kind === "MS" || kind === "WS" ? 1 : 2;
}

/** 循环赛, 小组赛 + 淘汰赛, 淘汰赛 + 安慰赛. */
export const FORMATS = ["rr", "groups", "ko"] as const;
export type Format = (typeof FORMATS)[number];

/** Up to five sides play everyone; six to eight, groups and then a knockout; with more, a knockout alone. */
export function recommendedFormat(sides: number): Format {
  return sides <= 5 ? "rr" : sides <= 8 ? "groups" : "ko";
}

/** The fewest sides a format makes sense with. */
export function minSides(format: Format): number {
  return format === "rr" ? 3 : format === "groups" ? 6 : 4;
}

/** Games in a match × points in a game. 3x15 is the BWF's scoring from 2027-01-04. */
export const SCORINGS = ["1x21", "1x15", "3x21", "3x15"] as const;
export type Scoring = (typeof SCORINGS)[number];

export type Game = readonly [number, number];

/** How many games decide a match, what a game is played to, and the score that ends it whatever the lead. */
export function parts(scoring: Scoring): { games: 1 | 3; target: 15 | 21; cap: number } {
  const target = scoring.endsWith("21") ? 21 : 15;
  // To 21: two clear from 20-all, 30 ends it. To 15: two clear from 14-all, 21 ends it.
  return { games: scoring.startsWith("3") ? 3 : 1, target, cap: target === 21 ? 30 : 21 };
}

/** Whether one finished game can end at this score. */
export function validGame([a, b]: Game, scoring: Scoring): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) return false;
  const { target, cap } = parts(scoring);
  const won = Math.max(a, b);
  const lost = Math.min(a, b);
  if (won === target) return lost <= target - 2;
  if (won > target && won < cap) return won - lost === 2;
  return won === cap && lost >= cap - 2;
}

/**
 * Which side won a finished match, 0 or 1, or null when the games can't be a whole match: a game
 * with an impossible score, too few games, or one played after the match was already won.
 */
export function matchWinner(games: readonly Game[], scoring: Scoring): 0 | 1 | null {
  const need = parts(scoring).games === 3 ? 2 : 1;
  let first = 0;
  let second = 0;
  for (const game of games) {
    if (first === need || second === need) return null;
    if (!validGame(game, scoring)) return null;
    if (game[0] > game[1]) first++;
    else second++;
  }
  return first === need ? 0 : second === need ? 1 : null;
}

/** How a match ended early: 没来 (wo), the losing side didn't come; 中途退赛 (ret), it stopped on the way. */
export const ENDED = ["wo", "ret"] as const;
export type Ended = (typeof ENDED)[number];
export const ENDED_ZH: Record<Ended, string> = { wo: "没来", ret: "退赛" };

/** Whether a match could stand like this when a side retired: whole games, the last one maybe cut short. */
export function validPartial(games: readonly Game[], scoring: Scoring): boolean {
  const { games: most, cap } = parts(scoring);
  if (games.length > most || matchWinner(games, scoring) !== null) return false;
  return games.every((g, i) =>
    i < games.length - 1 ? validGame(g, scoring) : g.every((n) => Number.isInteger(n) && n >= 0 && n <= cap),
  );
}

/**
 * 现在 / 接下来: of the matches still to play, in order, those that can go on court together, nobody in
 * two of them; and after those the same again, a few.
 */
export function upNext<T extends { a: number | null; b: number | null }>(open: readonly T[]): { now: T[]; next: T[] } {
  const take = (from: readonly T[]) => {
    const busy = new Set<number | null>();
    return from.filter((m) => {
      if (busy.has(m.a) || busy.has(m.b)) return false;
      busy.add(m.a).add(m.b);
      return true;
    });
  };
  const now = take(open);
  return { now, next: take(open.filter((m) => !now.includes(m))).slice(0, 4) };
}

/** A random order; `random` is passed in so that a draw can be tested. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Everyone plays everyone once, by rounds (the circle method), so that nobody plays twice in a
 * round. Sides are numbered from 0; with an odd number one side sits each round out.
 */
export function roundRobin(sides: number): [number, number][][] {
  if (sides < 2) return [];
  const ring = Array.from({ length: sides + (sides % 2) }, (_, i) => (i < sides ? i : -1));
  const rounds: [number, number][][] = [];
  for (let r = 0; r < ring.length - 1; r++) {
    const round: [number, number][] = [];
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i] as number;
      const b = ring[ring.length - 1 - i] as number;
      if (a >= 0 && b >= 0) round.push(a < b ? [a, b] : [b, a]);
    }
    rounds.push(round);
    ring.splice(1, 0, ring.pop() as number);
  }
  return rounds;
}

/** How many groups: two up to 12 sides, four from 13 on. */
export function groupCount(sides: number): number {
  return sides <= 12 ? 2 : 4;
}

/** Deals sides, in the order given, into groups as evenly as it goes. */
export function dealGroups<T>(sides: readonly T[], groups = groupCount(sides.length)): T[][] {
  const out: T[][] = Array.from({ length: groups }, () => []);
  for (const [i, side] of sides.entries()) (out[i % groups] as T[]).push(side);
  return out;
}

export interface Result {
  /** The two sides, by their number in the group. */
  sides: readonly [number, number];
  games: readonly Game[];
  winner: 0 | 1;
}

export interface Standing {
  side: number;
  played: number;
  won: number;
  lost: number;
  /** Points scored less points lost, over every game of the matches played to the end. */
  net: number;
}

/**
 * A group's table: by matches won; two level sides by the match between them; then by 净胜分; and
 * what is still level stays in the order of the draw (the lot).
 */
export function standings(sides: number, results: readonly Result[]): Standing[] {
  const table: Standing[] = Array.from({ length: sides }, (_, side) => ({ side, played: 0, won: 0, lost: 0, net: 0 }));
  for (const result of results) {
    for (const k of [0, 1] as const) {
      const row = table[result.sides[k]];
      if (!row) continue;
      row.played++;
      if (result.winner === k) row.won++;
      else row.lost++;
      for (const game of result.games) row.net += game[k] - game[1 - k]!;
    }
  }
  const level = new Map<number, number>();
  for (const row of table) level.set(row.won, (level.get(row.won) ?? 0) + 1);
  const beat = (a: number, b: number) => results.some((r) => r.sides[r.winner] === a && r.sides[1 - r.winner] === b);
  return table.sort((a, b) => {
    if (a.won !== b.won) return b.won - a.won;
    if (level.get(a.won) === 2) {
      if (beat(a.side, b.side)) return -1;
      if (beat(b.side, a.side)) return 1;
    }
    return b.net - a.net || a.side - b.side;
  });
}

/** One place in a knockout's first round: a side's number, or null for a bye. */
export type Slot = number | null;

/**
 * The first round of a knockout for sides 0…n-1 in the order of the draw. The draw has the next
 * power of two places; the byes are spread over different matches, from both ends inward and first
 * over matches whose winners don't meet next, so that no match is two byes and the sides with a bye
 * don't all meet in the same half.
 */
export function knockoutFirstRound(sides: number): [Slot, Slot][] {
  if (sides < 2) return [];
  let size = 2;
  while (size < sides) size *= 2;
  const matches = size / 2;
  const byes = size - sides;
  const withBye = new Set<number>();
  // 0, last, 2, last − 2, … take one match of each two that lead to the same next one.
  for (const offset of [0, 1])
    for (let i = offset; i < matches / 2; i += 2)
      for (const m of [i, matches - 1 - i]) if (withBye.size < byes) withBye.add(m);
  for (let m = 0; m < matches; m++) if (withBye.size < byes) withBye.add(m);
  let next = 0;
  return Array.from({ length: matches }, (_, m): [Slot, Slot] => (withBye.has(m) ? [next++, null] : [next++, next++]));
}

/** How many rounds a knockout with this many first-round matches has. */
export function knockoutRounds(firstRoundMatches: number): number {
  return firstRoundMatches < 1 ? 0 : Math.log2(firstRoundMatches) + 1;
}

/**
 * 小组赛 + 淘汰赛: who meets in the knockout's first round, as [group, place] pairs with place 0
 * for a group's winner. Two groups: A1–B2, B1–A2. Four: A1–B2, C1–D2, B1–A2, D1–C2, so that two
 * sides of one group can meet again only in the final.
 */
export function groupKnockout(groups: 2 | 4): [[number, number], [number, number]][] {
  return groups === 2
    ? [
        [
          [0, 0],
          [1, 1],
        ],
        [
          [1, 0],
          [0, 1],
        ],
      ]
    : [
        [
          [0, 0],
          [1, 1],
        ],
        [
          [2, 0],
          [3, 1],
        ],
        [
          [1, 0],
          [0, 1],
        ],
        [
          [3, 0],
          [2, 1],
        ],
      ];
}

/** 安慰赛 can be a match shorter: a side with a bye may win its first match and never come there. */
export const mayBeFewer = (format: Format, sides: number): boolean =>
  format === "ko" && consolationSides(sides).some(([least, most]) => least !== most);

/** How many sides may come to each match of 安慰赛's first round, at least and at most. */
function consolationSides(sides: number): [number, number][] {
  const first = knockoutFirstRound(sides);
  return Array.from({ length: first.length / 2 }, (_, j) => {
    const byes = [first[2 * j]!, first[2 * j + 1]!].filter(([, b]) => b === null).length;
    return byes === 0 ? [2, 2] : byes === 1 ? [1, 2] : [1, 1];
  });
}

/** How many matches a format makes of this many sides, at most (see {@link mayBeFewer}). */
export function matchCount(format: Format, sides: number): number {
  const all = (n: number) => (n * (n - 1)) / 2;
  if (format === "rr") return all(sides);
  if (format === "ko") return sides - 1 + consolationSides(sides).reduce((n, [, most]) => n + most, 0) - 1;
  const groups = dealGroups(Array.from({ length: sides }, (_, i) => i));
  // Two go on from each group, and a knockout has one match fewer than it has sides.
  return groups.reduce((n, g) => n + all(g.length), 0) + 2 * groups.length - 1;
}

/** The formats this many sides can play, the recommended one first. */
export function formatsFor(sides: number): Format[] {
  const best = recommendedFormat(sides);
  return FORMATS.filter((f) => sides >= minSides(f)).sort((a, b) => Number(b === best) - Number(a === best));
}

/** In a place of a knockout: 轮空, nobody comes here, and whoever they would have met goes on. */
export const BYE = -1;

/**
 * What is on record for a knockout match: the sides it was played by, the winner once the score counts,
 * and `absent` when the losing side didn't come.
 */
type Played = (
  round: number,
  pos: number,
) => { sides: readonly [Slot, Slot]; winner: 0 | 1 | null; absent?: boolean } | null;

/** Who goes on from a match, or null while that isn't known. */
function through([a, b]: readonly [Slot, Slot], winner: 0 | 1 | null): Slot {
  if (a === BYE) return b;
  if (b === BYE) return a;
  return winner === null ? null : winner === 0 ? a : b;
}

/** Who is out after a match and plays on in 安慰赛: {@link BYE} when it isn't played or they didn't come, null while that isn't known. */
function out([a, b]: readonly [Slot, Slot], played: ReturnType<Played>): Slot {
  const winner = played?.winner ?? null;
  if (a === BYE || b === BYE || (winner !== null && played?.absent)) return BYE;
  return winner === null ? null : winner === 0 ? b : a;
}

/**
 * Who meets in every round of a knockout, by side: the first round as given, and later the winners
 * of the two matches before it; null while that isn't known, BYE where nobody comes. The sides on
 * record for a match stand.
 */
export function bracketSides(first: readonly (readonly [Slot, Slot])[], played: Played): [Slot, Slot][][] {
  const rounds: [Slot, Slot][][] = [];
  for (let r = 0; r < knockoutRounds(first.length); r++) {
    const before = rounds[r - 1];
    const won = (pos: number): Slot => through(before![pos]!, played(r - 1, pos)?.winner ?? null);
    rounds.push(
      Array.from({ length: first.length / 2 ** r }, (_, pos): [Slot, Slot] => {
        const [a, b] = before ? [won(2 * pos), won(2 * pos + 1)] : first[pos]!;
        const own = played(r, pos)?.sides;
        return [own?.[0] ?? a, own?.[1] ?? b];
      }),
    );
  }
  return rounds;
}

/**
 * 安慰赛: whoever loses their first match plays on here, so that everyone gets at least two matches
 * where it goes. The first round pairs the losers of neighbouring first-round matches. A side with a
 * bye plays its first match a round later: losing that one brings it here too, in its own place.
 */
export function consolationFirst(main: readonly (readonly [Slot, Slot])[][], played: Played): [Slot, Slot][] {
  return Array.from({ length: (main[0]?.length ?? 0) / 2 }, (_, j): [Slot, Slot] => {
    const pair = [main[0]![2 * j]!, main[0]![2 * j + 1]!] as const;
    const next = main[1]![j]!;
    const bye = pair.map((m) => m.includes(BYE));
    const later = out(next, played(1, j));
    // Both with a bye: they meet each other next, and one of them comes.
    if (bye[0] && bye[1]) return [later, BYE];
    const place = (k: 0 | 1): Slot => {
      if (!bye[k]) return out(pair[k], played(0, 2 * j + k));
      return later === null || pair[k].includes(later) ? later : BYE;
    };
    return [place(0), place(1)];
  });
}

/** The kinds' names in Chinese, as stored in a title made for one; pages translate them. */
export const KIND_ZH: Record<Kind, string> = { MS: "男单", WS: "女单", MD: "男双", WD: "女双", XD: "混双" };

/** Who may enter, in one line: a woman may always play in a man's place, never the other way (Ke Li). */
export const KIND_RULE: Record<Kind, string> = {
  MS: "不限，女生也可以报",
  WS: "限女生",
  MD: "不限，混双、女双的组合也可以报",
  WD: "限女生",
  XD: "一男一女，或两位女生",
};

export const SCORING_ZH: Record<Scoring, string> = {
  "1x21": "一局 21 分",
  "1x15": "一局 15 分",
  "3x21": "三局两胜 21 分",
  "3x15": "三局两胜 15 分",
};

export const FORMAT_ZH: Record<Format, string> = {
  rr: "循环赛",
  groups: "小组赛 + 淘汰赛",
  ko: "淘汰赛 + 安慰赛",
};

/** How each is played, in one line. */
export const FORMAT_HOW: Record<Format, string> = {
  rr: "每队都和其他队打一场",
  groups: "先分组打循环，每组前两名进淘汰赛",
  ko: "输一场就出局，第一场就输的队再打安慰赛",
};

export const gamesOf = (scoring: Scoring): 1 | 3 => parts(scoring).games;
