import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { checkQuery, type DataQuery } from "../src/shared/dataQuery";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { daysBefore } from "../src/worker/attendance";
import { queryDays, toQuery } from "../src/worker/dataQuery";
import { Client, approveMember, createTestEvent, setUpAdmin } from "./helpers";

const anon = new Client();
const today = toLocal(new Date(), DEFAULT_TZ).date;

const sheet = (over: Partial<DataQuery> = {}): DataQuery => ({
  rows: "member",
  measure: "attended",
  period: "all",
  weekdays: [],
  venue: "",
  who: "",
  op: null,
  value: 0,
  order: "desc",
  limit: null,
  ...over,
});

describe("查数据: the sheet", () => {
  it("is ours field by field, whoever wrote it", () => {
    expect(checkQuery(sheet())).toEqual(sheet());
    // What a sheet has no word for can't be asked.
    expect(checkQuery({ ...sheet(), rows: "payments" })).toBeNull();
    expect(checkQuery({ ...sheet(), measure: "owing" })).toBeNull();
    expect(checkQuery({ ...sheet(), rows: "venue", measure: "attended" })).toBeNull();
    expect(checkQuery({ ...sheet(), period: "1=1; DROP TABLE members" })).toBeNull();
    expect(checkQuery({ ...sheet(), period: { from: "2027-02-01", to: "2027-01-01" } })).toBeNull();
    expect(checkQuery("SELECT * FROM members")).toBeNull();
    // The rest is put right, not trusted.
    expect(
      checkQuery({ ...sheet(), weekdays: [6, 6, 9, "x", 0], op: "like", value: -3, limit: 5000, order: "x", who: 7 }),
    ).toEqual(sheet({ weekdays: [0, 6], limit: 100 }));
    expect(checkQuery({ ...sheet(), rows: "venue", measure: "events", who: "Amy" })?.who).toBe("");
  });

  it("reads the model's answer: a sheet, or what can't be asked", () => {
    const raw = {
      can: true,
      cannot: "",
      ...sheet({ op: "gt", value: 3 }),
      period: "dates",
      from: "2026-12-01",
      to: "2026-12-31",
    };
    expect(toQuery(raw)).toEqual({
      query: sheet({ op: "gt", value: 3, period: { from: "2026-12-01", to: "2026-12-31" } }),
    });
    expect(toQuery({ ...raw, can: false, cannot: " 费用在这里查不了。 " })).toEqual({ cant: "费用在这里查不了。" });
    expect(toQuery({ ...raw, can: false, cannot: "" })).toBeNull();
    expect(toQuery({ ...raw, rows: "emails" })).toBeNull();
    expect(toQuery(null)).toBeNull();
  });

  it("knows its days", () => {
    expect(queryDays("month", "2027-01-17")).toEqual({ from: "2027-01-01", to: "2027-01-17" });
    expect(queryDays("last_month", "2027-01-17")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(queryDays("30", "2027-01-17")).toEqual({ from: "2026-12-19", to: "2027-01-17" });
    expect(queryDays("year", "2027-01-17")).toEqual({ from: "2027-01-01", to: "2027-01-17" });
    expect(queryDays("all", "2027-01-17")).toEqual({ from: null, to: "2027-01-17" });
  });
});

describe("查数据: the answer from the group's own events", () => {
  it("counts as 出勤统计 does, and only for whoever runs the group", async () => {
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const bob = await approveMember(ctx, "Bob");
    const cat = await approveMember(ctx, "Cat");
    // Three events held (8, 5 and 2 days ago), one cancelled and one still to come.
    const hold = async (daysAgo: number, location: string, who: { base: string; friends?: string[] }[]) => {
      const e = await createTestEvent(ctx, { location });
      for (const p of who) await anon.call(`${p.base}/events/${e.id}/signup`, { friends: p.friends ?? [] });
      const at = new Date(Date.now() - daysAgo * 86_400_000);
      await env.DB.prepare("UPDATE events SET status = 'closed', date = ?, start_at = ?, end_at = ? WHERE id = ?")
        .bind(daysBefore(today, daysAgo), at.toISOString(), new Date(at.getTime() + 7_200_000).toISOString(), e.id)
        .run();
      return e;
    };
    const first = await hold(8, "North Gym", [amy, bob, cat]);
    await hold(5, "North Gym", [{ ...amy, friends: ["Guest"] }, bob]);
    await hold(2, "South Courts", [amy]);
    const off = await hold(1, "North Gym", [amy, bob, cat]);
    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(off.id).run();
    const later = await createTestEvent(ctx, { location: "North Gym" });
    await anon.call(`${bob.base}/events/${later.id}/signup`, { friends: [] });
    // Bob signed up for the first and didn't come.
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ? AND member_id = ?")
      .bind(first.id, bob.id)
      .run();

    const run = async (over: Partial<DataQuery>) =>
      (await ctx.admin.call(`${ctx.base}/query/run`, { query: sheet(over) })).data.answer.lines;
    const came = await run({});
    expect(came.filter((l: { value: number }) => l.value > 0)).toEqual([
      { name: "Amy", value: 3 },
      { name: "Bob", value: 1 },
      { name: "Cat", value: 1 },
    ]);
    expect(await run({ op: "gt", value: 1 })).toEqual([{ name: "Amy", value: 3 }]);
    expect(await run({ op: "gte", value: 1, who: "b" })).toEqual([{ name: "Bob", value: 1 }]);
    expect(await run({ measure: "absent", op: "gte", value: 1 })).toEqual([{ name: "Bob", value: 1 }]);
    expect(await run({ measure: "friends", op: "gte", value: 1 })).toEqual([{ name: "Amy", value: 1 }]);
    // The last three days: only the third event; who didn't come then is asked with eq 0.
    const recent = { period: { from: daysBefore(today, 3), to: today } };
    expect((await run({ ...recent, op: "eq", value: 0 })).map((l: { name: string }) => l.name)).toEqual(
      expect.arrayContaining(["Bob", "Cat"]),
    );
    expect(await run({ ...recent, op: "gte", value: 1 })).toEqual([{ name: "Amy", value: 1 }]);
    // Venues: friends count among who came; the cancelled event and the one to come don't.
    expect(await run({ rows: "venue", measure: "events" })).toEqual([
      { name: "North Gym", value: 2 },
      { name: "South Courts", value: 1 },
    ]);
    expect(await run({ rows: "venue", measure: "players" })).toEqual([
      { name: "North Gym", value: 5 },
      { name: "South Courts", value: 1 },
    ]);
    expect(await run({ rows: "venue", measure: "average", venue: "north" })).toEqual([
      { name: "North Gym", value: 2.5 },
    ]);
    expect(await run({ rows: "event", measure: "players", order: "asc", limit: 1 })).toEqual([
      { name: daysBefore(today, 2), more: "South Courts", value: 1 },
    ]);

    // A sheet that isn't one is refused; a member can't ask; with no AI model, a sentence can't be asked.
    expect((await ctx.admin.call(`${ctx.base}/query/run`, { query: { rows: "payments" } })).status).toBe(400);
    expect((await anon.call(`${amy.base}/query/run`, { query: sheet() })).status).toBeGreaterThanOrEqual(400);
    expect((await ctx.admin.call(`${ctx.base}/query/ask`, { text: "谁来得最多" })).status).toBe(400);
  });
});
