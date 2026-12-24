// The time zones a group can be in (Ke Li 2026-12-24: 每群一个时区), named in the reader's language by the
// browser itself: "北美太平洋时间 · Los Angeles (UTC−8)". The ones most groups are in come first.
import { DEFAULT_TZ, isZone } from "../shared/time";
import { chosenLang } from "./lang";

/** Where badminton groups that speak Chinese mostly are; the full list follows them. */
export const COMMON_ZONES = [
  "America/Los_Angeles",
  "America/Denver",
  "America/Phoenix",
  "America/Chicago",
  "America/New_York",
  "Pacific/Honolulu",
  "America/Vancouver",
  "America/Toronto",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Pacific/Auckland",
  "Europe/London",
  "Europe/Paris",
];

/** Every zone this browser knows, or the common ones on one too old to say. */
export function allZones(): string[] {
  try {
    const all = (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf("timeZone");
    return all.filter(isZone);
  } catch {
    return COMMON_ZONES.filter(isZone);
  }
}

/** The zone this phone or computer is in, for a new group's first guess. */
export function deviceZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isZone(tz) ? tz : DEFAULT_TZ;
  } catch {
    return DEFAULT_TZ;
  }
}

const part = (tz: string, timeZoneName: string, at: Date): string => {
  try {
    const fmt = new Intl.DateTimeFormat(chosenLang(), { timeZone: tz, timeZoneName } as Intl.DateTimeFormatOptions);
    return fmt.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
};

/** "北美太平洋时间": the zone's own name in the reader's language, without summer or winter. */
export const zoneName = (tz: string, at = new Date()): string =>
  part(tz, "longGeneric", at) || part(tz, "long", at) || tz;

/** "台湾时间", "PT": the zone in a word or two, for beside a clock time. */
export const zoneShort = (tz: string, at = new Date()): string => part(tz, "shortGeneric", at) || city(tz);

const city = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");
/** "UTC−8", as it is on `at`. */
const offset = (tz: string, at: Date) => (part(tz, "shortOffset", at) || "").replace(/^GMT/, "UTC") || "UTC";

// Naming four hundred zones takes a phone a moment, and a form draws again at every key: said once
// for each language (the distance from UTC is as of when the page was opened).
const said = new Map<string, string>();

/** One line for a list: the zone's name, the city it is called by and how far from UTC it is now. */
export function zoneLabel(tz: string): string {
  const key = `${chosenLang()}|${tz}`;
  let label = said.get(key);
  if (label === undefined) {
    const at = new Date();
    const name = zoneName(tz, at);
    label = `${name === tz ? "" : `${name} · `}${city(tz)} (${offset(tz, at)})`;
    said.set(key, label);
  }
  return label;
}
