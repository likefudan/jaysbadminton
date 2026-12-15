import { type QueueInfo, courtPhase } from "../shared/courtQueue";
// From lang.ts, not i18n.ts: tested under test/, which may not bring the browser's types along.
import { t } from "./lang";

/** One court on the iPhone's Lock Screen: 「6号 上场」 and the moment it counts down to. */
export interface LiveLine {
  court: string;
  text: string;
  /** UTC ISO: when a queued group goes on, or when a playing one comes off. */
  at: string;
  playing: boolean;
}

/**
 * What the 球场排队 Live Activity shows (the iPhone app, CourtLivePlugin): the groups waiting, the
 * one up soonest first, then the courts in play by when they come off; four lines at most, as
 * that is what fits. Empty when nothing is on: the activity is taken down.
 */
export function liveLines(q: Pick<QueueInfo, "courts">, now: number): LiveLine[] {
  // 「20:55 上场」 without its time: the phone draws the time itself, counting down.
  const off = t("{time} 下场", { time: "" }).trim();
  const up = t("{time} 上场", { time: "" }).trim();
  const on = q.courts.flatMap((c) => {
    const phase = courtPhase(c, now).phase;
    if (phase === "done") return [];
    const playing = phase === "playing";
    return [{ court: t("{n}号", { n: c.court }), playing, at: playing ? c.endsAt : c.startsAt!, n: c.court }];
  });
  return on
    .sort((a, b) => Number(a.playing) - Number(b.playing) || a.at.localeCompare(b.at) || a.n - b.n)
    .slice(0, 4)
    .map(({ court, playing, at }) => ({ court, playing, at, text: playing ? off : up }));
}
