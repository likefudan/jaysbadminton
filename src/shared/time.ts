// A group's business times are in its own time zone (Ke Li 2026-12-24: 每群一个时区), Pacific time unless
// it says otherwise. The Worker stores UTC ISO strings; these helpers convert both ways with Intl, so
// daylight-saving changes are handled by the runtime's tz database. A zone is an IANA name, never an
// offset: "America/New_York".

/** The zone of a group that names none, and of what belongs to the website as a whole. */
export const DEFAULT_TZ = "America/Los_Angeles";

const formats = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formats.set(tz, f);
  }
  return f;
}

/** Whether this is a zone the runtime knows by name: "Asia/Shanghai" or "UTC", not an offset or "PST". */
export function isZone(tz: string): boolean {
  if (tz !== "UTC" && !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(tz)) return false;
  if (tz.length > 64) return false;
  try {
    partsFmt(tz);
    return true;
  } catch {
    return false;
  }
}

export interface LocalParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  weekday: number; // 0 = Sunday
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The date and the clock an instant has in a zone. */
export function toLocal(iso: string | Date, tz: string): LocalParts {
  const p = Object.fromEntries(
    partsFmt(tz)
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    weekday: WEEKDAYS.indexOf(p.weekday!),
  };
}

const wall = (date: string, time: string) => {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  return Date.UTC(y, mo - 1, d, h, mi);
};

/** Converts a wall-clock date + time in a zone to a UTC ISO string. */
export function localToUtc(date: string, time: string, tz: string): string {
  const asUtc = wall(date, time);
  // How far the zone's clock is ahead of UTC at an instant, to the minute.
  const ahead = (t: number) => {
    const p = toLocal(new Date(t), tz);
    return wall(p.date, p.time) - Math.floor(t / 60_000) * 60_000;
  };
  // The offset at the wall time read as UTC is right except within hours of a clock change; the second
  // round takes the offset at the instant that gave. A time an autumn change has twice is its first; one
  // a spring change skips lands within the hour beside it.
  const first = asUtc - ahead(asUtc);
  return new Date(asUtc - ahead(first)).toISOString();
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

const WEEKDAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** An event's date: "2026年10月6日 周二" (or "10月6日 周二" with withYear = false). */
export function formatDateZh(date: string, withYear = true): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return `${withYear ? `${y}年` : ""}${m}月${d}日 ${WEEKDAY_ZH[weekday]}`;
}

/** "10月5日 周一 20:00" for a UTC instant (deadlines, receipts), on the clock of a zone. */
export function formatInstantZh(iso: string, tz: string): string {
  const p = toLocal(iso, tz);
  return `${formatDateZh(p.date, false)} ${p.time}`;
}
