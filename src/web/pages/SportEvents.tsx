import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { dollars } from "../../shared/settle";
import { siteCardText } from "../../shared/shareCard";
import type { MeResponse, MyEvent, MyEventsResponse, MyHistoryEvent } from "../../shared/types";
import { AppBadge } from "../badge";
import { FlameIcon, kcalText } from "../Calories";
import { Empty, Load, Page } from "../components";
import { friendCount, monthDay } from "../events";
import { useApi } from "../hooks";
import { t, weekdayOf } from "../i18n";
import { JustPlayedCard, JustPlayedStrip, jpMock, justPlayedOf } from "../JustPlayed";
import { HeartIcon } from "../Likes";
import { LotteryCard } from "../Lottery";
import { buzz } from "../native";
import { PushPrompt } from "../Push";
import { ShareCardButton } from "../ShareCard";
import { clock } from "../Stay";
import { byTime, settledForMe } from "./Member";

const BASE = "/api/m/session";
/** Which half was showing, so coming back from an event's page lands on the same one. */
const SEG = "sp-events-seg";
type Seg = "next" | "past";
type Past = MyHistoryEvent & { startTime?: string };

function savedSeg(): Seg {
  try {
    return sessionStorage.getItem(SEG) === "past" ? "past" : "next";
  } catch {
    return "next";
  }
}

/**
 * 活动 in the new look (方案 C, Ke Li 2026-12-15): the same events as 我的活动 (Member.tsx), as a
 * list of rows instead of whole cards. 即将开始 holds what they are on, what is open and what is
 * still to pay; 历史 the ones that are over and paid. A row opens the event's own page, where
 * signing up, the roster and paying are.
 */
export function SportEvents() {
  const [me] = useApi<MeResponse>(`${BASE}/me`);
  const [res, reload] = useApi<MyEventsResponse>(`${BASE}/events`);
  const [seg, setSeg] = useState<Seg>(savedSeg);
  function pick(next: Seg) {
    if (next === seg) return;
    buzz();
    setSeg(next);
    try {
      sessionStorage.setItem(SEG, next);
    } catch {
      // Storage is blocked: it only means the list opens on 即将开始 next time.
    }
  }
  return (
    <Page title={t("活动")} bare oneColumn>
      <Load result={me}>
        {(m) => (
          <>
            {!m.active && (
              <p class="hint">{t("你的账号已停用，不能再报名活动。如果还有没付清的费用，可以在下面继续付款。")}</p>
            )}
            {m.active && <PushPrompt base={BASE} home="/me" memberId={m.id} />}
            <LotteryCard base={BASE} />
            <div class="sp-seg" role="tablist">
              <button type="button" role="tab" aria-selected={seg === "next"} onClick={() => pick("next")}>
                {t("即将开始")}
              </button>
              <button type="button" role="tab" aria-selected={seg === "past"} onClick={() => pick("past")}>
                {t("历史")}
              </button>
            </div>
            <Load result={res}>{(r) => (seg === "next" ? <Next r={r} reload={reload} /> : <History r={r} />)}</Load>
            <ShareCardButton text={siteCardText(location.origin, t)} />
          </>
        )}
      </Load>
    </Page>
  );
}

/** 无需收款: nothing to pay, so after the deadline it stays with the coming ones until it ends. */
const upcoming = (e: MyEvent) => e.status === "open" || (e.noFee && e.status === "closed");
const onIt = (e: MyEvent) => e.selfSignedUp || friendCount(e) > 0 || !!e.broughtBy;

function Next(props: { r: MyEventsResponse; reload: () => void }) {
  const r = props.r;
  const played = justPlayedOf(r.events);
  const mock = jpMock();
  const coming = r.events.filter(upcoming).sort(byTime);
  const mine = coming.filter(onIt);
  const open = coming.filter((e) => !onIt(e));
  const owing = r.events.filter((e) => !upcoming(e) && !settledForMe(e)).sort(byTime);
  return (
    <>
      <AppBadge count={r.events.filter((e) => e.payment && e.payment.status !== "paid").length} />
      {mock === "A" && played.map((e) => <JustPlayedCard key={e.id} base={BASE} e={e} onChange={props.reload} />)}
      {mock === "C" && played.map((e) => <JustPlayedStrip key={e.id} e={e} />)}
      {mock === "B" && played.length > 0 && <Section title={t("刚打完")} events={played} played />}
      {coming.length === 0 && owing.length === 0 && played.length === 0 && (
        <Empty>
          {r.events.length === 0 && r.history.length === 0 ? t("还没有报名过活动") : t("暂时没有可以报名的活动")}
        </Empty>
      )}
      <Section title={t("我报名的")} events={mine} />
      <Section title={t("可以报名")} events={open} />
      <Section title={t("待结清")} events={owing} />
    </>
  );
}

function Section(props: { title: string; events: MyEvent[]; played?: boolean }) {
  if (props.events.length === 0) return null;
  return (
    <>
      <h2 class="sp-sec">{props.title}</h2>
      <div class="sp-rows">
        {props.events.map((e) => (
          <Row
            key={e.id}
            e={e}
            line={
              <>
                {clock(e.startTime)}
                {e.title && ` · ${e.location}`} · {t("共 {n} 人", { n: e.headcount })}
              </>
            }
            tag={props.played ? <PlayedTag e={e} /> : <Tag e={e} />}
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

/** Option B: what is still to do on a just-played one. */
function PlayedTag(props: { e: MyEvent }) {
  const e = props.e;
  return (
    <span class="sp-tag go jp-tag">
      {e.likes?.open && <HeartIcon size={13} filled={(e.likes?.given ?? 0) > 0} />}
      {e.kcalOpen && e.kcal == null && <FlameIcon size={13} />}
      {e.likes?.open && (e.likes.given > 0 ? t("已点赞") : t("点个赞"))}
    </span>
  );
}

function History(props: { r: MyEventsResponse }) {
  const past: Past[] = [
    ...props.r.events.filter(settledForMe).map((e) => ({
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
      noFee: e.noFee,
      unsettled: e.unsettled,
    })),
    ...props.r.history,
  ].sort((a, b) => byTime(b, a));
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
                  tag={
                    <span class="sp-tag none">
                      {h.noFee
                        ? t("每人自付场地费")
                        : h.unsettled
                          ? t("未结算，不收费")
                          : h.paidBy
                            ? t("{name} 已付清", { name: h.paidBy })
                            : h.amountCents
                              ? `$${dollars(h.amountCents)}`
                              : t("没有费用")}
                    </span>
                  }
                />
              ))}
          </div>
        </div>
      ))}
    </>
  );
}

function Row(props: {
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
