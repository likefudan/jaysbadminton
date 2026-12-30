import { useEffect, useState } from "preact/hooks";
import type { MyEventResponse } from "../../../shared/types";
import { CalorieRow } from "../../Calories";
import { CourtsLine } from "../../events";
import { CourtQueue } from "../../heavy";
import { refreshAll, useApi } from "../../hooks";
import { InstallPrompt } from "../../Install";
import { PutAwayRow } from "../../JustPlayed";
import { t } from "../../lang";
import { LikeRow } from "../../Likes";
import { SitePushPrompt } from "../../Push";
import { SportFaces } from "../Member";
import { RALLY, Screen, type TabsAt, Wait } from "../RallyLook";
import { type HomeEvent, type HomeGroup, type HomeMe, at, md, useGroups, weekday } from "./common";
import { Progress } from "./progress";
import {
  type Coming,
  DAY_MS,
  EventCard,
  Hero,
  NoGroup,
  Owing,
  comingOf,
  faceOf,
  onThisSite,
  playedOf,
  todayIs,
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
            <CalorieRow base={base} e={mine} onChange={reload} />
            <LikeRow base={base} e={mine} onChange={reload} />
            <PutAwayRow base={base} e={mine} onChange={after} />
          </>
        )}
      </div>
    </section>
  );
}

/** The seven days from today, each with a mark when something is on: one's own filled, another's a ring. */
function Week({ coming, today }: { coming: Coming[]; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + i * DAY_MS).toISOString().slice(0, 10),
  );
  return (
    <ol class="td-week" aria-label={t("这一周")}>
      {days.map((d) => {
        const on = coming.filter((c) => c.e.date === d);
        const cls = d === today ? "on" : on.some((c) => c.e.signedUp) ? "mine" : on.length > 0 ? "has" : "";
        return (
          <li key={d} class={cls}>
            <small>{weekday(d)}</small>
            <b>{Number(d.slice(8))}</b>
            {on.length > 0 && <span class="sr-only">{t("{n} 场活动", { n: on.length })}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A day with nothing on, which most days are: the week ahead at a glance, the next event one is on as
 * the large card (on none, the soonest to sign up for), one's 出勤, and a few to sign up for. The whole
 * list is 活动, one tab away.
 */
function Quiet({ groups, coming, today }: { groups: HomeGroup[]; coming: Coming[]; today: string }) {
  const free = coming.filter((c) => !c.e.signedUp && c.e.status === "open");
  const next = coming.find((c) => c.e.signedUp) ?? free[0];
  const open = free.filter((c) => c !== next).slice(0, 3);
  return (
    <>
      <Week coming={coming} today={today} />
      <p class="td-none">{t("今天没有活动")}</p>
      {next && (
        <>
          <h2 class="sp-sec">{t("下一场")}</h2>
          <div class="td-stack">
            <Hero {...next} today={today} full />
          </div>
        </>
      )}
      <Progress groups={groups} today={today} />
      {open.length > 0 && (
        <>
          <h2 class="sp-sec td-sec">
            {t("可以报名")}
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
 * 今天, a tab of its own for who turned 显示今天 on (Ke Li 2026-12-29: 「今天那栏就应该是今天的几个大活动卡片」):
 * what is owed, then today's events of every group as large cards one under the other, one's own first.
 * One under way or just played shows what its own page would, right here. 活动 is then the plain list.
 */
export function TodayPage(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const now = useNow();
  return (
    <Screen title={`${t("今天")} · ${md(today)} ${weekday(today)}`} tabs={props.tabs} bare>
      <InstallPrompt rally />
      <SitePushPrompt />
      <Wait result={found}>
        {({ groups, left = [] }) => {
          if (groups.length === 0) return <NoGroup me={props.me} />;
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
          return (
            <>
              <Owing bills={[...groups, ...left].filter((g) => g.member.unpaidCents > 0)} />
              {cards.length > 0 ? (
                <>
                  <div class="td-stack">
                    {cards.map((c) => {
                      const running = live.includes(c);
                      return (
                        <div key={c.g.home + c.e.code} class="td-one">
                          <Hero {...c} today={today} running={running} full />
                          {(running || c.e.played) && onThisSite(c.g) && c.e.id && <Live {...c} />}
                        </div>
                      );
                    })}
                  </div>
                  <Progress groups={groups} today={today} />
                </>
              ) : coming.length > 0 ? (
                <Quiet groups={groups} coming={coming} today={today} />
              ) : (
                <>
                  <section class="card">
                    <p class="muted">{t("最近没有活动。")}</p>
                  </section>
                  <Progress groups={groups} today={today} />
                </>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
