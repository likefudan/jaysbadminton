import { BASE, SITE } from "./base";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { toPacific } from "../shared/time";
import { AppearanceSheet } from "./Appearance";
import { Avatar } from "./Avatar";
import { DeveloperSwitch } from "./DeveloperTools";
import { SettingRow } from "./components";
import { TAB_DATA, useApi, warm } from "./hooks";
import { LANGS, fmtDate, isAdminPath, setLang, t, tk, tx, useLang } from "./i18n";
import { type AppGroup, appGroups, buzz, capApp, enterAppGroup, openAppGroups, rememberAppGroupName } from "./native";
import { SportSheet } from "./SportSheet";
import { useStaleAt } from "./offline";
import { Logout } from "./pages/Account";
import { useRally, useSiteTitle, useSponsor, useStaging } from "./site";
import { notePage, setSportUi, sportUi } from "./sport";
import { slideBack } from "./transitions";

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

type Tab = "today" | "events" | "boards" | "me" | "manage";
type Session = {
  signedIn: boolean;
  hasMember?: boolean;
  pending?: boolean;
  role?: string;
  picture?: string | null;
};

const HREF: Record<Tab, string> = {
  today: "/",
  events: "/me",
  boards: "/me/boards",
  me: "/me/profile",
  manage: "/admin/google",
};
const LABEL: Record<Tab, string> = {
  today: tk("今天"),
  events: tk("活动"),
  boards: tk("排行榜"),
  me: tk("我的"),
  manage: tk("管理"),
};

/** The tab a page belongs to: an event's page to 活动, the legal pages to 我的. */
export function sportTabOf(path: string): Tab | null {
  if (isAdminPath(path)) return "manage";
  if (path === "/") return "today";
  if (path === "/me/boards") return "boards";
  if (path === "/me/profile" || path === "/privacy" || path === "/terms") return "me";
  if (path === "/me" || path.startsWith("/e/")) return "events";
  return null;
}

/** The pages a tab opens on, the ones for signing in and an old member link: nothing to go back to. */
const isTop = (path: string) =>
  /^\/(me(\/(profile|boards))?|login|join|recover)?$/.test(path) || isAdminPath(path) || path.startsWith("/m/");
const SIGN_IN = /^\/(me|login|join|recover|m)(\/|$)/;

function useSportTabs(session: Session | null): Tab[] | null {
  if (!session?.signedIn) return null;
  const tabs: Tab[] = session.hasMember && !session.pending ? ["today", "events", "boards", "me"] : [];
  if (session.role && session.role !== "member") tabs.push("manage");
  return tabs.length > 1 ? tabs : null;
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
  const member = !!tabs?.includes("today");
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

  function back() {
    const entered = (history.state as { spEntry?: boolean } | null)?.spEntry;
    slideBack(() => (entered ? route(tab ? HREF[tab] : "/", true) : history.back()));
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
          <GroupPill site={site} signedIn={!!session?.signedIn} />
        ) : (
          <>
            <button type="button" class="sp-cir" aria-label={t("返回")} onClick={back}>
              <Chevron d="M15 5l-7 7 7 7" size={22} />
            </button>
            <span class="sp-top-title">{props.title}</span>
          </>
        )}
        <span class="sp-gap" />
        {top && session?.signedIn && tabs && (
          <a class="sp-me" href={HREF.me} aria-label={t("我的")}>
            <Avatar src={session.picture} size={40} />
          </a>
        )}
        {session && !session.signedIn && !SIGN_IN.test(path) && !isAdminPath(path) && (
          <a class="sp-pill sp-pill-acc" href="/login">
            {t("登录 / 注册")}
          </a>
        )}
      </header>
      <main>
        {top ? (
          <div class="sp-head">
            {/* The group's name is in the pill above; only 今天 says the date here. */}
            {tab === "today" && named && <p class="sp-eyebrow">{fmtDate(toPacific(new Date()).date, false)}</p>}
            <h1>{named ?? props.title}</h1>
            {!named && props.subtitle && <p class="subtitle">{props.subtitle}</p>}
          </div>
        ) : (
          <h1 class="sr-only">{props.title}</h1>
        )}
        <div key={props.oneColumn ? "one" : "two"} class={props.oneColumn ? "page-body one-col" : "page-body"}>
          {props.children}
        </div>
        {top && (tab === "me" || !tabs) && !isAdminPath(path) && (
          <About signedIn={!!session?.signedIn && tab === "me"} />
        )}
      </main>
      {staging && <DeveloperSwitch />}
      {tabs && <SportTabs tabs={tabs} current={tab} />}
    </div>
  );
}

/** "10:32" for today, the day and time for an earlier day. */
function keptTime(at: number): string {
  const p = toPacific(new Date(at));
  return p.date === toPacific(new Date()).date ? p.time : `${fmtDate(p.date, false)} ${p.time}`;
}

/** The group's name at the top left. In the app it opens 「我的群」, where the other groups are. */
function GroupPill(props: { site: string; signedIn: boolean }) {
  const rally = useRally();
  const inner = (
    <>
      <i aria-hidden="true" />
      <span>{props.site}</span>
    </>
  );
  const [open, setOpen] = useState(false);
  return capApp() ? (
    <>
      <button
        type="button"
        class="sp-pill sp-group"
        aria-label={t("我的群")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {inner}
        <Chevron d="M6 9l6 6 6-6" size={14} />
      </button>
      {open && <GroupSheet onClose={() => setOpen(false)} />}
    </>
  ) : rally && BASE && props.signedIn ? (
    // Beside the 总入口: back to it, where the other groups are.
    <a class="sp-pill sp-group" href={`${location.origin}/`} aria-label={`${props.site} · ${t("我的群")}`}>
      {inner}
      <Chevron d="M6 9l6 6 6-6" size={14} />
    </a>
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
    <SportSheet title={t("我的群")} onClose={props.onClose}>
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
      <button type="button" class="button secondary block" onClick={openAppGroups}>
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

/** 今天 · 活动 · 排行榜 · 我的, and 管理 for the Owner, admins and organizers: a dark capsule at the bottom. */
function SportTabs(props: { tabs: Tab[]; current: Tab | null }) {
  return (
    <nav class="app-tabs sp-tabs" aria-label={t("主导航")}>
      {props.tabs.map((k) => (
        <a
          key={k}
          href={HREF[k]}
          class={k === props.current ? "on" : ""}
          aria-current={k === props.current ? "page" : undefined}
          onClick={() => {
            buzz();
            if (k === props.current) window.scrollTo({ top: 0, behavior: "smooth" });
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
          <span>{t(LABEL[k])}</span>
        </a>
      ))}
    </nav>
  );
}

const ICONS: Record<Tab, ComponentChildren> = {
  today: <path d="M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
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
function About(props: { signedIn: boolean }) {
  const [looks, setLooks] = useState(false);
  const lang = useLang();
  const sponsor = useSponsor();
  return (
    <>
      <section class="card set-list sp-about">
        <SettingRow label={t("外观")} onClick={() => setLooks(true)} />
        <SettingRow
          label={t("语言")}
          value={LANGS.find((l) => l.id === lang)?.name}
          panel={(close) => (
            <div class="sp-langs" role="radiogroup" aria-label={t("语言")}>
              {LANGS.map((l) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={l.id === lang}
                  key={l.id}
                  class={l.id === lang ? "button" : "button secondary"}
                  lang={l.id}
                  onClick={() => {
                    close();
                    setLang(l.id);
                  }}
                >
                  {l.name}
                </button>
              ))}
            </div>
          )}
        />
        <SettingRow label={t("隐私政策")} href="/privacy" />
        <SettingRow label={t("使用条款")} href="/terms" />
      </section>
      {props.signedIn && <Logout />}
      {sponsor && (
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
      {looks && <AppearanceSheet onClose={() => setLooks(false)} />}
    </>
  );
}

/**
 * 新界面（试用） in 设置: this phone's (or browser's) own switch (sport.ts), on every site.
 */
export function SportRow() {
  const on = sportUi();
  return (
    <SettingRow
      label={t("新界面（试用）")}
      sub={t("运动风的新样子，还在逐步完成")}
      value={on ? t("已开启") : t("未开启")}
      onClick={() => setSportUi(!on)}
    />
  );
}
