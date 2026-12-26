import { BASE } from "./base";

/**
 * The groups whose pages were opened on this phone, the latest first: what Rally's 排行榜 opens on when
 * no group was chosen there (pages/rally/sport.tsx lately).
 */
const RECENT = "groups-recent";
function recent(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function noteOpened() {
  const here = `${location.origin}${BASE}`;
  try {
    localStorage.setItem(RECENT, JSON.stringify([here, ...recent().filter((x) => x !== here)].slice(0, 20)));
  } catch {
    // nowhere to keep it: the groups stay in Rally's order
  }
}
