import { Panel } from "../Panel";
import type { ComponentChildren } from "preact";
import { toLocal } from "../../shared/time";
import { t } from "../i18n";
import { siteZone } from "../zone";

/** A wall-clock time in the group's zone for a tile, as the site shows times elsewhere: 20:42, 9:05. */
export const clock = (iso: string | number) => toLocal(new Date(iso), siteZone()).time.replace(/^0(?=\d:)/, "");

/** Over this many accounts, the lists get a search box. */
export const SEARCH_FROM = 8;
export function SheetFrame(props: {
  title: ComponentChildren;
  label: string;
  onClose: () => void;
  action?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <Panel
      title={props.title ?? props.label}
      label={props.label}
      onClose={props.onClose}
      action={props.action}
      class="cq-sheet"
    >
      {props.children}
    </Panel>
  );
}

/** A search box over many accounts (Ke Li: thirty to fifty a night). */
export function Search(props: { value: string; onInput: (v: string) => void }) {
  return (
    <input
      class="cq-search"
      type="search"
      placeholder={t("搜索账号")}
      aria-label={t("搜索账号")}
      autocapitalize="none"
      autocorrect="off"
      spellcheck={false}
      value={props.value}
      onInput={(ev) => props.onInput((ev.target as HTMLInputElement).value)}
    />
  );
}

export const matches = (name: string, query: string) => name.toLowerCase().includes(query.trim().toLowerCase());
