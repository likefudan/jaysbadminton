import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { groupNo } from "../../shared/groupNumber";
import { type Loaded, onRefresh, refreshAll, useApi } from "../hooks";
import { appHome, appSignOut, capApp, enterAppGroup, openAppJoin } from "../native";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages, chosenLang, LANGS, type Lang, setLang, t, tk } from "../lang";
import { signOutGoogle } from "../GoogleAccount";
import { InstallPrompt, RallyInstallRow } from "../Install";
import { Oops, Screen, type TabsAt, Wait } from "./RallyLook";
import { ask } from "../ask";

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
}
interface HomeGroup {
  name: string;
  color: string;
  /** Where the group is: below this website (/g/…), or a site of its own. */
  home: string;
  member: { name: string; pending: boolean; role: string; unpaidCents: number };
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
const byTime = (a: HomeEvent, b: HomeEvent) => (a.date + a.startTime).localeCompare(b.date + b.startTime);
/** A page of a group: on this website without its address, so the browser stays in the web app's scope. */
const at = (g: HomeGroup, page: string) =>
  (g.home.startsWith(`${location.origin}/`) ? g.home.slice(location.origin.length) : g.home) + page;

/**
 * The groups and their coming events. Beside Rally it is asked, which knows the sites of their own
 * too (SBBC until it moves); signed in only here, or with no Rally, this website answers for its own.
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
  const [asked] = useApi<Groups>(rally && !app ? "/home.json" : "");
  const first = app ? mine : asked;
  const own = (!rally && !app) || first.state === "error";
  const [second] = useApi<Groups>(own ? "/api/groups/home" : "");
  return own ? second : first;
}
/** `partial`: a site didn't answer in time, so some groups may be missing. */
type Groups = { groups: HomeGroup[]; partial?: boolean };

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
      {t("我已报名")}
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
    <Screen title={t("我的群")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      <InstallPrompt rally />
      <Wait result={found}>
        {({ groups, partial }) => {
          const bills = groups.filter((g) => g.member.unpaidCents > 0);
          return (
            <>
              {partial && <Partial />}
              {groups.length ? (
                <section class="card">
                  <h2>{t("我的群")}</h2>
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
        {({ groups, partial }) => {
          const events = groups
            .filter((g) => !g.member.pending)
            .flatMap((g) => g.events.map((e) => ({ g, e })))
            .sort((a, b) => byTime(a.e, b.e));
          return (
            <>
              {partial && <Partial />}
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
          <span class="hub-face">{initial(me.email)}</span>
          <span>
            <strong>{me.email}</strong>
            <small>{t("登录的账号")}</small>
          </span>
        </div>
      </section>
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
                  : [t("想自己组织打球？申请通过后就可以建自己的群。")],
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
                <small>{t("新活动、账单出来时通知你，可以选接收哪些群的")}</small>
              </span>
              <Chevron />
            </a>
          )}
          <a class="menu-row" href="/groups/looks">
            <span>
              <strong>{t("外观")}</strong>
              <small>{t("风格、强调色、深浅色，Rally 和每个群都一样")}</small>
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

export function RallyHome(props: { page: "groups" | "events" | "me"; me: HomeMe; tabs: TabsAt }) {
  if (props.page === "events") return <Events {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return <MyGroups {...props} />;
}
