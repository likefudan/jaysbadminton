import { useEffect, useState } from "preact/hooks";
import { later, page } from "./later";

// Parts of a member's pages that few visits show, each a good share of the code: they download when
// first drawn, and draw nothing until then.

/** 球场排队 on an event's card, with the court map and the venue accounts' sheets: only at events that queue. */
export const CourtQueue = page(
  later(() => import("./CourtQueue")),
  (m) => m.CourtQueue,
);

/** 计分板: opened from its row on 我的, and from a match of a 比赛. */
export const ScoreTool = page(
  later(() => import("./Scoreboard")),
  (m) => m.ScoreTool,
);
export const MatchBoard = page(
  later(() => import("./Scoreboard")),
  (m) => m.MatchBoard,
);

/** 群通知 on a group's own 活动: there is one on few days. */
export const GroupNotices = page(
  later(() => import("./GroupNotices")),
  (m) => m.GroupNotices,
);

/** The 抽奖 card and its wall of faces: there is a draw on a few days a year. */
export const LotteryCard = page(
  later(() => import("./Lottery")),
  (m) => m.LotteryCard,
);

function track<T>(load: () => Promise<T>) {
  let done = false;
  const run = later(() =>
    load().then((m) => {
      done = true;
      return m;
    }),
  );
  return {
    run,
    use(needed = true): boolean {
      const [here, setHere] = useState(done);
      useEffect(() => {
        if (!needed || done) return;
        let alive = true;
        // Settle on error too (e.g. offline with an uncached chunk) so the page shows what it has
        // instead of waiting on 加载中 forever.
        const settled = () => alive && setHere(true);
        void run().then(settled, settled);
        return () => {
          alive = false;
        };
      }, [needed]);
      return here || !needed;
    },
  };
}

/** 比赛 (the stage on the card, the draw and the matches, picking a partner): only at an event that is one. */
const contest = track(() => import("./Tournament"));
export const Stage = page(contest.run, (m) => m.Stage);
export const TournamentPart = page(contest.run, (m) => m.TournamentPart);
export const PartnerPicker = page(contest.run, (m) => m.PartnerPicker);
/**
 * True once the 比赛's code is here, or at once where it isn't needed (`needed` false): a form with the
 * partner picker in it opens whole (Together's `known`), not growing under the finger.
 */
export const useContestCode = (needed: boolean) => contest.use(needed);

/** 比分 under an event's card: only where the group records scores. */
export const ScoreRow = page(
  later(() => import("./Scores")),
  (m) => m.ScoreRow,
);

/** 推送通知: the prompt on 活动 and the row under 个人信息. */
const push = track(() => import("./Push"));
export const PushPrompt = page(push.run, (m) => m.PushPrompt);
export const PushRow = page(push.run, (m) => m.PushRow);
/**
 * True once the 推送通知 code is here: 个人信息 waits for it alongside its data so PushRow is in
 * place from the start and never pushes the rows under it down.
 */
export const usePushCode = (needed = true) => push.use(needed);

/** 分享名片 / 邀请海报: warmed once the page is idle and loaded on tap without hiding the sheet. */
const loadShareRaw = () => import("./ShareCard");
const reloadShare = later(loadShareRaw);
let shareLoaded: Awaited<ReturnType<typeof loadShareRaw>> | null = null;
let shareWarmed = false;
export const shareCardNow = () => shareLoaded;
export async function loadShareCard() {
  if (shareLoaded) return shareLoaded;
  const m = await reloadShare();
  shareLoaded = m;
  return m;
}
export function warmShareCard() {
  if (shareWarmed || shareLoaded) return;
  shareWarmed = true;
  const run = () => {
    if (navigator.onLine === false || shareLoaded) {
      shareWarmed = false;
      return;
    }
    void loadShareRaw().then(
      (m) => {
        shareLoaded = m;
      },
      () => {
        shareWarmed = false;
      },
    );
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 1500);
}

/** 年度回顾 and badges at the top of 个人信息: downloads with that page's data, not on the first screen. */
const yearReview = track(() => import("./YearReview"));
export const YearReviewTop = page(yearReview.run, (m) => m.YearReviewTop);
/**
 * True once the 年度回顾's code is here, or at once where it isn't needed (`needed` false): 个人信息
 * waits for it alongside its data so the page appears whole rather than flickering in.
 */
export const useYearReviewCode = (needed = true) => yearReview.use(needed);
