import type { ComponentChildren } from "preact";
import { LangSwitch } from "../LangSwitch";
import { t } from "../lang";

/**
 * The frame around every page, a group's (SportShell.tsx) and Rally's (pages/RallyLook.tsx) alike
 * (Ke Li 2026-12-25: 「以后只要改一边，另一边都要跟着改」): the test site's strip, the bar at the top
 * with ‹ and the page's name or what the page starts it with, 语言 at its end, the page, and the capsule
 * of tabs. What differs between the two is given: whose mark starts the bar, where ‹ leads, which tabs.
 */
export function Frame(props: {
  /** Beside `page sp`: the page's own classes. */
  class?: string;
  /** The page's name: beside ‹, and for a screen reader where nothing says it in large. */
  title: string;
  /** Opened from another page: ‹, what it is called aloud and where it goes. */
  back?: { label: string; go: () => void };
  /** What starts the bar of a page with no ‹ (the group's pill, Rally's mark), and what ends it before 语言. */
  start?: ComponentChildren;
  end?: ComponentChildren;
  /** Said in large over the page: only where it says more than the tab's name does. */
  head?: { eyebrow?: string; title: string; subtitle?: string };
  staging: boolean;
  /** A strip under the test site's (没有网络). */
  banner?: ComponentChildren;
  /** Between the bar and the page, and between the page and the tabs. */
  under?: ComponentChildren;
  after?: ComponentChildren;
  /** The capsule of tabs (SportBar.tsx), where the page has one. */
  tabs?: ComponentChildren;
  children: ComponentChildren;
}) {
  const banner = props.staging || !!props.banner;
  return (
    <div
      class={`page sp${props.back ? " sp-sub" : ""}${props.tabs ? " has-app-tabs" : ""}${props.class ? ` ${props.class}` : ""}`}
    >
      <div class="sp-scrim" aria-hidden="true" />
      {props.staging && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
      {props.banner}
      <header class={banner ? "sp-top after-banner" : "sp-top"}>
        {props.back ? (
          <>
            <button type="button" class="sp-cir" aria-label={props.back.label} onClick={props.back.go}>
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <span class="sp-top-title">{props.title}</span>
          </>
        ) : (
          props.start
        )}
        <span class="sp-gap" />
        {props.end}
        <LangSwitch />
      </header>
      {props.under}
      <main>
        {props.head ? (
          <div class="sp-head">
            {props.head.eyebrow && <p class="sp-eyebrow">{props.head.eyebrow}</p>}
            <h1>{props.head.title}</h1>
            {props.head.subtitle && <p class="subtitle">{props.head.subtitle}</p>}
          </div>
        ) : (
          <h1 class="sr-only">{props.title}</h1>
        )}
        {props.children}
      </main>
      {props.after}
      {props.tabs}
    </div>
  );
}
