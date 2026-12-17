import type { MyEvent } from "../shared/types";
import { CalorieRow, FlameIcon } from "./Calories";
import { monthDay } from "./events";
import { t, weekdayOf } from "./i18n";
import { HeartIcon, LikeRow } from "./Likes";
import { clock } from "./Stay";

/** MOCKUP ONLY: which option the screenshots show (A card, B stays in place, C strip). */
export function jpMock(): "A" | "B" | "C" {
  try {
    const v = localStorage.getItem("jp-mock");
    return v === "B" || v === "C" ? v : "A";
  } catch {
    return "A";
  }
}

/** 刚打完 first, newest first. */
export const justPlayedOf = (events: MyEvent[]) =>
  events
    .filter((e) => e.justPlayed)
    .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));

/**
 * 刚打完 (Ke Li 2026-12-17): an event that just ended keeps 卡路里 and 点赞 on top of the list for a
 * while (as long as likes may be given, at least a day), paid or not, so nobody has to dig in 历史.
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

/** Option C: one thin line that leads to the event's own page. */
export function JustPlayedStrip(props: { e: MyEvent }) {
  const e = props.e;
  return (
    <a class="jp-strip" href={`/e/${e.code}`}>
      <span class="jp-icons">
        <HeartIcon size={16} />
        <FlameIcon size={16} />
      </span>
      <span>
        {t("{when} 的活动：还可以点赞、读取卡路里", { when: `${monthDay(e.date)} ${e.title || e.location}` })}
      </span>
      <span class="jp-more" aria-hidden="true">
        ›
      </span>
    </a>
  );
}
