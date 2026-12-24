/**
 * The iPhone app's Home Screen widgets (Ke Li 2026-12-15: 「下一场」 and 「我的数据」). A widget can't
 * sign in to a group's site, so the page hands the app what to draw each time it has the answers
 * anyway: ready-made words in the member's language, and the times the widget needs to drop an
 * event once it is over. One snapshot per group; the widget picks the nearest event among them.
 */
import { dollars } from "../shared/settle";
import { weekStreak } from "../shared/streak";
import { localToUtc, toLocal } from "../shared/time";
import type { HomeResponse, MeResponse, MemberProfile, MyEvent } from "../shared/types";
// From lang.ts, not i18n.ts: nothing here may bring the browser's types into the Worker's type check (test/widget.test.ts).
import { t, weekdayOf } from "./lang";

export interface WidgetEvent {
  /** ✓ 我已报名 / 可以报名 */
  chip: string;
  signedUp: boolean;
  /** 周四 */
  day: string;
  /** 12/17 · 20:00 */
  when: string;
  title: string;
  place: string;
  /** 共 12 人 */
  count: string;
  /** First letters of up to four who are coming. */
  faces: string[];
  /** The page a tap opens. */
  url: string;
  startsAt: string;
  endsAt: string;
}
export interface WidgetSnapshot {
  origin: string;
  site: string;
  /** The group's two colours, for the block's gradient. */
  colors: [string, string];
  member: string;
  /** Events ahead: those the member is on first come first; then the ones open to sign up for. */
  events: WidgetEvent[];
  stats: { value: string; unit: string; label: string }[];
  owe: { amount: string; text: string; action: string; url: string } | null;
  /** Shown when there is no event ahead. */
  empty: string;
}

// The same small things events.tsx and Stay.tsx have: kept here so this file draws nothing and
// can be tested by itself.
const friendCount = (e: MyEvent) => (e.myFriends?.length ?? 0) + (e.myGuests?.length ?? 0);
const clock = (s: string) => s.replace(/^0(\d)/, "$1");
const monthDay = (date: string) => {
  const [, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${m}/${d}`;
};
const byTime = (a: MyEvent, b: MyEvent) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`);
const onIt = (e: MyEvent) => e.selfSignedUp || friendCount(e) > 0 || !!e.broughtBy;

export function widgetSnapshot(input: {
  origin: string;
  site: string;
  colors: [string, string];
  now: Date;
  /** The group's time zone (zone.ts). */
  tz: string;
  me: MeResponse;
  events: MyEvent[];
  profile: MemberProfile | null;
  home: HomeResponse | null;
  /** 我已报名（已截止） and the like for an event the member is on (mineStatus in events.tsx). */
  status?: (e: MyEvent) => string | undefined;
}): WidgetSnapshot {
  const now = toLocal(input.now, input.tz);
  const ahead = (e: MyEvent) => e.date > now.date || (e.date === now.date && e.endTime > now.time);
  const mine = input.events
    .filter((e) => onIt(e) && (e.status === "open" || e.status === "closed") && ahead(e))
    .sort(byTime);
  const open = input.events.filter((e) => e.status === "open" && !onIt(e) && ahead(e)).sort(byTime);
  const one = (e: MyEvent, signedUp: boolean): WidgetEvent => ({
    chip: signedUp ? `✓ ${input.status?.(e) ?? t("我已报名")}` : t("可以报名"),
    signedUp,
    day: weekdayOf(e.date),
    when: `${monthDay(e.date)} · ${clock(e.startTime)}`,
    title: e.title,
    place: e.location,
    count: t("共 {n} 人", { n: e.headcount }),
    faces: (e.roster ?? [])
      .filter((r) => !r.friendOf)
      .slice(0, 4)
      .map((r) => [...r.name][0]?.toUpperCase() ?? ""),
    url: `${input.origin}/e/${e.code}`,
    startsAt: localToUtc(e.date, e.startTime, input.tz),
    endsAt: localToUtc(e.date, e.endTime, input.tz),
  });
  const events = [...mine.slice(0, 3).map((e) => one(e, true)), ...open.slice(0, 3).map((e) => one(e, false))];

  const came = input.profile?.activity.filter((a) => a.status === "done").map((a) => a.date);
  const month = came?.filter((d) => d.slice(0, 7) === now.date.slice(0, 7)).length;
  const year = came?.filter((d) => d.slice(0, 4) === now.date.slice(0, 4)).length;
  const board = input.home?.leaderboard;
  const place = board?.boards.includes("attendance")
    ? board.monthly.attendance.find((x) => x.name === input.me.username)?.rank
    : undefined;
  const num = (n: number | undefined) => (n === undefined ? "–" : String(n));
  const stats = [
    { value: num(month), unit: t("次"), label: t("本月出勤") },
    { value: num(came && weekStreak(came, now.date)), unit: t("周"), label: t("连续出勤") },
    place
      ? { value: `#${place}`, unit: "", label: t("本月出勤榜") }
      : { value: num(year), unit: t("次"), label: t("今年出勤") },
  ];

  const owing = input.events.filter((e) => e.payment && e.payment.status !== "paid");
  const due = owing.reduce((sum, e) => sum + Math.max(0, e.payment!.amountCents - e.payment!.paidCents), 0);
  const only = owing.length === 1 ? owing[0]! : null;
  const owe =
    owing.length === 0
      ? null
      : {
          amount: `$${dollars(due)}`,
          text: only
            ? `${t("待付款")} · ${monthDay(only.date)} ${only.title || only.location}`
            : t("{n} 场活动待付款", { n: owing.length }),
          action: t("去付款"),
          url: only ? `${input.origin}/e/${only.code}` : `${input.origin}/me`,
        };
  return {
    origin: input.origin,
    site: input.site,
    colors: input.colors,
    member: input.me.username,
    events,
    stats,
    owe,
    empty: t("暂时没有活动"),
  };
}
