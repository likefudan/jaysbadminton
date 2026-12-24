import { describe, expect, it } from "vitest";
import { DEFAULT_TZ, formatDateZh, formatInstantZh, isZone, localToUtc, toLocal } from "../src/shared/time";
import { zoneOf } from "../src/worker/zone";

describe("Pacific time helpers", () => {
  it("converts summer (PDT, UTC-7) and winter (PST, UTC-8) wall times", () => {
    expect(localToUtc("2026-10-06", "19:00", DEFAULT_TZ)).toBe("2026-10-07T02:00:00.000Z");
    expect(localToUtc("2026-12-08", "19:00", DEFAULT_TZ)).toBe("2026-12-09T03:00:00.000Z");
  });

  it("round-trips through toLocal", () => {
    expect(toLocal("2026-10-07T02:00:00.000Z", DEFAULT_TZ)).toEqual({ date: "2026-10-06", time: "19:00", weekday: 2 });
  });

  it("handles the day daylight saving ends (Nov 1 2026)", () => {
    expect(toLocal(localToUtc("2026-11-01", "20:00", DEFAULT_TZ), DEFAULT_TZ).time).toBe("20:00");
  });

  it("formats in Chinese", () => {
    expect(formatDateZh("2026-10-06")).toBe("2026年10月6日 周二");
    expect(formatDateZh("2026-10-06", false)).toBe("10月6日 周二");
    expect(formatInstantZh("2026-10-06T03:00:00.000Z", DEFAULT_TZ)).toBe("10月5日 周一 20:00");
  });
});

// Each group keeps its own clock (Ke Li 2026-12-24: 每群一个时区): the same helpers, another zone.
describe("time helpers in other zones", () => {
  it("has no daylight saving in Shanghai (UTC+8)", () => {
    expect(localToUtc("2026-07-04", "19:00", "Asia/Shanghai")).toBe("2026-07-04T11:00:00.000Z");
    expect(localToUtc("2026-12-08", "19:00", "Asia/Shanghai")).toBe("2026-12-08T11:00:00.000Z");
    // An evening on the US west coast is already the next day there.
    expect(toLocal("2026-10-07T02:00:00.000Z", "Asia/Shanghai")).toEqual({
      date: "2026-10-07",
      time: "10:00",
      weekday: 3,
    });
    expect(formatInstantZh("2026-10-07T02:00:00.000Z", "Asia/Shanghai")).toBe("10月7日 周三 10:00");
  });

  it("follows London's summer time, which changes on other days than Pacific time's", () => {
    expect(localToUtc("2026-07-04", "19:00", "Europe/London")).toBe("2026-07-04T18:00:00.000Z");
    expect(localToUtc("2026-12-08", "19:00", "Europe/London")).toBe("2026-12-08T19:00:00.000Z");
    // 2026-03-29 01:30 does not exist there (clocks go from 01:00 to 02:00): it lands an hour later.
    expect(toLocal(localToUtc("2026-03-29", "01:30", "Europe/London"), "Europe/London").time).toBe("02:30");
    // 2026-10-25 01:30 comes twice there: either one, and it reads back as 01:30.
    const twice = localToUtc("2026-10-25", "01:30", "Europe/London");
    expect(["2026-10-25T00:30:00.000Z", "2026-10-25T01:30:00.000Z"]).toContain(twice);
    expect(toLocal(twice, "Europe/London")).toMatchObject({ date: "2026-10-25", time: "01:30" });
  });

  it("keeps the half hour of India (UTC+5:30)", () => {
    expect(localToUtc("2026-12-08", "19:00", "Asia/Kolkata")).toBe("2026-12-08T13:30:00.000Z");
    expect(toLocal("2026-12-08T13:30:00.000Z", "Asia/Kolkata")).toEqual({
      date: "2026-12-08",
      time: "19:00",
      weekday: 2,
    });
  });

  it("goes back and forth for every hour of a day, in zones east and west", () => {
    for (const tz of ["Pacific/Auckland", "Asia/Tokyo", "America/New_York", "Pacific/Honolulu", "UTC"])
      for (let h = 0; h < 24; h++) {
        const time = `${String(h).padStart(2, "0")}:15`;
        expect(toLocal(localToUtc("2026-06-15", time, tz), tz)).toMatchObject({ date: "2026-06-15", time });
      }
  });

  it("knows a zone's name from something else", () => {
    expect(isZone("Asia/Shanghai")).toBe(true);
    expect(isZone("America/Los_Angeles")).toBe(true);
    expect(isZone("Mars/Olympus")).toBe(false);
    expect(isZone("")).toBe(false);
  });

  it("gives a group its own zone, and Pacific time when it names none", () => {
    expect(zoneOf({ GROUP: { id: "g", slug: "g" } })).toBe(DEFAULT_TZ);
    expect(zoneOf({ GROUP: { id: "g", slug: "g", timeZone: "Asia/Shanghai" } })).toBe("Asia/Shanghai");
    expect(zoneOf({})).toBe("America/Los_Angeles");
  });
});
