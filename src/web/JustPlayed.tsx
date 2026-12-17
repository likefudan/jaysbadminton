import type { MyEvent } from "../shared/types";
import { CalorieRow } from "./Calories";
import { monthDay } from "./events";
import { isIos } from "./Install";
import { t, weekdayOf } from "./i18n";
import { LikeRow } from "./Likes";
import { clock } from "./Stay";

/** Something for the card to show: 点赞 still open or already given/got, or 卡路里 read or readable here. */
const hasRows = (e: MyEvent) =>
  (e.likes != null && (e.likes.open || e.likes.received > 0 || e.likes.given > 0)) ||
  e.kcal != null ||
  (e.kcalOpen && isIos());

/** 刚打完 ones, newest first. */
export const justPlayedOf = (events: MyEvent[]) =>
  events
    .filter((e) => e.justPlayed && hasRows(e))
    .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));

/**
 * 刚打完 (Ke Li 2026-12-17, option A): an event they just played keeps 卡路里 and 点赞 on top of
 * 今天, 活动 and 我的活动 for a while (as long as likes may be given, at least a day), paid or not,
 * so nobody has to look for it in 历史. The header opens the event's own page.
 */
export function JustPlayedCard(props: { base: string; e: MyEvent; onChange: () => void }) {
  const e = props.e;
  return (
    <section class="jp-card card">
      <a class="jp-head" href={`/e/${e.code}`}>
        <span class="jp-kicker">{t("刚打完")}</span>
        <b>
          {monthDay(e.date)} {weekdayOf(e.date)} {clock(e.startTime)} · {e.title || e.location}
        </b>
        <span class="jp-more" aria-hidden="true">
          ›
        </span>
      </a>
      <CalorieRow base={props.base} e={e} onChange={props.onChange} />
      <LikeRow base={props.base} e={e} onChange={props.onChange} />
    </section>
  );
}
