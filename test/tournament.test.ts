import { describe, expect, it } from "vitest";
import {
  BYE,
  bracketSides,
  consolationFirst,
  formatsFor,
  matchCount,
  dealGroups,
  groupKnockout,
  knockoutFirstRound,
  knockoutRounds,
  matchWinner,
  mayBeFewer,
  type Slot,
  recommendedFormat,
  roundRobin,
  shuffled,
  standings,
  upNext,
  validGame,
  validPartial,
} from "../src/shared/tournament";

describe("比赛: scores", () => {
  it("a game to 21 ends at 21, two clear, or at 30", () => {
    for (const g of [
      [21, 0],
      [21, 19],
      [22, 20],
      [29, 27],
      [30, 28],
      [30, 29],
      [19, 21],
    ] as const)
      expect(validGame(g, "1x21"), g.join("-")).toBe(true);
    for (const g of [
      [21, 20],
      [20, 18],
      [23, 20],
      [30, 27],
      [31, 29],
      [21, 21],
      [21.5, 3],
      [-1, 21],
    ] as const)
      expect(validGame(g, "1x21"), g.join("-")).toBe(false);
  });

  it("a game to 15 ends at 15, two clear, or at 21", () => {
    for (const g of [
      [15, 13],
      [16, 14],
      [20, 18],
      [21, 19],
      [21, 20],
      [3, 15],
    ] as const)
      expect(validGame(g, "3x15"), g.join("-")).toBe(true);
    for (const g of [
      [15, 14],
      [21, 18],
      [22, 20],
      [17, 14],
    ] as const)
      expect(validGame(g, "3x15"), g.join("-")).toBe(false);
  });

  it("a match of one game, or the best of three", () => {
    expect(matchWinner([[21, 15]], "1x21")).toBe(0);
    expect(
      matchWinner(
        [
          [21, 15],
          [21, 10],
        ],
        "1x21",
      ),
    ).toBeNull();
    expect(
      matchWinner(
        [
          [15, 21],
          [21, 10],
          [19, 21],
        ],
        "3x21",
      ),
    ).toBe(1);
    expect(
      matchWinner(
        [
          [15, 9],
          [15, 10],
        ],
        "3x15",
      ),
    ).toBe(0);
    expect(matchWinner([[15, 9]], "3x15")).toBeNull();
    expect(
      matchWinner(
        [
          [15, 9],
          [15, 10],
          [15, 3],
        ],
        "3x15",
      ),
    ).toBeNull();
    expect(matchWinner([], "1x21")).toBeNull();
  });
});

describe("比赛: the draw", () => {
  it("recommends everyone-plays-everyone up to five sides", () => {
    expect([3, 5, 6, 8, 9].map(recommendedFormat)).toEqual(["rr", "rr", "groups", "groups", "ko"]);
  });

  it("shuffles with the random it is given", () => {
    expect(shuffled([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffled([1, 2, 3], () => 0.999).sort()).toEqual([1, 2, 3]);
  });

  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    it(`round robin of ${n}: every pair once, nobody twice in a round`, () => {
      const rounds = roundRobin(n);
      const pairs = rounds.flat().map(([a, b]) => `${a}-${b}`);
      expect(pairs.length).toBe((n * (n - 1)) / 2);
      expect(new Set(pairs).size).toBe(pairs.length);
      for (const round of rounds) expect(new Set(round.flat()).size).toBe(round.length * 2);
    });
  }

  it("deals groups evenly", () => {
    expect(dealGroups([0, 1, 2, 3, 4, 5, 6]).map((g) => g.length)).toEqual([4, 3]);
    expect(dealGroups(Array.from({ length: 14 }, (_, i) => i)).map((g) => g.length)).toEqual([4, 4, 3, 3]);
  });

  it("ranks a group by wins, then the match between two level sides, then 净胜分", () => {
    // 0 beats 1 and 2; 1 beats 2 narrowly: 0, 1, 2.
    const table = standings(3, [
      { sides: [0, 1], games: [[21, 10]], winner: 0 },
      { sides: [0, 2], games: [[21, 19]], winner: 0 },
      { sides: [1, 2], games: [[22, 20]], winner: 0 },
    ]);
    expect(table.map((r) => r.side)).toEqual([0, 1, 2]);
    expect(table[0]).toMatchObject({ played: 2, won: 2, lost: 0, net: 13 });
    // Two level on one win each of four: head-to-head beats a better 净胜分.
    const four = standings(4, [
      { sides: [0, 1], games: [[21, 5]], winner: 0 },
      { sides: [1, 2], games: [[21, 19]], winner: 0 },
      { sides: [2, 3], games: [[21, 0]], winner: 0 },
      { sides: [0, 3], games: [[21, 3]], winner: 0 },
    ]);
    expect(four.map((r) => r.side)).toEqual([0, 1, 2, 3]);
    // Three level in a circle: 净胜分 decides.
    const circle = standings(3, [
      { sides: [0, 1], games: [[21, 19]], winner: 0 },
      { sides: [1, 2], games: [[21, 10]], winner: 0 },
      { sides: [0, 2], games: [[18, 21]], winner: 1 },
    ]);
    expect(circle.map((r) => r.side)).toEqual([1, 0, 2]);
  });

  for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 13, 16]) {
    it(`knockout of ${n}: everyone once, no match of two byes`, () => {
      const first = knockoutFirstRound(n);
      expect(Number.isInteger(Math.log2(first.length))).toBe(true);
      expect(
        first
          .flat()
          .filter((s) => s !== null)
          .sort((a, b) => a! - b!),
      ).toEqual(Array.from({ length: n }, (_, i) => i));
      for (const [a] of first) expect(a).not.toBeNull();
      expect(first.filter(([, b]) => b === null).length).toBe(first.length * 2 - n);
    });
  }

  it("spreads the byes over both halves", () => {
    expect(knockoutFirstRound(6)).toEqual([
      [0, null],
      [1, 2],
      [3, 4],
      [5, null],
    ]);
    expect(knockoutRounds(4)).toBe(3);
  });

  it("keeps a group's two sides apart until the final", () => {
    for (const groups of [2, 4] as const) {
      const pairs = groupKnockout(groups);
      const half = pairs.length / 2;
      for (let g = 0; g < groups; g++) {
        const at = [0, 1].map((place) => pairs.findIndex((p) => p.some(([gg, pp]) => gg === g && pp === place)));
        expect(at[0]! < half).not.toBe(at[1]! < half);
      }
    }
  });
});

describe("比赛: groups into a knockout", () => {
  it("counts the matches of each format, and offers what fits", () => {
    expect(matchCount("rr", 6)).toBe(15);
    expect(matchCount("groups", 6)).toBe(9); // 3 + 3 and two semi-finals and a final
    expect(matchCount("groups", 8)).toBe(15);
    expect(matchCount("groups", 16)).toBe(4 * 6 + 7);
    expect([4, 5, 6, 8].map((n) => matchCount("ko", n))).toEqual([4, 6, 8, 10]);
    expect([4, 5, 6, 8].map((n) => mayBeFewer("ko", n))).toEqual([false, true, true, false]);
    expect(formatsFor(3)).toEqual(["rr"]);
    expect(formatsFor(5)).toEqual(["rr", "ko"]);
    expect(formatsFor(6)).toEqual(["groups", "rr", "ko"]);
    expect(formatsFor(9)[0]).toBe("ko");
  });

  it("moves winners on, and keeps the sides a scored match was played by", () => {
    const first = [
      [10, 11],
      [12, null],
    ] as const;
    const won: Record<string, { sides: readonly [number | null, number | null]; winner: 0 | 1 | null }> = {
      "0-0": { sides: [null, null], winner: 1 },
    };
    const at = (r: number, p: number) => won[`${r}-${p}`] ?? null;
    expect(bracketSides(first, at)).toEqual([
      [
        [10, 11],
        [12, null],
      ],
      [[11, null]],
    ]);
    won["1-0"] = { sides: [10, 13], winner: null };
    expect(bracketSides(first, at)[1]).toEqual([[10, 13]]);
  });
});

describe("安慰赛", () => {
  /** Plays a whole knockout with its consolation, `pick` choosing each winner. */
  function play(n: number, pick: () => 0 | 1) {
    const matches: Record<string, [number, number][]> = { ko: [], co: [] };
    const run = (stage: "ko" | "co", firstOf: (played: any) => [Slot, Slot][]) => {
      const won: Record<string, 0 | 1> = {};
      const played = (r: number, p: number) =>
        `${r}-${p}` in won ? { sides: [null, null] as const, winner: won[`${r}-${p}`]! } : null;
      const first = firstOf(played);
      for (let r = 0; r < knockoutRounds(first.length); r++)
        for (const [p, [a, b]] of bracketSides(first, played)[r]!.entries()) {
          expect([a, b]).not.toContain(null);
          if (a === BYE || b === BYE) continue;
          won[`${r}-${p}`] = pick();
          matches[stage]!.push(won[`${r}-${p}`] === 0 ? [a!, b!] : [b!, a!]);
        }
      return { first, played };
    };
    const main = run("ko", () => knockoutFirstRound(n).map(([a, b]): [Slot, Slot] => [a, b ?? BYE]));
    run("co", () => consolationFirst(bracketSides(main.first, main.played), main.played));
    return { ko: matches.ko!, co: matches.co! };
  }

  for (let n = 4; n <= 20; n++)
    it(`${n} sides: exactly those who lose their first match come, and it ends with one winner`, () => {
      let seed = n;
      const random = () => {
        seed = (seed * 48271) % 2147483647;
        return seed & 8 ? 1 : 0;
      };
      for (let i = 0; i < 40; i++) {
        const { ko, co } = play(n, random);
        expect(ko.length).toBe(n - 1);
        const winners = new Set(ko.map(([w]) => w));
        const losers = Array.from({ length: n }, (_, s) => s).filter((s) => !winners.has(s));
        const lost = co.map(([, l]) => l);
        const left = losers.filter((s) => !lost.includes(s));
        expect(left.length).toBe(1);
        expect(new Set(lost).size).toBe(lost.length);
        for (const s of co.flat()) expect(losers).toContain(s);
        expect(co.length).toBe(losers.length - 1);
        expect(ko.length + co.length).toBeLessThanOrEqual(matchCount("ko", n));
        if (!mayBeFewer("ko", n)) expect(ko.length + co.length).toBe(matchCount("ko", n));
      }
    });
});

describe("比赛: 没打完, and what is on next", () => {
  it("a retirement can stand at any score short of a finished match", () => {
    expect(validPartial([], "1x21")).toBe(true);
    expect(validPartial([[11, 8]], "1x21")).toBe(true);
    expect(validPartial([[21, 8]], "1x21")).toBe(false); // that match was over
    expect(
      validPartial(
        [
          [21, 8],
          [3, 5],
        ],
        "3x21",
      ),
    ).toBe(true);
    expect(
      validPartial(
        [
          [11, 8],
          [3, 5],
        ],
        "3x21",
      ),
    ).toBe(false);
    expect(validPartial([[31, 8]], "1x21")).toBe(false);
  });

  it("现在 has nobody in two matches, and 接下来 follows in order", () => {
    const m = (a: number, b: number) => ({ a, b });
    const open = [m(1, 2), m(1, 3), m(3, 4), m(2, 4)];
    expect(upNext(open)).toEqual({ now: [m(1, 2), m(3, 4)], next: [m(1, 3), m(2, 4)] });
  });

  it("whoever didn't come to their first match doesn't come to 安慰赛 either", () => {
    const first: [Slot, Slot][] = [
      [0, 1],
      [2, 3],
    ];
    const at = (absent: boolean) => (r: number, p: number) =>
      r === 0 ? { sides: [null, null] as const, winner: 0 as const, absent: absent && p === 0 } : null;
    expect(consolationFirst(bracketSides(first, at(false)), at(false))).toEqual([[1, 3]]);
    expect(consolationFirst(bracketSides(first, at(true)), at(true))).toEqual([[BYE, 3]]);
  });
});
