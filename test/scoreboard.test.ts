import { describe, expect, it } from "vitest";
import { boardState } from "../src/shared/scoreboard";
import { matchWinner, SCORINGS } from "../src/shared/tournament";

/** `a` and `b` points in turn, the rest to whoever has more. */
const rallies = (a: number, b: number): (0 | 1)[] =>
  Array.from({ length: Math.max(a, b) }, (_, i): (0 | 1)[] => [
    ...(i < b ? [1 as const] : []),
    ...(i < a ? [0 as const] : []),
  ]).flat();

describe("计分板", () => {
  it("counts a game, and who serves is who won the last rally", () => {
    expect(boardState([], "3x21", 1)).toEqual({ done: [], game: [0, 0], server: 1, winner: null, ends: null });
    expect(boardState([0, 0, 1], "3x21", 1)).toMatchObject({ game: [2, 1], server: 1 });
  });

  it("goes on past 20-all until two clear, or 30", () => {
    expect(boardState([...rallies(20, 20), 0], "1x21", 0)).toMatchObject({ game: [21, 20], winner: null });
    expect(boardState([...rallies(20, 20), 0, 0], "1x21", 0)).toMatchObject({ done: [[22, 20]], winner: 0 });
    expect(boardState([...rallies(29, 29), 1], "1x21", 0)).toMatchObject({ done: [[29, 30]], winner: 1 });
    expect(boardState([...rallies(20, 20), 0], "1x15", 0).winner).toBe(0);
  });

  it("changes ends after a game, and once halfway through the third", () => {
    const one = rallies(21, 15);
    const two = [...one, ...rallies(9, 21)];
    expect(boardState(one, "3x21", 0)).toMatchObject({ done: [[21, 15]], server: 0, ends: { after: "game", by: 0 } });
    // Not halfway through the first two.
    expect(boardState(rallies(11, 3), "3x21", 0).ends).toBeNull();
    expect(boardState([...two, ...rallies(11, 8)], "3x21", 0).ends).toEqual({ after: "points", at: 11 });
    // Only for the first side to it, and only at that rally.
    expect(boardState([...two, ...rallies(11, 8), 0], "3x21", 0).ends).toBeNull();
    expect(boardState([...two, ...rallies(12, 10), 1], "3x21", 0).ends).toBeNull();
    expect(boardState([...rallies(15, 0), ...rallies(0, 15), ...rallies(8, 0)], "3x15", 0).ends).toEqual({
      after: "points",
      at: 8,
    });
  });

  it("stops at the end of the match, with a score 比赛 takes", () => {
    for (const scoring of SCORINGS) {
      const s = boardState(Array(200).fill(1), scoring, 0);
      expect(s.winner).toBe(1);
      expect(s.ends).toBeNull();
      expect(matchWinner(s.done, scoring), scoring).toBe(1);
    }
  });
});
