import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { BASE } from "./base";
import { BridgeMark } from "./components";
import { chosenLang, t } from "./i18n";
import { appHome, capApp, enterAppGroup, openAppGroups } from "./native";
import { useRally } from "./site";

/** A group as Rally lists it (ops /home.json, or this website's /api/groups/home). */
interface Listed {
  name: string;
  color: string;
  /** Where the group is: below this website (/g/…), or a site of its own. */
  home: string;
  events: { date: string; startTime: string }[];
}

const initial = (s: string) => Array.from(s.trim())[0]?.toUpperCase() ?? "?";
/** A group of this website, by its path: how BASE names the one that is open. */
const local = (home: string) =>
  home.startsWith(`${location.origin}/`) ? home.slice(location.origin.length) : home.replace(/\/$/, "");
const isHere = (g: Listed) => (BASE ? local(g.home) === BASE : g.home.replace(/\/$/, "") === location.origin);
function next(g: Listed): string {
  const e = [...g.events].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))[0];
  if (!e) return t("最近没有活动");
  const [, month, day] = e.date.split("-").map(Number);
  const weekday = new Intl.DateTimeFormat(chosenLang(), { weekday: "short", timeZone: "UTC" }).format(
    new Date(`${e.date}T12:00:00Z`),
  );
  return t("{day} {time} 有活动", { day: `${month}/${day} ${weekday}`, time: e.startTime });
}

/** This website answers for its groups, which all groups are; Rally only where this browser is signed in to it alone. */
async function myGroups(): Promise<Listed[]> {
  // The app is signed in to Rally with its pass, not as a browser is.
  if (capApp())
    return appHome<{ groups: Listed[] }>().then(
      (r) => r.groups,
      () => [],
    );
  for (const path of ["/api/groups/home", "/home.json"]) {
    try {
      const res = await fetch(path, { headers: { Accept: "application/json" } });
      if (res.ok) return ((await res.json()) as { groups: Listed[] }).groups;
    } catch {
      /* the other one, or only the way home */
    }
  }
  return [];
}

/** How many groups the menu lists: the rest are on Rally's 我的群, where its last row leads. */
const SHOWN = 5;
const RECENT = "groups-recent";
const where = (home: string) => new URL(home, location.origin).href.replace(/\/$/, "");
/** The groups opened on this phone, the latest first: the menu's few are the ones one goes to. */
function recent(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function noteOpened() {
  const here = `${location.origin}${BASE}`;
  try {
    localStorage.setItem(RECENT, JSON.stringify([here, ...recent().filter((x) => x !== here)].slice(0, 20)));
  } catch {
    // nowhere to keep it: the groups stay in Rally's order
  }
}
/** The one on screen first, then the ones opened most lately, then as Rally lists them. */
function few(groups: Listed[]): Listed[] {
  const order = recent();
  const rank = (g: Listed) => {
    if (isHere(g)) return -1;
    const at = order.indexOf(where(g.home));
    return at < 0 ? order.length : at;
  };
  return groups
    .map((g, i) => [g, rank(g), i] as const)
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .slice(0, SHOWN)
    .map(([g]) => g);
}

/**
 * The group's name at the top left as a menu (Ke Li 2026-12-24: 「点左上角群的名字，有个下拉菜单，
 * 可以快速切换到另外一个群，或者回到主页」): one's other groups and Rally's first page. It takes the
 * place of the 我的群 button the bar had at its end. In the app a group is entered through the app's
 * first page, which signs it in and remembers it as the one open last; a group with a website of its
 * own cannot ask Rally from there, so its name leads straight to Rally's 我的群.
 * A few groups only, the ones opened lately (Ke Li 2026-12-24: 「显示个四五个就行了」); 「所有的群」 at
 * the end leads to Rally's 我的群. In the new look the name is a pill (`pill`), with the same menu.
 */
export function GroupSwitch(props: { name: string; logo?: string; pill?: boolean }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Listed[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const rally = useRally();
  const app = capApp();
  useEffect(noteOpened, []);
  useLayoutEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  function toggle() {
    if (app && !rally) return void openAppGroups();
    setOpen(!open);
    // Asked for once, when the menu first opens: a page of a group asks the website nothing before.
    if (!asked.current) {
      asked.current = true;
      void myGroups().then(setGroups);
    }
  }
  return (
    <div class="group-switch" ref={box}>
      <button
        type="button"
        class={props.pill ? "sp-pill sp-group" : "brand brand-switch"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        {props.pill ? (
          <i aria-hidden="true" />
        ) : (
          <span class={props.logo ?? "logo"}>
            <BridgeMark />
          </span>
        )}
        <span class={props.pill ? undefined : "brand-name"}>{props.name}</span>
        <svg class="brand-caret" viewBox="0 0 12 8" width="11" height="8" aria-hidden="true">
          <path d="M1.5 1.5L6 6l4.5-4.5" />
        </svg>
      </button>
      {open && (
        <div class="group-menu" role="menu" aria-label={t("切换群")}>
          <p class="group-menu-head">{t("群组")}</p>
          {groups === null ? (
            <p class="group-menu-wait muted small">{t("加载中…")}</p>
          ) : (
            few(groups).map((g) => {
              const here = isHere(g);
              const home = where(g.home);
              return (
                <a
                  key={g.home}
                  role="menuitem"
                  class={here ? "group-menu-row on" : "group-menu-row"}
                  aria-current={here ? "true" : undefined}
                  href={`${home}/me`}
                  rel="external"
                  onClick={(e) => {
                    setOpen(false);
                    if (!app || here) return;
                    e.preventDefault();
                    enterAppGroup(home);
                  }}
                >
                  <span class="group-menu-face" style={{ background: g.color }}>
                    {initial(g.name)}
                  </span>
                  <span class="group-menu-what">
                    <strong>{g.name}</strong>
                    <small>{next(g)}</small>
                  </span>
                  {here && (
                    <svg class="group-menu-tick" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                      <path d="M3 8.5l3.2 3.2L13 4.8" />
                    </svg>
                  )}
                </a>
              );
            })
          )}
          <hr />
          <a
            role="menuitem"
            class="group-menu-row"
            href={`${location.origin}/`}
            rel="external"
            onClick={(e) => {
              if (!app) return;
              // Rally's pages in the app, signed in by the app's first page.
              e.preventDefault();
              openAppGroups();
            }}
          >
            <span class="group-menu-face plain">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" />
                <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" />
                <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" />
                <rect x="13" y="13" width="7.5" height="7.5" rx="2" />
              </svg>
            </span>
            <span class="group-menu-what">
              <strong>{t("所有的群")}</strong>
              <small>
                {groups && groups.length > SHOWN
                  ? t("还有 {n} 个群、加群", { n: groups.length - SHOWN })
                  : t("群组、加群")}
              </small>
            </span>
          </a>
        </div>
      )}
    </div>
  );
}
