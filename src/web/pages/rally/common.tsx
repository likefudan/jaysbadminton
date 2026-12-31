import type { HomeEvent, HomeGroup, HomeGroups } from "../../../shared/rallyTypes";
import { useEffect, useMemo, useState } from "preact/hooks";
import { type Loaded, onRefresh, refreshAll, useApi } from "../../hooks";
import { appHome, capApp, enterAppGroup } from "../../native";
import { chosenLang, t, tk } from "../../lang";
import { toLocal } from "../../../shared/time";
import { deviceZone, zoneShort } from "../../zones";
import { named, rememberMarks } from "../../groupMark";
import { Arrow } from "../../ui/Arrow";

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
/**
 * Told one's groups once they are first known, a moment after the page that asked has drawn
 * (RallyHome.tsx asks for what the other tabs show). Once a visit.
 */
let heard: ((groups: HomeGroup[]) => void) | null = null;
export const onFirstGroups = (f: (groups: HomeGroup[]) => void) => {
  heard = f;
};

export function useGroups(rally: boolean) {
  // In the app Rally is asked with the app's pass (native.ts appHome): no browser is signed in to it there.
  const app = capApp();
  const [mine, setMine] = useState<Loaded<HomeGroups>>({ state: "loading" });
  // Asked again at each refreshAll(), as what useApi loads is: 下拉刷新, and 再试一次 below.
  const [turn, setTurn] = useState(0);
  useEffect(() => (app ? onRefresh(() => setTurn((n) => n + 1)) : undefined), [app]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` is what asks again
  useEffect(() => {
    if (!app) return;
    let alive = true;
    appHome<HomeGroups>().then(
      (data) => alive && setMine({ state: "ok", data, path: "app" }),
      (e: Error) => alive && setMine({ state: "error", message: e.message, code: "", path: "app" }),
    );
    return () => {
      alive = false;
    };
  }, [app, turn]);
  const byApp = app && mine.state !== "error";
  const [here] = useApi<HomeGroups>(byApp ? "" : "/api/groups/home");
  const byRally = rally && !app && here.state === "error";
  const [there] = useApi<HomeGroups>(byRally ? "/home.json" : "");
  const found = byApp ? mine : byRally ? there : here;
  useEffect(() => {
    if (found.state === "ok") rememberMarks(found.data.groups);
  }, [found]);
  useEffect(() => {
    if (found.state !== "ok" || !heard) return;
    const groups = found.data.groups.filter((g) => !g.member.left);
    const id = setTimeout(() => {
      heard?.(groups);
      heard = null;
    }, 400);
    return () => clearTimeout(id);
  }, [found]);
  // A group they left (退群) is no group of theirs on any page: it is listed apart, for what is owed there.
  return useMemo(
    (): Loaded<HomeGroups> =>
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
