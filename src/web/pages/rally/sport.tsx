import {
  Chevron,
  type HomeEvent,
  type HomeGroup,
  type HomeMe,
  ROLES,
  at,
  byTime,
  colourOf,
  elsewhere,
  enter,
  initial,
  md,
  money,
  named,
  useGroups,
  weekday,
} from "./common";
import { useState } from "preact/hooks";
import { useApi } from "../../hooks";
import { capApp, openAppJoin } from "../../native";
import { chosenLang, t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { SitePushPrompt } from "../../Push";
import { Carousel } from "../../Carousel";
import { useEventCards } from "../../eventCards";
import { weekStreak } from "../../../shared/streak";
import { Screen, type TabsAt, Wait } from "../RallyLook";
import { Arrow, CourtLines, Stat, Tick } from "../Today";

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
export const comingOf = (groups: HomeGroup[]): Coming[] =>
  groups
    .filter((g) => !g.member.pending)
    .flatMap((g) => g.events.map((e) => ({ g, e })))
    .sort((a, b) => byTime(a.e, b.e));

/** What a row says of an event at its end: signed up, or the way to. */
export const Act = ({ e }: { e: HomeEvent }) =>
  e.signedUp ? (
    <span class="rs-chip ok">{t("已报名")}</span>
  ) : e.status === "open" ? (
    <span class="rs-do">{t("报名")}</span>
  ) : (
    <span class="rs-chip">{t("已截止")}</span>
  );

/** An event of any group as a large block, as 今天 has it in a group (Today.tsx), in its group's colour. */
export function Hero({ g, e, today }: Coming & { today: string }) {
  return (
    <a class="sp-poster rs-hero" style={{ "--g": colourOf(g) }} href={at(g, `/e/${e.code}`)} rel="external">
      <CourtLines />
      <span class="sp-poster-top">
        <span class="sp-chip">
          {e.signedUp && <Tick />}
          {e.signedUp ? t("已报名") : e.status === "open" ? t("报名中") : t("已截止")}
        </span>
        <span class="sp-kicker">{named(g.name)}</span>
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
        <span>{t("{n} 人", { n: e.headcount })}</span>
        <span class="sp-go">
          {e.signedUp || e.status !== "open" ? t("查看") : t("报名")}
          <Arrow />
        </span>
      </span>
    </a>
  );
}

/** How many events 群组 shows as large cards; the rest are behind the last card, in 活动. */
export const LARGE = 6;
/** The coming events as large cards to swipe through, the soonest first. */
export function Heroes({ coming, today }: { coming: Coming[]; today: string }) {
  const rest = coming.length - LARGE;
  return (
    <Carousel label={t("接下来的活动")}>
      {coming.slice(0, LARGE).map((c) => (
        <Hero key={c.g.home + c.e.code} {...c} today={today} />
      ))}
      {rest > 0 && (
        <a class="sp-poster rs-rest" href="/groups/events">
          <CourtLines />
          <span class="sp-poster-when">
            +{rest}
            <small>{t("场活动")}</small>
          </span>
          <span class="sp-poster-foot">
            <span class="sp-go">
              {t("全部活动")}
              <Arrow />
            </span>
          </span>
        </a>
      )}
    </Carousel>
  );
}

/**
 * An event of 活动, as a low card, in the way picked under 我的 (eventCards.ts): the date as a block
 * of its group's colour, or the large card made small, in colour once one has signed up.
 */
export function EventCard({ g, e, today, poster }: Coming & { today: string; poster: boolean }) {
  const day = e.date === today ? t("今天") : md(e.date);
  const whose = (
    <small>
      <i class="rs-dot" />
      {named(g.name)}
      {elsewhere(e) && ` ·${elsewhere(e)}`} · {t("{n} 人", { n: e.headcount })}
    </small>
  );
  const what = e.title || e.location;
  return poster ? (
    <a
      class={e.signedUp ? "ec ec-post on" : "ec ec-post"}
      style={{ "--g": colourOf(g) }}
      href={at(g, `/e/${e.code}`)}
      rel="external"
    >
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
    <a class="ec ec-cal" style={{ "--g": colourOf(g) }} href={at(g, `/e/${e.code}`)} rel="external">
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
}

/** With one group only, its own figures, as its 今天 has them: Rally is then that group's app. */
export function OwnFigures({ g, today }: { g: HomeGroup; today: string }) {
  const local = g.home.startsWith(`${location.origin}/`) || g.home.startsWith("/");
  const [res] = useApi<{ activity: { date: string; status: string }[] }>(
    local && !capApp() ? at(g, "/api/m/session/profile") : "",
  );
  if (res.state !== "ok") return null;
  const came = res.data.activity.filter((a) => a.status === "done").map((a) => a.date);
  return (
    <div class="sp-trio">
      <Stat
        value={came.filter((d) => d.slice(0, 7) === today.slice(0, 7)).length}
        unit={t("次")}
        label={t("本月出勤")}
        icon={<path d="M5 12.5l4.5 4.5L19 7.5" />}
      />
      <Stat
        value={weekStreak(came, today)}
        unit={t("周")}
        label={t("连续出勤")}
        icon={
          <path d="M12 3c1 3.5 4.5 5 4.5 9.2A4.5 4.5 0 0 1 12 17a4.500 4.500 0 0 1-4.500-4.800c0-1.700.8-2.700 1.700-3.700.3 1.300 1 2 1.800 2.200C10.500 8 11 5.500 12 3zM7.500 20.500h9" />
        }
      />
      <Stat
        value={came.filter((d) => d.slice(0, 4) === today.slice(0, 4)).length}
        unit={t("次")}
        label={t("今年出勤")}
        icon={<path d="M5 20V11M12 20V4M19 20v-6" />}
      />
    </div>
  );
}

export const joinGroup = (e: Event) => {
  // The app has its own page for it, with the phone's scanner.
  if (!capApp()) return;
  e.preventDefault();
  openAppJoin();
};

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

/**
 * 群组 in the new look. The coming events of every group are large cards to swipe through, the soonest
 * first (Ke Li 2026-12-26: 「我只能看到一个活动，但是有可能有很多活动」); beyond six they are in 活动.
 * With one group the page is that group's: its name as the title and its figures.
 * With more, the groups are a list, today's and the ones opened lately first.
 */
export function SportGroups(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const groups = found.state === "ok" ? found.data.groups : [];
  const only = groups.length === 1 && !groups[0]!.member.pending ? groups[0]! : null;
  const date = new Intl.DateTimeFormat(chosenLang(), { month: "long", day: "numeric", weekday: "short" }).format(
    new Date(),
  );
  return (
    <Screen title={t("群组")} heading={only ? named(only.name) : undefined} eyebrow={date} tabs={props.tabs} bare>
      <InstallPrompt rally />
      <SitePushPrompt />
      <Wait result={found}>
        {({ groups }) => {
          const coming = comingOf(groups);
          const order = lately();
          const rank = (g: HomeGroup) => {
            const at = order.indexOf(new URL(g.home, location.origin).href.replace(/\/$/, ""));
            return (g.events.some((e) => e.date === today) ? 0 : 1000) + (at < 0 ? 500 : at);
          };
          const listed = groups.map((g, i) => [g, rank(g), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
          const bills = groups.filter((g) => g.member.unpaidCents > 0);
          return (
            <>
              <Owing bills={bills} />
              {coming.length > 0 && <Heroes coming={coming} today={today} />}
              {only && (
                <>
                  <OwnFigures g={only} today={today} />
                  {coming.length === 0 && (
                    <section class="card">
                      <p class="muted">{t("最近没有活动。")}</p>
                    </section>
                  )}
                  <a class="rs-row rs-enter" href={at(only, "/me")} rel="external" onClick={enter(only)}>
                    <span class="rs-x">
                      <strong>{t("进入 {name}", { name: named(only.name) })}</strong>
                      <small>{t("排行榜、我的数据、付款")}</small>
                    </span>
                    <Chevron />
                  </a>
                </>
              )}
              {!only && groups.length > 0 && (
                <>
                  <h2 class="sp-sec rs-sec">
                    {t("群组")} · {groups.length}
                  </h2>
                  <div class="sp-rows">
                    {listed.map(([g]) => {
                      const m = g.member;
                      const next = m.pending ? undefined : [...g.events].sort(byTime)[0];
                      const role = ROLES[m.role] ? t(ROLES[m.role]!) : "";
                      return (
                        <div key={g.home} class="rs-row rs-g" style={{ "--g": colourOf(g) }}>
                          <span class="rs-face">{initial(named(g.name))}</span>
                          <span class="rs-x">
                            <a class="hub-go" href={at(g, "/me")} rel="external" onClick={enter(g)}>
                              <strong>{named(g.name)}</strong>
                            </a>
                            <small>
                              {m.pending
                                ? t("已申请，等群主审核")
                                : [
                                    next
                                      ? `${dayWord(next.date, today)} ${next.startTime}${elsewhere(next)}`
                                      : t("最近没有活动"),
                                    role,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </small>
                          </span>
                          {m.pending ? (
                            <span class="rs-chip">{t("等待审核")}</span>
                          ) : next?.signedUp ? (
                            <span class="rs-chip ok">{t("已报名")}</span>
                          ) : next?.status === "open" ? (
                            <span class="rs-chip open">{t("报名中")}</span>
                          ) : null}
                          {role && !m.pending && (
                            <a class="rs-chip rs-mng" href={at(g, "/admin/google")} rel="external">
                              {t("管理")}
                            </a>
                          )}
                          <Chevron />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {!only && groups.length > 0 && (
                <a class="rs-row rs-enter rs-add" href="/groups/join" onClick={joinGroup}>
                  <span class="rs-x">
                    <strong>{t("加群")}</strong>
                  </span>
                  <Chevron />
                </a>
              )}
              {groups.length === 0 && (
                <section class="card">
                  <h2>{t("还没有找到你加入的群")}</h2>
                  <p class="muted">
                    {t("点「加群」填群号，或者扫群的二维码。用这个账号（{email}）加入以后，群和活动就会出现在这里。", {
                      email: props.me.email,
                    })}
                  </p>
                  <a class="button block hub-add" href="/groups/join" onClick={joinGroup}>
                    {t("加群")}
                  </a>
                </section>
              )}
              {only && (
                <a class="rs-join" href="/groups/join" onClick={joinGroup}>
                  <span aria-hidden="true">＋</span>
                  {t("加入别的群")}
                </a>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

/** 活动 in the new look: every group's events by day, a low card each (Ke Li 2026-12-26: 「不要用纯文本」). */
export function SportEvents(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10);
  const poster = useEventCards() === "poster";
  const card = (c: Coming) => <EventCard key={c.g.home + c.e.code} {...c} today={today} poster={poster} />;
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      <Wait result={found}>
        {({ groups }) => {
          const coming = comingOf(groups);
          const week = coming.filter((c) => c.e.date < soon);
          const after = coming.filter((c) => c.e.date >= soon);
          return coming.length ? (
            <>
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
            </>
          ) : (
            <section class="card">
              <p class="muted">{t("最近没有活动。")}</p>
            </section>
          );
        }}
      </Wait>
    </Screen>
  );
}
