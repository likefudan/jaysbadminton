import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { followScroll } from "./barsAway";
import { t } from "./i18n";

/** The panels open now, the last on top (账号管理 opens over 登记球场). */
const stack: object[] = [];

/** True while a panel covers the page (下拉刷新 leaves its touches alone). */
export const panelOpen = () => stack.length > 0;

/** Resolves once the history.back() of a panel just closed has arrived; null when none is on its way. */
let leaving: Promise<void> | null = null;

/**
 * Runs `go`, which moves through or rewrites the history, once no closed panel's own entry is still
 * being taken off: at once as a rule. history.back() only arrives a moment later, so a step taken
 * right after 完成 (新建活动: 完成 on 标题和备注, then 创建活动 answered before the back arrived) rewrote
 * the panel's entry instead of the page's, and the back then led away from the page just opened.
 */
export function afterPanels(go: () => void) {
  if (leaving) void leaving.then(() => afterPanels(go));
  else go();
}

/**
 * A full-screen panel over the page (Ke Li 2026-11-06, option D): a top bar with 「‹ 返回」, the
 * title and an optional action on the right; the rest scrolls under it. Earlier these were bottom
 * sheets sized in vh, whose ✕ went under Safari's address bar on small phones.
 *
 * Going back: 返回, Esc, or the system's back (Android's back button, the iPhone's edge swipe, in
 * Safari and in the home-screen app alike) through a history entry of its own. No swipe of our own:
 * on top of the iPhone's it slid the panel too, so two pages showed behind it at once (Ke Li).
 * On a wide screen it is a centred card instead, and a click outside closes it.
 */
export function Panel(props: {
  title: ComponentChildren;
  /** The dialog's accessible name. */
  label: string;
  onClose: () => void;
  /** A button on the right of the top bar. */
  action?: ComponentChildren;
  class?: string;
  /** The top bar slides up while reading down and back in going up, like the site's top bar (抽奖, Ke Li 2026-11-19). */
  barAway?: boolean;
  children: ComponentChildren;
}) {
  const close = useRef(props.onClose);
  close.current = props.onClose;
  const panel = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // Opened from a bottom sheet (读取卡路里 from 历史活动's sheet): over the sheet, which otherwise lay on
  // top of it and hid its buttons. A sheet opened from a panel still comes over the panel.
  const [overSheet] = useState(() => !!document.querySelector(".sp-sheet-scrim"));

  // The bar lies over the body then, so sliding it moves nothing under it; the body starts below it.
  useLayoutEffect(() => {
    const p = panel.current;
    const b = bar.current;
    const el = body.current;
    if (!props.barAway || !p || !b || !el) return;
    const size = () => p.style.setProperty("--panel-bar-h", `${b.offsetHeight}px`);
    size();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
    ro?.observe(b);
    const off = followScroll(el, (v) => p.classList.toggle("bar-away", v));
    return () => {
      ro?.disconnect();
      off();
    };
  }, [props.barAway]);

  // Before paint, so a key pressed the moment the panel shows already finds it on top of the stack.
  useLayoutEffect(() => {
    const me = {};
    stack.push(me);
    document.documentElement.classList.add("panel-open");
    // Esc closes only the panel on top.
    // Over a sheet, Esc is this panel's alone: the sheet under it stays open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || stack[stack.length - 1] !== me) return;
      if (overSheet) e.stopImmediatePropagation();
      close.current();
    };
    addEventListener("keydown", onKey, overSheet);
    // An entry of our own, so the browser's back closes the panel instead of leaving the page.
    const mark = `panel-${Date.now()}-${Math.random()}`;
    history.pushState({ ...(history.state ?? {}), panel: mark }, "");
    let popped = false;
    const onPop = () => {
      if (history.state?.panel === mark) return; // a panel opened over this one went back
      popped = true;
      close.current();
    };
    addEventListener("popstate", onPop);
    return () => {
      stack.splice(stack.indexOf(me), 1);
      if (!stack.length) document.documentElement.classList.remove("panel-open");
      removeEventListener("keydown", onKey, overSheet);
      removeEventListener("popstate", onPop);
      // Closed with 返回 or Esc: take our entry off again. Not if a link inside moved on.
      if (!popped && history.state?.panel === mark) {
        const before = leaving;
        const gone = new Promise<void>((done) => {
          // The timer is for a back that never arrives (the page being left); nothing waits for long.
          const timer = setTimeout(arrived, 1000);
          function arrived() {
            clearTimeout(timer);
            removeEventListener("popstate", arrived);
            done();
          }
          addEventListener("popstate", arrived);
        }).then(() => before ?? undefined);
        leaving = gone;
        void gone.then(() => {
          if (leaving === gone) leaving = null;
        });
        history.back();
      }
    };
  }, []);

  // Into <body>: event cards use backdrop-filter, which would trap a fixed panel inside the card.
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside (wide screens) is a mouse shortcut; Esc and 返回 close it too
    // biome-ignore lint/a11y/useKeyWithClickEvents: same as above
    <div
      class={overSheet ? "panel-backdrop over-sheet" : "panel-backdrop"}
      onClick={(e) => e.target === e.currentTarget && props.onClose()}
    >
      <div
        ref={panel}
        class={["panel", props.barAway && "bar-slides", props.class].filter(Boolean).join(" ")}
        role="dialog"
        aria-label={props.label}
      >
        <div class="panel-bar" ref={bar}>
          <button type="button" class="panel-back" onClick={props.onClose}>
            <svg viewBox="0 0 12 20" width="11" height="18" aria-hidden="true">
              <path
                d="M10 2L2 10l8 8"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            {t("返回")}
          </button>
          <strong class="panel-title">{props.title}</strong>
          <span class="panel-action">{props.action}</span>
        </div>
        <div class="panel-body" ref={body}>
          {props.children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
