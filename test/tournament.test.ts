import { describe, expect, it } from "vitest";
import {
  bracketSides,
  formatsFor,
  matchCount,
  dealGroups,
  groupKnockout,
  knockoutFirstRound,
  knockoutRounds,
  matchWinner,
  recommendedFormat,
  roundRobin,
  shuffled,
  standings,
  validGame,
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
    expect([3, 5, 6, 9].map(recommendedFormat)).toEqual(["rr", "rr", "groups", "groups"]);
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
    expect(formatsFor(5)).toEqual(["rr"]);
    expect(formatsFor(6)).toEqual(["groups", "rr"]);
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
