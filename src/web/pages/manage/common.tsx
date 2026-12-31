import type { ManageHome } from "../../../shared/rallyTypes";
import { useEffect, useState } from "preact/hooks";
import type { Spent } from "../../../shared/figures";
import { toLocal } from "../../../shared/time";
import { t } from "../../lang";
import { shortDay } from "../Figures";
import { sizeText } from "../Groups";
import { deviceZone } from "../../zones";
import type { TabsAt } from "../RallyLook";

export const ROOT = "/groups/manage";
/** 全站管理, one row down from 管理 (Ke Li 2026-12-24). */
export const SITE = `${ROOT}/site`;

export const waitingIn = (h: ManageHome) =>
  h.pending + h.renames + (h.flags?.length ?? 0) + (h.rising?.length ?? 0) + (h.deletable?.length ?? 0);
export const tabsOf = (h: ManageHome): TabsAt => ({ on: "manage", waiting: waitingIn(h) });

export function Words(props: { label: string; value: string; onInput: (v: string) => void }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      <textarea
        rows={2}
        maxLength={300}
        value={props.value}
        onInput={(e) => props.onInput((e.target as HTMLTextAreaElement).value)}
      />
    </label>
  );
}

export const people = (size: string) => (size === "1-10" ? t("10 人以下") : t("{size} 人", { size: sizeText(size) }));
/** "12/21", with the year when it is not this one. */
// When something was done, by the clock of whoever reads it: the groups are in zones of their own, and
// so are the people above them. Only the AI month stays the website's (Pacific time).
export const day = (iso: string) => shortDay(toLocal(iso, deviceZone()).date);
export const dayTime = (iso: string) => `${day(iso)} ${toLocal(iso, deviceZone()).time}`;
export function waited(iso: string): string {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  if (hours < 1) return t("不到 1 小时");
  return hours < 24 ? t("{n} 小时", { n: hours }) : t("{n} 天", { n: Math.floor(hours / 24) });
}

/** A list on a phone, a table where there is room for one. */
export function useWide(): boolean {
  const query = matchMedia("(min-width: 900px)");
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const on = () => setWide(query.matches);
    query.addEventListener?.("change", on);
    return () => query.removeEventListener?.("change", on);
  }, []);
  return wide;
}

// ---- The pages ----

export interface At {
  home: ManageHome;
  /** After something changed that the first page or the number on the tab shows. */
  reload: () => void;
}
