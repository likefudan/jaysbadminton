import { DEFAULT_TZ, isZone } from "../shared/time";

/**
 * The time zone this group's dates and clock times are in (Ke Li 2026-12-24: 每群一个时区): the place
 * they play, not where the phone is. The site says it, and site.ts remembers it per group so that the
 * first page drawn is right. A group that names none is on Pacific time.
 */
let zone = DEFAULT_TZ;

export const siteZone = (): string => zone;

/** As the site answered, or as remembered: its zone, or none for Pacific time. Gives what it took. */
export function setSiteZone(tz: string | undefined): string {
  zone = tz && isZone(tz) ? tz : DEFAULT_TZ;
  return zone;
}

/** What belongs to the website as a whole (管理, the AI's month) is on Pacific time, whatever a group's zone. */
export const WEBSITE_TZ = DEFAULT_TZ;
