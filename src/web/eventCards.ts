import { useEffect, useState } from "preact/hooks";

/**
 * How 活动 lists every group's events (Ke Li 2026-12-26: she liked both, so each person picks under
 * 我的): 日历事件, a low card with the date as a block of the group's colour, or 迷你海报, the large
 * card of 群组 made small. Kept on this device.
 */
export type EventCards = "calendar" | "poster";
const KEY = "event-cards";
const watchers = new Set<() => void>();

export function eventCards(): EventCards {
  try {
    return localStorage.getItem(KEY) === "poster" ? "poster" : "calendar";
  } catch {
    return "calendar";
  }
}
export function setEventCards(style: EventCards) {
  try {
    if (style === "poster") localStorage.setItem(KEY, style);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: nothing is kept */
  }
  for (const w of watchers) w();
}
export function useEventCards(): EventCards {
  const [style, setStyle] = useState(eventCards);
  useEffect(() => {
    const w = () => setStyle(eventCards());
    watchers.add(w);
    return () => void watchers.delete(w);
  }, []);
  return style;
}
