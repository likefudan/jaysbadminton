import { useEffect, useMemo, useState } from "preact/hooks";
import { type Loaded, onRefresh, refreshAll, useApi } from "../../hooks";
import { appHome, capApp, enterAppGroup } from "../../native";
import { chosenLang, t, tk } from "../../lang";
import type { Buddy } from "../../../shared/types";
import { toLocal } from "../../../shared/time";
import type { Kind } from "../../../shared/tournament";
import { deviceZone, zoneShort } from "../../zones";
import { named, rememberMarks } from "../../groupMark";
import { Arrow } from "../../ui/Arrow";

export interface HomeEvent {
  /** Its number in its group, for signing up from the card (an answer from before 2026-12-26 has none). */
  id?: number;
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  /** The venue's street address (an answer from before 2026-12-29 has none). */
  address?: string;
  /** The picture of the streets around that address, a path of this website; none until it is drawn. */
  map?: string;
  title: string;
  /** What a 比赛 is of; an ordinary event (and an answer from before 2026-12-30) has none. */
  kind?: Kind;
  status: "open" | "closed";
  headcount: number;
  /** Until when one can sign up; none once closed, or with no deadline (nor before 2026-12-30). */
  deadlineAt?: string;
  /** 球友也来: up to three they often play with who are signed up (buddies.ts on the server). */
  buddies?: Buddy[];
  signedUp: boolean;
  /** The moment it starts and its group's time zone (a site from before 2026-12-24 says neither). */
  startAt?: string;
  timeZone?: string;
  /** 刚打完: over, and they played it a little while ago; here for 点赞 and 卡路里, not a coming event. */
  played?: true;
}
export interface HomeGroup {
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
    /** For 群主 and 管理员: how many people wait to be let in. */
    waiting?: number;
    /** 退群: they left this group, and it is here only for what they still owe or a list not settled. */
    left?: boolean;
  };
  events: HomeEvent[];
}
export interface HomeMe {
  email: string;
  /** The account's ways in, the one it was made with first (登录方式, SignIns.tsx). */
  ways?: ("google" | "apple")[];
  /** Their groups as the directory has them. */
  groups?: unknown[];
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

export const ROLES: Record<string, string> = { owner: tk("群主"), admin: tk("管理员"), organizer: tk("组织者") };
export const money = (cents: number) => (cents / 100).toFixed(2);
export const initial = (s: string) => Array.from(s.trim())[0]?.toUpperCase() ?? "?";
export const md = (date: string) => {
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day}`;
};
export const weekday = (date: string) =>
  new Intl.DateTimeFormat(chosenLang(), { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
/**
 * The colour of a group's mark, one of the tag colours (its Owner's pick, else by its number), wherever it shows: its letter, and the edge and tag
 * of its events' cards (groupMark.tsx). Every page asks here, so that the colour has one place to come from.
 */
export const colourOf = (g: HomeGroup): string => g.color;
export { named };
// By the moment each starts: two groups' clocks can be hours apart.
export const byTime = (a: HomeEvent, b: HomeEvent) =>
  a.startAt && b.startAt
    ? a.startAt.localeCompare(b.startAt)
    : (a.date + a.startTime).localeCompare(b.date + b.startTime);
/**
 * " 台湾时间" after the clock time of an event that this device's own clock reads differently: its
 * date and time are its group's (Ke Li 2026-12-24: 每群一个时区). Nothing where they read the same.
 */
export function elsewhere(e: HomeEvent): string {
  if (!e.startAt || !e.timeZone) return "";
  const here = toLocal(e.startAt, deviceZone());
  return here.date === e.date && here.time === e.startTime ? "" : ` ${zoneShort(e.timeZone, new Date(e.startAt))}`;
}
/** A page of a group: on this website without its address, so the browser stays in the web app's scope. */
export const at = (g: HomeGroup, page: string) =>
  (g.home.startsWith(`${location.origin}/`) ? g.home.slice(location.origin.length) : g.home) + page;

/**
 * The groups and their coming events, as this website knows them: every group is on it since the last
 * ones moved here (2026-12-24), so Rally, which asks this website in turn, is only asked when this
 * browser is signed in to Rally alone.
 */
export function useGroups(rally: boolean) {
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
  const found = byApp ? mine : byRally ? there : here;
  useEffect(() => {
    if (found.state === "ok") rememberMarks(found.data.groups);
  }, [found]);
  // A group they left (退群) is no group of theirs on any page: it is listed apart, for what is owed there.
  return useMemo(
    (): Loaded<Groups> =>
      found.state !== "ok"
        ? found
        : {
            ...found,
            data: {
              ...found.data,
              groups: found.data.groups.filter((g) => !g.member.left),
              left: found.data.groups.filter((g) => g.member.left),
            },
          },
    [found],
  );
}
/** `partial`: a site didn't answer in time, so some groups may be missing. `left`: the groups they left and still owe. */
export type Groups = { groups: HomeGroup[]; left?: HomeGroup[]; partial?: boolean; more?: number };

/** Said instead of leaving groups out silently: without it, a slow moment reads as "you have no groups". */
export function Partial() {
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
export function More({ n }: { n: number }) {
  return (
    <p class="muted" role="status">
      {t("你的群很多，这里只显示其中一部分，还有 {n} 个没有显示。别的群请从它自己的链接打开。", { n })}
    </p>
  );
}

/** In the app a group is entered through the app's first page, which signs it in and remembers it as the one open last. */
export const enter =
  (g: HomeGroup, path = "/me") =>
  (e: Event) => {
    if (!capApp()) return;
    e.preventDefault();
    enterAppGroup(g.home.replace(/\/$/, ""), path);
  };

export function Status({ e }: { e: HomeEvent }) {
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

/** The arrow at the end of a row that leads somewhere: the one arrow of every row (Ke Li 2026-12-29). */
export const Chevron = () => (
  <span class="chevron rs-chev" aria-hidden="true">
    <Arrow />
  </span>
);
