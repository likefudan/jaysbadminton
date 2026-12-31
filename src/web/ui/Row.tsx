import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

/**
 * One line of a list, on every page: what it is (`sub`: more about it below), its value at the end.
 * With `href` it is a link and with `onClick` a button; `panel` opens underneath and gets a close()
 * for after saving; with none of them it only says something. Rows stand in a <section class="card set-list">
 * (`bare` when they have no icons).
 */
export function Row(props: {
  label: ComponentChildren;
  icon?: ComponentChildren;
  sub?: ComponentChildren;
  value?: ComponentChildren;
  href?: string;
  /** The link leaves the site: a new tab. */
  outside?: boolean;
  /** The link is to another part of the site, which the page's own router does not draw. */
  external?: boolean;
  onClick?: () => void;
  panel?: (close: () => void) => ComponentChildren;
  /** Its panel starts open (a link straight to it, such as 「我的上榜设置」). */
  startOpen?: boolean;
  /** The page this row opens is showing beside the list (wide screens). */
  current?: boolean;
  /** In red: something is wrong, or it takes something away. */
  bad?: boolean;
  disabled?: boolean;
  /** It is done at once, where it stands (退出登录): no arrow. */
  here?: boolean;
}) {
  const [open, setOpen] = useState(!!props.startOpen);
  const opens = !!(props.href || props.onClick || props.panel);
  const valued = props.value != null && props.value !== false && props.value !== "";
  const inner = (
    <>
      {props.icon && (
        <span class="set-icon" aria-hidden="true">
          {props.icon}
        </span>
      )}
      <span class={valued ? "set-label" : "set-label grow"}>
        {props.label}
        {props.sub && <span class="set-sub">{props.sub}</span>}
      </span>
      {valued && <span class="set-value">{props.value}</span>}
      {opens && !props.here && (
        <svg class={open ? "set-chev open" : "set-chev"} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </>
  );
  const cls = `set-row${opens ? "" : " static"}${props.current ? " on" : ""}${props.bad ? " bad" : ""}`;
  return (
    <div class="set-item">
      {props.href ? (
        <a
          class={cls}
          href={props.href}
          target={props.outside ? "_blank" : undefined}
          rel={props.outside ? "noopener" : props.external ? "external" : undefined}
          onClick={props.onClick}
        >
          {inner}
        </a>
      ) : opens ? (
        <button
          type="button"
          class={cls}
          disabled={props.disabled}
          aria-current={props.current ? "page" : undefined}
          aria-expanded={props.panel ? open : undefined}
          onClick={props.onClick ?? (() => setOpen(!open))}
        >
          {inner}
        </button>
      ) : (
        <div class={cls}>{inner}</div>
      )}
      {open && props.panel && <div class="set-panel">{props.panel(() => setOpen(false))}</div>}
    </div>
  );
}
