import { AppleFirstTime } from "./SignIns";
import { PastRow } from "./past";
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
import { faceHue } from "../../sport";
import { t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { useAppearance } from "../../site";
import { SitePushPrompt } from "../../Push";
import { Carousel } from "../../Carousel";
import { GroupEdge, GroupTag, groupLook } from "../../groupMark";
import { Screen, type TabsAt, Wait } from "../RallyLook";
import { WHO_PEEK, WhoFace } from "../Member";
import { Arrow, CourtLines, Tick } from "../Today";

/** The device's own day, as the events' dates are written. */
export const todayIs = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const DAY_MS = 86_400_000;
/** The first day after the seven that start today: what 这一周 on 活动 and all of 今天 stop before. */
export const weekEnd = (today: string) =>
  new Date(Date.parse(`${today}T12:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10);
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

/**
 * A few of who is coming, on the card of an event one is on (Ke Li 2026-12-30). From the event's own answer,
 * so the list is shown to whom the event's page shows it: not before one has signed up.
 */
function Faces({ g, e }: Coming) {
  const [res] = useApi<MyEventResponse>(`${at(g, "/api/m/session")}/events/${e.id}`);
  const roster = (res.state === "ok" && res.data.event?.roster) || [];
  if (roster.length === 0) return null;
  return (
    <span class="sp-faces" aria-hidden="true">
      {roster.slice(0, WHO_PEEK).map((r, i) => (
        <span key={i} style={{ "--h": faceHue(r.friendOf ?? r.name) }}>
          <WhoFace r={faceOf(g, r)} />
        </span>
      ))}
    </span>
  );
}

/**
 * 球友也来 (Ke Li 2026-12-30): who of those one often plays with is signed up, before one signs up oneself
 * too. Their faces are here only until then: after it the card has the faces of the whole list.
 */
function Buddies({ g, e }: Coming) {
  const list = e.buddies ?? [];
  if (list.length === 0) return null;
  return (
    <span class="sp-buddies">
      {!e.signedUp && (
        <span class="sp-faces" aria-hidden="true">
          {list.map((b) => (
            <span key={b.name} style={{ "--h": faceHue(b.name) }}>
              <WhoFace r={faceOf(g, b)} />
            </span>
          ))}
        </span>
      )}
      <span>{t("{names} 也来", { names: list.map((b) => b.name).join(t("、")) })}</span>
    </span>
  );
}

/** The streets around the venue behind the card (venueMap.ts on the server); court lines where there is no map. */
function Streets({ e }: { e: HomeEvent }) {
  const [failed, setFailed] = useState(false);
  if (!e.map || failed) return <CourtLines />;
  return (
    <>
      <img class="sp-map" src={e.map} alt="" width="420" height="300" onError={() => setFailed(true)} />
      {/* A tap around the pin is the way there, as on the address on the event's page. */}
      <span class="sp-map-go" data-map="" />
    </>
  );
}

/**
 * An event of any group as a large block, as 今天 has it in a group (Today.tsx): in one's own look, the
 * group as an edge and a tag of its colour (groupMark.tsx). `full`, on Rally's 今天: with the streets around
 * the venue and who is coming.
 */
export function Hero({ g, e, today, running, full }: Coming & { today: string; running?: boolean; full?: boolean }) {
  const signup = useSignup({ g, e });
  const look = groupLook(colourOf(g));
  const onClick = (ev: MouseEvent) => {
    const onMap = ev.target instanceof Element && ev.target.closest("[data-map]");
    if (!onMap || !e.address) return signup.onClick(ev);
    ev.preventDefault();
    window.open(mapLink(e.address), "_blank", "noreferrer");
  };
  return (
    <>
      <a class={`sp-poster rs-hero`} style={look} href={at(g, `/e/${e.code}`)} rel="external" onClick={onClick}>
        <GroupEdge />
        {full ? <Streets key={e.map} e={e} /> : <CourtLines />}
        <span class="sp-poster-top">
          <span class={running ? "sp-chip td-running" : "sp-chip"}>
            {e.signedUp && !e.played && !running && <Tick />}
            {/* On 今天 (today.tsx): it has begun, and what goes on there is under the card. */}
            {running
              ? t("正在进行")
              : e.played
                ? t("刚打完")
                : e.signedUp
                  ? t("已报名")
                  : e.status === "open"
                    ? t("报名中")
                    : t("已截止")}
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
        {/* Today's own: the address whole, since venues of one name are several (Ke Li 2026-12-29). */}
        {(full || e.date === today) && !e.played && e.address && (
          <span class={full ? "sp-poster-where one" : "sp-poster-where"}>{e.address}</span>
        )}
        {!running && !e.played && <Buddies g={g} e={e} />}
        <span class="sp-poster-foot">
          <GroupTag name={g.name} />
          {/* Under way or over, the list itself is right under the card (today.tsx Live). */}
          {full && e.signedUp && !running && !e.played && e.id && onThisSite(g) && <Faces g={g} e={e} />}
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
 * An event of 活动, as a low card: the date as a block of one's own look. Its group is the edge and the
 * tag (groupMark.tsx).
 */
export function EventCard({ g, e, today }: Coming & { today: string }) {
  const day = e.date === today ? t("今天") : md(e.date);
  const whose = (
    <small>
      <GroupTag name={g.name} />
      {elsewhere(e) && `${elsewhere(e)} · `}
      {t("{n} 人", { n: e.headcount })}
      {e.buddies?.[0] && <b class="ec-buddy">{t("{names} 也来", { names: e.buddies[0].name })}</b>}
    </small>
  );
  const what = e.title || e.location;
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
 * 活动 in the new look: every group's events by day, a low card each (Ke Li 2026-12-26: 「不要用纯文本」).
 * It is the first page of the one bar (Ke Li 2026-12-26: 活动 / 排行榜 / 我的 / 管理), so what 群组 led with is
 * here too: what is owed and today's events as large cards to swipe. One's numbers are under 我的.
 */
export function SportEvents(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  // With 显示今天 on (Ke Li 2026-12-29) what is owed, today's large cards and 刚打完 are 今天's, and this
  // page is the plain list of everything coming, today's included, to look through and sign up from.
  const list = useAppearance().today;
  const today = todayIs();
  const soon = weekEnd(today);
  const card = (c: Coming) => <EventCard key={c.g.home + c.e.code} {...c} today={today} />;
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      {!list && <InstallPrompt rally />}
      {!list && <SitePushPrompt />}
      <Wait result={found}>
        {({ groups, left = [] }) => {
          const coming = comingOf(groups);
          // Today's are the large cards and nowhere else; a day without any has no large card.
          const now = list ? [] : [...eventsOf(groups, true), ...coming.filter((c) => c.e.date <= today)];
          const later = list ? coming : coming.filter((c) => c.e.date > today);
          const week = later.filter((c) => c.e.date < soon);
          const after = later.filter((c) => c.e.date >= soon);
          if (groups.length === 0) return <NoGroup me={props.me} />;
          return (
            <>
              {!list && <Owing bills={[...groups, ...left].filter((g) => g.member.unpaidCents > 0)} />}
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
              {/* What is over is one row further down (Ke Li 2026-12-28). */}
              <section class="card rs-own ph-entry">
                <div class="sp-rows">
                  <PastRow />
                </div>
              </section>
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
