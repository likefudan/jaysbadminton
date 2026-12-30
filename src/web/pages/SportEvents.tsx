import type { ComponentChildren } from "preact";
import { dollars } from "../../shared/settle";
import type { MyEvent, MyEventsResponse, MyHistoryEvent } from "../../shared/types";
import { FlameIcon, kcalText } from "../Calories";
import { Empty, Load } from "../components";
import { friendCount, monthDay } from "../events";
import { useApi } from "../hooks";
import { t, weekdayOf } from "../i18n";
import { HeartIcon } from "../Likes";
import { clock } from "../Stay";
import { byTime, settledForMe } from "./Member";

const BASE = "/api/m/session";
export type Past = MyHistoryEvent & { startTime?: string };

/**
 * 历史活动, a page under 我的 in the new look (Ke Li 2026-12-25; it was the second half of the
 * 活动 tab): the events they took part in that are over and settled, by year, each with what it
 * cost, the calories and the likes.
 */
export function SportHistory() {
  const [res] = useApi<MyEventsResponse>(`${BASE}/events`);
  return <Load result={res}>{(r) => <History r={r} />}</Load>;
}

/** 无需收款: nothing to pay, so after the deadline it stays with the coming ones until it ends. */
export const upcoming = (e: MyEvent) => e.status === "open" || (e.noFee && e.status === "closed");
/** On the list themselves, with friends under them, or brought by someone. */
export const onIt = (e: MyEvent) => e.selfSignedUp || friendCount(e) > 0 || !!e.broughtBy;

export function Section(props: { title: string; events: MyEvent[]; id?: string }) {
  if (props.events.length === 0) return null;
  return (
    <>
      <h2 class="sp-sec" id={props.id}>
        {props.title}
      </h2>
      <div class="sp-rows">
        {props.events.map((e) => (
          <Row
            key={e.id}
            e={e}
            line={
              <>
                {clock(e.startTime)}
                {e.title && ` · ${e.location}`} · {t("{n} 人", { n: e.headcount })}
              </>
            }
            tag={<Tag e={e} />}
          />
        ))}
      </div>
    </>
  );
}

/** One word on where they stand: on it, friends on it, what they owe, or that it is open. */
function Tag(props: { e: MyEvent }) {
  const e = props.e;
  const p = e.payment;
  if (p && p.status !== "paid")
    return <span class="sp-tag due">${dollars(Math.max(0, p.amountCents - p.paidCents))}</span>;
  if (e.status !== "open" && !upcoming(e)) return <span class="sp-tag none">{t("已截止")}</span>;
  if (e.selfSignedUp || e.broughtBy) return <span class="sp-tag ok">{t("已报名")}</span>;
  if (friendCount(e) > 0) return <span class="sp-tag ok">{t("朋友已报名")}</span>;
  return <span class="sp-tag go">{t("报名")}</span>;
}

/** What 历史活动 lists of one group's answer: the events they took part in that are over and settled, newest first. */
export function pastOf(r: MyEventsResponse): Past[] {
  return [
    ...r.events.filter(settledForMe).map((e) => ({
      id: e.id,
      code: e.code,
      date: e.date,
      startTime: e.startTime,
      title: e.title,
      location: e.location,
      amountCents: e.payment?.amountCents ?? null,
      attended: e.selfSignedUp,
      friends: friendCount(e),
      paidBy: e.broughtBy?.name ?? null,
      kcal: e.kcal,
      likes: e.likes?.received ?? 0,
      likeOpen: e.likes?.open ?? false,
      noFee: e.noFee && !e.kind,
      unsettled: e.unsettled,
    })),
    ...r.history,
  ].sort((a, b) => byTime(b, a));
}

/** What a past event cost them, in a word: the bill, or why there is none. */
export const costText = (h: Pick<Past, "noFee" | "unsettled" | "paidBy" | "amountCents">) =>
  h.noFee
    ? t("每人自付场地费")
    : h.unsettled
      ? t("未结算，不收费")
      : h.paidBy
        ? t("{name} 已付清", { name: h.paidBy })
        : h.amountCents
          ? `$${dollars(h.amountCents)}`
          : t("没有费用");

function History(props: { r: MyEventsResponse }) {
  const past = pastOf(props.r);
  if (past.length === 0) return <Empty>{t("还没有历史活动")}</Empty>;
  // By year, newest first, so a long list still says where one is.
  const years = [...new Set(past.map((h) => h.date.slice(0, 4)))];
  return (
    <>
      {years.map((y) => (
        <div key={y}>
          <h2 class="sp-sec">{y}</h2>
          <div class="sp-rows">
            {past
              .filter((h) => h.date.slice(0, 4) === y)
              .map((h) => (
                <Row
                  key={h.id}
                  e={h}
                  quiet
                  line={
                    <>
                      {h.title ? h.location : weekdayOf(h.date)}
                      {h.kcal != null && (
                        <span class="sp-row-bit">
                          <FlameIcon size={12} />
                          {kcalText(h.kcal)}
                        </span>
                      )}
                      {(h.likes > 0 || h.likeOpen) && (
                        <span class="sp-row-bit" title={t("收到 {n} 个赞", { n: h.likes })}>
                          <HeartIcon size={12} filled={h.likes > 0} />
                          {h.likes > 0 ? h.likes : t("点个赞")}
                        </span>
                      )}
                    </>
                  }
                  tag={<span class="sp-tag none">{costText(h)}</span>}
                />
              ))}
          </div>
        </div>
      ))}
    </>
  );
}

/** One event as a row: a date tile, its name, one line and a tag. Also the public home's and 管理's. */
export function Row(props: {
  e: { code: string; date: string; title: string; location: string };
  line: ComponentChildren;
  tag: ComponentChildren;
  quiet?: boolean;
}) {
  const e = props.e;
  return (
    <a class={props.quiet ? "sp-row quiet" : "sp-row"} href={`/e/${e.code}`}>
      <span class="sp-date">
        <b>{monthDay(e.date)}</b>
        <small>{weekdayOf(e.date)}</small>
      </span>
      <span class="sp-row-what">
        <b>{e.title || e.location}</b>
        <small>{props.line}</small>
      </span>
      {props.tag}
    </a>
  );
}
