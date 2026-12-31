import { weekOf } from "./streak";

/**
 * 群积分 (Ke Li 2026-12-30): a long-running ranking for coming to play, helping the group and playing
 * matches with a score. Points are worked out by the week, each week's parts have their own cap, and only
 * a member's best weeks of the last ones count, so coming every day alone doesn't put anyone first.
 * Every number is the group's own to set; these are what it starts with.
 */
export interface PointsRules {
  /** How many of the group's weeks are looked back on (weeks without an event are skipped), and how many of a member's best count. */
  weeks: number;
  best: number;
  /** 打球: the 1st, 2nd, 3rd time in a week, and each one after. */
  visit1: number;
  visit2: number;
  visit3: number;
  visitMore: number;
  /** 贡献, each once an event: ran it and settled it, put in an account or a court, brought a friend, got a like. */
  run: number;
  queue: number;
  friend: number;
  liked: number;
  helpCap: number;
  /** 球技: each confirmed match, more for winning it, the week's cap, and a new high of one's own level (once a month, outside the cap). */
  match: number;
  win: number;
  matchCap: number;
  high: number;
}
export type PointsKey = keyof PointsRules;

/*
 * Tried out on two groups' attendance without names (about one event a week, and about four): the 10th
 * stands at about half and 78% of the 1st, and whoever came most often isn't 1st by that alone.
 */
export const POINTS_DEFAULTS: PointsRules = {
  weeks: 26,
  best: 20,
  visit1: 10,
  visit2: 3,
  visit3: 1,
  visitMore: 0,
  run: 4,
  queue: 2,
  friend: 1,
  liked: 1,
  helpCap: 6,
  match: 2,
  win: 0,
  matchCap: 6,
  high: 5,
};
export const POINTS_KEYS = Object.keys(POINTS_DEFAULTS) as PointsKey[];
export const POINTS_MAX = 100;
export const POINTS_WEEKS_MIN = 4;
export const POINTS_WEEKS_MAX = 104;
export const pointsLimits = (k: PointsKey): [number, number] =>
  k === "weeks" ? [POINTS_WEEKS_MIN, POINTS_WEEKS_MAX] : k === "best" ? [1, POINTS_WEEKS_MAX] : [0, POINTS_MAX];

/** The rules as sent, or the first number that can't be ("best": also when more weeks count than are looked at). */
export function checkPoints(v: unknown): PointsRules | PointsKey {
  const o = (v ?? {}) as Record<string, unknown>;
  const out = { ...POINTS_DEFAULTS };
  for (const k of POINTS_KEYS) {
    const n = o[k];
    const [min, max] = pointsLimits(k);
    if (!Number.isInteger(n) || (n as number) < min || (n as number) > max) return k;
    out[k] = n as number;
  }
  return out.best > out.weeks ? "best" : out;
}

/** The most a week can give for helping and for matches: nothing when each of its items is 0. */
export const mostHelp = (r: PointsRules) => (r.run || r.queue || r.friend || r.liked ? r.helpCap : 0);
export const mostSkill = (r: PointsRules) => (r.match || r.win ? r.matchCap : 0);
export const skillOn = (r: PointsRules) => mostSkill(r) > 0 || r.high > 0;

/** What one member did in one week. */
export interface WeekCounts {
  visits: number;
  run: number;
  queue: number;
  friend: number;
  liked: number;
  matches: number;
  wins: number;
}
export const noCounts = (): WeekCounts => ({
  visits: 0,
  run: 0,
  queue: 0,
  friend: 0,
  liked: 0,
  matches: 0,
  wins: 0,
});
export interface Parts {
  play: number;
  help: number;
  skill: number;
}
export const sumOf = (p: Parts) => p.play + p.help + p.skill;

const visitPoints = (r: PointsRules, n: number) =>
  (n > 0 ? r.visit1 : 0) + (n > 1 ? r.visit2 : 0) + (n > 2 ? r.visit3 : 0) + Math.max(0, n - 3) * r.visitMore;

export function weekPoints(r: PointsRules, c: WeekCounts): Parts {
  return {
    play: visitPoints(r, c.visits),
    help: Math.min(r.helpCap, c.run * r.run + c.queue * r.queue + c.friend * r.friend + c.liked * r.liked),
    skill: Math.min(r.matchCap, c.matches * r.match + c.wins * r.win),
  };
}

export interface PointsTotal extends Parts {
  total: number;
  /** The weeks that count, by weekOf. */
  used: Set<number>;
}

/**
 * A member's points: the best `best` of the weeks in `window` (the newer of two alike), and 新高 on top
 * for each of `highs` (dates) in it.
 */
export function totalPoints(
  r: PointsRules,
  weeks: Map<number, WeekCounts>,
  highs: string[],
  window: Set<number>,
): PointsTotal {
  const scored = [...weeks]
    .filter(([w]) => window.has(w))
    .map(([w, c]) => ({ w, p: weekPoints(r, c) }))
    .filter((x) => sumOf(x.p) > 0)
    .sort((a, b) => sumOf(b.p) - sumOf(a.p) || b.w - a.w)
    .slice(0, r.best);
  const out: PointsTotal = { play: 0, help: 0, skill: 0, total: 0, used: new Set(scored.map((x) => x.w)) };
  for (const { p } of scored) {
    out.play += p.play;
    out.help += p.help;
    out.skill += p.skill;
  }
  out.skill += highs.filter((d) => window.has(weekOf(d))).length * r.high;
  out.total = sumOf(out);
  return out;
}

/**
 * What to tell whoever sets the rules: "only": nothing but coming counts. "daily": coming every day and
 * nothing else gives at least as much as coming twice a week, helping and playing matches to the cap.
 */
export function pointsWarning(r: PointsRules): "only" | "daily" | null {
  const rest = mostHelp(r) + mostSkill(r);
  if (rest === 0) return "only";
  return visitPoints(r, 7) >= visitPoints(r, 2) + rest ? "daily" : null;
}

/* ---- 水平新高: one's own level from confirmed matches, never shown as a number ---- */

/** The first matches only find where someone stands. */
export const LEVEL_FIRST = 10;
/** Over one's best so far by this much, or luck alone would do it too often. */
export const LEVEL_MARGIN = 40;
const LEVEL_START = 1500;

export interface LevelMatch {
  date: string;
  /** Both sides' members; a match with a 路人 or a friend is left out by the caller, their level isn't known. */
  sides: [string[], string[]];
  /** Which side won; null for a draw in games. */
  won: 0 | 1 | null;
}

/** The dates on which each member reached a new high, at most one a calendar month. `matches` go oldest first. */
export function newHighs(matches: LevelMatch[]): Map<string, string[]> {
  const level = new Map<string, { now: number; best: number; played: number }>();
  const highs = new Map<string, string[]>();
  const of = (id: string) => {
    let x = level.get(id);
    if (!x) {
      x = { now: LEVEL_START, best: 0, played: 0 };
      level.set(id, x);
    }
    return x;
  };
  for (const m of matches) {
    const mean = (ids: string[]) => ids.reduce((t, id) => t + of(id).now, 0) / ids.length;
    const expected = 1 / (1 + 10 ** ((mean(m.sides[1]) - mean(m.sides[0])) / 400));
    const got = m.won === null ? 0.5 : m.won === 0 ? 1 : 0;
    for (const side of [0, 1] as const)
      for (const id of m.sides[side]) {
        const x = of(id);
        x.now += (x.played < LEVEL_FIRST ? 40 : 20) * (side === 0 ? got - expected : expected - got);
        x.played++;
        if (x.played <= LEVEL_FIRST) {
          x.best = x.now;
          continue;
        }
        if (x.now < x.best + LEVEL_MARGIN) continue;
        const mine = highs.get(id) ?? [];
        if (mine[mine.length - 1]?.slice(0, 7) === m.date.slice(0, 7)) continue;
        x.best = x.now;
        highs.set(id, [...mine, m.date]);
      }
  }
  return highs;
}

/* ---- What the pages are sent ---- */

export interface PointsEntry extends Parts {
  rank: number;
  name: string;
  total: number;
  avatar?: string | null;
  me?: boolean;
}
export interface PointsWeek extends Parts {
  /** The Monday it starts on. */
  from: string;
  counts: WeekCounts;
  /** One of the best weeks, which are what counts. */
  used: boolean;
}
/** GET /api/m/session/points: 积分 on 排行榜; only `on: false` while the group has it off. */
export type PointsPage =
  | { on: false }
  | {
      on: true;
      rules: PointsRules;
      /** The day the rules were last changed. */
      changed: string | null;
      top: PointsEntry[];
      mine: Parts & {
        total: number;
        /** null when they are off the ranking or have no points. */
        rank: number | null;
        weeks: PointsWeek[];
        highs: string[];
      };
    };
/** GET …/settings/points: 高级设置 › 群积分. */
export interface PointsSettings {
  on: boolean;
  rules: PointsRules;
}
/** POST …/settings/points/preview: how the ranking would stand, before anything is saved. */
export interface PointsPreview {
  top: (PointsEntry & { was: number | null })[];
  warning: ReturnType<typeof pointsWarning>;
}
