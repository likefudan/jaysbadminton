import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Loaded } from "../hooks";
import { chosenLang, isLang, setLang, t, tm } from "../lang";
import { useStaging } from "../site";
import "../rally.css";

/**
 * Rally's look (ops/src/hubCss.ts, here rally.css) for the pages of this website that to people are
 * Rally's: 我的群 and 建群 (Groups.tsx) and 管理 (Manage.tsx).
 */

const cookie = (name: string) =>
  document.cookie
    .split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** As Rally's 我的 › 外观 says, else as the phone is. */
function useDark(): boolean {
  const query = matchMedia("(prefers-color-scheme: dark)");
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const on = () => setPhone(query.matches);
    query.addEventListener?.("change", on);
    return () => query.removeEventListener?.("change", on);
  }, []);
  const mode = cookie("ops-mode");
  return mode === "dark" || (mode !== "light" && phone);
}

const ICONS = {
  groups:
    "M5.5 3.5H9a2 2 0 0 1 2 2V9a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2zM15 3.5h3.5a2 2 0 0 1 2 2V9a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2zM5.5 13H9a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2zM15 13h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2z",
  events: "M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4",
  me: "M16 8.5a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4.5 20.5c1.3-3.7 4.2-5.5 7.5-5.5s6.2 1.8 7.5 5.5",
  manage:
    "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M18 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M12 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
};

/** The tab bar's: which tab this page is under, and what the others are for this person. */
export interface TabsAt {
  on: "groups" | "me" | "manage";
  /** Whether Rally is at this address. On the test site it isn't: only the pages here have a tab. */
  rally: boolean;
  /** How much waits for them in 管理; null without that tab. */
  waiting: number | null;
}
/** Rally's tab bar (ops/src/home.ts). */
function Tabs({ on, rally, waiting }: TabsAt) {
  const tab = (at: TabsAt["on"] | "events", href: string, label: string, n = 0) => (
    <a href={href} class={at === on ? "on" : undefined} aria-current={at === on ? "page" : undefined}>
      <Icon d={ICONS[at]} />
      <span>{label}</span>
      {n > 0 && <i class="rl-dot">{Math.min(n, 99)}</i>}
    </a>
  );
  // One tab alone leads nowhere.
  if (!rally && waiting === null) return null;
  return (
    <nav class="rl-tabs" aria-label={t("主导航")}>
      {tab("groups", rally ? "/" : "/groups", t("我的群"))}
      {rally && tab("events", "/events", t("活动"))}
      {rally && tab("me", "/me", t("我的"))}
      {waiting !== null && tab("manage", "/groups/manage", t("管理"), waiting)}
    </nav>
  );
}
const Icon = ({ d }: { d: string }) => (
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
    <path d={d} />
  </svg>
);

export function Screen(props: {
  title: string;
  /** Where ‹ leads, and that page's name. */
  back?: [href: string, label: string];
  tabs?: TabsAt;
  /** Said under the title. */
  sub?: string;
  wide?: boolean;
  children: ComponentChildren;
}) {
  const dark = useDark();
  const test = useStaging();
  // The language chosen in Rally, without changing what this browser keeps for the groups' pages.
  useEffect(() => {
    const lang = cookie("ops-lang");
    if (isLang(lang) && lang !== chosenLang()) setLang(lang, false);
  }, []);
  useEffect(() => {
    document.title = `${props.title} · ${t("Rally约球")}`;
  }, [props.title]);
  return (
    <div class={`rl${dark ? " rl-night" : ""}`}>
      {/* As on Rally's own pages there (ops/src/home.ts). */}
      {test && <i class="rl-test">{t("测试站")}</i>}
      <main class={props.wide ? "rl-wrap rl-wide" : "rl-wrap"}>
        {props.back && (
          <a class="rl-back" href={props.back[0]}>
            ‹ {props.back[1]}
          </a>
        )}
        <h1>{props.title}</h1>
        {props.sub && <p class="rl-sub">{props.sub}</p>}
        {props.children}
      </main>
      {props.tabs && <Tabs {...props.tabs} />}
    </div>
  );
}

export const Head = (props: { title: string; end?: ComponentChildren }) => (
  <div class="rl-head">
    <h2>{props.title}</h2>
    {props.end && <small>{props.end}</small>}
  </div>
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
  const inside = (
    <>
      <span class="rl-what">
        {props.label}
        {props.sub && <small>{props.sub}</small>}
      </span>
      <span class="rl-end">
        {props.end}
        {(props.href || props.onClick) && <i aria-hidden="true">›</i>}
      </span>
    </>
  );
  const cls = props.bad ? "rl-row bad" : "rl-row";
  if (props.href)
    return (
      <a class={cls} href={props.href}>
        {inside}
      </a>
    );
  if (props.onClick)
    return (
      <button type="button" class={cls} disabled={props.disabled} onClick={props.onClick}>
        {inside}
      </button>
    );
  return <div class={cls}>{inside}</div>;
}
export const Tag = (props: { tone?: "red" | "amber"; children: ComponentChildren }) => (
  <span class={`rl-tag ${props.tone ?? ""}`}>{props.children}</span>
);
export const Oops = ({ error }: { error?: string }) =>
  error ? (
    <p class="rl-error" role="alert">
      {error}
    </p>
  ) : null;
export function Wait<T>(props: { result: Loaded<T>; children: (data: T) => ComponentChildren }) {
  const r = props.result;
  if (r.state === "loading") return <p class="rl-note">{t("加载中…")}</p>;
  if (r.state === "error") return <Oops error={tm(r.message)} />;
  return <>{props.children(r.data)}</>;
}
export const Nothing = (props: { title: string; children?: ComponentChildren }) => (
  <div class="rl-empty">
    <b>{props.title}</b>
    {props.children && <p>{props.children}</p>}
  </div>
);
