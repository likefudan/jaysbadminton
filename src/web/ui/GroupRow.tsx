import type { ComponentChildren } from "preact";
import { Arrow } from "./Arrow";

interface Text {
  /** In bold; `plain` when it is no name. */
  label: ComponentChildren;
  plain?: boolean;
  /** More about it, a line each. */
  sub?: ComponentChildren;
  /** Before the name: a colour for a dot of it, null for a grey dot. */
  dot?: string | null;
  icon?: ComponentChildren;
}

/** What a line says, for one that is made of more than one thing to tap. */
export function RowText(props: Text) {
  const subs = [props.sub].flat().filter(Boolean);
  return (
    <>
      {props.dot !== undefined && (
        <i class="rm-dot" aria-hidden="true" style={props.dot ? `--g:${props.dot}` : undefined} />
      )}
      {props.icon}
      <span class="rs-x">
        {props.plain ? props.label : <strong>{props.label}</strong>}
        {subs.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines keep their places
          <small key={i}>{s}</small>
        ))}
      </span>
    </>
  );
}

/**
 * One line of Rally's lists of groups (in a <div class="sp-rows">): a dot of the group's colour or an icon,
 * its name with more about it below, and what stands at the end. With `href` it is a link and with
 * `onClick` alone a button; with neither it only says something. A setting's line is ui/Row.tsx.
 */
export function GroupRow(
  props: Text & {
    end?: ComponentChildren;
    /** No arrow at the end. */
    still?: boolean;
    href?: string;
    /** The link is to another part of the site, which the page's own router does not draw. */
    external?: boolean;
    onClick?: (e: Event) => void;
    disabled?: boolean;
    class?: string;
  },
) {
  const inner = (
    <>
      <RowText {...props} />
      {props.end}
      {!props.still && (props.href || props.onClick) && <Arrow />}
    </>
  );
  const cls = props.class ? `rs-row ${props.class}` : "rs-row";
  if (props.href)
    return (
      <a class={cls} href={props.href} rel={props.external ? "external" : undefined} onClick={props.onClick}>
        {inner}
      </a>
    );
  if (props.onClick)
    return (
      <button type="button" class={cls} disabled={props.disabled} onClick={props.onClick}>
        {inner}
      </button>
    );
  return <div class={cls}>{inner}</div>;
}
