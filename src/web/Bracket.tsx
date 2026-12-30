import { BYE } from "../shared/tournament";
import type { TMatch, TSide } from "../shared/types";
import { t } from "./i18n";

/** Not a match: one of the two places has nobody, and the other goes on. */
export const isBye = (m: TMatch) => m.a === BYE || m.b === BYE;

/** What a knockout round is called, by how many rounds are left with it: 决赛 is the last. */
export function roundName(left: number): string {
  if (left <= 1) return t("决赛");
  if (left === 2) return t("半决赛");
  if (left === 3) return t("1/4 决赛");
  if (left === 4) return t("1/8 决赛");
  return left === 5 ? t("1/16 决赛") : t("第一轮");
}

/**
 * 晋级图 (Ke Li 2026-12-30, 浅色版): the rounds side by side, each match between the two it follows from,
 * joined by lines that turn dark once the match before is decided. Two rounds fill the width; more
 * scroll sideways. Without `open` it is only looked at. Every round's column is as high as the first, which alone puts the matches in place.
 */
export function Bracket(props: { rounds: TMatch[][]; sides: Map<number, TSide>; open?: (m: TMatch) => void }) {
  return (
    <div class="bk-scroll">
      <div class="bk">
        {props.rounds.map((round, r) => (
          <div class="bk-col" key={r}>
            <h5>{roundName(props.rounds.length - r)}</h5>
            <div class="bk-round">
              {round.map((m, i) => (
                <div class={m.state === "done" || isBye(m) ? "bk-cell done" : "bk-cell"} key={i}>
                  <Box m={m} sides={props.sides} final={r === props.rounds.length - 1} onOpen={props.open} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Box(props: { m: TMatch; sides: Map<number, TSide>; final: boolean; onOpen?: (m: TMatch) => void }) {
  const { m } = props;
  const line = (side: 0 | 1) => {
    const id = side === 0 ? m.a : m.b;
    const s = id === null ? undefined : props.sides.get(id);
    const cls = !s ? "tbd" : m.state !== "done" ? "" : m.winner === side ? "won" : "lost";
    // One game: its points. Best of three: games won, the points being a tap away.
    const score = !m.games
      ? null
      : m.games.length === 1
        ? m.games[0]![side]
        : m.games.filter((g) => g[side] > g[side === 0 ? 1 : 0]).length;
    return (
      <span class={`bk-line ${cls}${s?.mine ? " mine" : ""}`}>
        <span>{s ? s.names.join(" / ") : id === BYE ? t("轮空") : t("待定")}</span>
        {score !== null && <b>{score}</b>}
      </span>
    );
  };
  const act = m.mine && (m.canConfirm || (m.canRecord && m.state === "open"));
  const cls = `bk-box${act ? " act" : ""}${props.final && m.state === "done" ? " fin" : ""}`;
  const body = (
    <>
      {line(0)}
      {line(1)}
    </>
  );
  return props.onOpen && (m.canRecord || m.canConfirm || m.games) ? (
    <button type="button" class={cls} onClick={() => props.onOpen?.(m)}>
      {body}
    </button>
  ) : (
    <div class={cls}>{body}</div>
  );
}
