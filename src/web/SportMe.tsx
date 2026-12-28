import { dollars } from "../shared/settle";
import { weekOf, weekStreak } from "../shared/streak";
import type { ActivityDay, MyStats } from "../shared/types";
import { t } from "./i18n";
import { month } from "./lang";
import { thisYear } from "./Stats";

const DAY = 86_400_000;
/** How many weeks the map on 我的 goes back: half a year fits a phone without scrolling. */
const WEEKS = 26;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * 出勤 on 我的 in the new look (方案 C, Ke Li 2026-12-15): the last half year as a map, a column a
 * week (Monday on top), a square a day: filled when they came, an outline when they are signed
 * up for one still to come, faint when marked absent. The whole card opens 活动记录, where the
 * full year and each day's event are.
 */
export function SportHeat(props: {
  activity: ActivityDay[];
  today: string;
  /** What a tap opens: a panel of the page, or (href) another page, as a link so the router takes it. */
  onOpen?: () => void;
  href?: string;
  /** Whose it is, where there are two: this group's on its page, 所有群 on Rally's 我的 (Ke Li 2026-12-28). */
  title?: string;
  tag?: string;
}) {
  const by = new Map<string, ActivityDay["status"]>();
  for (const a of props.activity) {
    // A day with two events: having come to one counts.
    if (by.get(a.date) !== "done") by.set(a.date, a.status);
  }
  const todayMs = Date.parse(`${props.today}T00:00:00Z`);
  // The Monday of this week, then back.
  const monday = todayMs - ((new Date(todayMs).getUTCDay() + 6) % 7) * DAY;
  const weeks = Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => iso(monday - (WEEKS - 1 - w) * 7 * DAY + d * DAY)),
  );
  const came = props.activity.filter((a) => a.status === "done").map((a) => a.date);
  const streak = weekStreak(came, props.today);
  const inRange = came.filter((d) => weekOf(d) > weekOf(props.today) - WEEKS && d <= props.today).length;
  const body = (
    <>
      <span class="sp-card-head">
        <b>
          {props.title ?? t("出勤")}
          {props.tag && <em class="sp-heat-tag">{props.tag}</em>}
        </b>
        <small>{t("最近 {n} 周", { n: WEEKS })}</small>
      </span>
      <span class="sp-heat-grid" aria-hidden="true">
        {weeks.map((week) => (
          <span key={week[0]}>
            {week.map((d) => (
              <i key={d} class={d > props.today && !by.has(d) ? "later" : (by.get(d) ?? "")} />
            ))}
          </span>
        ))}
      </span>
      <span class="sp-heat-months" aria-hidden="true">
        {weeks.map((week) => {
          const first = week.find((d) => d.endsWith("-01"));
          return <span key={week[0]}>{first ? month(Number(first.slice(5, 7))) : ""}</span>;
        })}
      </span>
      <span class="sp-card-foot">
        {t("来了 {n} 次", { n: inRange })}
        {streak > 0 && ` · ${t("连续 {n} 周", { n: streak })}`}
      </span>
    </>
  );
  return props.href ? (
    <a class="sp-card sp-heat" href={props.href}>
      {body}
    </a>
  ) : (
    <button type="button" class="sp-card sp-heat" onClick={props.onOpen}>
      {body}
    </button>
  );
}

/**
 * 花费 on 我的 in the new look: this year's total as a big number, and a bar a month beside it
 * (this month in the group's colour). Opens 我的花费, where every event's bill is.
 */
export function SportSpend(props: { stats: MyStats; onOpen: () => void }) {
  const year = props.stats.today.slice(0, 4);
  const now = Number(props.stats.today.slice(5, 7));
  const months = Array.from({ length: 12 }, () => 0);
  for (const h of props.stats.history)
    if (h.date.startsWith(year)) months[Number(h.date.slice(5, 7)) - 1]! += h.cents + h.extraCents;
  const top = Math.max(1, ...months);
  // The same total as the row it stands for (and 我的花费 behind it).
  const total = thisYear(props.stats).cents;
  return (
    <button type="button" class="sp-card sp-spend" onClick={props.onOpen}>
      <span class="sp-spend-what">
        <small>{t("今年花费")}</small>
        <b>${dollars(total)}</b>
      </span>
      <span class="sp-spend-bars" aria-hidden="true">
        {months.slice(0, now).map((cents, i) => (
          <i
            key={i}
            class={i === now - 1 ? "now" : ""}
            style={{ height: `${Math.max(6, Math.round((cents / top) * 100))}%` }}
          />
        ))}
      </span>
    </button>
  );
}
