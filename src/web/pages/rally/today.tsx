import type { HomeEvent, HomeGroup, RallyMe } from "../../../shared/rallyTypes";
import { Together } from "../../Together";
import { useEffect, useState } from "preact/hooks";
import type { MyEventResponse } from "../../../shared/types";
import { CalorieRow } from "../../Calories";
import { CourtsLine } from "../../events";
import { CourtQueue } from "../../heavy";
import { refreshAll, useApi } from "../../hooks";
import { InstallPrompt } from "../../Install";
import { PutAwayRow } from "../../JustPlayed";
import { chosenLang, dayAhead, t } from "../../lang";
import { LikeRow } from "../../Likes";
import { SitePushPrompt, offerKnown } from "../../Push";
import { SportFaces } from "../Member";
import { SOON_TAB } from "../../AppTabs";
import { RALLY, Screen, type TabsAt, Wait } from "../RallyLook";
import { More, Partial, at, md, useGroups, weekday } from "./common";
import { yearAsks } from "./mine";
import { TopNotices } from "./notices";
import { Progress } from "./progress";
import {
  type Coming,
  EventCard,
  Hero,
  NoGroup,
  Owing,
  comingOf,
  faceOf,
  heroAsks,
  onThisSite,
  playedOf,
  todayIs,
  weekEnd,
} from "./sport";

/** Re-drawn every half minute: an event that starts while the page is open turns to 进行中 by itself. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Under way: it has begun, by its own group's clock, and is not over (the answer has only events not yet over). */
const begun = (e: HomeEvent, now: number) => !e.played && !!e.startAt && Date.parse(e.startAt) <= now;

/**
 * What the event's own page shows of an event under way or just played, here on 今天 (Ke Li 2026-12-29:
 * 「活动开始了之后，我直接在那个今天里面就可以看，我就不用点那个二级菜单了」): the courts booked, who is there
 * and 球场排队 while it runs; 卡路里, 点赞 and 收进历史活动 after. They are the event page's own parts, asking
 * the group's own server, so the two can't drift apart.
 */
function Live({ g, e }: Coming) {
  const base = at(g, "/api/m/session");
  const [res, reload] = useApi<MyEventResponse>(`${base}/events/${e.id}`);
  const mine = res.state === "ok" ? res.data.event : null;
  if (!mine) return null;
  const roster = mine.roster?.map((r) => faceOf(g, r));
  const after = () => {
    reload();
    refreshAll();
  };
  return (
    <section class="card ev-card td-live">
      <div class="ev-main">
        {!e.played && mine.courts?.length > 0 && <CourtsLine courts={mine.courts} />}
        {!e.played && roster && roster.length > 0 && (
          <SportFaces
            eventId={`today-${g.home}-${mine.id}`}
            roster={roster}
            open={false}
            start={mine.startTime}
            end={mine.endTime}
            mine={mine.selfSignedUp ? (mine.myStay ?? null) : null}
          />
        )}
        {!e.played && mine.queue && <CourtQueue base={base} e={mine} onChange={reload} />}
        {e.played && (
          <>
            <div class="td-acts">
              <CalorieRow base={base} e={mine} onChange={reload} compact />
              <LikeRow base={base} e={mine} onChange={reload} compact />
            </div>
            <PutAwayRow base={base} e={mine} onChange={after} />
          </>
        )}
      </div>
    </section>
  );
}

/** 12月29日 周二 */
const longDay = (date: string) =>
  `${new Intl.DateTimeFormat(chosenLang(), { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))} ${weekday(date)}`;
/** When the next event is: 明天, 后天 or its date. A weekday alone read as the day just gone (Ke Li 2026-12-30). */
const nextIs = (date: string, today: string) => {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days === 1) return t("下一场在明天");
  if (days === 2) return t("下一场在后天");
  return t("下一场 {day}", { day: dayAhead(date, today) });
};

/** The day after, as the events' dates are written. */
const dayAfter = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The next event one is on within seven days, or else the soonest to sign up for, and all of those. */
function weekOf(coming: Coming[], today: string) {
  const week = coming.filter((c) => c.e.date < weekEnd(today));
  const free = week.filter((c) => !c.e.signedUp && c.e.status === "open");
  return { free, next: week.find((c) => c.e.signedUp) ?? free[0] };
}

/**
 * A day with nothing on, which most days are: the next event one is on within seven days as the large card
 * (on none, the soonest to sign up for), one's 出勤, and a few to sign up for. What is further off is on
 * 活动 alone, and the cards say the day themselves, so no calendar (Ke Li 2026-12-30).
 */
function Quiet({ groups, coming, today }: { groups: HomeGroup[]; coming: Coming[]; today: string }) {
  const { free, next } = weekOf(coming, today);
  const open = free.filter((c) => c !== next).slice(0, 3);
  if (!next)
    return (
      <>
        <section class="card td-none">
          <p>{t("这七天没有活动")}</p>
          <a class="button" href={RALLY.events}>
            {t("看全部活动")}
          </a>
        </section>
        <Progress groups={groups} today={today} />
      </>
    );
  return (
    <>
      <div class="td-quiet">
        <p>{t("今天没有活动")}</p>
        <small>
          {longDay(today)} · {nextIs(next.e.date, today)}
        </small>
      </div>
      <h2 class="sp-sec">{t("下一场")}</h2>
      <div class="td-stack">
        <Hero {...next} today={today} />
      </div>
      <Progress groups={groups} today={today} />
      {open.length > 0 && (
        <>
          <h2 class="sp-sec td-sec">
            {t("七天内可以报名")}
            <a href={RALLY.events}>{t("全部活动")}</a>
          </h2>
          <div class="ec-list">
            {open.map((c) => (
              <EventCard key={c.g.home + c.e.code} {...c} today={today} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/**
 * The first tab (AppTabs.tsx SOON_TAB) for who turned it on (Ke Li 2026-12-29: 「今天那栏就应该是今天的几个大活动卡片」):
 * what is owed, then today's events of every group as large cards one under the other, one's own first.
 * One under way or just played shows what its own page would, right here. 活动 is then the plain list.
 * Tomorrow's are under today's, the same cards (Ke Li 2026-12-31: 「一些活动是早上的，我今天就要看到，才知道明早去不去」).
 */
export function TodayPage(props: { me: RallyMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const now = useNow();
  const [offered, setOffered] = useState(() => offerKnown());
  return (
    <Screen title={t(SOON_TAB)} tabs={props.tabs}>
      <InstallPrompt rally />
      <SitePushPrompt onKnown={() => setOffered(true)} />
      <Wait result={found}>
        {({ groups, left = [], partial, more }) => {
          if (groups.length === 0 && !partial) return <NoGroup me={props.me} />;
          const coming = comingOf(groups);
          const todays = coming.filter((c) => c.e.date <= today);
          const live = todays.filter((c) => c.e.signedUp && begun(c.e, now));
          const rest = todays.filter((c) => !live.includes(c));
          // Under way first, then what was just played, then the rest of the day: one's own before the others.
          const cards = [
            ...live,
            ...playedOf(groups),
            ...rest.filter((c) => c.e.signedUp),
            ...rest.filter((c) => !c.e.signedUp),
          ];
          const tomorrow = dayAfter(today);
          const next = coming.filter((c) => c.e.date === tomorrow);
          const morrow = [...next.filter((c) => c.e.signedUp), ...next.filter((c) => !c.e.signedUp)];
          const shown = [...cards, ...morrow];
          const large = shown.length > 0 ? shown : [weekOf(coming, today).next].filter((c) => !!c);
          const day = (date: string) => `${md(date)} ${weekday(date)}`;
          return (
            // The faces on the large card, what goes on at an event and one's numbers are each asked for.
            <Together paths={[...large.flatMap(heroAsks), ...yearAsks(groups, false)]} known={offered}>
              {partial && <Partial />}
              <TopNotices groups={groups} large />
              <Owing bills={[...groups, ...left].filter((g) => g.member.unpaidCents > 0)} />
              {shown.length > 0 ? (
                <>
                  <h2 class="sp-sec td-day">{t("今天 · {day}", { day: day(today) })}</h2>
                  {cards.length === 0 && <p class="muted td-empty">{t("今天没有活动")}</p>}
                  <div class="td-stack">
                    {cards.map((c) => {
                      const running = live.includes(c);
                      const below = (running || !!c.e.played) && onThisSite(c.g) && !!c.e.id;
                      return (
                        <div key={c.g.home + c.e.code} class="td-one">
                          <Hero {...c} today={today} running={running} below={below} />
                          {below && <Live {...c} />}
                        </div>
                      );
                    })}
                  </div>
                  {morrow.length > 0 && (
                    <>
                      <h2 class="sp-sec td-day">{t("明天 · {day}", { day: day(tomorrow) })}</h2>
                      <div class="td-stack">
                        {morrow.map((c) => (
                          <div key={c.g.home + c.e.code} class="td-one">
                            <Hero {...c} today={today} />
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <Progress groups={groups} today={today} />
                </>
              ) : coming.length > 0 ? (
                <Quiet groups={groups} coming={coming} today={today} />
              ) : (
                <>
                  {!partial && (
                    <section class="card">
                      <p class="muted">{t("最近没有活动。")}</p>
                    </section>
                  )}
                  <Progress groups={groups} today={today} />
                </>
              )}
              {!!more && <More n={more} />}
            </Together>
          );
        }}
      </Wait>
    </Screen>
  );
}
