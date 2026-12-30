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
