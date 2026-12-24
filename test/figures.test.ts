import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { activityOf, cityOf, rising, spentOn } from "../src/shared/figures";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { daysBefore } from "../src/worker/attendance";
import { groupFigures } from "../src/worker/figures";
import { GOOGLE, appoint, approveMember, request, setUpAdmin } from "./helpers";

/** 群概况 (src/worker/figures.ts). */
// A Wednesday noon in California.
const AT = new Date("2026-12-23T20:00:00Z");
const TODAY = "2026-12-23";

let next = 1;
async function event(back: number, came: string[], more: { status?: string; at?: string; address?: string } = {}) {
  const id = next++;
  const start = new Date(AT.getTime() - back * 86_400_000 - 3600_000).toISOString();
  await env.DB.prepare(
    `INSERT INTO events (id, number, code, date, start_at, end_at, location, address, deadline_at, deadline_offset_min, status, created_at)
     VALUES (?1, ?2, ?2, ?3, ?4, ?4, ?5, ?6, ?4, 1440, ?7, ?4)`,
  )
    .bind(
      id,
      `f${id}`,
      daysBefore(TODAY, back),
      start,
      more.at ?? "Smash Center",
      more.address ?? "",
      more.status ?? "settled",
    )
    .run();
  for (const [i, m] of came.entries())
    await env.DB.prepare(
      `INSERT INTO registrations (event_id, member_id, friend_index, attended, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)`,
    )
      // The first of them signed up and didn't come.
      .bind(id, m, i === 0 ? 0 : 1, start, start)
      .run();
}
const asked = (request: string, use: string, model: string, at: string, input = 1_000_000, output = 100_000) =>
  env.DB.prepare(
    `INSERT INTO ai_usage (request, use, model, effort, input_tokens, output_tokens, ok, created_at) VALUES (?, ?, ?, 'low', ?, ?, 1, ?)`,
  )
    .bind(request, use, model, input, output, at)
    .run();

describe("群概况", () => {
  it("counts members, events, venues and AI use of a group", async () => {
    const ctx = await setUpAdmin();
    const a = await approveMember(ctx, "Alice");
    const b = await approveMember(ctx, "Bob");
    const c = await approveMember(ctx, "Cat");
    await event(0, [a.id, b.id, c.id], { address: "12 Main St, Milpitas, CA 95035" });
    await event(3, [c.id, b.id], { status: "finalized" }); // Sunday: the week before
    await event(29, [a.id, b.id]);
    await event(30, [b.id, a.id], { at: "smash center " });
    await event(79, [b.id, a.id], { at: "City Gym" });
    await event(200, [b.id, a.id], { at: "Old Gym" });
    await event(80, [b.id, a.id], { at: "Old Gym" }); // the Sunday before the first week
    await event(1, [a.id, c.id], { status: "cancelled" });
    await event(-5, [], { status: "open" });
    // In California these are November and December.
    await asked("p1", "photo", "claude-opus-5", "2026-12-01T07:59:00.000Z");
    await asked("p2", "photo", "claude-opus-5", "2026-12-01T08:00:00.000Z");
    await asked("p2", "photo", "gpt-x", "2026-12-01T08:01:00.000Z");
    await asked("m1", "photo", "claude-opus-5", "2026-12-02T08:00:00.000Z");
    await asked("n1", "notes", "claude-opus-5", "2026-12-03T08:00:00.000Z");
    await asked("old", "photo", "claude-opus-5", "2026-06-30T08:00:00.000Z");
    await env.DB.prepare(
      "INSERT INTO court_map_photos (place, venue, member_id, month, request, created_at) VALUES ('x', 'x', 'x', '2026-12', 'm1', '2026-12-02')",
    ).run();

    const f = await groupFigures(env, AT);
    expect(f).toMatchObject({ members: 4, came: 2, events: 3, average: 1, last: TODAY, next: "2026-12-28", going: 2 });
    expect(f.weeks).toEqual([1, 0, 0, 0, 0, 0, 0, 2, 0, 0, 1, 1]);
    expect(f.venues).toEqual([
      { name: "Smash Center", city: "Milpitas", n: 4 },
      { name: "City Gym", city: "", n: 1 },
    ]);
    expect(f.ai.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(f.ai[0]).toEqual({ month: "2026-07", photos: 0, used: [] });
    expect(f.ai[4]!.photos).toBe(1);
    // One photo two models read counts once.
    expect(f.ai[5]!.photos).toBe(2);
    expect(f.ai[5]!.used.map((u) => [u.use, u.model])).toEqual([
      ["map", "claude-opus-5"],
      ["notes", "claude-opus-5"],
      ["photo", "claude-opus-5"],
      ["photo", "gpt-x"],
    ]);
    expect(spentOn(f.ai[5]!.used)).toEqual({ cost: 22.5, tokens: 4_400_000, unpriced: 1_100_000 });
  });

  it("is for the Owner and admins, not organizers", async () => {
    const ctx = await setUpAdmin();
    const own = await ctx.admin.call(`${ctx.base}/figures`);
    expect(own.status).toBe(200);
    expect(own.data.figures.members).toBe(1);
    expect(own.data.since).toBe(toLocal(new Date(), DEFAULT_TZ).date);
    for (const [role, status] of [
      ["admin", 200],
      ["organizer", 403],
    ] as const) {
      const who = await approveMember(ctx, `The-${role}`);
      const cookie = await appoint(who.id, role, role);
      expect((await request(`${GOOGLE}/figures`, cookie)).status, role).toBe(status);
    }
  });

  it("tells active from quiet and idle, giving a new group its time", () => {
    const of = (last: string | null, next: string | null = null, created = "2026-01-01") =>
      activityOf({ last, next }, created, TODAY);
    expect(of("2026-11-23")).toBe("active");
    expect(of("2026-11-22")).toBe("quiet");
    expect(of("2026-09-23")).toBe("idle");
    expect(of("2026-01-05", "2026-12-28")).toBe("active");
    expect(of(null)).toBe("idle");
    expect(of(null, null, "2026-12-01")).toBe("active");
    expect(activityOf(null, "2026-12-01", TODAY)).toBe("active");
  });

  it("notices a cost that doubled, not small change, and finds the city in an address", () => {
    const m = (input: number) => ({
      month: "",
      photos: 0,
      used: [{ use: "photo" as const, model: "claude-opus-5", input, output: 0 }],
    });
    expect(rising([m(400_000), m(1_000_000)])).toBe(true); // $2 → $5
    expect(rising([m(600_000), m(1_000_000)])).toBe(false);
    expect(rising([m(10_000), m(100_000)])).toBe(false); // $0.50
    expect(rising([])).toBe(false);
    // A first month has nothing to be twice of: it counts only from a larger sum.
    expect(rising([m(1_000_000)])).toBe(false); // $5
    expect(rising([m(0), m(1_000_000)])).toBe(false);
    expect(rising([m(2_400_000)])).toBe(true); // $12
    expect(cityOf("12 Main St, San Jose, CA 95112, USA")).toBe("San Jose");
    expect(cityOf("The big gym")).toBe("");
  });
});
