import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { groupNo } from "../../shared/groupNumber";
import { type Loaded, onRefresh, refreshAll, useApi } from "../hooks";
import { appHome, appSignOut, capApp, enterAppGroup, openAppJoin } from "../native";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages, chosenLang, LANGS, type Lang, setLang, t, tk } from "../lang";
import { signOutGoogle } from "../GoogleAccount";
import { InstallPrompt, RallyInstallRow } from "../Install";
import { SitePushPrompt } from "../Push";
import { useSponsor } from "../site";
import { sportUi } from "../sport";
import { toLocal } from "../../shared/time";
import { deviceZone, zoneShort } from "../zones";
import { weekStreak } from "../../shared/streak";
import { Oops, Screen, type TabsAt, Wait } from "./RallyLook";
import { ask } from "../ask";
import { AvatarForm } from "../Avatar";
import { Panel } from "../Panel";
import type { MeResponse } from "../../shared/types";
import { Arrow, CourtLines, Stat, Tick } from "./Today";

/**
 * Rally's own three tabs, 我的群 · 活动 · 我的: /groups, /groups/events, /groups/me. They were pages
 * Rally drew itself (ops/src/home.ts), a page load and a round of questions to every group a tap; here
 * they are pages of the groups' web app, in its top bar, cards and tab bar (Ke Li 2026-12-24:
 * 「尽量复用代码保证一致」), and one answer serves 我的群 and 活动, so a tap switches at once.
 */

addMessages(GROUP_MESSAGES);

interface HomeEvent {
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  title: string;
  status: "open" | "closed";
  headcount: number;
  signedUp: boolean;
  /** The moment it starts and its group's time zone (a site from before 2026-12-24 says neither). */
  startAt?: string;
  timeZone?: string;
}
interface HomeGroup {
  name: string;
  color: string;
  /** Where the group is: below this website (/g/…), or a site of its own. */
  home: string;
  member: {
    name: string;
    pending: boolean;
    role: string;
    unpaidCents: number;
    /** One's own 昵称 and picture in this group; the picture is a path under the group's address or a whole address. */
    nickname?: string;
    avatar?: string | null;
  };
  events: HomeEvent[];
}
export interface HomeMe {
  email: string;
  rally: boolean;
  application: {
    groupName: string;
    status: "pending" | "approved" | "rejected";
    used: boolean;
    note?: string | null;
    /** The 群号 it asked for, held while it waits (建群 in one step, Ke Li 2026-12-24). */
    groupSlug?: string;
    decidedAt?: string | null;
    /** The group the approval made. */
    made?: { slug: string; number: number; name: string };
  } | null;
}

/** Within a week of the approval that made the group. */
const justMade = (decidedAt?: string | null) => !!decidedAt && Date.now() - Date.parse(decidedAt) < 7 * 86_400_000;

const ROLES: Record<string, string> = { owner: tk("群主"), admin: tk("管理员"), organizer: tk("组织者") };
const money = (cents: number) => (cents / 100).toFixed(2);
const initial = (s: string) => Array.from(s.trim())[0]?.toUpperCase() ?? "?";
const md = (date: string) => {
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day}`;
};
const weekday = (date: string) =>
  new Intl.DateTimeFormat(chosenLang(), { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
/** Group names end in 羽毛球, which English shows as Badminton. */
const named = (name: string) => (chosenLang() === "en" ? name.replace(/\s*\u7fbd\u6bdb\u7403$/, " Badminton") : name);
// By the moment each starts: two groups' clocks can be hours apart.
const byTime = (a: HomeEvent, b: HomeEvent) =>
  a.startAt && b.startAt
    ? a.startAt.localeCompare(b.startAt)
    : (a.date + a.startTime).localeCompare(b.date + b.startTime);
/**
 * " 台湾时间" after the clock time of an event that this device's own clock reads differently: its
 * date and time are its group's (Ke Li 2026-12-24: 每群一个时区). Nothing where they read the same.
 */
function elsewhere(e: HomeEvent): string {
  if (!e.startAt || !e.timeZone) return "";
  const here = toLocal(e.startAt, deviceZone());
  return here.date === e.date && here.time === e.startTime ? "" : ` ${zoneShort(e.timeZone, new Date(e.startAt))}`;
}
/** A page of a group: on this website without its address, so the browser stays in the web app's scope. */
const at = (g: HomeGroup, page: string) =>
  (g.home.startsWith(`${location.origin}/`) ? g.home.slice(location.origin.length) : g.home) + page;

/**
 * The groups and their coming events, as this website knows them: every group is on it since the last
 * ones moved here (2026-12-24), so Rally, which asks this website in turn, is only asked when this
 * browser is signed in to Rally alone.
 */
function useGroups(rally: boolean) {
  // In the app Rally is asked with the app's pass (native.ts appHome): no browser is signed in to it there.
  const app = capApp();
  const [mine, setMine] = useState<Loaded<Groups>>({ state: "loading" });
  // Asked again at each refreshAll(), as what useApi loads is: 下拉刷新, and 再试一次 below.
  const [turn, setTurn] = useState(0);
  useEffect(() => (app ? onRefresh(() => setTurn((n) => n + 1)) : undefined), [app]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` is what asks again
  useEffect(() => {
    if (!app) return;
    let alive = true;
    appHome<Groups>().then(
      (data) => alive && setMine({ state: "ok", data, path: "app" }),
      (e: Error) => alive && setMine({ state: "error", message: e.message, code: "", path: "app" }),
    );
    return () => {
      alive = false;
    };
  }, [app, turn]);
  const byApp = app && mine.state !== "error";
  const [here] = useApi<Groups>(byApp ? "" : "/api/groups/home");
  const byRally = rally && !app && here.state === "error";
  const [there] = useApi<Groups>(byRally ? "/home.json" : "");
  return byApp ? mine : byRally ? there : here;
}
/** `partial`: a site didn't answer in time, so some groups may be missing. */
type Groups = { groups: HomeGroup[]; partial?: boolean; more?: number };

/** Said instead of leaving groups out silently: without it, a slow moment reads as "you have no groups". */
function Partial() {
  return (
    <section class="card" role="status">
      <p class="muted">{t("有的群暂时读不到，下面可能不全。")}</p>
      <button type="button" class="button secondary block" onClick={() => refreshAll()}>
        {t("再试一次")}
      </button>
    </section>
  );
}

/** Someone in more groups than the page is given: said, with the way to the others. */
function More({ n }: { n: number }) {
  return (
    <p class="muted" role="status">
      {t("你的群很多，这里只显示其中一部分，还有 {n} 个没有显示。别的群请从它自己的链接打开。", { n })}
    </p>
  );
}

/** In the app a group is entered through the app's first page, which signs it in and remembers it as the one open last. */
const enter = (g: HomeGroup) => (e: Event) => {
  if (!capApp()) return;
  e.preventDefault();
  enterAppGroup(g.home.replace(/\/$/, ""));
};

function Status({ e }: { e: HomeEvent }) {
  return e.signedUp ? (
    <span class="hub-chip">
      <i class="ok" />
      {t("已报名")}
    </span>
  ) : e.status === "open" ? (
    <span class="hub-chip">
      <i class="open" />
      {t("报名中")}
    </span>
  ) : (
    <span class="hub-chip">{t("报名已截止")}</span>
  );
}

const Chevron = () => (
  <span class="chevron" aria-hidden="true">
    ›
  </span>
);

/** 我的群: each group a row, with its next event, what is owed, and 管理 for those who run it. */
function MyGroups(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  return (
    <Screen title={t("群组")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      <InstallPrompt rally />
      <SitePushPrompt />
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const bills = groups.filter((g) => g.member.unpaidCents > 0);
          return (
            <>
              {partial && <Partial />}
              {!!more && <More n={more} />}
              {groups.length ? (
                <section class="card">
                  <h2>{t("群组")}</h2>
                  <div class="hub-rows">
                    {groups.map((g) => {
                      const m = g.member;
                      const next = m.pending ? undefined : [...g.events].sort(byTime)[0];
                      const role = ROLES[m.role] ? t(ROLES[m.role]!) : "";
                      return (
                        <div key={g.home} class="hub-g" style={{ "--g": g.color }}>
                          <span class="hub-face">{initial(named(g.name))}</span>
                          <span class="hub-x">
                            <a class="hub-go" href={at(g, "/me")} rel="external" onClick={enter(g)}>
                              <strong>{named(g.name)}</strong>
                            </a>
                            {next ? (
                              <small>
                                <b>{md(next.date)}</b> {weekday(next.date)} {next.startTime}
                                {elsewhere(next)}
                              </small>
                            ) : (
                              <small>{m.pending ? t("已申请，等群主审核") : t("最近没有活动。")}</small>
                            )}
                            <small class="hub-who">{[m.name, role].filter(Boolean).join(" · ")}</small>
                            {(next || m.pending || m.unpaidCents > 0 || role) && (
                              <span class="hub-chips">
                                {next && <Status e={next} />}
                                {m.pending && <span class="hub-chip">{t("等待审核")}</span>}
                                {m.unpaidCents > 0 && <span class="hub-chip owe">${money(m.unpaidCents)}</span>}
                                {role && !m.pending && (
                                  <a class="hub-chip hub-mng" href={at(g, "/admin/google")} rel="external">
                                    {t("管理")}
                                  </a>
                                )}
                              </span>
                            )}
                          </span>
                          <Chevron />
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : partial ? null : (
                <section class="card">
                  <h2>{t("还没有找到你加入的群")}</h2>
                  <p class="muted">
                    {t("点「加群」填群号，或者扫群的二维码。用这个账号（{email}）加入以后，群和活动就会出现在这里。", {
                      email: props.me.email,
                    })}
                  </p>
                </section>
              )}
              {bills.length > 0 && (
                <section class="card">
                  <h2>{t("待付款")}</h2>
                  <div class="hub-rows">
                    {bills.map((g) => (
                      <a key={g.home} class="menu-row" href={at(g, "/me")} rel="external" onClick={enter(g)}>
                        <span>
                          <strong>${money(g.member.unpaidCents)}</strong>
                          <small>
                            {named(g.name)} · {t("待付款")}
                          </small>
                        </span>
                        <span class="hub-do">{t("去付款")}</span>
                      </a>
                    ))}
                  </div>
                </section>
              )}
              {/* Most come to play: the first page offers 加群, and starting a group is under 我的 (Ke Li 2026-12-24). */}
              <section class="card">
                <h2>{t("加群")}</h2>
                <p class="muted">{t("扫群的二维码，或者填群号。")}</p>
                <a
                  class="button block hub-add"
                  href="/groups/join"
                  onClick={(e) => {
                    // The app has its own page for it, with the phone's scanner.
                    if (!capApp()) return;
                    e.preventDefault();
                    openAppJoin();
                  }}
                >
                  {t("加群")}
                </a>
              </section>
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

/** 活动: a card an event of any group, the date large, 报名 / 查看 in the corner. */
function Events(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const events = groups
            .filter((g) => !g.member.pending)
            .flatMap((g) => g.events.map((e) => ({ g, e })))
            .sort((a, b) => byTime(a.e, b.e));
          return (
            <>
              {partial && <Partial />}
              {!!more && <More n={more} />}
              <h2 class="section-title">{t("近期活动")}</h2>
              {events.length ? (
                events.map(({ g, e }) => (
                  <a
                    key={g.home + e.code}
                    class="card hub-ev"
                    style={{ "--g": g.color }}
                    href={at(g, `/e/${e.code}`)}
                    rel="external"
                  >
                    <span class="hub-grp">
                      <i class="hub-dot" />
                      {named(g.name)}
                    </span>
                    <span class="hub-date">
                      {md(e.date)}
                      <small>
                        {weekday(e.date)} {e.startTime}–{e.endTime}
                        {elsewhere(e)}
                      </small>
                    </span>
                    <span class="hub-what">
                      {e.title || e.location}
                      {e.title && e.location && <small> · {e.location}</small>}
                    </span>
                    <span class="hub-foot">
                      <Status e={e} />
                      <span class="hub-chip">{t("{n} 人已报名", { n: e.headcount })}</span>
                      <span class="button hub-cta">{e.signedUp || e.status !== "open" ? t("查看") : t("报名")}</span>
                    </span>
                  </a>
                ))
              ) : partial ? null : (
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

/** 我的: the account, a group of one's own, and what is set once for Rally and every group. */
function Me(props: { me: HomeMe; tabs: TabsAt }) {
  const { me } = props;
  // A group made of it: the application is done with, and one may apply for another. For a week after
  // the approval made the group, its Owner is led to the first steps instead.
  const made = me.application?.made && justMade(me.application.decidedAt) ? me.application.made : null;
  const a = me.application?.status === "approved" && me.application.used ? null : me.application;
  const [lang, setChosen] = useState<Lang>(chosenLang());
  const sponsor = useSponsor();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  function pick(id: Lang) {
    // Rally's sign-in page follows the same choice, which it keeps itself.
    if (me.rally) void fetch(`/lang/${id}`).catch(() => {});
    setLang(id);
    setChosen(id);
    setPicking(false);
  }
  async function leave(everywhere = false) {
    if (everywhere && !(await ask(t("在所有设备上退出登录？每台手机和电脑都要重新登录。")))) return;
    setBusy(true);
    setError(undefined);
    try {
      // Rally keeps a sign-in of its own, ended with this one: one sign-in, one sign-out.
      await signOutGoogle(everywhere, me.rally);
      // The app signs out as a whole: every group, and its pass is refused from then on.
      if (capApp()) return await appSignOut();
      location.replace(me.rally ? "/" : "/groups");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  const home = useGroups(me.rally);
  const mine = home.state === "ok" ? home.data.groups.filter((g) => !g.member.pending) : [];
  // 头像 is the account's, one for every group (Ke Li 2026-12-24); changed here or in any group.
  const [pic, reloadPic] = useApi<Pick<MeResponse, "avatar" | "avatarMode" | "googlePicture">>("/api/groups/avatar");
  const [facing, setFacing] = useState(false);
  const face = pic.state === "ok" ? pic.data.avatar : null;
  const own = (href: string | undefined, title: string, subs: string[], end?: ComponentChildren) => {
    const inside = (
      <>
        <span>
          <strong>{title}</strong>
          {subs.map((s) => (
            <small key={s}>{s}</small>
          ))}
        </span>
        {end}
      </>
    );
    return (
      <section class="card">
        <h2>{t("我要建群")}</h2>
        {href ? (
          <a class="menu-row" href={href}>
            {inside}
          </a>
        ) : (
          <div class="menu-row">{inside}</div>
        )}
      </section>
    );
  };
  return (
    <Screen title={t("我的")} tabs={props.tabs} bare>
      <section class="card">
        <div class="hub-me">
          {face ? <img class="hub-face" src={face} alt="" /> : <span class="hub-face">{initial(me.email)}</span>}
          <span>
            <strong>{me.email}</strong>
            {pic.state === "ok" && mine.length > 0 && (
              <button type="button" class="link-button rs-pic" onClick={() => setFacing(true)}>
                {t("更换头像")}
              </button>
            )}
          </span>
        </div>
      </section>
      {facing && pic.state === "ok" && (
        <Panel title={t("头像")} label={t("头像")} onClose={() => setFacing(false)}>
          <p class="muted small">{t("头像在所有群通用，换了以后每个群一起变。")}</p>
          <AvatarForm base="/api/groups" me={pic.data} onDone={reloadPic} />
        </Panel>
      )}
      {/* What one typed for each group, which may differ from group to group (Ke Li 2026-12-24); the
          account above is the same in all of them. */}
      {mine.length > 0 && (
        <section class="card rs-own">
          <h2>{t("我在各群的资料")}</h2>
          <div class="sp-rows">
            {mine.map((g) => (
              <a key={g.home} class="rs-row" href={at(g, "/me/profile")} rel="external" onClick={enter(g)}>
                <span class="rs-face" style={`--g:${g.color}`}>
                  {initial(g.name)}
                </span>
                <span class="rs-x">
                  <strong>{g.member.name}</strong>
                  <small>{g.member.nickname ? `${t("昵称")} ${g.member.nickname} · ${g.name}` : g.name}</small>
                </span>
                <Arrow />
              </a>
            ))}
          </div>
        </section>
      )}
      {/* One at a time: waiting, or approved with the group not made yet; refused, one may apply again. */}
      {made
        ? own(
            "/groups/create",
            t("{name} 建好了", { name: made.name }),
            [t("编号 {no} · 群号 {slug}", { no: groupNo(made.number), slug: made.slug })],
            <span class="hub-do">{t("邀请大家加入")}</span>,
          )
        : a?.status === "approved"
          ? own(
              "/groups/create",
              a.groupName,
              [t("申请已通过，现在可以建群")],
              <span class="hub-do">{t("去建群")}</span>,
            )
          : a?.status === "pending"
            ? own(
                "/groups/apply",
                a.groupName,
                [
                  t("申请审核中，有结果会发邮件告诉你"),
                  ...(a.groupSlug ? [t("群号 {slug} 为你留着，通过以后群自动建好。", { slug: a.groupSlug })] : []),
                ],
                <span class="hub-do">{t("修改或撤回")}</span>,
              )
            : own(
                "/groups/apply",
                t("申请创建群"),
                a
                  ? [
                      t("「{name}」没有通过，可以修改以后再申请", { name: a.groupName }),
                      ...(a.note ? [t("审核的人说：{note}", { note: a.note })] : []),
                    ]
                  : [],
                <Chevron />,
              )}
      <section class="card">
        <h2>{t("设置")}</h2>
        <div class="hub-rows">
          <RallyInstallRow />
          {/* The app's notifications are the phone's own, turned on in each group's 我的. */}
          {!capApp() && (
            <a class="menu-row" href="/groups/push">
              <span>
                <strong>{t("推送通知")}</strong>
              </span>
              <Chevron />
            </a>
          )}
          <a class="menu-row" href="/groups/looks">
            <span>
              <strong>{t("外观")}</strong>
            </span>
            <Chevron />
          </a>
          <div class={picking ? "hub-pick open" : "hub-pick"}>
            <button type="button" class="menu-row" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <span>
                <strong>{t("语言")}</strong>
              </span>
              <span class="hub-now">
                {LANGS.find((l) => l.id === lang)?.name}
                <Chevron />
              </span>
            </button>
            {picking &&
              LANGS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  class="menu-row hub-choice"
                  lang={l.id}
                  aria-current={l.id === lang ? "true" : undefined}
                  onClick={() => pick(l.id)}
                >
                  <span>{l.name}</span>
                  {l.id === lang && (
                    <svg
                      class="hub-tick"
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              ))}
          </div>
        </div>
      </section>
      {/* What each group's pages had at their foot, once for all of them (Ke Li 2026-12-24). */}
      <section class="card">
        <h2>{t("关于")}</h2>
        <div class="hub-rows">
          <a class="menu-row" href="/terms">
            <span>
              <strong>{t("使用条款")}</strong>
            </span>
            <Chevron />
          </a>
          <a class="menu-row" href="/privacy">
            <span>
              <strong>{t("隐私政策")}</strong>
            </span>
            <Chevron />
          </a>
          {sponsor &&
            (sponsor.url ? (
              <a class="menu-row" href={sponsor.url} target="_blank" rel="noopener">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </a>
            ) : (
              <div class="menu-row">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </div>
            ))}
        </div>
      </section>
      <section class="card">
        <h2>{t("账号")}</h2>
        <Oops error={error} />
        <button type="button" class="button secondary block" disabled={busy} onClick={() => leave()}>
          {t("退出登录")}
        </button>
        <button type="button" class="link-button" disabled={busy} onClick={() => leave(true)}>
          {t("退出所有设备")}
        </button>
      </section>
    </Screen>
  );
}

// ---- The new look (运动风): 方案 A, which Ke Li picked 2026-12-24 ----

/** The device's own day, as the events' dates are written. */
const todayIs = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const DAY_MS = 86_400_000;
/** 今天 / 明天, the weekday within a week, else the date. */
function dayWord(date: string, today: string): string {
  const diff = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS);
  if (diff === 0) return t("今天");
  if (diff === 1) return t("明天");
  return diff > 1 && diff < 7 ? weekday(date) : md(date);
}
/** The groups opened on this phone, the latest first (GroupSwitch.tsx keeps it). */
function lately(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem("groups-recent") ?? "[]");
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
type Coming = { g: HomeGroup; e: HomeEvent };
const comingOf = (groups: HomeGroup[]): Coming[] =>
  groups
    .filter((g) => !g.member.pending)
    .flatMap((g) => g.events.map((e) => ({ g, e })))
    .sort((a, b) => byTime(a.e, b.e));

/** What a row says of an event at its end: signed up, or the way to. */
const Act = ({ e }: { e: HomeEvent }) =>
  e.signedUp ? (
    <span class="rs-chip ok">{t("已报名")}</span>
  ) : e.status === "open" ? (
    <span class="rs-do">{t("报名")}</span>
  ) : (
    <span class="rs-chip">{t("已截止")}</span>
  );

/** The next event of any group as the one large block, as 今天 has it in a group (Today.tsx). */
function Hero({ g, e, today }: Coming & { today: string }) {
  return (
    <a class="sp-poster" href={at(g, `/e/${e.code}`)} rel="external">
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

/** One more event, a line: when, where, whose, and the way in. */
function EventLine({ g, e, when }: Coming & { when: string }) {
  return (
    <a class="rs-row" style={{ "--g": g.color }} href={at(g, `/e/${e.code}`)} rel="external">
      <b class="rs-when">{when}</b>
      <span class="rs-x">
        <strong>{e.title || e.location}</strong>
        <small>
          <i class="rs-dot" />
          {named(g.name)}
          {elsewhere(e) && ` ·${elsewhere(e)}`} · {t("{n} 人", { n: e.headcount })}
        </small>
      </span>
      <Act e={e} />
    </a>
  );
}

/** With one group only, its own figures, as its 今天 has them: Rally is then that group's app. */
function OwnFigures({ g, today }: { g: HomeGroup; today: string }) {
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

const joinGroup = (e: Event) => {
  // The app has its own page for it, with the phone's scanner.
  if (!capApp()) return;
  e.preventDefault();
  openAppJoin();
};

/**
 * What is owed, in one card at the top of 群组 (12/25): the total and 去付款. One group's bill goes
 * straight to that group; with more, the card opens to a line a group.
 */
function Owing(props: { bills: HomeGroup[] }) {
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
 * 群组 in the new look. The next event of any group is the large block; the rest of that day's are
 * lines under it, three at most, then the way to 活动 (Ke Li 2026-12-24: 「群多了之后，每天都有好几场活动」).
 * With one group the page is that group's: its name as the title, its figures and what comes next.
 * With more, the groups are a list, today's and the ones opened lately first.
 */
function SportGroups(props: { me: HomeMe; tabs: TabsAt }) {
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
          const [first, ...later] = coming;
          const sameDay = first ? later.filter((c) => c.e.date === first.e.date) : [];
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
              {first && <Hero {...first} today={today} />}
              {only ? (
                <>
                  <OwnFigures g={only} today={today} />
                  {later.length > 0 && (
                    <>
                      <h2 class="sp-sec">{t("接下来")}</h2>
                      <div class="sp-rows">
                        {later.slice(0, 3).map((c) => (
                          <EventLine key={c.e.code} {...c} when={dayWord(c.e.date, today)} />
                        ))}
                      </div>
                    </>
                  )}
                  {!first && (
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
              ) : (
                sameDay.length > 0 && (
                  <div class="sp-rows rs-more">
                    {sameDay.slice(0, 3).map((c) => (
                      <EventLine key={c.g.home + c.e.code} {...c} when={c.e.startTime} />
                    ))}
                    {sameDay.length > 3 && (
                      <a class="rs-all" href="/groups/events">
                        {t("这一天还有 {n} 场 · 全部活动", { n: sameDay.length - 3 })}
                      </a>
                    )}
                  </div>
                )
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
                        <div key={g.home} class="rs-row rs-g" style={{ "--g": g.color }}>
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

/** 活动 in the new look: every group's events by day, the day as a block at the start of the line. */
function SportEvents(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const today = todayIs();
  const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10);
  const line = (c: Coming) => (
    <a
      key={c.g.home + c.e.code}
      class="rs-row"
      style={{ "--g": c.g.color }}
      href={at(c.g, `/e/${c.e.code}`)}
      rel="external"
    >
      <span class="sp-date">
        <b>{c.e.date === today ? t("今天") : md(c.e.date)}</b>
        <small>{weekday(c.e.date)}</small>
      </span>
      <span class="rs-x">
        <strong>
          {c.e.startTime} {c.e.title || c.e.location}
        </strong>
        <small>
          <i class="rs-dot" />
          {named(c.g.name)}
          {elsewhere(c.e) && ` ·${elsewhere(c.e)}`} · {t("{n} 人", { n: c.e.headcount })}
        </small>
      </span>
      <Act e={c.e} />
    </a>
  );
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
                  <div class="sp-rows">{week.map(line)}</div>
                </>
              )}
              {after.length > 0 && (
                <>
                  <h2 class="sp-sec">{t("之后")}</h2>
                  <div class="sp-rows">{after.map(line)}</div>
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

export function RallyHome(props: { page: "groups" | "events" | "me"; me: HomeMe; tabs: TabsAt }) {
  const sport = sportUi();
  if (props.page === "events") return sport ? <SportEvents {...props} /> : <Events {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return sport ? <SportGroups {...props} /> : <MyGroups {...props} />;
}
