import { AppleFirstTime } from "./SignIns";
import { NewEvent } from "./Run";
import { SIGNUP_BUTTON, useSignup } from "./signup";
import {
  Chevron,
  type HomeEvent,
  type HomeGroup,
  type HomeMe,
  at,
  byTime,
  colourOf,
  elsewhere,
  enter,
  md,
  money,
  named,
  useGroups,
  weekday,
} from "./common";
import { useState } from "preact/hooks";
import { t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { SitePushPrompt } from "../../Push";
import { Carousel } from "../../Carousel";
import { useEventCards } from "../../eventCards";
import { GroupEdge, GroupTag, useGroupLook } from "../../groupMark";
import { Screen, type TabsAt, Wait } from "../RallyLook";
import { Arrow, CourtLines, Tick } from "../Today";

/** The device's own day, as the events' dates are written. */
export const todayIs = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const DAY_MS = 86_400_000;
/** 今天 / 明天, the weekday within a week, else the date. */
export function dayWord(date: string, today: string): string {
  const diff = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS);
  if (diff === 0) return t("今天");
  if (diff === 1) return t("明天");
  return diff > 1 && diff < 7 ? weekday(date) : md(date);
}
/** The groups opened on this phone, the latest first (GroupSwitch.tsx keeps it). */
export function lately(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem("groups-recent") ?? "[]");
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export type Coming = { g: HomeGroup; e: HomeEvent };
/** Every group's events, the soonest first: the coming ones, or the ones just played (刚打完). */
const eventsOf = (groups: HomeGroup[], played: boolean): Coming[] =>
  groups
    .filter((g) => !g.member.pending)
    .flatMap((g) => g.events.filter((e) => !!e.played === played).map((e) => ({ g, e })))
    .sort((a, b) => byTime(a.e, b.e));
export const comingOf = (groups: HomeGroup[]): Coming[] => eventsOf(groups, false);

/** What a row says of an event at its end: signed up, or the way to. */
export const Act = ({ e }: { e: HomeEvent }) =>
  e.signedUp ? (
    <span class="rs-chip ok">{t("已报名")}</span>
  ) : e.status === "open" ? (
    <span class="rs-do" {...SIGNUP_BUTTON}>
      {t("报名")}
    </span>
  ) : (
    <span class="rs-chip">{t("已截止")}</span>
  );

/**
 * An event of any group as a large block, as 今天 has it in a group (Today.tsx): in one's own look, the
 * group as an edge and a tag of its colour (groupMark.tsx).
 */
export function Hero({ g, e, today }: Coming & { today: string }) {
  const signup = useSignup({ g, e });
  const look = useGroupLook(colourOf(g));
  return (
    <>
      <a
        class={`sp-poster rs-hero${look.same}`}
        style={look.style}
        href={at(g, `/e/${e.code}`)}
        rel="external"
        onClick={signup.onClick}
      >
        <GroupEdge />
        <CourtLines />
        <span class="sp-poster-top">
          <span class="sp-chip">
            {e.signedUp && !e.played && <Tick />}
            {e.played ? t("刚打完") : e.signedUp ? t("已报名") : e.status === "open" ? t("报名中") : t("已截止")}
          </span>
        </span>
        <span class="sp-poster-when">
          {dayWord(e.date, today)}
          <small>
            {e.startTime}
            {elsewhere(e)}
          </small>
        </span>
        <span class="sp-poster-what">
          {e.title || e.location}
          {e.title && e.location && ` · ${e.location}`}
        </span>
        <span class="sp-poster-foot">
          <GroupTag name={g.name} />
          <span>{t("{n} 人", { n: e.headcount })}</span>
          {/* 报名 is the one part of the card that signs up here; the rest of it opens the event's page. */}
          {e.status === "open" && !e.signedUp && !e.played ? (
            <span class="sp-go" {...SIGNUP_BUTTON}>
              {t("报名")}
            </span>
          ) : (
            <span class="sp-go">
              {e.played ? t("点赞 · 卡路里") : t("查看")}
              <Arrow />
            </span>
          )}
        </span>
      </a>
      {signup.sheet}
    </>
  );
}

/**
 * Today's events as large cards to swipe through, the soonest first (Ke Li 2026-12-27: 「上面的卡片只放今天的，
 * 下面的就不显示了」): an event is on the page once, large today and in the list before. One they just played
 * leads them, for a day after its end, and opens its own page, where 点赞 and 卡路里 are (「刚打完的要留着点赞
 * 卡路里用」).
 */
export function Heroes({ coming, today }: { coming: Coming[]; today: string }) {
  return (
    <Carousel label={t("今天的活动")}>
      {coming.map((c) => (
        <Hero key={c.g.home + c.e.code} {...c} today={today} />
      ))}
    </Carousel>
  );
}

/**
 * An event of 活动, as a low card, in the way picked under 我的 (eventCards.ts): the date as a block
 * of one's own look, or the large card made small, filled once one has signed up. Its group is the edge
 * and the tag (groupMark.tsx).
 */
export function EventCard({ g, e, today, poster }: Coming & { today: string; poster: boolean }) {
  const day = e.date === today ? t("今天") : md(e.date);
  const whose = (
    <small>
      <GroupTag name={g.name} />
      {elsewhere(e) && `${elsewhere(e)} · `}
      {t("{n} 人", { n: e.headcount })}
    </small>
  );
  const what = e.title || e.location;
  const signup = useSignup({ g, e });
  const look = useGroupLook(colourOf(g));
  const link = { style: look.style, href: at(g, `/e/${e.code}`), rel: "external", onClick: signup.onClick };
  const card = poster ? (
    <a class={`ec ec-post${e.signedUp ? " on" : ""}${look.same}`} {...link}>
      <GroupEdge />
      <CourtLines />
      <span class="rs-x">
        <b class="ec-when">
          {day}
          <span>
            {weekday(e.date)} {e.startTime}
          </span>
        </b>
        <strong>{what}</strong>
        {whose}
      </span>
      {e.signedUp ? (
        <span class="sp-chip">
          <Tick />
          {t("已报名")}
        </span>
      ) : (
        <Act e={e} />
      )}
    </a>
  ) : (
    <a class={`ec ec-cal${look.same}`} {...link}>
      <GroupEdge />
      <span class="ec-date">
        <b>{day}</b>
        <span>{weekday(e.date)}</span>
      </span>
      <span class="rs-x">
        <strong>
          {e.startTime} {what}
        </strong>
        {whose}
      </span>
      <Act e={e} />
    </a>
  );
  return (
    <>
      {card}
      {signup.sheet}
    </>
  );
}

/**
 * What is owed, in one card at the top of 群组 (12/25): the total and 去付款. One group's bill goes
 * straight to that group; with more, the card opens to a line a group.
 */
export function Owing(props: { bills: HomeGroup[] }) {
  const [open, setOpen] = useState(false);
  const bills = props.bills;
  if (bills.length === 0) return null;
  const total = bills.reduce((n, g) => n + g.member.unpaidCents, 0);
  const what = (
    <>
      <span class="sp-owing-what">
        <b>${money(total)}</b>
        <small>
          {t("待付款")} · {bills.length === 1 ? named(bills[0]!.name) : t("{n} 个群", { n: bills.length })}
        </small>
      </span>
      <span class="sp-owing-go">{t("去付款")}</span>
    </>
  );
  if (bills.length === 1) {
    const g = bills[0]!;
    return (
      <a class="sp-owing rs-owe" href={at(g, "/me")} rel="external" onClick={enter(g)}>
        {what}
      </a>
    );
  }
  return (
    <>
      <button type="button" class="sp-owing rs-owe" aria-expanded={open} onClick={() => setOpen(!open)}>
        {what}
      </button>
      {open && (
        <div class="sp-rows rs-owe-list">
          {bills.map((g) => (
            <a key={g.home} class="rs-row" href={at(g, "/me")} rel="external" onClick={enter(g)}>
              <span class="rs-x">
                <strong>{named(g.name)}</strong>
              </span>
              <span class="rs-chip due">${money(g.member.unpaidCents)}</span>
              <Chevron />
            </a>
          ))}
        </div>
      )}
    </>
  );
}

/** Someone in no group yet: what to do. */
function NoGroup({ me }: { me: HomeMe }) {
  return (
    <AppleFirstTime me={me}>
      <section class="card">
        <h2>{t("还没有找到你加入的群")}</h2>
        <p class="muted">
          {t("点「加群」填群友给的邀请码，或者扫邀请二维码。用这个账号（{email}）加入以后，群和活动就会出现在这里。", {
            email: me.email,
          })}
        </p>
        <a class="button block hub-add" href="/groups/join">
          {t("加群")}
        </a>
      </section>
    </AppleFirstTime>
  );
}

/**
 * 活动 in the new look: every group's events by day, a low card each (Ke Li 2026-12-26: 「不要用纯文本」).
 * It is the first page of the one bar (Ke Li 2026-12-26: 活动 / 排行榜 / 我的 / 管理), so what 群组 led with is
 * here too: what is owed and today's events as large cards to swipe. One's numbers are under 我的.
 */
export function SportEvents(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10);
  const poster = useEventCards() === "poster";
  const card = (c: Coming) => <EventCard key={c.g.home + c.e.code} {...c} today={today} poster={poster} />;
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      <InstallPrompt rally />
      <SitePushPrompt />
      <Wait result={found}>
        {({ groups, left = [] }) => {
          const coming = comingOf(groups);
          // Today's are the large cards and nowhere else; a day without any has no large card.
          const now = [...eventsOf(groups, true), ...coming.filter((c) => c.e.date <= today)];
          const later = coming.filter((c) => c.e.date > today);
          const week = later.filter((c) => c.e.date < soon);
          const after = later.filter((c) => c.e.date >= soon);
          if (groups.length === 0) return <NoGroup me={props.me} />;
          return (
            <>
              <Owing bills={[...groups, ...left].filter((g) => g.member.unpaidCents > 0)} />
              {now.length > 0 && <Heroes coming={now} today={today} />}
              <NewEvent groups={groups} />
              {week.length > 0 && (
                <>
                  <h2 class="sp-sec">{t("这一周")}</h2>
                  <div class="ec-list">{week.map(card)}</div>
                </>
              )}
              {after.length > 0 && (
                <>
                  <h2 class="sp-sec">{t("之后")}</h2>
                  <div class="ec-list">{after.map(card)}</div>
                </>
              )}
              {coming.length === 0 && (
                <section class="card">
                  <p class="muted">{t("最近没有活动。")}</p>
                </section>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
