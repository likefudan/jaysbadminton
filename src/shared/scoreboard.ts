import { parts, type Scoring } from "./tournament";

/** What a 计分板 shows: all of it follows from who won each rally, so taking a point back is dropping the last. */
export interface BoardState {
  /** Finished games, the one on court left out. */
  done: [number, number][];
  /** The game on court; once the match is over, 0 : 0. */
  game: [number, number];
  /** Who serves the next rally: whoever won the last one. */
  server: 0 | 1;
  winner: 0 | 1 | null;
  /** The last rally sent the players to the other ends: a game is over, or the deciding one is halfway. */
  ends: { after: "game"; by: 0 | 1 } | { after: "points"; at: number } | null;
}

export function boardState(rallies: readonly (0 | 1)[], scoring: Scoring, first: 0 | 1): BoardState {
  const { games, target, cap } = parts(scoring);
  const half = Math.ceil(target / 2); // 11 of 21, 8 of 15
  const done: [number, number][] = [];
  const won = [0, 0];
  let game: [number, number] = [0, 0];
  let server = first;
  let winner: 0 | 1 | null = null;
  let ends: BoardState["ends"] = null;
  for (const by of rallies) {
    if (winner !== null) break;
    ends = null;
    server = by;
    const mine = ++game[by];
    const theirs = game[by === 0 ? 1 : 0];
    if ((mine >= target && mine - theirs >= 2) || mine === cap) {
      done.push(game);
      game = [0, 0];
      if (++won[by]! > games / 2) winner = by;
      else ends = { after: "game", by };
    } else if (games === 3 && done.length === 2 && mine === half && theirs < half) ends = { after: "points", at: half };
  }
  return { done, game, server, winner, ends };
}

/** Served from the right-hand court on an even score, from the left on an odd one. */
export const servesFromRight = (score: number) => score % 2 === 0;
