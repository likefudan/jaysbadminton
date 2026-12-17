import type { ComponentChildren } from "preact";
import { dollars } from "../../shared/settle";
import { weekStreak } from "../../shared/streak";
import { toPacific } from "../../shared/time";
import type { HomeResponse, MeResponse, MemberProfile, MyEvent, MyEventsResponse } from "../../shared/types";
import { AppBadge } from "../badge";
import { Empty, Load, Page } from "../components";
import { friendCount, mineStatus, monthDay } from "../events";
import { useApi } from "../hooks";
import { currentLang, t, weekdayOf } from "../i18n";
import { JustPlayedCard, JustPlayedStrip, jpMock, justPlayedOf } from "../JustPlayed";
import { LotteryCard } from "../Lottery";
import { PushPrompt } from "../Push";
import { clock } from "../Stay";

const BASE = "/api/m/session";
const DAY = 86_400_000;

const byTime = (a: MyEvent, b: MyEvent) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`);
/** On the list themselves, with friends under them, or brought by someone. */
const onIt = (e: MyEvent) => e.selfSignedUp || friendCount(e) > 0 || !!e.broughtBy;
const dayNumber = (date: string) => Date.parse(`${date}T12:00:00Z`) / DAY;

/**
 * 今天 (方案 C, Ke Li 2026-12-15): the first tab in the new look. What a member opens the app
 * for, at a glance: the next event they are on (or the next one to sign up for), how they are
 * doing this month, what they still owe, and what else is open. Everything here is also under
 * 活动, 排行榜 and 我的; this page only gathers it.
 */
export function Today() {
  const [me] = useApi<MeResponse>(`${BASE}/me`);
  const [events, reload] = useApi<MyEventsResponse>(`${BASE}/events`);
  const [profile] = useApi<MemberProfile>(`${BASE}/profile`);
  const [home] = useApi<HomeResponse>("/api/public/home");
  return (
    <Page title={t("今天")} bare oneColumn>
      <Load result={me}>
        {(m) => (
          <>
            {!m.active && (
              <p class="hint">{t("你的账号已停用，不能再报名活动。如果还有没付清的费用，可以在下面继续付款。")}</p>
            )}
            {m.active && <PushPrompt base={BASE} home="/me" memberId={m.id} />}
            <LotteryCard base={BASE} />
            <Load result={events}>
              {(r) => (
                <Body
                  me={m}
                  events={r.events}
                  reload={reload}
                  profile={profile.state === "ok" ? profile.data : null}
                  home={home.state === "ok" ? home.data : null}
                />
              )}
            </Load>
          </>
        )}
      </Load>
    </Page>
  );
}

function Body(props: {
  me: MeResponse;
  events: MyEvent[];
  reload: () => void;
  profile: MemberProfile | null;
  home: HomeResponse | null;
}) {
  const played = justPlayedOf(props.events);
  const mock = jpMock();
  const now = toPacific(new Date());
  const ahead = (e: MyEvent) => e.date > now.date || (e.date === now.date && e.endTime > now.time);
  const mine = props.events
    .filter((e) => onIt(e) && (e.status === "open" || e.status === "closed") && ahead(e))
    .sort(byTime);
  const open = props.events.filter((e) => e.status === "open" && !onIt(e)).sort(byTime);
  const next = mine[0] ?? open[0];
  const more = open.filter((e) => e !== next);
  const owing = props.events.filter((e) => e.payment && e.payment.status !== "paid");
  return (
    <div class="sp-today">
      <AppBadge count={owing.length} />
      {mock === "A" &&
        played.map((e) => <JustPlayedCard key={e.id} base={BASE} e={e} onChange={props.reload} />)}
      {mock === "C" && played.map((e) => <JustPlayedStrip key={e.id} e={e} />)}
      {/* Two halves side by side on a wide screen (a computer), one after the other on a phone. */}
      <div class="sp-half">
        {mock === "B" && played[0] ? (
          <Poster e={played[0]} today={now.date} signedUp played />
        ) : next ? (
          <Poster e={next} today={now.date} signedUp={next === mine[0]} />
        ) : (
          <Empty>{t("暂时没有活动")}</Empty>
        )}
        <Numbers me={props.me} today={now.date} profile={props.profile} home={props.home} />
      </div>
      {(owing.length > 0 || more.length > 0) && (
        <div class="sp-half">
          {owing.length > 0 && <Owing events={owing} />}
          {more.length > 0 && (
            <>
              <h2 class="sp-h2">
                {t("可以报名")}
                <a href="/me">{t("全部活动")}</a>
              </h2>
              <div class="sp-minis">
                {more.map((e) => (
                  <a class="sp-mini" key={e.id} href={`/e/${e.code}`}>
                    <span class="sp-mini-date">
                      <b>{monthDay(e.date)}</b>
                      <small>{weekdayOf(e.date)}</small>
                    </span>
                    <span class="sp-mini-what">
                      <b>{e.title || e.location}</b>
                      <small>
                        {clock(e.startTime)}
                        {e.title && ` · ${e.location}`} · {t("共 {n} 人", { n: e.headcount })}
                      </small>
                    </span>
                  </a>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** 今天 / 明天 / 后天, the weekday within a week, else the date. English has no word for 后天. */
function dayWord(date: string, today: string): { big: string; small: string } {
  const diff = Math.round(dayNumber(date) - dayNumber(today));
  if (diff === 0) return { big: t("今天"), small: "" };
  if (diff === 1) return { big: t("明天"), small: "" };
  if (diff === 2 && currentLang() !== "en") return { big: t("后天"), small: "" };
  if (diff > 0 && diff < 7) return { big: weekdayOf(date), small: monthDay(date) };
  return { big: monthDay(date), small: weekdayOf(date) };
}

/** The next event as one big block of the group's colour: when, what, where, how many, and the way in. */
function Poster(props: { e: MyEvent; today: string; signedUp: boolean; played?: boolean }) {
  const e = props.e;
  const day = dayWord(e.date, props.today);
  const status = props.played ? { label: t("刚打完") } : props.signedUp ? mineStatus(e) : null;
  const names = (e.roster ?? []).filter((r) => !r.friendOf).map((r) => r.name);
  return (
    <a class="sp-poster" href={`/e/${e.code}`}>
      <CourtLines />
      <span class="sp-poster-top">
        <span class="sp-chip">
          {status && <Tick />}
          {status?.label ?? t("报名中")}
        </span>
        <span class="sp-kicker">{props.played ? t("点个赞 · 读取卡路里") : t("下一场")}</span>
      </span>
      <span class="sp-poster-when">
        {day.big}
        <small>
          {day.small && `${day.small} `}
          {clock(e.startTime)}
        </small>
      </span>
      <span class="sp-poster-what">
        {e.title || e.location}
        {e.title && ` · ${e.location}`}
      </span>
      <span class="sp-poster-foot">
        {names.length > 0 && (
          <span class="sp-faces" aria-hidden="true">
            {names.slice(0, 4).map((n) => (
              <i key={n}>{[...n][0]?.toUpperCase()}</i>
            ))}
          </span>
        )}
        <span>{t("共 {n} 人", { n: e.headcount })}</span>
        <span class="sp-go">
          {props.signedUp ? t("详情") : t("报名")}
          <Arrow />
        </span>
      </span>
    </a>
  );
}

/**
 * Three numbers: times they came this month, weeks in a row, and their place on this month's
 * 出勤榜 when they are on the list shown (else the year's count). From what 个人信息 and 排行榜
 * already load; a dash until it is here.
 */
function Numbers(props: { me: MeResponse; today: string; profile: MemberProfile | null; home: HomeResponse | null }) {
  const came = props.profile?.activity.filter((a) => a.status === "done").map((a) => a.date) ?? null;
  const month = came?.filter((d) => d.slice(0, 7) === props.today.slice(0, 7)).length;
  const year = came?.filter((d) => d.slice(0, 4) === props.today.slice(0, 4)).length;
  const streak = came && weekStreak(came, props.today);
  const board = props.home?.leaderboard;
  const place = board?.boards.includes("attendance")
    ? board.monthly.attendance.find((x) => x.name === props.me.username)?.rank
    : undefined;
  return (
    <div class="sp-trio">
      <Stat value={month} unit={t("次")} label={t("本月出勤")} icon={<path d="M5 12.5l4.5 4.5L19 7.5" />} />
      <Stat
        value={streak}
        unit={t("周")}
        label={t("连续出勤")}
        icon={
          <path d="M12 3c1 3.5 4.5 5 4.5 9.200A4.5 4.5 0 0 1 12 17a4.5 4.5 0 0 1-4.5-4.800c0-1.7.8-2.7 1.7-3.7.3 1.3 1 2 1.8 2.200C10.5 8 11 5.5 12 3zM7.5 20.500h9" />
        }
      />
      {place ? (
        <Stat
          value={`#${place}`}
          unit=""
          label={t("本月出勤榜")}
          href="/me/boards"
          icon={
            <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4.500a2.5 2.5 0 0 0 2.6 3.600M17 6h2.500a2.5 2.5 0 0 1-2.6 3.600M12 14v3.500M8.5 20.500h7" />
          }
        />
      ) : (
        <Stat value={year} unit={t("次")} label={t("今年出勤")} icon={<path d="M5 20V11M12 20V4M19 20v-6" />} />
      )}
    </div>
  );
}

function Stat(props: {
  value: number | string | null | undefined;
  unit: string;
  label: string;
  icon: ComponentChildren;
  href?: string;
}) {
  const inner = (
    <>
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        {props.icon}
      </svg>
      <b>
        {props.value ?? "–"}
        {props.value != null && props.unit && <small>{props.unit}</small>}
      </b>
      <span>{props.label}</span>
    </>
  );
  return props.href ? (
    <a class="sp-num" href={props.href}>
      {inner}
    </a>
  ) : (
    <div class="sp-num">{inner}</div>
  );
}

/** What they still owe, on a dark card: one event names it and who to pay; more than one, how many. */
function Owing(props: { events: MyEvent[] }) {
  const due = props.events.reduce((sum, e) => sum + Math.max(0, e.payment!.amountCents - e.payment!.paidCents), 0);
  const one = props.events.length === 1 ? props.events[0]! : null;
  return (
    <a class="sp-owing" href={one ? `/e/${one.code}` : "/me"}>
      <span class="sp-owing-what">
        <b>${dollars(due)}</b>
        <small>
          {one
            ? t("待付款 · {what} · 付给 {name}", {
                what: `${monthDay(one.date)} ${one.title || one.location}`,
                name: one.payment!.payeeName,
              })
            : t("{n} 场活动待付款", { n: props.events.length })}
        </small>
      </span>
      <span class="sp-owing-go">{t("去付款")}</span>
    </a>
  );
}

const Tick = () => (
  <svg
    viewBox="0 0 24 24"
    width="13"
    height="13"
    fill="none"
    stroke="currentColor"
    stroke-width="3.2"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const Arrow = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
    <path d="M9 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

/** A badminton court's lines, tilted, faint in the corner of the poster. */
const CourtLines = () => (
  <svg class="sp-court" viewBox="0 0 200 220" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
    <g transform="rotate(18 100 110)">
      <rect x="30" y="10" width="140" height="200" rx="2" />
      <path d="M30 110h140M100 10v72M100 138v72M30 82h140M30 138h140M42 10v200M158 10v200M30 26h140M30 194h140" />
    </g>
  </svg>
);
