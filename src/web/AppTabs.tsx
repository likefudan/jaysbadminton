import type { ComponentChildren } from "preact";
import { useLocation } from "preact-iso";
import { standalone } from "./Install";
import { BASE } from "./base";
import { useRally } from "./site";
import { useEffect } from "preact/hooks";
import { TAB_DATA, useApi, warm } from "./hooks";
import { currentLang, isAdminPath, t, tk } from "./i18n";
import { capApp, openAppGroups } from "./native";

type Tab = "groups" | "events" | "boards" | "me" | "manage";

/**
 * Rally's 群组, from a page of a group: the 总入口's own address, which is another page load (and in
 * the app its first page, which signs in there). The tab below and the last row of the group's menu
 * (GroupSwitch.tsx) both lead here.
 */
export const groupsHref = () => `${location.origin}/`;
export function toGroups(e: Event) {
  if (!capApp()) return;
  e.preventDefault();
  openAppGroups();
}
/** Whether a group's tab bar begins with 群组: beside the 总入口, where one's other groups are. */
export const groupsTab = (rally: boolean) => rally && !!BASE;

type Session = { signedIn: boolean; hasMember?: boolean; pending?: boolean; role?: string };

/**
 * Which tabs the bottom tab bar shows here, or null for none. Only in the app added to the home
 * screen (Ke Li 2026-11-14): a browser keeps the tabs at the top, since Safari has its own
 * toolbar at the bottom. Only for someone signed in with Google, and only with two tabs or more.
 */
export function useAppTabs(): Tab[] | null {
  const [session] = useApi<Session>("/api/auth/session");
  // In a browser too for a group beside Rally (Ke Li 2026-12-24): Rally's own pages have the tabs
  // there, and 我的 is where the account is now that the top bar has no picture to open.
  const rally = useRally();
  if (!(standalone() || (rally && BASE)) || session.state !== "ok" || !session.data.signedIn) return null;
  const s = session.data;
  const tabs: Tab[] = s.hasMember && !s.pending ? ["events", "boards", "me"] : [];
  if (s.role && s.role !== "member") tabs.push("manage");
  if (tabs.length < 2) return null;
  // 群组 stays in the bar inside a group (Ke Li 2026-12-25: 「下方导航栏始终保留“群组”这一栏」), first as in Rally.
  return groupsTab(rally) ? ["groups", ...tabs] : tabs;
}

/** The tab a page belongs to: an event's page to 活动, the legal pages to 我的. */
export function tabOf(path: string): Tab | null {
  if (isAdminPath(path)) return "manage";
  if (path === "/me/boards") return "boards";
  if (path === "/me/profile" || path === "/privacy" || path === "/terms" || path === "/owner-terms") return "me";
  if (path === "/" || path === "/me" || path.startsWith("/e/")) return "events";
  return null;
}

const HREF: Record<Exclude<Tab, "groups">, string> = {
  events: "/me",
  boards: "/me/boards",
  me: "/me/profile",
  manage: "/admin/google",
};
const LABEL: Record<Tab, string> = {
  groups: tk("群组"),
  events: tk("活动"),
  boards: tk("排行榜"),
  me: tk("我的"),
  manage: tk("管理"),
};

/**
 * A tab's label. In English 排行榜 is "Ranks" here: "Leaderboard" is twice as long as the other labels
 * and fills its slot; the page itself keeps the full word.
 */
export const tabLabel = (tab: string, zh: string) => (tab === "boards" && currentLang() === "en" ? "Ranks" : t(zh));

/** 活动 · 排行榜 · 我的, and 管理 for the Owner, admins and organizers: at the bottom, as in an app. */
export function AppTabs(props: { tabs: Tab[] }) {
  const { path } = useLocation();
  const current = tabOf(path);
  // The other tabs' answers, asked for once this page is up: each tab then opens with its content.
  const member = props.tabs.includes("events");
  useEffect(() => {
    if (!member) return;
    const id = setTimeout(() => warm(TAB_DATA), 400);
    return () => clearTimeout(id);
  }, [member]);
  return (
    <TabBar
      items={props.tabs.map((k) => ({
        key: k,
        href: k === "groups" ? groupsHref() : HREF[k],
        label: tabLabel(k, LABEL[k]),
        icon: ICONS[k],
        on: k === current,
        ...(k === "groups" ? { away: toGroups } : {}),
      }))}
    />
  );
}

/** One tab of the bar: where it leads, its name and drawing, and what waits there. */
export interface TabItem {
  key: string;
  href: string;
  label: string;
  icon: ComponentChildren;
  on: boolean;
  /** A red count on the tab (Rally's 管理). */
  count?: number;
  /** A tab that leaves this web app (a group's 群组): a page load, which the app may take over. */
  away?: (e: Event) => void;
}
/**
 * The bar itself: a group's tabs and Rally's (pages/RallyLook.tsx) are this one component, so that the
 * two can't drift apart (Ke Li 2026-12-24: 「尽量复用代码保证一致」).
 */
export function TabBar(props: { items: TabItem[] }) {
  return (
    <nav class="app-tabs" aria-label={t("主导航")}>
      {props.items.map((i) => (
        <a
          key={i.key}
          href={i.href}
          class={i.on ? "on" : ""}
          aria-current={i.on ? "page" : undefined}
          rel={i.away ? "external" : undefined}
          onClick={(e) => (i.away ? i.away(e) : i.on && window.scrollTo({ top: 0, behavior: "smooth" }))}
        >
          <TabIcon>{i.icon}</TabIcon>
          <span>{i.label}</span>
          {!!i.count && <i class="tab-dot">{Math.min(i.count, 99)}</i>}
        </a>
      ))}
    </nav>
  );
}

function TabIcon(props: { children: ComponentChildren }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="25"
      height="25"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  );
}

/** 群组: Rally's first tab, and a group's way back to it. */
export const GROUPS_ICON = (
  <>
    <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="13" width="7.5" height="7.5" rx="2" />
  </>
);
export const ICONS: Record<Tab, ComponentChildren> = {
  groups: GROUPS_ICON,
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
