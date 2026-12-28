import { describe, expect, it } from "vitest";
import type { HomeResponse, MeResponse, MemberProfile, MyEvent } from "../src/shared/types";
import { widgetSnapshot } from "../src/web/widget";
import { DEFAULT_TZ } from "../src/shared/time";
import { activate } from "../src/web/lang";

// The test runtime says its language is English, which a first visit now follows (跟随系统).
activate("zh-CN");

const event = (over: Partial<MyEvent>): MyEvent =>
  ({
    id: 1,
    code: "26-1217",
    date: "2026-12-17",
    startTime: "20:00",
    endTime: "22:00",
    location: "Synergy",
    title: "快乐星期三",
    status: "open",
    headcount: 12,
    selfSignedUp: false,
    myFriends: [],
    myGuests: [],
    broughtBy: null,
    payment: null,
    roster: [
      { name: "jay", avatar: null, friendOf: null, mine: false, absent: false, arrive: null, leave: null },
      { name: "小明", avatar: null, friendOf: null, mine: true, absent: false, arrive: null, leave: null },
      { name: "小明的朋友", friendOf: "小明", mine: false, absent: false, arrive: null, leave: null },
    ],
    ...over,
  }) as MyEvent;

const base = {
  origin: "https://example.llmat.dev",
  site: "Jay's 羽毛球",
  colors: ["#d38a6c", "#c47a5c"] as [string, string],
  // Tuesday 2026-12-15, 09:00 Pacific.
  now: new Date("2026-12-15T17:00:00Z"),
  tz: DEFAULT_TZ,
  me: { id: "M2", username: "小明" } as MeResponse,
  profile: null,
  home: null,
};

describe("what the app's widgets are handed", () => {
  it("puts the events the member is on before the ones open to sign up for, each with its page and times", () => {
    const s = widgetSnapshot({
      ...base,
      events: [
        event({ id: 2, code: "26-1220", date: "2026-12-20", startTime: "09:00", endTime: "12:00", title: "" }),
        event({ id: 1, selfSignedUp: true }),
      ],
    });
    expect(s.events.map((e) => [e.signedUp, e.url])).toEqual([
      [true, "https://example.llmat.dev/e/26-1217"],
      [false, "https://example.llmat.dev/e/26-1220"],
    ]);
    const mine = s.events[0]!;
    expect(mine.chip).toBe("✓ 已报名");
    expect(mine.day).toBe("周四");
    expect(mine.when).toBe("12/17 · 20:00");
    expect(mine.count).toBe("12 人");
    // First letters of members only, never of friends.
    expect(mine.faces).toEqual(["J", "小"]);
    // 20:00–22:00 Pacific in winter.
    expect(mine.startsAt).toBe("2026-12-18T04:00:00.000Z");
    expect(mine.endsAt).toBe("2026-12-18T06:00:00.000Z");
    expect(s.events[1]!.chip).toBe("可以报名");
  });

  it("leaves out what is over, cancelled or already billed", () => {
    const s = widgetSnapshot({
      ...base,
      events: [
        event({ id: 3, date: "2026-12-14", selfSignedUp: true }),
        event({ id: 4, date: "2026-12-15", startTime: "06:00", endTime: "08:00", selfSignedUp: true }),
        event({ id: 5, status: "cancelled", selfSignedUp: true }),
        event({ id: 6, status: "finalized", selfSignedUp: true }),
      ],
    });
    expect(s.events).toEqual([]);
    expect(s.empty).toBe("暂时没有活动");
  });

  it("adds up what is still owed, naming the one event when there is only one", () => {
    const owed = (id: number, amountCents: number, paidCents: number, status: string) =>
      event({
        id,
        code: `26-120${id}`,
        date: "2026-12-05",
        status: "finalized",
        selfSignedUp: true,
        payment: { amountCents, paidCents, status, payeeName: "Jay" } as MyEvent["payment"],
      });
    const one = widgetSnapshot({ ...base, events: [owed(1, 1472, 0, "unpaid"), owed(2, 1500, 1500, "paid")] });
    expect(one.owe).toEqual({
      amount: "$14.72",
      text: "待付款 · 12/5 快乐星期三",
      action: "去付款",
      url: "https://example.llmat.dev/e/26-1201",
    });
    const two = widgetSnapshot({ ...base, events: [owed(1, 1472, 0, "unpaid"), owed(2, 1500, 500, "partial")] });
    expect(two.owe).toMatchObject({ amount: "$24.72", text: "2 场活动待付款", url: "https://example.llmat.dev/me" });
    expect(widgetSnapshot({ ...base, events: [] }).owe).toBeNull();
  });

  it("counts this month, the weeks in a row and the place on this month's 出勤榜", () => {
    const profile = {
      activity: ["2026-12-01", "2026-12-08", "2026-12-12", "2026-11-24"].map((date) => ({ date, status: "done" })),
    } as MemberProfile;
    const home = {
      leaderboard: { boards: ["attendance"], monthly: { attendance: [{ rank: 2, name: "小明", value: 3 }] } },
    } as unknown as HomeResponse;
    const s = widgetSnapshot({ ...base, events: [], profile, home });
    expect(s.stats).toEqual([
      { value: "3", unit: "次", label: "本月出勤" },
      { value: "3", unit: "周", label: "连续出勤" },
      { value: "#2", unit: "", label: "本月出勤榜" },
    ]);
    // Before 个人信息 has answered: dashes, and the year's count in place of a rank.
    expect(widgetSnapshot({ ...base, events: [] }).stats.map((x) => x.value)).toEqual(["–", "–", "–"]);
  });
});
