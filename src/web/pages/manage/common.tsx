import { useEffect, useState } from "preact/hooks";
import type { Spent } from "../../../shared/figures";
import { toLocal } from "../../../shared/time";
import { t } from "../../lang";
import { shortDay } from "../Figures";
import { type Application, sizeText } from "../Groups";
import { deviceZone } from "../../zones";
import type { TabsAt } from "../RallyLook";

export const ROOT = "/groups/manage";
/** 全站管理, one row down from 管理 (Ke Li 2026-12-24). */
export const SITE = `${ROOT}/site`;

export interface Home {
  /** A 网站管理员 ("admin") sees what the 超级管理员 does, but for who is named and the record. */
  role: "super" | "admin" | "reviewer";
  rally: boolean;
  pending: number;
  oldest: string | null;
  /** New names of groups that wait for review. */
  renames: number;
  decided: number;
  groups: number;
  /** For who runs the website only. */
  stopped?: number;
  members?: number;
  reviewers?: number;
  admins?: number;
  flags?: { id: number; text: string; by: string; slug: string; name: string }[];
  active?: number;
  events?: number;
  /** This month's. */
  ai?: Spent;
  /** Groups whose AI cost shot up. */
  rising?: { slug: string; name: string }[];
  /** How many problems the last check of all groups found (管理 › 健康). */
  trouble?: number;
  /** Stopped for 90 days, their Owners reminded: only the 超级管理员 is told, who alone deletes. */
  deletable?: { slug: string; name: string; stoppedAt: string }[];
  /** The month's AI budget, and whether spending is near it (80%) or over. */
  budget?: { limit: number; level: "near" | "over" | null } | null;
}
export const waitingIn = (h: Home) =>
  h.pending + h.renames + (h.flags?.length ?? 0) + (h.rising?.length ?? 0) + (h.deletable?.length ?? 0);
export const tabsOf = (h: Home): TabsAt => ({ on: "manage", waiting: waitingIn(h) });
export interface Waiting extends Application {
  name: string;
  mine: boolean;
}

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
  home: Home;
  /** After something changed that the first page or the number on the tab shows. */
  reload: () => void;
}
