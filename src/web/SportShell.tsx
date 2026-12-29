import { BASE, SITE } from "./base";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { toLocal } from "../shared/time";
import { LangSwitch } from "./LangSwitch";
import { LanguageRow, LooksRow } from "./OwnSettings";
import { DeveloperSwitch } from "./DeveloperTools";
import { SettingRow } from "./components";
import { inWeChat, WeChatBanner, WeChatSheet } from "./WeChat";
import { TAB_DATA, useApi, warm } from "./hooks";
import { fmtDate, isAdminPath, t, tk, tx } from "./i18n";
import { type Tab, besideRally, rallyHref, rallyTabs, tabLabel, toRally } from "./AppTabs";
import { type AppGroup, appGroups, buzz, capApp, enterAppGroup, openAppGroups, rememberAppGroupName } from "./native";
import { SportSheet } from "./SportSheet";
import { useStaleAt } from "./offline";
import { Logout } from "./pages/Account";
import { useRally, useSiteTitle, useSponsor, useStaging } from "./site";
import { noteOpened } from "./recentGroups";
import { notePage, sportUi } from "./sport";
import { slideBack } from "./transitions";
import { siteZone } from "./zone";

/**
 * 运动风 (方案 C, Ke Li 2026-12-15): the shell around every page in the new look. No website header
 * or footer: the group's name is a pill at the top left, a big title names the tab, and a page
 * opened from another has a back button and its own name instead. The tabs are 今天 · 活动 ·
 * 排行榜 · 我的 (and 管理 for those who run events). What the old top bar and footer held (外观,
 * 语言, the legal pages, signing out) is a list at the bottom of 我的.
 */
export interface PageProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  /** No big title on the page itself (the old look only; here the tab names the page). */
  bare?: boolean;
  /** One column on a wide screen as well: the page lays out its own halves. */
  oneColumn?: boolean;
  children: ComponentChildren;
}

type Session = {
  signedIn: boolean;
  hasMember?: boolean;
  pending?: boolean;
  role?: string;
  picture?: string | null;
  email?: string | null;
};

const HREF: Record<Tab, string> = {
  events: "/",
  boards: "/me/boards",
  me: "/me/profile",
  manage: "/admin/google",
};
const LABEL: Record<Tab, string> = {
  events: tk("活动"),
  boards: tk("排行榜"),
  me: tk("我的"),
  manage: tk("管理"),
};

/** The tab a page belongs to: an event's page to 活动, the legal pages to 我的. */
export function sportTabOf(path: string): Tab | null {
  if (isAdminPath(path)) return "manage";
  if (path === "/me/boards") return "boards";
  if (path === "/me/profile" || path === "/privacy" || path === "/terms" || path === "/owner-terms") return "me";
  if (path === "/" || path === "/me" || path.startsWith("/e/")) return "events";
  return null;
}

/** The pages a tab opens on, the ones for signing in and an old member link: nothing to go back to. */
const isTop = (path: string) =>
  /^\/(me(\/(profile|boards))?|login|join|recover)?$/.test(path) || isAdminPath(path) || path.startsWith("/m/");
const SIGN_IN = /^\/(me|login|join|recover|m)(\/|$)/;

function useSportTabs(session: Session | null): Tab[] | null {
  const rally = useRally();
  if (!session?.signedIn) return null;
  // Beside Rally the bar is Rally's, the same on every page (AppTabs.tsx).
  if (besideRally(rally)) return rallyTabs(session.role);
  const tabs: Tab[] = session.hasMember && !session.pending ? ["events", "boards", "me"] : [];
  if (session.role && session.role !== "member") tabs.push("manage");
  if (tabs.length < 2) return null;
  return tabs;
}

// The page this visit began on: 返回 there has nothing behind it but what opened the site (in the
// app, the list of groups), so it goes to the page's tab instead.
try {
  if (sportUi()) history.replaceState({ ...(history.state as object | null), spEntry: true }, "");
} catch {
  // no history to mark: 返回 goes back as the browser does
}

export function SportPage(props: PageProps) {
  const site = useSiteTitle();
  const staging = useStaging();
  const staleAt = useStaleAt();
  const { path, route } = useLocation();
  const [res] = useApi<Session>("/api/auth/session");
  const session = res.state === "ok" ? res.data : null;
  const tabs = useSportTabs(session);
  const tab = sportTabOf(path);
  const top = isTop(path);
  const named = top && tabs && tab ? t(LABEL[tab]) : null;
  useEffect(() => notePage(), [path]);
  // The other tabs' answers, asked for once this page is up: each tab then opens with its content.
  const away = besideRally(useRally());
  const member = !!tabs?.includes("events") && !!session?.hasMember && !session.pending;
  useEffect(() => {
    if (!member) return;
    const id = setTimeout(() => warm(TAB_DATA), 400);
    return () => clearTimeout(id);
  }, [member]);
  useEffect(() => {
    document.title = props.title === site ? site : `${props.title} · ${site}`;
  }, [props.title, site]);
  // A group added by its QR code starts with its address as the name, and a group can be renamed.
  useEffect(() => {
    if (capApp()) void appGroups().then((g) => rememberAppGroupName(g, site));
  }, [site]);

  // The terms and the privacy policy at the 总入口's own address are Rally's, not a group's: its 我的
  // lists them, and there is no group here whose 我的 could be gone back to.
  const rallyOwn = useRally() && !BASE && tab === "me";
  function back() {
    const entered = (history.state as { spEntry?: boolean } | null)?.spEntry;
    // Beside Rally a page of a group is opened from Rally's own, and there is where it goes back to.
    if (entered && away && tab) return leaveTo(tab);
    slideBack(() => (entered ? route(rallyOwn ? "/groups/me" : tab ? HREF[tab] : "/", true) : history.back()));
  }
  const banner = staging || staleAt !== null;
  return (
    <div
      class={`page sp${top ? "" : " sp-sub"}${tabs ? " has-app-tabs" : ""}${tab === "me" ? " tab-me" : ""}${staleAt === null ? "" : " is-offline"}`}
    >
      <div class="sp-scrim" aria-hidden="true" />
      {staging && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
      {staleAt !== null && (
        <div class="offline-banner" role="status">
          {t("没有网络，显示的是 {time} 的内容", { time: keptTime(staleAt) })}
        </div>
      )}
      <header class={banner ? "sp-top after-banner" : "sp-top"}>
        {top ? (
          <GroupPill site={site} signedIn={!!session?.signedIn} tab={tab} />
        ) : (
          <>
            <button type="button" class="sp-cir" aria-label={t("返回")} onClick={back}>
              <Chevron d="M15 5l-7 7 7 7" size={22} />
            </button>
            <span class="sp-top-title">{props.title}</span>
          </>
        )}
        <span class="sp-gap" />
        {/* Signed in, only 语言 at the bar's end: the account and 外观 are under 我的, a tab below. */}
        {session && !session.signedIn && !SIGN_IN.test(path) && !isAdminPath(path) && <SignInPill />}
        <LangSwitch />
      </header>
      {/* Google sign-in fails inside WeChat: whoever is not signed in is told how to get to a browser. */}
      {session && !session.signedIn && !isAdminPath(path) && <WeChatBanner />}
      <main>
        {/* A tab's page is named by the bar below, so not again in large (Ke Li 2026-12-24: 「群里的页面
            这个大标题也要去掉」); a page outside the tabs still says what it is. */}
        {top && !named && !(path === "/" && !tabs) ? (
          <div class="sp-head">
            <h1>{props.title}</h1>
            {props.subtitle && <p class="subtitle">{props.subtitle}</p>}
          </div>
        ) : (
          // A visitor's first page: the group's name is in the pill above, so not again in large.
          <h1 class="sr-only">{named ?? props.title}</h1>
        )}
        <div key={props.oneColumn ? "one" : "two"} class={props.oneColumn ? "page-body one-col" : "page-body"}>
          {props.children}
        </div>
        {top && (tab === "me" || !tabs) && !isAdminPath(path) && (
          <About
            signedIn={!!session?.signedIn && tab === "me"}
            own={!!session?.signedIn && path === "/me/profile" && !!tabs?.includes("me")}
            email={session?.email}
          />
        )}
      </main>
      {staging && <DeveloperSwitch />}
      {tabs && <SportTabs tabs={tabs} current={tab} away={away} />}
    </div>
  );
}

/** 登录 / 注册 at the bar's end. In WeChat it shows the way to Safari / the browser first (Ke Li). */
function SignInPill() {
  const [steps, setSteps] = useState(false);
  const onClick = (e: MouseEvent) => {
    if (!inWeChat()) return;
    e.preventDefault();
    e.stopPropagation(); // the router follows links from the document and ignores preventDefault
    setSteps(true);
  };
  return (
    <>
      <a class="sp-pill sp-pill-acc" href="/login" onClick={onClick}>
        {t("登录 / 注册")}
      </a>
      {steps && <WeChatSheet onClose={() => setSteps(false)} />}
    </>
  );
}

/** "10:32" for today, the day and time for an earlier day. */
function keptTime(at: number): string {
  const p = toLocal(new Date(at), siteZone());
  return p.date === toLocal(new Date(), siteZone()).date ? p.time : `${fmtDate(p.date, false)} ${p.time}`;
}

/** To one of Rally's pages from a group's: a page load, or in the app its first page. */
function leaveTo(tab: Tab) {
  if (capApp()) openAppGroups(`/${tab}`);
  else location.assign(rallyHref(tab));
}

/**
 * The group's name at the top left. Beside Rally it leads back to Rally's page this one was opened from
 * (Ke Li 2026-12-26: a group is not "entered"; its pages are a level below Rally's).
 */
function GroupPill(props: { site: string; signedIn: boolean; tab: Tab | null }) {
  const rally = useRally();
  useEffect(noteOpened, []);
  const inner = (
    <>
      <i aria-hidden="true" />
      <span>{props.site}</span>
    </>
  );
  const [open, setOpen] = useState(false);
  if (rally && BASE && (props.signedIn || capApp())) {
    const tab = props.tab ?? "events";
    // As every page a level down (Ke Li 2026-12-28): a round button back, the group's name as the title.
    // A pill with the name in it read as a way into the group's details.
    return (
      <>
        <a
          class="sp-cir sp-group-back"
          href={rallyHref(tab)}
          rel="external"
          aria-label={t("返回 {name}", { name: tabLabel(tab, LABEL[tab]) })}
          onClick={(e) => toRally(e, tab)}
        >
          <Chevron d="M15 5l-7 7 7 7" size={22} />
        </a>
        <span class="sp-top-title">{props.site}</span>
      </>
    );
  }
  return capApp() ? (
    <>
      <button
        type="button"
        class="sp-pill sp-group"
        aria-label={t("群组")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {inner}
        <Chevron d="M6 9l6 6 6-6" size={14} />
      </button>
      {open && <GroupSheet onClose={() => setOpen(false)} />}
    </>
  ) : (
    <span class="sp-pill sp-group">{inner}</span>
  );
}

/**
 * 换群 without leaving the page for 「我的群」: the groups this phone has, the one on screen
 * ticked; a tap opens the other group (signed in as the same account, through the app's first
 * page, which is not shown). 全部群 is the app's own list, where a group is added or removed.
 */
function GroupSheet(props: { onClose: () => void }) {
  const [groups, setGroups] = useState<AppGroup[] | null>(null);
  useEffect(() => void appGroups().then(setGroups), []);
  return (
    <SportSheet title={t("群组")} onClose={props.onClose}>
      <ul class="sp-groups">
        {(groups ?? []).map((g) => {
          const here = g.origin === SITE;
          return (
            <li key={g.origin}>
              <button
                type="button"
                aria-current={here ? "true" : undefined}
                onClick={() => (here ? props.onClose() : enterAppGroup(g.origin))}
              >
                <i aria-hidden="true" style={{ background: g.color ?? "var(--acc)" }} />
                <span>{g.name}</span>
                {here && <b aria-hidden="true">✓</b>}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" class="button secondary block" onClick={() => openAppGroups()}>
        {t("全部群 · 加入新群")}
      </button>
    </SportSheet>
  );
}

function Chevron(props: { d: string; size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={props.size}
      height={props.size}
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={props.d} />
    </svg>
  );
}

/**
 * 活动 · 排行榜 · 我的, and 管理 for the Owner, admins and organizers: a dark capsule at the bottom. `away`:
 * the tabs are Rally's pages of every group, not this group's own.
 */
function SportTabs(props: { tabs: Tab[]; current: Tab | null; away: boolean }) {
  return (
    <nav class="app-tabs sp-tabs" aria-label={t("主导航")}>
      {props.tabs.map((k) => (
        <a
          key={k}
          href={props.away ? rallyHref(k) : HREF[k]}
          rel={props.away ? "external" : undefined}
          class={k === props.current ? "on" : ""}
          aria-current={k === props.current ? "page" : undefined}
          onClick={(e) => {
            buzz();
            if (props.away) toRally(e, k);
            else if (k === props.current) window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            {ICONS[k]}
          </svg>
          <span>{tabLabel(k, LABEL[k])}</span>
        </a>
      ))}
    </nav>
  );
}

const ICONS: Record<Tab, ComponentChildren> = {
  events: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  boards: (
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.6M17 6h2.5a2.5 2.5 0 0 1-2.6 3.6M12 14v3.5M8.5 20.5h7M9.5 17.5h5" />
    </>
  ),
  me: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20.5c1.3-3.7 4.2-5.5 7.5-5.5s6.2 1.8 7.5 5.5" />
    </>
  ),
  manage: (
    <>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
};

/**
 * What the website keeps in its top bar and footer, as one list: under 我的 for a member, and at
 * the bottom of the pages someone not yet in the group sees.
 */
function About(props: { signedIn: boolean; own?: boolean; email?: string | null }) {
  const sponsor = useSponsor();
  // Beside Rally they are under its 我的, once for every group (Ke Li 2026-12-24: 「从之前每个群的下面
  // 移到rally这里来」); someone not signed in still finds them here, before they agree to anything.
  const inRally = useRally() && props.signedIn;
  return (
    <>
      {/* A member's 我的 has 外观, 语言 and 退出登录 in its own 设置 card (Profile.tsx AppSettingsList). */}
      {!(props.own && inRally) && (
        <section class="card set-list sp-about">
          {!props.own && <LooksRow />}
          {!props.own && <LanguageRow />}
          {!inRally && <SettingRow label={t("隐私政策")} href="/privacy" />}
          {!inRally && <SettingRow label={t("使用条款")} href="/terms" />}
        </section>
      )}
      {props.signedIn && !props.own && (
        <>
          <h2 class="section-title">{t("账号")}</h2>
          <section class="card own-account">
            {props.email && <p class="muted small">{t("用 Google 账号登录：{email}", { email: props.email })}</p>}
            <Logout />
          </section>
        </>
      )}
      {sponsor && !inRally && (
        <p class="sp-sponsor">
          <span aria-hidden="true">♥ </span>
          {tx("AI 服务由 {name} 赞助", {
            name: sponsor.url ? (
              <a href={sponsor.url} target="_blank" rel="noopener">
                {sponsor.name}
              </a>
            ) : (
              sponsor.name
            ),
          })}
        </p>
      )}
    </>
  );
}
