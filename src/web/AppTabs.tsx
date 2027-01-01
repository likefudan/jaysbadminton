import type { ComponentChildren } from "preact";
import { BASE } from "./base";
import { showsToday } from "./site";
import { currentLang, t } from "./i18n";
import { tk } from "./lang";
import { capApp, openAppGroups } from "./native";

/** 今天 is Rally's alone, and only for who turned 显示今天 on (site.ts showsToday). */
export type Tab = "today" | "events" | "boards" | "me" | "manage";

/**
 * Beside the 总入口 a group's pages have Rally's bar, not one of their own (Ke Li 2026-12-26: one bar,
 * the same for everyone, and nothing to "enter"): each tab is Rally's page of every group, which is
 * another page load (in the app through its first page, which signs in there). A group's own pages are
 * reached from those, and the name at the top left leads back.
 */
export const besideRally = (rally: boolean) => rally && !!BASE;
const RALLY_PAGE: Record<Tab, string> = {
  today: "/today",
  events: "/events",
  boards: "/boards",
  me: "/me",
  manage: "/manage",
};
export const rallyHref = (tab: Tab) => `${location.origin}/groups${RALLY_PAGE[tab]}`;
export function toRally(e: Event, tab: Tab) {
  if (!capApp()) return;
  e.preventDefault();
  openAppGroups(RALLY_PAGE[tab]);
}
/** Whether Rally's own bar has 管理 for this person, as its pages last saw it (RallyLook.tsx). */
const MANAGES = "rally-manages";
export function keepManages(yes: boolean) {
  try {
    localStorage.setItem(MANAGES, yes ? "1" : "0");
  } catch {
    // nowhere to keep it: a group's pages go by the role there
  }
}
function rallyManages(): boolean {
  try {
    return localStorage.getItem(MANAGES) === "1";
  } catch {
    return false;
  }
}
/** Rally's tabs for whoever is signed in, as a group's page knows them: 管理 for who runs this group or another. */
export const rallyTabs = (role: string | undefined): Tab[] => [
  ...(showsToday() ? (["today"] as const) : []),
  "events",
  "boards",
  "me",
  ...((role && role !== "member") || rallyManages() ? (["manage"] as const) : []),
];

/**
 * A tab's label. In English 排行榜 is "Ranks" here: "Leaderboard" is twice as long as the other labels
 * and fills its slot; the page itself keeps the full word.
 */
/**
 * The name of the first tab, for who turned it on: today's and tomorrow's events (Ke Li 2026-12-31: a morning
 * event has to be seen the evening before). Written here alone: the bar, the page's title and the switch under
 * 外观 all ask for it, so that another name is this line and its line in messages.ts.
 */
export const SOON_TAB = tk("近期");

export const tabLabel = (tab: string, zh: string) => (tab === "boards" && currentLang() === "en" ? "Ranks" : t(zh));

/** One tab of the bar: where it leads, its name and drawing, and what waits there. */
export interface TabItem {
  key: string;
  href: string;
  label: string;
  icon: ComponentChildren;
  on: boolean;
  /** A red count on the tab (Rally's 管理). */
  count?: number;
  /** Done at a tap, whatever else follows (a buzz in the app). */
  tap?: () => void;
  /** A tab that leaves this web app (a group's 群组): a page load, which the app may take over. */
  away?: (e: Event) => void;
}

export const ICONS: Record<Tab, ComponentChildren> = {
  // A page of a day calendar: today, where 活动 is the month's sheet.
  today: (
    <>
      <rect x="4" y="4.5" width="16" height="16" rx="3.5" />
      <path d="M8.5 2.8v3.4M15.5 2.8v3.4" />
      <circle cx="12" cy="13.5" r="2.6" fill="currentColor" stroke="none" />
    </>
  ),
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
