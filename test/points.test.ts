import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  checkPoints,
  type LevelMatch,
  newHighs,
  noCounts,
  POINTS_DEFAULTS as D,
  type PointsPage,
  pointsWarning,
  totalPoints,
  type WeekCounts,
  weekPoints,
} from "../src/shared/points";
import { weekOf } from "../src/shared/streak";
import { appoint, approveMember, Client, createTestEvent, GOOGLE, request, setUpAdmin } from "./helpers";

const anon = new Client();
const week = (c: Partial<WeekCounts>) => ({ ...noCounts(), ...c });
type On = Extract<PointsPage, { on: true }>;

describe("群积分's rules", () => {
  it("gives less for each time in a week, and caps helping and matches", () => {
    expect([1, 2, 3, 7].map((visits) => weekPoints(D, week({ visits })).play)).toEqual([10, 13, 14, 14]);
    expect(weekPoints(D, week({ run: 1, queue: 1, liked: 1 })).help).toBe(6);
    expect(weekPoints(D, week({ matches: 2, wins: 2 })).skill).toBe(4);
    expect(weekPoints(D, week({ matches: 9 })).skill).toBe(6);
    // Every number is the group's: here a 4th time and winning count too.
    const own = { ...D, visitMore: 2, win: 1, matchCap: 50 };
    expect(weekPoints(own, week({ visits: 5, matches: 3, wins: 2 }))).toEqual({ play: 18, help: 0, skill: 8 });
  });

  it("adds up only the best weeks of those looked at, and new highs on top", () => {
    const r = { ...D, best: 2 };
    const at = weekOf("2026-12-14");
    const weeks = new Map([
      [at, week({ visits: 1 })],
      [at - 1, week({ visits: 3 })],
      [at - 2, week({ visits: 1, run: 1 })],
      [at - 9, week({ visits: 7, run: 3 })],
    ]);
    const x = totalPoints(r, weeks, ["2026-12-15", "2026-10-01"], new Set([at, at - 1, at - 2]));
    expect(x).toMatchObject({ play: 24, help: 4, skill: 5, total: 33 });
    expect([...x.used].sort()).toEqual([at - 2, at - 1]);
  });

  it("takes whole numbers in their limits only", () => {
    expect(checkPoints({ ...D, run: 100, queue: 0 })).toMatchObject({ run: 100, queue: 0 });
    for (const [k, v] of [
      ["run", 101],
      ["queue", -1],
      ["match", 1.5],
      ["liked", null],
      ["friend", "2"],
      ["weeks", 3],
      ["best", 27],
    ] as const)
      expect(checkPoints({ ...D, [k]: v })).toBe(k);
    expect(checkPoints(null)).toBe("weeks");
  });

  it("warns when coming often is enough to be first", () => {
    expect(pointsWarning(D)).toBeNull();
    expect(pointsWarning({ ...D, helpCap: 0, match: 0 })).toBe("only");
    expect(pointsWarning({ ...D, visit2: 10, visit3: 10, visitMore: 10 })).toBe("daily");
  });

  it("notes a new high once a month at most, after the first ten matches", () => {
    const day = (n: number) => new Date(Date.UTC(2026, 8, 1 + n)).toISOString().slice(0, 10);
    // Amy and Bob level for ten matches, then Amy wins every one.
    const matches = Array.from({ length: 50 }, (_, i): LevelMatch => {
      const won = i < 10 ? ((i % 2) as 0 | 1) : 0;
      return { date: day(i), sides: [["amy"], ["bob"]], won };
    });
    const highs = newHighs(matches);
    const amy = highs.get("amy")!;
    expect(amy.length).toBeGreaterThan(0);
    expect(amy[0]! > day(9)).toBe(true);
    expect(new Set(amy.map((d) => d.slice(0, 7))).size).toBe(amy.length);
    expect(highs.has("bob")).toBe(false);
  });
});

/** Three Tuesdays in a row; Amy came to all, Bob to two, Cat to one. The Owner ran them. */
async function group() {
  const ctx = await setUpAdmin();
  const people = [];
  for (const n of ["Amy", "Bob", "Cat"]) people.push(await approveMember(ctx, n));
  const [amy, bob, cat] = people as [(typeof people)[0], (typeof people)[0], (typeof people)[0]];
  const ids: number[] = [];
  for (const [i, who] of [[amy, bob, cat], [amy, bob], [amy]].entries()) {
    const e = await createTestEvent(ctx);
    for (const p of who)
      await anon.call(`${p.base}/events/${e.id}/signup`, { friends: p === bob && i === 0 ? ["Tom"] : [] });
    const date = ["2026-09-01", "2026-09-08", "2026-09-15"][i]!;
    await env.DB.prepare("UPDATE events SET status = 'settled', date = ?, start_at = ?, end_at = ? WHERE id = ?")
      .bind(date, `${date}T03:00:00Z`, `${date}T05:00:00Z`, e.id)
      .run();
    ids.push(e.id);
  }
  return { ctx, amy, bob, cat, ids };
}
const page = async (base: string) => (await anon.call(`${base}/points`)).data as On;

describe("群积分", () => {
  it("is off until the Owner turns it on, which turns 比分记录 on with it", async () => {
    const { ctx, amy } = await group();
    const path = `${ctx.base}/settings/points`;
    expect((await ctx.admin.call(path)).data).toEqual({ on: false, rules: D });
    expect(await page(amy.base)).toEqual({ on: false });
    expect((await anon.call(`${amy.base}/boards`)).data.points).toBeUndefined();
    expect((await ctx.admin.call(path, { on: true })).status).toBe(200);
    const s = (await ctx.admin.call(`${ctx.base}/settings`)).data;
    expect([s.pointsOn, s.scoresOn]).toEqual([true, true]);
    expect((await page(amy.base)).on).toBe(true);
    const log = await env.DB.prepare("SELECT detail FROM group_audit WHERE detail LIKE '修改群积分%'").all();
    expect(log.results).toEqual([{ detail: "修改群积分：开，比分记录 开" }]);
  });

  it("ranks by attendance, helping and confirmed matches at settled events", async () => {
    const { ctx, amy, bob, cat, ids } = await group();
    await ctx.admin.call(`${ctx.base}/settings/points`, { on: true });
    // Cat put in two accounts and a court at the first one: helping counts once an event.
    for (const kind of ["account", "court"])
      await env.DB.prepare("INSERT INTO queue_credits (event_id, member_id, kind, created_at) VALUES (?, ?, ?, ?)")
        .bind(ids[0]!, cat.id, kind, "2026-09-01T03:00:00Z")
        .run();
    // Bob and Cat played there; Cat confirmed. A second match nobody confirmed gives nothing.
    for (const [id, answer] of [
      [1, "ok"],
      [2, null],
    ] as const) {
      await env.DB.prepare(
        "INSERT INTO matches (id, event_id, doubles, games, recorded_by, created_at) VALUES (?, ?, 0, '[[21,10]]', ?, '2026-09-01T04:00:00Z')",
      )
        .bind(id, ids[0]!, bob.id)
        .run();
      for (const [side, who, a] of [
        [0, bob.id, "ok"],
        [1, cat.id, answer],
      ] as const)
        await env.DB.prepare(
          "INSERT INTO match_players (match_id, side, slot, member_id, answer) VALUES (?, ?, 0, ?, ?)",
        )
          .bind(id, side, who, a)
          .run();
    }
    const d = await page(bob.base);
    const place = (n: string) => d.top.find((e) => e.name === n);
    expect(place("Amy")).toMatchObject({ play: 30, help: 0, skill: 0, total: 30 });
    expect(place("Bob")).toMatchObject({ play: 20, help: 1, skill: 2, total: 23, me: true });
    expect(place("Cat")).toMatchObject({ play: 10, help: 2, skill: 2, total: 14 });
    expect(d.mine).toMatchObject({ total: 23, rank: place("Bob")!.rank, highs: [] });
    expect(d.mine.weeks.map((w) => [w.from, w.play, w.help, w.skill, w.used])).toEqual([
      ["2026-09-07", 10, 0, 0, true],
      ["2026-08-31", 10, 1, 2, true],
    ]);
    // Nobody's id goes out, and nobody else's weeks.
    expect(JSON.stringify(d.top)).not.toContain(amy.id);

    // An event not settled up gives nothing.
    await env.DB.prepare("UPDATE events SET status = 'closed' WHERE id = ?").bind(ids[2]!).run();
    expect((await page(amy.base)).mine.total).toBe(20);
  });

  it("leaves whoever turned it off out of the ranking, but shows them their own", async () => {
    const { ctx, amy, bob } = await group();
    await ctx.admin.call(`${ctx.base}/settings/points`, { on: true });
    expect((await anon.call(`${amy.base}/boards`)).data.points).toBe(true);
    expect((await anon.call(`${amy.base}/boards`, { board: "points", on: false })).data.points).toBe(false);
    expect((await page(bob.base)).top.map((e) => e.name)).not.toContain("Amy");
    expect((await page(amy.base)).mine).toMatchObject({ rank: null, total: 30 });
  });

  it("previews other rules without saving them, saves them, and says what is wrong with a number", async () => {
    const { ctx, amy } = await group();
    const path = `${ctx.base}/settings/points`;
    await ctx.admin.call(path, { on: true });
    const flat = { ...D, visit1: 1, friend: 50, helpCap: 100 };
    const seen = (await ctx.admin.call(`${path}/preview`, { rules: flat })).data;
    expect(seen.top.find((e: { name: string }) => e.name === "Bob")).toMatchObject({ total: 52 });
    expect(seen.top.find((e: { name: string }) => e.name === "Bob").was).toBeGreaterThan(
      seen.top.find((e: { name: string }) => e.name === "Bob").rank,
    );
    expect((await page(amy.base)).rules).toEqual(D);
    expect((await ctx.admin.call(path, { rules: flat })).status).toBe(200);
    const after = await page(amy.base);
    expect(after.rules).toEqual(flat);
    expect(after.changed).toMatch(/^\d{4}-\d\d-\d\d$/);
    for (const [rules, message] of [
      [{ ...D, best: 27 }, "取最好的周数不能比看的周数多"],
      [{ ...D, weeks: 200 }, "周数请填 4–104 的整数"],
      [{ ...D, run: -1 }, "分数请填 0–100 的整数"],
    ] as const)
      expect((await ctx.admin.call(path, { rules })).data.error.message).toBe(message);
  });

  it("lets an admin read the rules but not change them", async () => {
    const { ctx, amy } = await group();
    const admin = await appoint(amy.id, "Amy", "admin");
    await ctx.admin.call(`${ctx.base}/settings/points`, { on: true });
    const read = await request(`${GOOGLE}/settings/points`, admin);
    expect(await read.json()).toEqual({ on: true, rules: D });
    expect((await request(`${GOOGLE}/settings/points`, admin, { on: false })).status).toBe(403);
    expect((await request(`${GOOGLE}/settings/points/preview`, admin, { rules: D })).status).toBe(403);
  });
});
