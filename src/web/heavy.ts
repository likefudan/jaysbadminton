import { useEffect, useState } from "preact/hooks";
import { later, page } from "./later";

// Parts of a member's pages that few visits show, each a good share of the code: they download when
// first drawn, and draw nothing until then.

/** 球场排队 on an event's card, with the court map and the venue accounts' sheets: only at events that queue. */
export const CourtQueue = page(
  later(() => import("./CourtQueue")),
  (m) => m.CourtQueue,
);

/** 计分板: opened from 小工具 on 我的, and from a match of a 比赛. */
export const ScoreTool = page(
  later(() => import("./Scoreboard")),
  (m) => m.ScoreTool,
);
export const MatchBoard = page(
  later(() => import("./Scoreboard")),
  (m) => m.MatchBoard,
);

/** The 抽奖 card and its wall of faces: there is a draw on a few days a year. */
export const LotteryCard = page(
  later(() => import("./Lottery")),
  (m) => m.LotteryCard,
);

/** 比赛 (the stage on the card, the draw and the matches, picking a partner): only at an event that is one. */
const contest = later(() => import("./Tournament"));
export const Stage = page(contest, (m) => m.Stage);
export const TournamentPart = page(contest, (m) => m.TournamentPart);
export const PartnerPicker = page(contest, (m) => m.PartnerPicker);
/**
 * True once the 比赛's code is here, or at once where it isn't needed (`needed` false): a form with the
 * partner picker in it opens whole (Together's `known`), not growing under the finger.
 */
export function useContestCode(needed: boolean): boolean {
  const [here, setHere] = useState(false);
  useEffect(() => {
    if (needed)
      void contest().then(
        () => setHere(true),
        () => {},
      );
  }, [needed]);
  return here || !needed;
}

/** 比分 under an event's card: only where the group records scores. */
export const ScoreRow = page(
  later(() => import("./Scores")),
  (m) => m.ScoreRow,
);
