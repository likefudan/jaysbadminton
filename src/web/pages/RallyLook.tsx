import type { ComponentChildren } from "preact";
import { useLocation } from "preact-iso";
import { useEffect } from "preact/hooks";
import { GROUPS_ICON, ICONS, TabBar, type TabItem } from "../AppTabs";
import { TopBar } from "../components";
import type { Loaded } from "../hooks";
import { chosenLang, isLang, setLang, t, tm } from "../lang";
import { useStaging } from "../site";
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
  on: "groups" | "events" | "me" | "manage";
  /** How much waits for them in 管理; null without that tab. */
  waiting: number | null;
}
/** Where Rally's tabs are: pages of this web app, so a tap switches without loading a page. */
export const RALLY = { groups: "/groups", events: "/groups/events", me: "/groups/me", manage: "/groups/manage" };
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
  return (
    <TabBar
      items={[
        item("groups", t("我的群"), GROUPS_ICON),
        item("events", t("活动"), ICONS.events),
        item("me", t("我的"), ICONS.me),
        ...(waiting === null ? [] : [item("manage", t("管理"), ICONS.manage, waiting)]),
      ]}
    />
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
  children: ComponentChildren;
}) {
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
  return (
    <div class={`page rl${props.tabs ? " has-app-tabs" : ""}${props.wide ? " rl-wide" : ""}`}>
      {test && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
      <TopBar name={t("Rally约球")} logo={test ? "logo logo-staging" : "logo"} home={RALLY.groups} />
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
