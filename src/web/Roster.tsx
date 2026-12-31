import { useState } from "preact/hooks";
import { ownKey } from "./base";
import { offsetOf } from "../shared/stay";
import type { MyRosterEntry } from "../shared/types";

/**
 * Whether an event's list is open, and what its <details> does on a tap. Folded by default; while
 * `allow` (the event is upcoming) the choice is kept on this device for that event alone.
 */
export function useRosterFold(eventId: string, allow: boolean): [boolean, (ev: Event) => void] {
  const [remembered, setRemembered] = useState(() => readOpen().includes(eventId));
  const open = allow && remembered;
  return [
    open,
    (ev) => {
      const now = (ev.currentTarget as HTMLDetailsElement).open;
      if (!allow || now === open) return; // a past event, or the render that set it
      writeOpen(eventId, now);
      setRemembered(now);
    },
  ];
}

const key = (start: string, r: MyRosterEntry) => (r.arrive ? offsetOf(start, r.arrive) : Number.POSITIVE_INFINITY);
/**
 * 在场时间: by arrival once anyone gave one, those without a time last. Friends share their member's
 * time, so a stable sort keeps them right after the member.
 */
export const byArrival = (roster: MyRosterEntry[], start: string) =>
  roster.some((r) => r.arrive) ? [...roster].sort((a, b) => key(start, a) - key(start, b)) : roster;
export const stays = (list: MyRosterEntry[]) => list.map((r) => ({ arrive: r.arrive, leave: r.leave }));

/** Upcoming events whose 名单 the viewer left open, newest last, kept on this device only. */
const FOLD_KEY = ownKey("roster-open-events");
const FOLD_KEEP = 50; // old events drop off the front
function readOpen(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeOpen(eventId: string, open: boolean) {
  const ids = readOpen().filter((id) => id !== eventId);
  if (open) ids.push(eventId);
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(ids.slice(-FOLD_KEEP)));
    localStorage.removeItem("roster-open"); // the earlier one-for-all choice (#229)
  } catch {
    // Private mode or blocked storage: the choice still holds for this visit.
  }
}
