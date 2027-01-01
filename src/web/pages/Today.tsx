import { useState } from "preact/hooks";
import { Together } from "../Together";
import type { ComponentChildren } from "preact";
import { dollars } from "../../shared/settle";
import { weekStreak } from "../../shared/streak";
import { toLocal } from "../../shared/time";
import type { HomeResponse, MeResponse, MemberProfile, MyEvent, MyEventsResponse } from "../../shared/types";
import { AppBadge } from "../badge";
import { Empty, Load, Page } from "../components";
import { CourtLines } from "../CourtLines";
import { mineStatus, monthDay } from "../events";
import { LeftNotice } from "../Leave";
import { useApi } from "../hooks";
import { currentLang, dayAhead, t, weekdayOf } from "../i18n";
import { JustPlayedCard, justPlayedOf } from "../JustPlayed";
import { GroupNotices, LotteryCard, PushPrompt } from "../heavy";
import { InstallPrompt, installAsked } from "../Install";
import { offerKnown } from "../pushCore";
import { GroupShareButton } from "../shareTrigger";
import { clock } from "../Stay";
import { siteZone } from "../zone";
import { byTime, settledForMe } from "./Member";
import { onIt, Section, upcoming } from "./SportEvents";
import { NEW_EVENT, Plus } from "../newEvent";
import { Arrow } from "../ui/Arrow";

const BASE = "/api/m/session";
const DAY = 86_400_000;

const dayNumber = (date: string) => Date.parse(`${date}T12:00:00Z`) / DAY;

/**
 * 活动, the first tab. 今天 and 活动 were two tabs that showed much the same
 * (Ke Li 2026-12-25, one tab): the next event as the large block with the month's three numbers
 * under it, what is owed, then the rows of what they are on and what is open. 历史活动 is under 我的.
 */
export function Today() {
  const [me] = useApi<MeResponse>(`${BASE}/me`);
  const [events, reload] = useApi<MyEventsResponse>(`${BASE}/events`);
  const [profile] = useApi<MemberProfile>(`${BASE}/profile`);
  const [home] = useApi<HomeResponse>("/api/public/home");
  const [offered, setOffered] = useState(false);
  // 添加到主屏幕 on 个人信息 (or at the group's old address) leads here, to be added from this page.
  const [adding] = useState(installAsked);
  return (
    <Page title={t("活动")} oneColumn>
      <Load result={me}>
        {(m) => (
          <>
            {adding && <InstallPrompt />}
            {!m.active &&
              (m.left ? (
                <LeftNotice base={BASE} me={m} />
              ) : (
                <p class="hint">{t("你的账号已停用，不能再报名活动。如果还有没付清的费用，可以在下面继续付款。")}</p>
              ))}
            {m.active && <PushPrompt base={BASE} memberId={m.id} onKnown={() => setOffered(true)} />}
            <Together
              paths={[`${BASE}/lottery`, ...(m.active ? [`${BASE}/notices`] : [])]}
              known={events.state !== "loading" && (offered || !m.active || offerKnown(m.id))}
            >
              {m.active && <GroupNotices base={BASE} />}
              {/* Whoever runs the group makes an event from here, not only from 管理 (Ke Li 2026-12-26). */}
              {m.canAdmin && (
                <div class="new-event">
                  <a href={NEW_EVENT}>
                    <Plus />
                    {t("新建活动")}
                  </a>
                </div>
              )}
              <LotteryCard base={BASE} />
              <Load result={events}>
                {(r) => (
                  <Body
                    me={m}
                    res={r}
                    reload={reload}
                    profile={profile.state === "ok" ? profile.data : null}
                    home={home.state === "ok" ? home.data : null}
                  />
                )}
              </Load>
              <GroupShareButton />
            </Together>
          </>
        )}
      </Load>
    </Page>
  );
}

function Body(props: {
  me: MeResponse;
  res: MyEventsResponse;
  reload: () => void;
  profile: MemberProfile | null;
  home: HomeResponse | null;
}) {
  const events = props.res.events;
  const played = justPlayedOf(events);
  const now = toLocal(new Date(), siteZone());
  const ahead = (e: MyEvent) => e.date > now.date || (e.date === now.date && e.endTime > now.time);
  // Theirs: what they are on that is still coming, sign-up closed or not.
  const mine = events.filter((e) => onIt(e) && (upcoming(e) || (e.status === "closed" && ahead(e)))).sort(byTime);
  const open = events.filter((e) => upcoming(e) && !onIt(e)).sort(byTime);
  const next = mine[0] ?? open[0];
  // The other events of today go right under the large block, theirs or not.
  const sameDay = next?.date === now.date ? [...mine, ...open].filter((e) => e !== next && e.date === now.date) : [];
  const rest = (list: MyEvent[]) => list.filter((e) => e !== next && !sameDay.includes(e));
  const owing = events.filter((e) => e.payment && e.payment.status !== "paid");
  // Over and not yet settled for them: billed and unpaid, or still waiting for the bill.
  const due = events.filter((e) => !upcoming(e) && !mine.includes(e) && !settledForMe(e)).sort(byTime);
  const oneOwed = owing.length === 1 && due.length === 1 && due[0] === owing[0];
  const nothing = !next && due.length === 0 && played.length === 0;
  return (
    <div class="sp-today">
      <AppBadge count={owing.length} />
      {/* 刚打完 (Ke Li 2026-12-17): 卡路里 and 点赞 first, while they are still to do. */}
      {played.map((e) => (
        <JustPlayedCard key={e.id} base={BASE} e={e} onChange={props.reload} />
      ))}
      {/* Two halves side by side on a wide screen (a computer), one after the other on a phone. */}
      <div class="sp-half">
        {next ? (
          <Poster e={next} today={now.date} signedUp={next === mine[0]} />
        ) : (
          <Empty>
            {nothing && events.length === 0 && props.res.history.length === 0
              ? t("还没有报名过活动")
              : t("暂时没有活动")}
          </Empty>
        )}
        <Numbers me={props.me} today={now.date} profile={props.profile} home={props.home} />
        {owing.length > 0 && <Owing events={owing} />}
      </div>
      {(sameDay.length > 0 || mine.length + open.length > (next ? 1 : 0) || (!oneOwed && due.length > 0)) && (
        <div class="sp-half">
          <Section title={t("今天还有")} events={sameDay} />
          <Section title={t("我报名的")} events={rest(mine)} />
          <Section title={t("可以报名")} events={rest(open)} />
          {!oneOwed && <Section id="sp-due" title={t("待付款")} events={due} />}
        </div>
      )}
    </div>
  );
}

/** 今天 / 明天 / 后天, else the date. English has no word for 后天. */
function dayWord(date: string, today: string): { big: string; small: string } {
  const diff = Math.round(dayNumber(date) - dayNumber(today));
  if (diff === 0) return { big: t("今天"), small: "" };
  if (diff === 1) return { big: t("明天"), small: "" };
  if (diff === 2 && currentLang() !== "en") return { big: t("后天"), small: "" };
  return { big: dayAhead(date, today), small: weekdayOf(date) };
}

/** The next event as one big block of the group's colour: when, what, where, how many, and the way in. */
function Poster(props: { e: MyEvent; today: string; signedUp: boolean }) {
  const e = props.e;
  const day = dayWord(e.date, props.today);
  const status = props.signedUp ? mineStatus(e) : null;
  const names = (e.roster ?? []).filter((r) => !r.friendOf).map((r) => r.name);
  return (
    <a class="sp-poster" href={`/e/${e.code}`}>
      <CourtLines />
      <span class="sp-poster-top">
        <span class="sp-chip">
          {status && <Tick />}
          {status?.label ?? t("报名中")}
        </span>
        <span class="sp-kicker">{t("下一场")}</span>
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
      {e.date === props.today && e.address && <span class="sp-poster-where">{e.address}</span>}
      <span class="sp-poster-foot">
        {names.length > 0 && (
          <span class="sp-faces" aria-hidden="true">
            {names.slice(0, 4).map((n) => (
              <i key={n}>{[...n][0]?.toUpperCase()}</i>
            ))}
          </span>
        )}
        <span>{t("{n} 人", { n: e.headcount })}</span>
        <span class="sp-go">
          {props.signedUp ? t("查看") : t("报名")}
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

export function Stat(props: {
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

/**
 * What they still owe, on a dark card: one event names it and who to pay; more than one, how many.
 * `home`: shown on another page than 活动, whose 待付款 rows the card of several leads to.
 */
export function Owing(props: { events: MyEvent[]; home?: boolean }) {
  const due = props.events.reduce((sum, e) => sum + Math.max(0, e.payment!.amountCents - e.payment!.paidCents), 0);
  const one = props.events.length === 1 ? props.events[0]! : null;
  return (
    <a
      class="sp-owing"
      href={one ? `/e/${one.code}` : props.home ? "/" : "#sp-due"}
      onClick={(ev) => {
        if (one || props.home) return;
        // Several: the rows are further down this page.
        ev.preventDefault();
        document.getElementById("sp-due")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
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

export const Tick = () => (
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
