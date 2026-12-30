import { Together } from "../../Together";
import { AppleFirstTime } from "./SignIns";
import { PastRow } from "./past";
import { Picker, where } from "./boards";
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
import type { MyEventResponse } from "../../../shared/types";
import { mapLink } from "../../events";
import { useApi } from "../../hooks";
import { t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { useAppearance } from "../../site";
import { SitePushPrompt, offerKnown } from "../../Push";
import { Carousel } from "../../Carousel";
import { KindTag } from "../../KindTag";
import { GroupEdge, GroupTag, groupLook } from "../../groupMark";
import { Screen, type TabsAt, Wait } from "../RallyLook";
import { EventBlock } from "../EventBlock";
import { Arrow } from "../Today";

/** The device's own day, as the events' dates are written. */
export const todayIs = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const DAY_MS = 86_400_000;
/** The first day after the seven that start today: what 这一周 on 活动 and all of 今天 stop before. */
export const weekEnd = (today: string) =>
  new Date(Date.parse(`${today}T12:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10);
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
export const playedOf = (groups: HomeGroup[]): Coming[] => eventsOf(groups, true);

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

/** A group on this website: what its event's page shows can be asked for from here, as the sign-up sheet does. */
export const onThisSite = (g: HomeGroup) => at(g, "").startsWith("/");
/** A picture's address is the group's own page's to complete (base.ts); on Rally's pages it is said whole. */
export const faceOf = <T extends { avatar: string | null }>(g: HomeGroup, r: T): T => ({
  ...r,
  avatar: r.avatar?.startsWith("/") && !r.avatar.startsWith("/g/") ? at(g, r.avatar) : r.avatar,
});

/** What a large card asks for itself, who is coming: for the page to wait for (Together.tsx). */
export const heroAsks = ({ g, e }: Coming): string[] =>
  e.signedUp && e.id && onThisSite(g) ? [`${at(g, "/api/m/session")}/events/${e.id}`] : [];

/**
 * An event of any group as the large block (EventBlock.tsx), the same as on the event's own page. Who is
 * coming is from the event's own answer, so the list is shown to whom that page shows it: not before one
 * has signed up. `below`: 点赞 and 卡路里 are right under the card, so its button need not name them.
 */
export function Hero({
  g,
  e,
  today,
  running,
  below,
  tall,
}: Coming & { today: string; running?: boolean; below?: boolean; tall?: boolean }) {
  const signup = useSignup({ g, e });
  const [asks] = heroAsks({ g, e });
  const listed = !!asks;
  const [mine] = useApi<MyEventResponse>(asks ?? "");
  const roster = (listed && mine.state === "ok" && mine.data.event?.roster) || [];
  const coming = !running && !e.played;
  const canSign = e.status === "open" && !e.signedUp && !e.played;
  const onClick = (ev: MouseEvent) => {
    const onMap = ev.target instanceof Element && ev.target.closest("[data-map]");
    if (!onMap || !e.address) return signup.onClick(ev);
    ev.preventDefault();
    window.open(mapLink(e.address), "_blank", "noreferrer");
  };
  const label = () => {
    if (running) return t("正在进行");
    if (e.played) return t("刚打完");
    if (e.signedUp) return t("已报名");
    return e.status === "open" ? t("报名中") : t("已截止");
  };
  return (
    <>
      <EventBlock
        e={{ ...e, buddies: coming ? e.buddies?.map((b) => faceOf(g, b)) : undefined }}
        today={today}
        chip={{ label: label(), tick: e.signedUp && coming, running }}
        zone={elsewhere(e)}
        timeZone={e.timeZone}
        group={{ name: g.name, color: colourOf(g) }}
        roster={e.played && !below ? [] : roster.map((r) => faceOf(g, r))}
        href={at(g, `/e/${e.code}`)}
        onClick={onClick}
        // 报名 is the one part of the card that signs up here; the rest of it opens the event's page.
        signUp={
          canSign && (
            <span class="sp-go" {...SIGNUP_BUTTON}>
              {t("报名")}
            </span>
          )
        }
        end={
          !canSign && (
            <span class="sp-go">
              {e.played && !below ? t("点赞 · 卡路里") : t("查看")}
              <Arrow />
            </span>
          )
        }
        tall={tall}
      />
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
 * An event of 活动, as a low card: the date as a block of one's own look. Its group is the edge and the
 * tag (groupMark.tsx). What it is has the first line to itself, so that a venue's name is not cut short.
 */
export function EventCard({ g, e, today }: Coming & { today: string }) {
  const day = e.date === today ? t("今天") : md(e.date);
  const whose = (
    <small>
      <b class="ec-time">{e.startTime}</b>
      <GroupTag name={g.name} />
      {elsewhere(e) && `${elsewhere(e)} · `}
      {t("{n} 人", { n: e.headcount })}
      {e.buddies?.[0] && <b class="ec-buddy">{t("{names} 也来", { names: e.buddies[0].name })}</b>}
    </small>
  );
  const signup = useSignup({ g, e });
  const look = groupLook(colourOf(g));
  const link = { style: look, href: at(g, `/e/${e.code}`), rel: "external", onClick: signup.onClick };
  const card = (
    <a class="ec ec-cal" {...link}>
      <GroupEdge />
      <span class="ec-date">
        <b>{day}</b>
        <span>{weekday(e.date)}</span>
      </span>
      <span class="rs-x">
        <strong>
          {e.kind && <KindTag kind={e.kind} />}
          {e.title || e.location}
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
export function NoGroup({ me }: { me: HomeMe }) {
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
 * The group 活动 is narrowed to, by its address; null for 全部群, which is what the page opens on (Ke Li
 * 2026-12-30: 「默认就是全部群」). Kept until the app or the tab is closed, so that coming back from an
 * event's page is to the same list, and tomorrow's visit is to every group's.
 */
const ONLY = "events-group";
function keptOnly(): string | null {
  try {
    return sessionStorage.getItem(ONLY);
  } catch {
    return null;
  }
}
function keepOnly(home: string | null) {
  try {
    if (home) sessionStorage.setItem(ONLY, home);
    else sessionStorage.removeItem(ONLY);
  } catch {
    // nowhere to keep it: the page opens on 全部群 again
  }
}

/**
 * 活动 in the new look: every group's events by day, a low card each (Ke Li 2026-12-26: 「不要用纯文本」).
 * It is the first page of the one bar (Ke Li 2026-12-26: 活动 / 排行榜 / 我的 / 管理), so what 群组 led with is
 * here too: what is owed and today's events as large cards to swipe. One's numbers are under 我的.
 */
export function SportEvents(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  // With 显示今天 on (Ke Li 2026-12-29) what is owed, today's large cards and 刚打完 are 今天's, and this
  // page is the plain list of everything coming, today's included, to look through and sign up from.
  const list = useAppearance().today;
  const [only, setOnly] = useState(keptOnly);
  const [offered, setOffered] = useState(() => offerKnown());
  const today = todayIs();
  const soon = weekEnd(today);
  const card = (c: Coming) => <EventCard key={c.g.home + c.e.code} {...c} today={today} />;
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      {!list && <InstallPrompt rally />}
      {!list && <SitePushPrompt onKnown={() => setOffered(true)} />}
      <Wait result={found}>
        {({ groups, left = [] }) => {
          const coming = comingOf(groups);
          // Today's are the large cards and nowhere else; a day without any has no large card.
          const now = list ? [] : [...eventsOf(groups, true), ...coming.filter((c) => c.e.date <= today)];
          const later = list ? coming : coming.filter((c) => c.e.date > today);
          // The menu of groups is over the list and narrows the list alone: the large cards above it stay.
          const mine = groups.filter((g) => !g.member.pending);
          const picks = mine.length > 1 && later.length > 0;
          const on = (picks && mine.find((g) => where(g) === only)) || null;
          const shown = on ? later.filter((c) => c.g === on) : later;
          const week = shown.filter((c) => c.e.date < soon);
          const after = shown.filter((c) => c.e.date >= soon);
          if (groups.length === 0) return <NoGroup me={props.me} />;
          return (
            <Together paths={now.flatMap(heroAsks)} known={list || offered}>
              {!list && <Owing bills={[...groups, ...left].filter((g) => g.member.unpaidCents > 0)} />}
              {now.length > 0 && <Heroes coming={now} today={today} />}
              <div class="ev-bar">
                {picks && (
                  <Picker
                    all
                    groups={mine}
                    on={on}
                    pick={(g) => {
                      const home = g && where(g);
                      keepOnly(home);
                      setOnly(home);
                    }}
                  />
                )}
                <NewEvent groups={groups} />
              </div>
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
              {(coming.length === 0 || (on && shown.length === 0)) && (
                <section class="card">
                  <p class="muted">
                    {on && now.some((c) => c.g === on) ? t("这个群最近没有别的活动。") : t("最近没有活动。")}
                  </p>
                </section>
              )}
              {/* What is over is one row further down (Ke Li 2026-12-28). */}
              <section class="card rs-own ph-entry">
                <div class="sp-rows">
                  <PastRow />
                </div>
              </section>
            </Together>
          );
        }}
      </Wait>
    </Screen>
  );
}
