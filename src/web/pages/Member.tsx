import { Stage, TournamentPart, contestFacts, partnerAsks } from "../Tournament";
import { herePath } from "../base";
import { ScoreRow } from "../Scores";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Leaders } from "../Boards";
import { dollars } from "../../shared/settle";
import type {
  HomeResponse,
  MeResponse,
  MemberProfile,
  MyCalories,
  MyEvent,
  MyEventsResponse,
  MyRosterEntry,
  MyStats,
  PaymentStatus,
  YearReview,
} from "../../shared/types";
import { statusZh } from "../../shared/types";
import { Card, Empty, Load, Page, SectionTitle, SettingRow } from "../components";
import {
  CourtsLine,
  EventHero,
  FeeLine,
  MiniEventCard,
  friendCount,
  mapLink,
  mineStatus,
  monthDay,
  onCard,
} from "../events";
import { PaymentBox } from "../PaymentBox";
import { AccountList, AppSettingsList, Heatmap, MeCard, activityCounts } from "../Profile";
import { AvatarForm } from "../Avatar";
import { byArrival, RosterList, stays, useRosterFold } from "../Roster";
import { clock, StayChart, stayText } from "../Stay";
import { useOwnMark } from "../groupMark";
import { useApi, warm } from "../hooks";
import { CardCornerIcons, GroupShareButton } from "../ShareCard";
import { SwipeSection } from "../Swipe";
import { SpendingCard, thisYear } from "../Stats";
import { YearReviewTop } from "../YearReview";
import { JustPlayedCard, PutAwayRow, justPlayedOf } from "../JustPlayed";
import { HeartIcon, LikeRow } from "../Likes";
import { CalorieRow, CaloriesPage, FlameIcon, FlameOutline, caloriesShown, kcalText } from "../Calories";
import { Panel } from "../Panel";
import { EventBlock, dayAt } from "./EventBlock";
import { SportHistory } from "./SportEvents";
import { AppBadge } from "../badge";
import { SIGNUP_HASH } from "../native";
import { faceHue, sportUi } from "../sport";
import { SportHeat, SportSpend } from "../SportMe";
import { GroupActs, LeaveRow } from "../GroupOwn";
import { besideRally } from "../AppTabs";
import { toLocal } from "../../shared/time";
import { InstallPrompt } from "../Install";
import { PushPrompt } from "../Push";
import { GoogleLink, Logout } from "./Account";
import { useAppTabs } from "../AppTabs";
import { LanguageRow, LooksRow } from "../OwnSettings";
import { CourtQueue, LotteryCard } from "../heavy";
import { t, tk, tx } from "../i18n";
import { SignupForm } from "../Signup";
import { SheetClose } from "../SportSheet";
import { siteZone } from "../zone";
import { useRally } from "../site";
import { LeftNotice } from "../Leave";

/** On your own page a settled event shows where your bill stands, not the group's. */
const BILL_STATUS: Record<PaymentStatus, { cls: string; label: string }> = {
  unpaid: { cls: "finalized", label: tk("待付款") },
  partial: { cls: "finalized", label: tk("部分付款") },
  paid: { cls: "settled", label: tk("已付清") },
};

/** 我的活动: the events they signed up for (newest first), the ones still open to join, and 历史活动. */
export function Member(props: { token?: string }) {
  const base = `/api/m/${props.token ?? "session"}`;
  const [me] = useApi<MeResponse>(`${base}/me`);
  // For 排行榜 under the event cards.
  const [home] = useApi<HomeResponse>("/api/public/home");
  // One offer at a time: adding to the home screen first (iPhone needs it before push).
  const [installShown, setInstallShown] = useState(false);
  return (
    <Load result={me}>
      {(m) => {
        return (
          // No big title (Ke Li 2026-11-13): the tabs say which page this is, as on the admin pages.
          <Page title={t("你好，{name}", { name: m.username })} bare>
            <MemberNav token={props.token} current="events" />
            {props.token && <p class="hint">{t("请不要把这个链接转发给别人。")}</p>}
            {!m.active &&
              (m.left ? (
                <LeftNotice base={base} me={m} />
              ) : (
                <p class="hint">{t("你的账号已停用，不能再报名活动。如果还有没付清的费用，可以在下面继续付款。")}</p>
              ))}
            <InstallPrompt onShown={setInstallShown} />
            {m.active && !installShown && (
              <PushPrompt base={base} home={props.token ? `/m/${props.token}` : "/me"} memberId={m.id} />
            )}
            {/* 抽奖 (Ke Li 2026-11-16): while one is under way, on top. */}
            <LotteryCard base={base} />
            <MyEvents
              base={base}
              board={
                home.state === "ok" &&
                home.data.leaderboard && (
                  // One block, so on a wide screen its title and its card stay in the same column.
                  <div class="board-block">
                    <Leaders
                      board={home.data.leaderboard}
                      mine={m.active ? `${props.token ? `/m/${props.token}` : "/me"}/profile?boards` : undefined}
                    />
                  </div>
                )
              }
            />
            {/* 分享 the whole group, at the bottom of 我的活动 as on the public home page (Ke Li 2026-11-19). */}
            <GroupShareButton />
          </Page>
        );
      }}
    </Load>
  );
}

/**
 * 我的活动 · 个人信息: the same tab bar as the admin pages' (Ke Li 2026-11-13), right under the top
 * bar on both pages, the current one highlighted. (管理页 is 「切换为管理员」 in the avatar's menu.)
 */
function MemberNav(props: { token?: string; current?: "events" | "profile" }) {
  const home = props.token ? `/m/${props.token}` : "/me";
  const link = (key: "events" | "profile", href: string, label: string) => (
    <a
      class={props.current === key ? "active" : ""}
      href={href}
      aria-current={props.current === key ? "page" : undefined}
    >
      {label}
    </a>
  );
  return (
    <nav class="tabs page-tabs" aria-label={t("我的页面")}>
      {link("events", home, t("我的活动"))}
      {link("profile", `${home}/profile`, t("个人信息"))}
    </nav>
  );
}

/**
 * 排行榜 on a page of its own, for the bottom tab bar of the app added to the home screen (AppTabs.tsx),
 * where 我的活动 leaves it out. The same boards as under the event cards in a browser.
 */
export function MemberBoardsPage() {
  const [home] = useApi<HomeResponse>("/api/public/home");
  return (
    <Page title={t("排行榜")} bare>
      <MemberNav />
      <Load result={home}>
        {(d) =>
          d.leaderboard ? (
            <div class="boards-page">
              <Leaders board={d.leaderboard} mine="/me/profile?boards" />
            </div>
          ) : (
            <Empty>{t("这段时间还没有人上榜")}</Empty>
          )
        }
      </Load>
    </Page>
  );
}

/**
 * 个人信息 (Ke Li 2026-11-10, option C): what members come for first (who they are and their
 * year, the badges, who they play with), then 我的数据, one line each that opens a page of its
 * own, and at the bottom 账户信息 and 设置 (Ke Li 2026-11-22: one place for it all, instead of a
 * gear on the top card and 我的资料 under 我的数据).
 */
export function MemberProfilePage(props: { token?: string }) {
  const base = `/api/m/${props.token ?? "session"}`;
  const home = props.token ? `/m/${props.token}` : "/me";
  const [me, reloadMe] = useApi<MeResponse>(`${base}/me`);
  const [profile, reloadProfile] = useApi<MemberProfile>(`${base}/profile`);
  const [stats, reloadStats] = useApi<MyStats>(`${base}/stats`);
  const [calories, reloadCalories] = useApi<MyCalories>(`${base}/calories`);
  const [year] = useApi<YearReview>(`${base}/year`);
  // 「我的上榜设置 ›」 under the boards opens 设置 › 隐私 straight away (?boards), once.
  const [boardsLink] = useState(() => new URLSearchParams(location.search).has("boards"));
  useEffect(() => {
    if (boardsLink) history.replaceState(history.state, "", location.pathname);
  }, [boardsLink]);
  const tabs = useAppTabs();
  const [session] = useApi<{
    email: string | null;
    hasMember?: boolean;
    pending?: boolean;
    role?: string;
    waiting?: number;
  }>("/api/auth/session");
  // Beside Rally this is the group's one page for its member, reached from Rally's 我的群 (Ke Li
  // 2026-12-28): inviting, running the group, what is owed and leaving are here too.
  const beside = besideRally(useRally()) && !props.token;
  const whole = beside && sportUi();
  const [mine] = useApi<MyEventsResponse>(whole ? `${base}/events` : "");
  // The page shows once everything on it is in (Ke Li 2026-12-09: parts coming in one by one flicker).
  const ready = [profile, stats, calories, year, session, ...(whole ? [mine] : [])].every((r) => r.state !== "loading");
  const [open, setOpen] = useState<"spend" | "activity" | "calories" | "avatar" | "details" | "past" | null>(null);
  const close = () => setOpen(null);
  const p = profile.state === "ok" ? profile.data : null;
  const s = stats.state === "ok" && stats.data.history.length > 0 ? stats.data : null;
  const c = calories.state === "ok" && caloriesShown(calories.data) ? calories.data : null;
  return (
    <Load result={ready ? me : { state: "loading" }}>
      {(m) => {
        const card = {
          name: m.username,
          avatar: m.avatar,
          onAvatar: () => setOpen("avatar"),
        };
        const reload = () => {
          reloadProfile();
          reloadMe();
          reloadCalories();
        };
        const spent = s && thisYear(s);
        const days = p && activityCounts(p.activity);
        return (
          <Page title={t("个人信息")} bare>
            <MemberNav token={props.token} current="profile" />
            {sportUi() ? (
              <>
                {/* The new look (12/28): the year's numbers, the badges and 最常一起打球 as the old page had
                    them, 出勤 to look at, then two short lists. */}
                {m.active ? (
                  <YearReviewTop
                    base={base}
                    me={card}
                    thisYear={year}
                    compact
                    after={
                      whole && (
                        <GroupActs
                          role={session.state === "ok" ? session.data.role : undefined}
                          waiting={session.state === "ok" ? session.data.waiting : undefined}
                          events={mine.state === "ok" ? mine.data.events : []}
                        />
                      )
                    }
                  />
                ) : (
                  <MeCard {...card} />
                )}
                {p && (
                  <div class="sp-me-cards">
                    <SportHeat
                      activity={p.activity}
                      today={toLocal(new Date(), siteZone()).date}
                      onOpen={() => setOpen("activity")}
                      title={whole ? t("这个群的出勤") : undefined}
                    />
                  </div>
                )}
                {/* No 我的 or 设置 over these lists (Ke Li 2026-12-29), as on Rally's 我的: the rows say what they are. */}
                {whole && <SectionTitle>{t("我在这个群")}</SectionTitle>}
                <section class="card set-list bare">
                  <SettingRow label={t("我的资料")} value={m.username} onClick={() => setOpen("details")} />
                  <SettingRow label={t("历史活动")} onClick={() => setOpen("past")} />
                  {spent && (
                    <SettingRow
                      label={t("我的花费")}
                      value={t("今年 {amount}", { amount: wholeDollars(spent.cents) })}
                      onClick={() => setOpen("spend")}
                    />
                  )}
                  {c && (
                    <SettingRow
                      label={t("我的卡路里")}
                      value={c.yearCount > 0 ? t("{n} 千卡", { n: kcalText(c.yearKcal) }) : undefined}
                      onClick={() => setOpen("calories")}
                    />
                  )}
                </section>
                {whole && <SectionTitle>{t("这个群的设置")}</SectionTitle>}
                <AppSettingsList
                  me={m}
                  base={base}
                  home={home}
                  boards={boardsLink}
                  onChange={reload}
                  group={whole}
                  own={!props.token && session.state === "ok" && !!session.data.hasMember && !session.data.pending}
                />
                {whole && m.active && <LeaveRow base={base} />}
                {open === "past" && (
                  <Panel title={t("历史活动")} label={t("历史活动")} onClose={close}>
                    <SportHistory />
                  </Panel>
                )}
                {open === "details" && (
                  <Panel title={t("我的资料")} label={t("我的资料")} onClose={close}>
                    <AccountList me={m} profile={p} base={base} onChange={reload} />
                  </Panel>
                )}
              </>
            ) : (
              <>
                {m.active ? <YearReviewTop base={base} me={card} thisYear={year} /> : <MeCard {...card} />}
                {/* The new look: 出勤 and 花费 as cards to look at, each opening the page its row opened. */}
                {sportUi() && (p || s) && (
                  <div class="sp-me-cards">
                    {p && (
                      <SportHeat
                        activity={p.activity}
                        today={toLocal(new Date(), siteZone()).date}
                        onOpen={() => setOpen("activity")}
                      />
                    )}
                    {s && <SportSpend stats={s} onOpen={() => setOpen("spend")} />}
                  </div>
                )}
                {(sportUi() ? c : s || p || c) && (
                  <>
                    <SectionTitle>{t("我的数据")}</SectionTitle>
                    <section class="card set-list">
                      {spent && !sportUi() && (
                        <SettingRow
                          icon={<ChartIcon />}
                          label={t("我的花费")}
                          sub={
                            spent.avgCents === null
                              ? t("今年 {n} 次", { n: spent.count })
                              : t("今年 {n} 次 · 平均 {avg}", { n: spent.count, avg: `$${dollars(spent.avgCents)}` })
                          }
                          value={wholeDollars(spent.cents)}
                          onClick={() => setOpen("spend")}
                        />
                      )}
                      {days && !sportUi() && (
                        <SettingRow
                          icon={<CalendarIcon />}
                          label={t("活动记录")}
                          sub={days.absent ? t("今年 · 缺席 {n} 次", { n: days.absent }) : t("今年")}
                          value={t("{n} 次", { n: days.done })}
                          onClick={() => setOpen("activity")}
                        />
                      )}
                      {c && (
                        <SettingRow
                          icon={<FlameOutline />}
                          label={t("我的卡路里")}
                          sub={
                            c.yearCount > 0
                              ? `${t("{year} 年 {n} 场", { year: c.year, n: c.yearCount })}${c.board ? ` · ${t("已加入能量榜")}` : ""}`
                              : c.board
                                ? t("已加入能量榜")
                                : undefined
                          }
                          value={c.yearCount > 0 ? t("{n} 千卡", { n: kcalText(c.yearKcal) }) : undefined}
                          onClick={() => setOpen("calories")}
                        />
                      )}
                    </section>
                  </>
                )}
                {/* Everything about the account in one place, at the bottom (Ke Li 2026-11-22, option A). */}
                <SectionTitle>{t("我的资料")}</SectionTitle>
                <AccountList me={m} profile={p} base={base} onChange={reload} />
                <SectionTitle>{t("设置")}</SectionTitle>
                <AppSettingsList me={m} base={base} home={home} boards={boardsLink} onChange={reload} />
              </>
            )}
            {/* What the top bar's picture and 文A held (Ke Li 2026-12-24): one's own look and language,
                the account and the way out, for whoever has the tabs at the bottom. */}
            {/* In the new look the shell ends 我的 with the same rows (SportShell About): not twice. */}
            {tabs?.includes("me") && !props.token && !sportUi() && (
              <>
                <section class="card set-list bare">
                  <LooksRow />
                  <LanguageRow />
                </section>
                <SectionTitle>{t("账号")}</SectionTitle>
                <section class="card own-account">
                  {session.state === "ok" && session.data.email && (
                    <p class="muted small">{t("用 Google 账号登录：{email}", { email: session.data.email })}</p>
                  )}
                  <Logout />
                </section>
                {/* The old look keeps its own way to the invitation and to 管理; leaving had none but Rally's page. */}
                {beside && m.active && <LeaveRow base={base} />}
              </>
            )}
            {props.token && <GoogleLink token={props.token} />}
            {open === "spend" && s && (
              <Panel title={t("我的花费")} label={t("我的花费")} onClose={close}>
                <SpendingCard stats={s} base={base} onChanged={reloadStats} />
              </Panel>
            )}
            {open === "activity" && p && (
              <Panel title={t("活动记录")} label={t("活动记录")} onClose={close}>
                <Card>
                  <Heatmap activity={p.activity} />
                </Card>
              </Panel>
            )}
            {open === "calories" && c && (
              <Panel title={t("我的卡路里")} label={t("我的卡路里")} onClose={close}>
                <CaloriesPage c={c} base={base} onChange={reloadCalories} />
              </Panel>
            )}
            {open === "avatar" && (
              <Panel title={t("头像")} label={t("头像")} onClose={close}>
                <section class="card">
                  <AvatarForm base={base} me={m} onDone={reloadMe} />
                </section>
              </Panel>
            )}
          </Page>
        );
      }}
    </Load>
  );
}

/** "$1,563": the year's total at a glance; the page behind it has the cents. */
const wholeDollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;

const ChartIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
  </svg>
);
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);

export const byTime = (a: { date: string; startTime?: string }, b: { date: string; startTime?: string }) =>
  `${a.date} ${a.startTime ?? ""}`.localeCompare(`${b.date} ${b.startTime ?? ""}`);

/**
 * Their own part is settled: paid up, or nothing billed to them once the bills are out. Brought by
 * someone (带群友): once that person has paid.
 */
export const settledForMe = (e: MyEvent) =>
  e.status !== "open" &&
  (e.payment
    ? e.payment.status === "paid"
    : e.broughtBy
      ? e.broughtBy.paid || e.status === "settled"
      : e.status === "finalized" || e.status === "settled");

/**
 * 我的活动 in three parts (Ke Li's order): 报名中, signed up or not; 待付款, past the deadline with
 * their part not paid yet; 已结清, their part paid (an event closed early and settled lands here too,
 * even if it's still ahead). The first two run soonest first, 已结清 newest first.
 */
function MyEvents(props: { base: string; board?: ComponentChildren }) {
  const [res, reload] = useApi<MyEventsResponse>(`${props.base}/events`);
  return (
    <Load result={res}>
      {(r) => {
        // 无需收款: nothing to pay, so after the deadline it stays up here until it ends.
        const upcoming = (e: MyEvent) => e.status === "open" || (e.noFee && e.status === "closed");
        const open = r.events.filter(upcoming).sort(byTime);
        const owing = r.events.filter((e) => !upcoming(e) && !settledForMe(e)).sort(byTime);
        const settled = [
          ...r.events.filter(settledForMe).map((e) => ({
            ...e,
            amountCents: e.payment?.amountCents ?? null,
            paidBy: e.broughtBy?.name ?? null,
            likes: e.likes?.received ?? 0,
            likeOpen: e.likes?.open ?? false,
          })),
          ...r.history,
        ].sort((a, b) => byTime(b, a));
        const played = justPlayedOf(r.events);
        return (
          <>
            <AppBadge count={r.events.filter((e) => e.payment && e.payment.status !== "paid").length} />
            {/* 刚打完 (Ke Li 2026-12-17): 卡路里 and 点赞 on top, before 报名中. */}
            {played.length > 0 && (
              <div class="card-grid jp-grid">
                {played.map((e) => (
                  <JustPlayedCard key={e.id} base={props.base} e={e} onChange={reload} />
                ))}
              </div>
            )}
            <SectionTitle>{t("报名中")}</SectionTitle>
            {open.length === 0 && (
              <Empty>
                {r.events.length === 0 && r.history.length === 0 ? t("还没有报名过活动") : t("暂时没有可以报名的活动")}
              </Empty>
            )}
            <div class="card-grid">
              {open.map((e) => (
                <SignupCard key={e.id} base={props.base} e={e} onChange={reload} />
              ))}
            </div>
            {owing.length > 0 && (
              <>
                <SectionTitle>{t("待付款")}</SectionTitle>
                <div class="card-grid">
                  {owing.map((e) => (
                    <SignupCard key={e.id} base={props.base} e={e} onChange={reload} />
                  ))}
                </div>
              </>
            )}
            {/* 排行榜 right under the event cards, where everyone sees it (Ke Li 2026-11-12). */}
            {props.board}
            {settled.length > 0 && (
              <SwipeSection title={t("已结清")} span>
                {settled.map((h) => (
                  <MiniEventCard
                    key={h.id}
                    e={h}
                    line={
                      <>
                        {h.noFee
                          ? t("每人自付场地费")
                          : h.unsettled
                            ? t("未结算，不收费")
                            : h.paidBy
                              ? t("{name} 已付清", { name: h.paidBy })
                              : h.amountCents
                                ? tx("已付清 {amount}", { amount: <b>${dollars(h.amountCents)}</b> })
                                : t("没有费用")}
                        {h.kcal != null && (
                          <span class="mini-kcal">
                            <FlameIcon size={12} />
                            {kcalText(h.kcal)}
                          </span>
                        )}
                        {/* 点赞 on the event's own page, where the card opens. */}
                        {(h.likes > 0 || h.likeOpen) && (
                          <span class="mini-likes" title={t("收到 {n} 个赞", { n: h.likes })}>
                            <HeartIcon size={12} filled={h.likes > 0} />
                            {h.likes > 0 ? h.likes : t("点个赞")}
                          </span>
                        )}
                      </>
                    }
                  />
                ))}
              </SwipeSection>
            )}
          </>
        );
      }}
    </Load>
  );
}

/** How many small faces an event's card shows (EventBlock.tsx). */
export const WHO_PEEK = 5;

/**
 * One face of 谁会来: the member's 头像 (their own photo, else their Google picture; Ke Li 2026-12-28),
 * and the first letter of the name on their colour when there is none or it does not load.
 */
export function WhoFace(props: { r: Pick<MyRosterEntry, "name" | "avatar"> }) {
  const { r } = props;
  const [failed, setFailed] = useState<string | null>(null);
  const src = r.avatar && failed !== r.avatar ? r.avatar : null;
  return (
    <i aria-hidden="true">
      {src ? (
        <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(src)} />
      ) : (
        [...r.name][0]?.toUpperCase()
      )}
    </i>
  );
}

/**
 * 谁会来: one round face per person, their 头像 or the first letter of the name; a friend's is an outline.
 * It is the whole list (Ke Li 2026-12-27: 「名单也重复了」): whoever gave a time has it under the name,
 * a friend says who brings them. With many people it would run for screens, so it folds like the old
 * 名单 did (her pick 2026-12-27): folded by default, a few small faces being on the card above it
 * (EventBlock.tsx), six a row once opened, remembered for each event. 各时段人数 stands below either way.
 */
export function SportFaces(props: {
  eventId: string;
  roster: NonNullable<MyEvent["roster"]>;
  /** An upcoming event: its fold is remembered. A past one stays folded. */
  open: boolean;
  start: string;
  end: string;
  mine: { arrive: string | null; leave: string | null } | null;
}) {
  const list = byArrival(props.roster, props.start);
  const absent = list.filter((r) => r.absent).length;
  // 欢迎新人 (Ke Li 2026-12-30): who comes for the first time, so the others look after them.
  const fresh = list.filter((r) => r.first).length;
  const [open, onToggle] = useRosterFold(props.eventId, props.open);
  const cls = (r: (typeof list)[number]) =>
    [r.friendOf ? "friend" : "", r.mine ? "mine" : "", r.absent ? "absent" : ""].join(" ").trim();
  return (
    <div class="sp-who">
      <details open={open} onToggle={onToggle}>
        <summary>
          <h3>{t("谁会来")}</h3>
          <small>
            {absent > 0 ? t("{n} 人，{absent} 人未到", { n: list.length, absent }) : t("{n} 人", { n: list.length })}
            {fresh > 0 && ` · ${t("{n} 位新朋友", { n: fresh })}`}
          </small>
        </summary>
        <ul>
          {list.map((r, i) => (
            <li key={i} class={cls(r)} style={{ "--h": faceHue(r.friendOf ?? r.name) }}>
              <WhoFace r={r} />
              <span>{r.name}</span>
              {r.first && <small class="sp-newcomer">{t("第一次来")}</small>}
              {r.friendOf && !r.name.startsWith(r.friendOf) && <small>{t("{name}带", { name: r.friendOf })}</small>}
              {/* Six a row leaves no room for 20:15–21:45 on one line: 走 goes under 到. */}
              {r.arrive && r.leave ? (
                <small class="stay">
                  {clock(r.arrive)}
                  <br />–{clock(r.leave)}
                </small>
              ) : (
                r.arrive && <small class="stay">{stayText(r)}</small>
              )}
            </li>
          ))}
        </ul>
      </details>
      <StayChart start={props.start} end={props.end} stays={stays(props.roster)} mine={props.mine} />
    </div>
  );
}

export function SignupCard(props: { base: string; e: MyEvent; onChange: () => void }) {
  const e = props.e;
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const myStay = e.myStay ?? { arrive: null, leave: null };
  const signedUp = e.selfSignedUp;
  // 带群友: someone else brought them and pays; they can only say they're not coming (Ke Li).
  const brought = e.broughtBy;
  const nFriends = friendCount(e);
  // Who runs it, by name: the organizer on theirs, the Owner on the rest (names, not 群主).
  const runner = e.managerName;
  // Friends added for them come from the admin page: the organizer's, or the Owner's on any event.
  const adder = e.managerName === e.ownerName ? e.ownerName : t("{a} 或 {b}", { a: e.managerName, b: e.ownerName });
  // Whoever runs it may hang friends under a member who isn't coming: they are on the bill, not the list.
  const friendsOnly = !signedUp && nFriends > 0;
  // 已报名 / 朋友已报名 / 已付清 with a tick once they're on it (Ke Li), so no 已报名 line underneath.
  const mine = mineStatus(e);
  const badge =
    mine ??
    (e.payment
      ? { ...BILL_STATUS[e.payment.status], label: t(BILL_STATUS[e.payment.status].label) }
      : { cls: e.status, label: t(statusZh(e)) });
  // Accent for the ones they're on until the bill comes (closed included, Ke Li), light accent for
  // ones they could join, plain for the rest (billed, cancelled, closed without them).
  const onIt = onCard(e);
  const tone =
    e.status === "open"
      ? onIt
        ? "hero"
        : "soft"
      : onIt && (e.status === "closed" || e.status === "finalized")
        ? "hero"
        : "plain";

  // Whose event it is, as its card in 活动 says it: the edge and the tag of the group's colour.
  const mark = useOwnMark();
  const startEditing = () => setEditing(true);
  // From the 报名 button on a new event's notification (the phone app): the form opens by itself,
  // once, on the event's own page and only for someone who could tap 报名 here.
  const canStart = e.canEdit && !signedUp && !brought;
  useEffect(() => {
    const asked = () => {
      if (location.hash !== SIGNUP_HASH || !herePath().startsWith("/e/")) return;
      history.replaceState(history.state, "", location.pathname + location.search);
      if (canStart) startEditing();
    };
    asked();
    addEventListener("hashchange", asked);
    return () => removeEventListener("hashchange", asked);
  }, [e.id, canStart]);
  // Who one may pick as a partner is asked with the card: the form opens whole, not growing under the finger.
  useEffect(() => {
    if (e.canEdit) warm(partnerAsks(props.base, e));
  }, [props.base, e.id, e.canEdit]);
  // On a phone 报名 is one wide button fixed at the bottom; once one is on the event, or one's friends
  // are, 修改 / 我也报名 stays in the card's corner and scrolls away with it (Ke Li 2026-12-28).
  const startAt = !e.canEdit || editing ? null : brought || signedUp || friendsOnly ? "card" : "page";
  const cta = (cls: string) => (
    <button type="button" class={cls} onClick={startEditing}>
      {brought || signedUp ? t("修改") : friendsOnly ? t("我也报名") : t("报名")}
    </button>
  );
  const corner = (
    <CardCornerIcons e={e} calendar={signedUp && onIt && (e.status === "open" || e.status === "closed")} />
  );
  // A 比赛 in the app's look: how it is played and how far it is are on the card itself, and its table,
  // its matches and the rest are cards of their own under it (Ke Li 2026-12-30).
  const tn = sportUi() && e.status !== "cancelled" ? e.tournament : null;
  return (
    <section class={`card ev-card tone-${tone}`}>
      {sportUi() ? (
        <div class="ev-block">
          <EventBlock
            e={{
              ...e,
              deadlineAt: e.status === "open" && !e.noDeadline ? e.deadlineAt : undefined,
            }}
            today={dayAt(siteZone())}
            chip={startAt === "page" ? undefined : { label: badge.label, tick: badge === mine }}
            group={mark}
            roster={e.roster}
            facts={tn ? contestFacts(e, tn) : undefined}
            stage={tn && <Stage e={e} tn={tn} />}
            corner={corner}
            end={startAt === "card" && cta("sp-go")}
          />
          {startAt === "page" && cta("next-cta ev-cta")}
        </div>
      ) : (
        <div class="ev-head">
          <EventHero e={e} status={badge} action={corner} />
          {/* 报名 / 修改 in the top's corner, like 查看 / 报名 on the home card (Ke Li 2026-11-07). */}
          {startAt &&
            cta(`next-cta ev-cta${brought || signedUp ? " ev-cta-in" : friendsOnly ? " ev-cta-in ev-cta-long" : ""}`)}
        </div>
      )}
      {tn && <TournamentPart base={props.base} e={e} onChange={props.onChange} />}
      <div class="ev-main">
        {e.address && !sportUi() && (
          <a class="ev-meta address" href={mapLink(e.address)} target="_blank" rel="noreferrer">
            {e.address} ↗
          </a>
        )}
        {e.courts?.length > 0 && <CourtsLine courts={e.courts} />}
        {!(tn && e.entryFeeCents) && <FeeLine e={e} />}
        {e.organizer && <div class="ev-meta">{t("组织：{name}", { name: e.organizer })}</div>}
        {e.notes?.trim() && <div class="ev-meta event-notes">{e.notes}</div>}
        {/* Right under the top, near the 报名 / 修改 button that opens it. */}
        {e.canEdit && editing && sportUi() && (
          <div class="sp-sheet-scrim" aria-hidden="true" onClick={() => !busy && setEditing(false)} />
        )}
        {e.canEdit && editing && (
          <div class="ev-edit">
            {/* In the new look this is a sheet over the page: it says what it is for. */}
            {sportUi() && (
              <h3 class="sp-sheet-title">
                {brought || signedUp || friendsOnly ? t("修改") : t("报名")}
                <small>
                  {monthDay(e.date)} {e.title || e.location}
                </small>
              </h3>
            )}
            <SignupForm
              base={props.base}
              e={e}
              onBusy={setBusy}
              onDone={() => {
                setEditing(false);
                props.onChange();
              }}
            />
            {/* A sheet closes by its ✕ or a tap outside (12/24 component standard); the old page keeps 返回. */}
            {sportUi() ? (
              <SheetClose disabled={busy} onClick={() => setEditing(false)} />
            ) : (
              <button type="button" class="button secondary block" disabled={busy} onClick={() => setEditing(false)}>
                {t("返回")}
              </button>
            )}
          </div>
        )}
        {!tn && <TournamentPart base={props.base} e={e} onChange={props.onChange} />}
        {!e.roster?.length && !sportUi() && (
          <div class="ev-meta">{tx("{n} 人已报名", { n: <b>{e.headcount}</b> })}</div>
        )}
        {/* The new look: 谁会来 is the list, faces with times, folded. The old one: the folded 名单. */}
        {e.roster && e.roster.length > 0 && sportUi() && (
          <SportFaces
            eventId={String(e.id)}
            roster={e.roster}
            open={e.status === "open" || e.status === "closed"}
            start={e.startTime}
            end={e.endTime}
            mine={signedUp ? myStay : null}
          />
        )}
        {e.roster && e.roster.length > 0 && !sportUi() && (
          <RosterList
            eventId={String(e.id)}
            roster={e.roster}
            open={e.status === "open" || e.status === "closed"}
            start={e.startTime}
            end={e.endTime}
            mine={signedUp ? myStay : null}
          />
        )}
        {e.queue && <CourtQueue base={props.base} e={e} onChange={props.onChange} />}
        {friendsOnly && !editing && e.runByMe && (
          <p class="muted">{t("{n} 个朋友的费用算在你账上", { n: nFriends })}</p>
        )}
        {friendsOnly && !editing && !e.runByMe && (
          <p class="muted">{t("{adder}在你名下加了 {n} 个朋友，费用算在你账上", { adder, n: nFriends })}</p>
        )}
        {!signedUp && !friendsOnly && !e.canEdit && <p class="muted">{t("你没有报名这次活动。")}</p>}
        {!e.canEdit && e.status === "closed" && (signedUp || friendsOnly) && !brought && (
          <p class="muted small">{t("修改请联系 {name}", { name: runner })}</p>
        )}
        {e.payment && <PaymentBox p={e.payment} contest={!!e.kind} />}
        {/* Last on the card, under its own line (Ke Li): it comes after the game, the bill included. */}
        <CalorieRow base={props.base} e={e} onChange={props.onChange} />
        {/* 点赞 after the game, under 卡路里 (Ke Li 2026-11-11). */}
        <LikeRow base={props.base} e={e} onChange={props.onChange} />
        {/* 比分 (Ke Li 2026-11-21): from the start, matches recorded and confirmed by those on court. */}
        <ScoreRow base={props.base} e={e} onChange={props.onChange} />
        {/* 收起 (Ke Li 2026-12-29): a 刚打完 one leaves the top for 历史活动 when they say so. */}
        <PutAwayRow base={props.base} e={e} onChange={props.onChange} />
      </div>
    </section>
  );
}
