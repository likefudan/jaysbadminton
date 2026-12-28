import { useAskPicture } from "../askPicture";
import type { ComponentChildren } from "preact";
import { useLocation } from "preact-iso";
import { useEffect } from "preact/hooks";
import { ICONS, TabBar, type TabItem, tabLabel, keepManages } from "../AppTabs";
import { TopBar } from "../components";
import { CourtMark } from "../CourtMark";
import type { Loaded } from "../hooks";
import { chosenLang, isLang, setLang, t, tk, tm } from "../lang";
import { LangSwitch } from "../LangSwitch";
import { useStaging } from "../site";
import { sportUi } from "../sport";
import { slideBack } from "../transitions";
import { SubBar } from "../SubBar";
import "../rally.css";

/**
 * The pages of this website that to people are Rally's: 我的群 and 建群 (Groups.tsx) and 管理
 * (Manage.tsx). They look as a group's pages do (Ke Li 2026-12-24): the same top bar, cards, colours
 * and tab bar, in the look chosen under 外观; rally.css has only what the groups' pages lack.
 */

const cookie = (name: string) =>
  document.cookie
    .split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

let followed = false;

/** The tab bar's: which tab this page is under, and what the others are for this person. */
export interface TabsAt {
  on: "events" | "boards" | "me" | "manage";
  /** How much waits for them in 管理; null without that tab. */
  waiting: number | null;
}
/** Where Rally's tabs are: pages of this web app, so a tap switches without loading a page. */
export const RALLY = {
  events: "/groups/events",
  boards: "/groups/boards",
  me: "/groups/me",
  manage: "/groups/manage",
};
/** Rally's tabs, in the bar a group's tabs are in (AppTabs.tsx). */
function Tabs({ on, waiting }: TabsAt) {
  const item = (key: TabsAt["on"], label: string, icon: ComponentChildren, count = 0): TabItem => ({
    key,
    href: RALLY[key],
    label,
    icon,
    on: key === on,
    count,
  });
  // The same four for everyone, whichever group is looked at (Ke Li 2026-12-26: no 群组 tab, nothing to "enter").
  // Kept for a group's pages, whose bar is this one too (AppTabs.tsx rallyManages).
  keepManages(waiting !== null);
  const items = [
    item("events", t("活动"), ICONS.events),
    // 排行榜 is a tab of Rally's own (Ke Li 2026-12-26): one bar for everyone, whichever group is looked at.
    item("boards", tabLabel("boards", tk("排行榜")), ICONS.boards),
    item("me", t("我的"), ICONS.me),
    ...(waiting === null ? [] : [item("manage", t("管理"), ICONS.manage, waiting)]),
  ];
  if (!sportUi()) return <TabBar items={items} />;
  // The new look's capsule, as a group's tabs are in it (SportShell.tsx).
  return (
    <nav class="app-tabs sp-tabs" aria-label={t("主导航")}>
      {items.map((i) => (
        <a
          key={i.key}
          href={i.href}
          class={i.on ? "on" : ""}
          aria-current={i.on ? "page" : undefined}
          onClick={() => i.on && window.scrollTo({ top: 0, behavior: "smooth" })}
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
            {i.icon}
          </svg>
          <span>{i.label}</span>
          {!!i.count && <i class="tab-dot">{Math.min(i.count, 99)}</i>}
        </a>
      ))}
    </nav>
  );
}

export function Screen(props: {
  title: string;
  /** Where ‹ leads, and that page's name. */
  back?: [href: string, label: string];
  tabs?: TabsAt;
  /** Said under the title. */
  sub?: string;
  wide?: boolean;
  /** A tab's own first page: no title above its cards (the tab says it), as on a group's pages. */
  bare?: boolean;
  /** The new look: a line over the large title, what the title says when not the page's name, and the bar's end. */
  eyebrow?: string;
  heading?: string;
  end?: ComponentChildren;
  children: ComponentChildren;
}) {
  useAskPicture();
  const test = useStaging();
  const { route } = useLocation();
  // The language chosen in Rally, without changing what this browser keeps for the groups' pages.
  // Once a visit: a language picked on these pages since (RallyHome.tsx) is the newer choice.
  useEffect(() => {
    if (followed) return;
    followed = true;
    const lang = cookie("ops-lang");
    if (isLang(lang) && lang !== chosenLang()) setLang(lang, false);
  }, []);
  useEffect(() => {
    document.title = `${props.title} · ${t("Rally约球")}`;
  }, [props.title]);
  // The new look (运动风), as a group's pages are in it (Ke Li 2026-12-24: 「标题栏看起来还是很像一个 web」):
  // no bar across the top, Rally's mark and a large title, and the capsule of tabs.
  if (sportUi())
    return (
      <div
        class={`page sp rl rl-sp${props.back ? " sp-sub" : ""}${props.tabs ? " has-app-tabs" : ""}${props.wide ? " rl-wide" : ""}`}
      >
        <div class="sp-scrim" aria-hidden="true" />
        {test && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
        <header class={test ? "sp-top after-banner" : "sp-top"}>
          {props.back ? (
            <>
              <button
                type="button"
                class="sp-cir"
                aria-label={props.back[1]}
                onClick={() => slideBack(() => route(props.back![0]))}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path
                    d="M15 5l-7 7 7 7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
              <span class="sp-top-title">{props.title}</span>
            </>
          ) : (
            <a class="rl-brand" href={RALLY.events}>
              <span class={test ? "logo logo-staging" : "logo"}>
                <CourtMark />
              </span>
              <span>{t("Rally约球")}</span>
            </a>
          )}
          <span class="sp-gap" />
          {!props.back && props.end}
          <LangSwitch />
        </header>
        <main>
          {/* A tab's own name is in the bar below, so it is not said again in large (Ke Li 2026-12-24);
              only a heading that says more, the one group's name, is shown. */}
          {props.back || !props.heading ? (
            <h1 class="sr-only">{props.title}</h1>
          ) : (
            <div class="sp-head">
              {props.eyebrow && <p class="sp-eyebrow">{props.eyebrow}</p>}
              <h1>{props.heading}</h1>
            </div>
          )}
          {props.sub && <p class="muted small rl-sub">{props.sub}</p>}
          {props.children}
        </main>
        {props.tabs && <Tabs {...props.tabs} />}
      </div>
    );
  return (
    <div class={`page rl${props.tabs ? " has-app-tabs" : ""}${props.wide ? " rl-wide" : ""}`}>
      {test && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
      <TopBar name={t("Rally约球")} logo={test ? "logo logo-staging" : "logo"} home={RALLY.events}>
        <LangSwitch />
      </TopBar>
      <main>
        {/* One level down: the groups' own 「‹ 上一级」 bar, with the page's name in it (SubBar.tsx). */}
        {props.back && <SubBar back={() => route(props.back![0])} label={props.back[1]} title={props.title} />}
        <h1 class={props.bare || props.back ? "sr-only" : "sub-title"}>{props.title}</h1>
        {props.sub && <p class="muted small rl-sub">{props.sub}</p>}
        {props.children}
      </main>
      {props.tabs && <Tabs {...props.tabs} />}
    </div>
  );
}

export const Head = (props: { title: string; end?: ComponentChildren }) => (
  <h2 class="set-head rl-head">
    {props.title}
    {props.end && <small>{props.end}</small>}
  </h2>
);
/** One line of a list: what it is, more about it below, its value at the end; ‹href› makes it a link. */
export function Row(props: {
  label: string;
  sub?: ComponentChildren;
  end?: ComponentChildren;
  href?: string;
  onClick?: () => void;
  bad?: boolean;
  disabled?: boolean;
}) {
  const opens = !!(props.href || props.onClick);
  const inside = (
    <>
      <span class="set-label grow">
        {props.label}
        {props.sub && <span class="set-sub">{props.sub}</span>}
      </span>
      {props.end != null && props.end !== false && <span class="set-value">{props.end}</span>}
      {opens && (
        <svg class="set-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </>
  );
  // The groups' own row (components.tsx SettingRow), which a row that opens nothing is too.
  const cls = `set-row${opens ? "" : " static"}${props.bad ? " bad" : ""}`;
  return (
    <div class="set-item">
      {props.href ? (
        <a class={cls} href={props.href}>
          {inside}
        </a>
      ) : props.onClick ? (
        <button type="button" class={cls} disabled={props.disabled} onClick={props.onClick}>
          {inside}
        </button>
      ) : (
        <div class={cls}>{inside}</div>
      )}
    </div>
  );
}
export const Tag = (props: { tone?: "red" | "amber"; children: ComponentChildren }) => (
  <span class={`rl-tag ${props.tone ?? ""}`}>{props.children}</span>
);
export const Oops = ({ error }: { error?: string }) =>
  error ? (
    <p class="error" role="alert">
      {error}
    </p>
  ) : null;
export function Wait<T>(props: { result: Loaded<T>; children: (data: T) => ComponentChildren }) {
  const r = props.result;
  if (r.state === "loading") return <p class="muted">{t("加载中…")}</p>;
  if (r.state === "error") return <Oops error={tm(r.message)} />;
  return <>{props.children(r.data)}</>;
}
export const Nothing = (props: { title: string; children?: ComponentChildren }) => (
  <section class="card rl-nothing">
    <strong>{props.title}</strong>
    {props.children && <p class="muted small">{props.children}</p>}
  </section>
);
