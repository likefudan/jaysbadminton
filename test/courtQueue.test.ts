import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  courtLeft,
  courtPhase,
  idleAccounts,
  idleTooMany,
  parseAccountList,
  queueChain,
  queueGroupNow,
  queueGroups,
  queueWait,
  replacedBy,
} from "../src/shared/courtQueue";
import { purgeCourtPhotos, toPhotoResult } from "../src/worker/courtPhoto";
import { purgeEndedQueues } from "../src/worker/courtQueue";
import worker from "../src/worker/index";
import {
  appoint,
  approveMember,
  Client,
  createTestEvent,
  googleCookie,
  ORIGIN,
  request,
  setUpAdmin,
  signedAs,
} from "./helpers";

const anon = new Client();
/** 排队功臣 credits on an event, by kind. */
async function credits(eventId: number) {
  const { results } = await env.DB.prepare(
    "SELECT kind, COUNT(*) AS n FROM queue_credits WHERE event_id = ? GROUP BY kind ORDER BY kind",
  )
    .bind(eventId)
    .all<{ kind: string; n: number }>();
  return Object.fromEntries(results.map((r) => [r.kind, r.n]));
}
const minutesFrom = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / 60_000);

/** An event with 球场排队 on, Alice signed up and Bob not. */
async function scenario(round = 45) {
  const ctx = await setUpAdmin();
  const e = await createTestEvent(ctx, { queueRoundMin: round });
  const alice = await approveMember(ctx, "Alice");
  const bob = await approveMember(ctx, "Bob");
  await anon.call(`${alice.base}/events/${e.id}/signup`, { friends: [] });
  const q = `/events/${e.id}/queue`;
  const card = async (base: string) => (await anon.call(`${base}/events/${e.id}`)).data.event as { queue: any } | null;
  return { ctx, e, alice, bob, q, card };
}

describe("球场排队", () => {
  it("is on the card only from the event's own day, unless 设置 says always (Ke Li)", async () => {
    const { ctx, e, alice, card } = await scenario();
    expect((await ctx.admin.call(`${ctx.base}/settings`)).data.queueAlways).toBe(true);
    await ctx.admin.call(`${ctx.base}/settings`, { queueAlways: false });
    expect((await ctx.admin.call(`${ctx.base}/settings`)).data.queueAlways).toBe(false);
    // A week away: nothing on the card.
    expect((await card(alice.base))?.queue).toBeNull();
    await ctx.admin.call(`${ctx.base}/settings`, { queueAlways: true });
    expect((await card(alice.base))?.queue).not.toBeNull();
    await ctx.admin.call(`${ctx.base}/settings`, { queueAlways: false });
    // Today: it is back.
    await env.DB.prepare("UPDATE events SET start_at = ?, end_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), new Date(Date.now() + 7200_000).toISOString(), e.id)
      .run();
    expect((await card(alice.base))?.queue).not.toBeNull();
  });

  it("is off unless the event turns it on, and checks the round length", async () => {
    const ctx = await setUpAdmin();
    const off = await createTestEvent(ctx);
    expect(off.queueRoundMin).toBeNull();
    const alice = await approveMember(ctx, "Alice");
    await anon.call(`${alice.base}/events/${off.id}/signup`, { friends: [] });
    expect((await anon.call(`${alice.base}/events/${off.id}`)).data.event.queue).toBeNull();
    const add = await anon.call(`${alice.base}/events/${off.id}/queue/accounts`, { username: "a", password: "1" });
    expect(add.status).toBe(400);

    const bad = await ctx.admin.call(`${ctx.base}/events`, {
      date: off.date,
      startTime: "19:00",
      endTime: "21:00",
      location: "Bay Badminton Center",
      deadlineDays: 1,
      deadlineHours: 0,
      queueRoundMin: 5,
    });
    expect(bad.status).toBe(400);
    // Turned on later from 修改活动, and off again.
    await ctx.admin.call(`${ctx.base}/settings`, { queueAlways: true });
    const on = await ctx.admin.call(`${ctx.base}/events/${off.id}/edit`, {
      date: off.date,
      startTime: off.startTime,
      endTime: off.endTime,
      location: off.location,
      queueRoundMin: 40,
    });
    expect(on.data.queueRoundMin).toBe(40);
    expect((await anon.call(`${alice.base}/events/${off.id}`)).data.event.queue).toMatchObject({ roundMin: 40 });
  });

  it("goes with the venue: 最近的场馆 remembers it from the venue's latest event", async () => {
    const ctx = await setUpAdmin();
    const venue = async (name: string) =>
      ((await ctx.admin.call(`${ctx.base}/events/defaults`)).data.locations as any[]).find((v) => v.name === name);
    const e = await createTestEvent(ctx, { location: "Queue Hall", queueRoundMin: 40 });
    await createTestEvent(ctx, { location: "Quiet Gym" });
    expect((await venue("Queue Hall")).queueRoundMin).toBe(40);
    expect((await venue("Quiet Gym")).queueRoundMin).toBeNull();
    // Turned off later from 修改活动: the venue forgets it too.
    await ctx.admin.call(`${ctx.base}/events/${e.id}/edit`, {
      date: e.date,
      startTime: e.startTime,
      endTime: e.endTime,
      location: e.location,
      queueRoundMin: null,
    });
    expect((await venue("Queue Hall")).queueRoundMin).toBeNull();
  });

  it("reads a pasted account list from the first numbered line, exactly as typed", () => {
    const text = [
      "#Group Note",
      "Sunday group password",
      "",
      "1. Alice cat12",
      "2. bob Dog7",
      "3、龙小明 tiger5",
      "4. ALICE again",
      "5. justaname",
      "",
      "6.Coco  moon 9",
      "7) Dana sun3",
    ].join("\r\n");
    expect(parseAccountList(text)).toEqual({
      accounts: [
        { username: "Alice", password: "cat12" },
        { username: "bob", password: "Dog7" },
        { username: "龙小明", password: "tiger5" },
        { username: "Dana", password: "sun3" },
      ],
      bad: ["5. justaname", "6.Coco  moon 9"],
    });
  });

  it("reads a plain pasted list, skipping blank lines and Court lines (Ke Li 2026-11-13)", () => {
    const text = [
      "Court 1",
      "Alice cat12",
      "bob Dog7 ",
      "",
      "  Coco moon",
      "COURT 11 half 9:26",
      "court 2 9:40",
      "Dana sun 3",
      "龙小明 tiger5",
      "ALICE again",
      "justaname",
      "Courtney lion4",
      "",
    ].join("\r\n");
    expect(parseAccountList(text)).toEqual({
      accounts: [
        { username: "Alice", password: "cat12" },
        { username: "bob", password: "Dog7" },
        { username: "Coco", password: "moon" },
        { username: "龙小明", password: "tiger5" },
        { username: "Courtney", password: "lion4" },
      ],
      bad: ["Dana sun 3", "justaname"],
    });
    expect(parseAccountList("Court 3\n\nCourt 4 9:10\n")).toEqual({ accounts: [], bad: [] });
  });

  it("reads a pasted list whatever line breaks or invisible marks the phone pastes", () => {
    const want = {
      accounts: [
        { username: "Alice", password: "cat12" },
        { username: "bob", password: "Dog7" },
      ],
      bad: [],
    };
    for (const br of ["\n", "\r\n", "\r", "\u2028", "\u2029", "\u0085"]) {
      expect(parseAccountList(["\ufeffCourt 1", "Alice cat12", "", "bob\u00a0Dog7\u200b"].join(br))).toEqual(want);
    }
    expect(parseAccountList("1. Alice cat12\u20282. bob Dog7")).toEqual(want);
  });

  it("批量添加 skips accounts already on the event (any case) and keeps the cap", async () => {
    const { alice, bob, q, card, e } = await scenario();
    await anon.call(`${alice.base}${q}/accounts`, { username: "Mark", password: "1357" });
    const r = await anon.call(`${alice.base}${q}/accounts/batch`, {
      accounts: [
        { username: "mark", password: "new" },
        { username: "Coco", password: "2468" },
        { username: "龙小明", password: "x1" },
      ],
    });
    expect(r.data).toEqual({ added: 2, skipped: ["mark"] });
    expect(await credits(e.id)).toEqual({ account: 3 });
    const accounts = (await card(alice.base))!.queue.accounts as { username: string; password: string }[];
    expect(accounts.map((a) => [a.username, a.password]).sort()).toEqual([
      ["Coco", "2468"],
      ["Mark", "1357"],
      ["龙小明", "x1"],
    ]);
    expect((await anon.call(`${alice.base}${q}/accounts/batch`, { accounts: [] })).status).toBe(400);
    const many = Array.from({ length: 98 }, (_, i) => ({ username: `u${i}`, password: "p" }));
    const over = await anon.call(`${alice.base}${q}/accounts/batch`, { accounts: many });
    expect(over.status).toBe(400);
    expect(over.data.error.message).toBe("每场最多 100 个账号，现在已有 3 个");
    // Only people on the event can add.
    expect((await anon.call(`${bob.base}/events/${e.id}/queue/accounts/batch`, { accounts: many })).status).toBe(400);
  });

  it("shares accounts with everyone on the event, and only the adder or the runner removes one", async () => {
    const { alice, bob, q, card, e } = await scenario();
    expect((await anon.call(`${alice.base}${q}/accounts`, { username: " Mark ", password: "1357" })).status).toBe(200);
    await anon.call(`${alice.base}${q}/accounts`, { username: "Coco", password: "2468" });
    // The same username twice (any case) is refused.
    expect((await anon.call(`${alice.base}${q}/accounts`, { username: "mark", password: "x" })).status).toBe(400);
    expect((await anon.call(`${alice.base}${q}/accounts`, { username: "Ben", password: "" })).status).toBe(400);

    const mine = (await card(alice.base))!.queue;
    expect(mine.accounts.map((a: any) => [a.username, a.password, a.addedBy, a.mine])).toEqual([
      ["Mark", "1357", "Alice", true],
      ["Coco", "2468", "Alice", true],
    ]);
    // Bob isn't on the event: he sees no accounts and can't add any.
    expect((await card(bob.base))?.queue ?? null).toBeNull();
    expect((await anon.call(`${bob.base}${q}/accounts`, { username: "Ben", password: "9" })).status).toBe(400);

    // Once signed up he sees them, but can't remove Alice's.
    await anon.call(`${bob.base}/events/${e.id}/signup`, { friends: [] });
    const seen = (await card(bob.base))!.queue;
    expect(seen.accounts.map((a: any) => a.mine)).toEqual([false, false]);
    const markId = seen.accounts[0].id;
    expect((await anon.call(`${bob.base}${q}/accounts/${markId}/remove`, {})).status).toBe(400);
    expect(await credits(e.id)).toEqual({ account: 2 });
    expect((await anon.call(`${alice.base}${q}/accounts/${markId}/remove`, {})).status).toBe(200);
    // Taken off again, it no longer counts for 排队功臣.
    expect(await credits(e.id)).toEqual({ account: 1 });
    expect((await card(alice.base))!.queue.accounts.map((a: any) => a.username)).toEqual(["Coco"]);

    // An organizer who doesn't run this event still can't; an admin can remove anyone's.
    const cocoId = seen.accounts[1].id;
    const asBob = async (path: string, body?: unknown) => {
      const res = await request(`${bob.base}${path}`, "", body);
      return { status: res.status, data: (await res.json()) as any };
    };
    await appoint(bob.id, "bob", "organizer");
    expect((await asBob(`${q}/accounts/${cocoId}/remove`, {})).status).toBe(400);
    await appoint(bob.id, "bob", "admin");
    expect((await asBob(`/events/${e.id}`)).data.event.queue.manage).toBe(true);
    expect((await asBob(`${q}/accounts/${cocoId}/remove`, {})).status).toBe(200);
    expect((await card(alice.base))!.queue.accounts).toHaveLength(0);
  });

  it("lets the organizer who runs the event remove anyone's account", async () => {
    const { ctx, alice, bob } = await scenario();
    await appoint(bob.id, "bob", "organizer");
    const e = await createTestEvent(ctx, { queueRoundMin: 45 });
    await env.DB.prepare("UPDATE events SET manager_id = ? WHERE id = ?").bind(bob.id, e.id).run();
    const q = `/events/${e.id}/queue`;
    await anon.call(`${alice.base}/events/${e.id}/signup`, { friends: [] });
    await anon.call(`${alice.base}${q}/accounts`, { username: "Mark", password: "1" });
    const asBob = async (path: string, body?: unknown) => {
      const res = await request(`${bob.base}${path}`, "", body);
      return { status: res.status, data: (await res.json()) as any };
    };
    const bobCard = (await asBob(`/events/${e.id}`)).data.event;
    expect(bobCard.runByMe).toBe(true);
    expect(bobCard.queue.manage).toBe(false);
    const id = bobCard.queue.accounts[0].id;
    expect((await asBob(`${q}/accounts/${id}/remove`, {})).status).toBe(200);
  });

  it("enters, corrects and removes courts, counting from now", async () => {
    const { alice, q, card, e } = await scenario(45);
    for (const username of ["Mark", "Ben", "Coco", "Yixing", "Zhichun"])
      await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });

    // Playing on 7 with 4 minutes left; queued second on 8, 49 minutes to wait.
    const play = await anon.call(`${alice.base}${q}/courts`, {
      court: 7,
      position: 0,
      minutes: 4,
      accounts: ["mark", "Ben", "Coco", "Yixing"],
    });
    expect(play.status).toBe(200);
    await anon.call(`${alice.base}${q}/courts`, { court: 8, position: 2, minutes: 49, accounts: ["Zhichun"] });
    let courts = (await card(alice.base))!.queue.courts;
    expect(courts.map((c: any) => [c.court, c.position, c.accounts])).toEqual([
      [7, 0, ["Mark", "Ben", "Coco", "Yixing"]],
      [8, 2, ["Zhichun"]],
    ]);
    expect(courts[0].startsAt).toBeNull();
    expect(minutesFrom(courts[0].endsAt)).toBe(4);
    expect(minutesFrom(courts[1].startsAt)).toBe(49);
    expect(minutesFrom(courts[1].endsAt)).toBe(49 + 45);
    expect(courts[0].createdBy).toBe("Alice");

    // Correct the wait and the group; then the other court ends early and is removed.
    const fix = await anon.call(`${alice.base}${q}/courts`, {
      id: courts[1].id,
      court: 8,
      position: 1,
      minutes: 10,
      accounts: ["Zhichun", "Mark"],
    });
    expect(fix.status).toBe(200);
    await anon.call(`${alice.base}${q}/courts/${courts[0].id}/remove`, {});
    // 排队功臣: 5 accounts and 2 new entries; the correction doesn't count again.
    expect(await credits(e.id)).toEqual({ account: 5, court: 2 });
    courts = (await card(alice.base))!.queue.courts;
    expect(courts).toHaveLength(1);
    expect(courts[0]).toMatchObject({ court: 8, position: 1, accounts: ["Zhichun", "Mark"] });
    expect(minutesFrom(courts[0].startsAt)).toBe(10);

    // Groups must be 1-4 accounts shared on the event.
    const bad = (body: object) =>
      anon.call(`${alice.base}${q}/courts`, { court: 3, position: 0, minutes: 10, ...body });
    expect((await bad({ accounts: [] })).status).toBe(400);
    expect((await bad({ accounts: ["Nobody"] })).status).toBe(400);
    expect((await bad({ accounts: ["Mark", "Ben", "Coco", "Yixing", "Zhichun"] })).status).toBe(400);
    expect((await bad({ accounts: ["Mark"], court: 0 })).status).toBe(400);
    expect((await bad({ accounts: ["Mark"], position: 4 })).status).toBe(400);
    expect((await bad({ accounts: ["Mark"], minutes: 0 })).status).toBe(400);
  });

  it("a court entered again replaces the old entry instead of showing it twice", async () => {
    const { e, alice, q, card } = await scenario(45);
    for (const username of ["TLi", "Jay", "Xiaoh", "Ryen", "Sail"])
      await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });
    const save = (body: object) => anon.call(`${alice.base}${q}/courts`, body);
    const rows = async () =>
      ((await card(alice.base))!.queue.courts as any[]).map((c) => [c.court, c.position, c.accounts]);

    // 9 entered as playing twice (a second phone, or 拍照登记 again): one entry, the newer one.
    await save({ court: 9, position: 0, minutes: 28, accounts: ["TLi", "Jay"] });
    expect((await save({ court: 9, position: 0, minutes: 27, accounts: ["tli", "jay"] })).status).toBe(200);
    let courts = (await card(alice.base))!.queue.courts;
    expect(courts).toHaveLength(1);
    expect(minutesFrom(courts[0].endsAt)).toBe(27);

    // A queued group whose time has come counts as playing: entering the court as playing replaces it.
    await env.DB.prepare("DELETE FROM queue_courts WHERE event_id = ?").bind(e.id).run();
    await save({ court: 9, position: 1, minutes: 5, accounts: ["TLi", "Jay"] });
    const past = new Date(Date.now() - 60_000).toISOString();
    await env.DB.prepare("UPDATE queue_courts SET starts_at = ? WHERE event_id = ?").bind(past, e.id).run();
    await save({ court: 9, position: 0, minutes: 40, accounts: ["Sail"] });
    expect(await rows()).toEqual([[9, 0, ["Sail"]]]);

    // The same group queued again on 8 (moved up from 第2组 to 第1组) replaces its old place;
    // another group in the same queue and the group on court stay.
    await save({ court: 8, position: 0, minutes: 20, accounts: ["Jay"] });
    await save({ court: 8, position: 2, minutes: 60, accounts: ["Xiaoh", "Ryen"] });
    await save({ court: 8, position: 1, minutes: 20, accounts: ["TLi"] });
    await save({ court: 8, position: 1, minutes: 15, accounts: ["Xiaoh", "Ryen"] });
    expect(await rows()).toEqual([
      [8, 0, ["Jay"]],
      [8, 1, ["TLi"]],
      [8, 1, ["Xiaoh", "Ryen"]],
      [9, 0, ["Sail"]],
    ]);

    // Moving an entry onto a court works the same way, and the moved entry keeps its id.
    const group = (await card(alice.base))!.queue.courts.find((c: any) => c.accounts.includes("Ryen"));
    await save({ id: group.id, court: 9, position: 0, minutes: 30, accounts: ["Xiaoh", "Ryen"] });
    courts = (await card(alice.base))!.queue.courts;
    expect(courts.filter((c: any) => c.court === 9).map((c: any) => c.id)).toEqual([group.id]);
  });

  it("a waiting group is shown going on after the one ahead of it, and stays when that one is entered again", async () => {
    const { e, alice, q, card } = await scenario(45);
    for (const username of ["Cat", "Jwz", "Keke", "Long"])
      await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });
    const save = (body: object) => anon.call(`${alice.base}${q}/courts`, body);
    const courts = async () => (await card(alice.base))!.queue.courts as any[];
    // Cat's pair goes on in 5 minutes (until 50); Keke's is entered as going on in 15.
    await save({ court: 17, position: 1, minutes: 5, accounts: ["Cat", "Jwz"] });
    await save({ court: 17, position: 2, minutes: 15, accounts: ["Keke", "Long"] });
    let rows = await courts();
    expect(rows.map((c) => [c.accounts[0], minutesFrom(c.startsAt), minutesFrom(c.endsAt)])).toEqual([
      ["Cat", 5, 50],
      ["Keke", 50, 95],
    ]);
    // 20 minutes on: Cat's pair is playing, Keke's entered time has come but it is still waiting.
    const back = (iso: string) => new Date(Date.parse(iso) - 20 * 60_000).toISOString();
    for (const r of (
      await env.DB.prepare("SELECT id, starts_at, ends_at, updated_at FROM queue_courts WHERE event_id = ?")
        .bind(e.id)
        .all<{ id: number; starts_at: string; ends_at: string; updated_at: string }>()
    ).results)
      await env.DB.prepare("UPDATE queue_courts SET starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?")
        .bind(back(r.starts_at), back(r.ends_at), back(r.updated_at), r.id)
        .run();
    rows = await courts();
    expect(rows.map((c) => [c.accounts[0], minutesFrom(c.startsAt), minutesFrom(c.endsAt)])).toEqual([
      ["Cat", -15, 30],
      ["Keke", 30, 75],
    ]);
    // The screen is read again: Cat's pair playing, 25 left. Keke's pair is not taken for the
    // group playing and replaced; it waits those 25 minutes.
    await save({ court: 17, position: 0, minutes: 25, accounts: ["Cat", "Jwz"] });
    rows = await courts();
    expect(rows.map((c) => [c.accounts[0], c.startsAt && minutesFrom(c.startsAt), minutesFrom(c.endsAt)])).toEqual([
      ["Cat", null, 25],
      ["Keke", 25, 70],
    ]);
    // Keke's account entered on another court leaves this queue, though its entered time is past.
    await save({ court: 3, position: 0, minutes: 30, accounts: ["Keke", "Long"] });
    expect((await courts()).map((c) => [c.court, c.accounts])).toEqual([
      [3, ["Keke", "Long"]],
      [17, ["Cat", "Jwz"]],
    ]);
  });

  it("an account is in one place at a time: entered on another court, it leaves the old one", async () => {
    const { alice, q, card } = await scenario(45);
    for (const username of ["Jiazl", "Lei", "Xiaoh", "Sail"])
      await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });
    const save = (body: object) => anon.call(`${alice.base}${q}/courts`, body);
    const rows = async () =>
      ((await card(alice.base))!.queue.courts as any[]).map((c) => [c.court, c.position, c.accounts]);

    await save({ court: 8, position: 0, minutes: 30, accounts: ["Jiazl", "Lei", "Xiaoh"] });
    await save({ court: 2, position: 1, minutes: 20, accounts: ["Sail"] });
    // Jiazl and Lei now queue on 15 (any case): they leave 8, where Xiaoh plays on alone.
    expect((await save({ court: 15, position: 1, minutes: 10, accounts: ["jiazl", "LEI"] })).status).toBe(200);
    expect(await rows()).toEqual([
      [2, 1, ["Sail"]],
      [8, 0, ["Xiaoh"]],
      [15, 1, ["Jiazl", "Lei"]],
    ]);
    // Sail, the whole group on 2, moves to 15 too: the entry left empty on 2 goes.
    await save({ court: 15, position: 2, minutes: 40, accounts: ["Sail"] });
    expect(await rows()).toEqual([
      [8, 0, ["Xiaoh"]],
      [15, 1, ["Jiazl", "Lei"]],
      [15, 2, ["Sail"]],
    ]);
  });

  it("批量删除 is for the Owner and admins: ticked courts go, playing or queued, on this event only", async () => {
    const { ctx, e, alice, bob, q, card } = await scenario();
    // One account per court: an account is in one place at a time.
    for (const [court, position, name] of [
      [1, 0, "Mark"],
      [2, 0, "Ann"],
      [3, 1, "Ben"],
    ] as const) {
      await anon.call(`${alice.base}${q}/accounts`, { username: name, password: "1" });
      await anon.call(`${alice.base}${q}/courts`, { court, position, minutes: 20, accounts: [name] });
    }
    const ids = ((await card(alice.base))!.queue.courts as any[]).map((c) => c.id);

    // A player sees no 选择 and is refused.
    expect((await card(alice.base))!.queue.manage).toBe(false);
    expect((await anon.call(`${alice.base}${q}/courts/remove`, { ids })).status).toBe(400);

    // The Owner, signed in with Google on their own member page.
    await env.DB.prepare(
      "UPDATE members SET google_sub = 'google-jay', google_email = 'jay@gmail.com' WHERE is_owner = 1",
    ).run();
    const jay = await googleCookie("google-jay", "jay@gmail.com");
    const asJay = async (path: string, body?: unknown) => {
      const res = await request(`/api/m/session${path}`, jay, body, "0");
      return { status: res.status, data: (await res.json()) as any };
    };
    await asJay(`/events/${e.id}/signup`, { friends: [] });
    expect((await asJay(`/events/${e.id}`)).data.event.queue.manage).toBe(true);
    expect((await asJay(`${q}/courts/remove`, { ids: [] })).status).toBe(400);
    expect((await asJay(`${q}/courts/remove`, { ids: ["1"] })).status).toBe(400);
    // Another event's court isn't touched.
    const other = await createTestEvent(ctx, { queueRoundMin: 45 });
    const oq = `${alice.base}/events/${other.id}`;
    await anon.call(`${oq}/signup`, { friends: [] });
    await anon.call(`${oq}/queue/accounts`, { username: "Mark", password: "1" });
    await anon.call(`${oq}/queue/courts`, { court: 1, position: 0, minutes: 20, accounts: ["Mark"] });
    const elsewhere = (await anon.call(oq)).data.event.queue.courts[0].id;
    const res = await asJay(`${q}/courts/remove`, { ids: [ids[0], ids[2], elsewhere] });
    expect(res.data.removed).toBe(2);
    expect(((await card(alice.base))!.queue.courts as any[]).map((c) => c.id)).toEqual([ids[1]]);
    expect((await anon.call(oq)).data.event.queue.courts).toHaveLength(1);

    // An admin (with the feature on); an organizer is refused.
    await anon.call(`${bob.base}/events/${e.id}/signup`, { friends: [] });
    await appoint(bob.id, "bob", "admin");
    const asBob = (path: string, body?: unknown) => request(`${bob.base}${path}`, "", body);
    expect(((await (await asBob(`/events/${e.id}`)).json()) as any).event.queue.manage).toBe(true);
    await appoint(bob.id, "bob", "organizer");
    expect((await asBob(`${q}/courts/remove`, { ids: [ids[1]] })).status).toBe(400);
    await appoint(bob.id, "bob", "admin");
    expect((await asBob(`${q}/courts/remove`, { ids: [ids[1]] })).status).toBe(200);
    expect((await card(alice.base))!.queue.courts).toHaveLength(0);
  });

  it("清空账号 is for the Owner and admins: every account on this event goes, courts stay", async () => {
    const { ctx, e, alice, bob, q, card } = await scenario();
    for (const username of ["Mark", "Lina"]) await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });
    await anon.call(`${alice.base}${q}/courts`, { court: 1, position: 0, minutes: 20, accounts: ["Mark"] });
    const other = await createTestEvent(ctx, { queueRoundMin: 45 });
    const oq = `${alice.base}/events/${other.id}`;
    await anon.call(`${oq}/signup`, { friends: [] });
    await anon.call(`${oq}/queue/accounts`, { username: "Mark", password: "1" });

    // A player who added them, and an organizer, are refused.
    expect((await anon.call(`${alice.base}${q}/accounts/clear`, {})).status).toBe(400);
    await anon.call(`${bob.base}/events/${e.id}/signup`, { friends: [] });
    // With the feature on, as in production.
    const clearAsBob = () => request(`${bob.base}${q}/accounts/clear`, "", {});
    await appoint(bob.id, "bob", "organizer");
    expect((await clearAsBob()).status).toBe(400);
    expect((await card(alice.base))!.queue.accounts).toHaveLength(2);

    await appoint(bob.id, "bob", "admin");
    const res = await clearAsBob();
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).removed).toBe(2);
    const after = (await card(alice.base))!.queue;
    expect(after.accounts).toHaveLength(0);
    expect(after.courts).toHaveLength(1);
    expect((await anon.call(oq)).data.event.queue.accounts).toHaveLength(1);
  });

  it("goes away a few hours after the event ends, and with the event when it is deleted", async () => {
    const { ctx, e, alice, q, card } = await scenario();
    await anon.call(`${alice.base}${q}/accounts`, { username: "Mark", password: "1" });
    await env.DB.prepare("UPDATE events SET end_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 4 * 3600_000).toISOString(), e.id)
      .run();
    expect((await card(alice.base))?.queue ?? null).toBeNull();
    expect((await anon.call(`${alice.base}${q}/accounts`, { username: "Ben", password: "1" })).status).toBe(400);

    await ctx.admin.call(`${ctx.base}/events/${e.id}/cancel`, {});
    const gone = await ctx.admin.call(`${ctx.base}/events/${e.id}/delete`, { password: "initial-password" });
    expect(gone.status).toBe(200);
    for (const t of ["queue_accounts", "queue_credits"]) {
      const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE event_id = ?`)
        .bind(e.id)
        .first<{ n: number }>();
      expect(left?.n, t).toBe(0);
    }
  });
});

describe("courtPhase / queueWait", () => {
  const at = (min: number) => new Date(Date.parse("2026-10-24T03:00:00Z") + min * 60_000).toISOString();
  const now = Date.parse("2026-10-24T03:00:00Z");

  it("counts down while playing, then is done", () => {
    expect(courtPhase({ startsAt: null, endsAt: at(4) }, now)).toEqual({ phase: "playing", minutes: 4 });
    expect(courtPhase({ startsAt: null, endsAt: at(4) }, now + 3.5 * 60_000)).toEqual({ phase: "playing", minutes: 1 });
    expect(courtPhase({ startsAt: null, endsAt: at(4) }, now + 4 * 60_000)).toEqual({ phase: "done" });
  });

  it("waits while queued, then plays its round", () => {
    const c = { startsAt: at(49), endsAt: at(94) };
    expect(courtPhase(c, now)).toEqual({ phase: "queued", minutes: 49 });
    expect(courtPhase(c, now + 50 * 60_000)).toEqual({ phase: "playing", minutes: 44 });
    expect(courtPhase(c, now + 94 * 60_000)).toEqual({ phase: "done" });
  });

  it("queueChain: a waiting group never goes on before the one ahead of it on that court is off", () => {
    const t = (hm: string) => `2030-10-25T${hm}:00.000Z`;
    const c = (id: number, court: number, startsAt: string | null, endsAt: string, updatedAt = t("04:00")) => ({
      id,
      court,
      startsAt,
      endsAt,
      updatedAt,
    });
    const times = (rows: ReturnType<typeof c>[]) =>
      Object.fromEntries(
        queueChain(rows).map((x) => [x.id, [x.startsAt?.slice(11, 16) ?? null, x.endsAt.slice(11, 16)]]),
      );
    // SBBC 17号: one pair on 04:59–05:44, the next entered as going on at 05:12. It waits until 05:44.
    expect(times([c(2, 17, t("05:12"), t("05:57")), c(1, 17, t("04:59"), t("05:44"))])).toEqual({
      1: ["04:59", "05:44"],
      2: ["05:44", "06:29"],
    });
    // A chain of three, and another court left alone; a gap is kept (other people may be in it).
    expect(
      times([
        c(1, 8, t("05:00"), t("05:45")),
        c(2, 8, t("05:10"), t("05:55")),
        c(3, 8, t("05:20"), t("06:05")),
        c(4, 8, t("08:00"), t("08:45")),
        c(5, 9, t("05:10"), t("05:55")),
      ]),
    ).toEqual({
      1: ["05:00", "05:45"],
      2: ["05:45", "06:30"],
      3: ["06:30", "07:15"],
      4: ["08:00", "08:45"],
      5: ["05:10", "05:55"],
    });
    // A group entered as playing (at 05:20, until 05:40) is as the screen said: the group whose
    // entered time had come waits for it; one that was over before then is left alone.
    expect(
      times([
        c(1, 3, null, t("05:40"), t("05:20")),
        c(2, 3, t("05:12"), t("05:57")),
        c(3, 3, t("04:00"), t("04:45")),
        c(4, 3, t("05:50"), t("06:35")),
      ]),
    ).toEqual({
      1: [null, "05:40"],
      2: ["05:40", "06:25"],
      3: ["04:00", "04:45"],
      4: ["06:25", "07:10"],
    });
  });

  it("queueGroups: two of our groups waiting on one court never share a number", () => {
    const now = Date.parse("2030-10-25T04:00:00Z");
    const at = (m: number) => new Date(now + m * 60_000).toISOString();
    const c = (id: number, court: number, position: number, wait: number) => ({
      id,
      court,
      position,
      startsAt: at(wait),
      endsAt: at(wait + 45),
    });
    // 25号 as Ke Li saw it: both entered as 排1, 17 and 23 minutes to wait.
    const g = queueGroups(
      [c(1, 25, 1, 23), c(2, 25, 1, 17), c(3, 16, 1, 12), c(4, 16, 2, 56), c(5, 11, 1, 13)],
      now,
      45,
    );
    expect([...g.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [1, 2],
      [2, 1],
      [3, 1],
      [4, 2],
      [5, 1],
    ]);
    // Playing courts get no number; a later group keeps a number further back when it has one.
    const h = queueGroups(
      [{ id: 9, court: 3, position: 0, startsAt: null, endsAt: at(10) }, c(6, 3, 1, 5), c(7, 3, 3, 95)],
      now,
      45,
    );
    expect(h.has(9)).toBe(false);
    expect(h.get(6)).toBe(1);
    expect(h.get(7)).toBe(3);
  });

  it("queueGroupNow: a waiting group moves up as rounds ahead of it end", () => {
    expect(queueGroupNow(3, 2, 45)).toBe(1);
    expect(queueGroupNow(3, 58, 45)).toBe(2);
    expect(queueGroupNow(3, 95, 45)).toBe(3);
    expect(queueGroupNow(2, 12, 45)).toBe(1);
    expect(queueGroupNow(2, 45, 45)).toBe(1);
    expect(queueGroupNow(2, 46, 45)).toBe(2);
    // Never behind where it was entered (a longer wait than the rounds explain).
    expect(queueGroupNow(1, 80, 45)).toBe(1);
  });

  it("replacedBy: the group playing, or the same group still waiting, on the same court", () => {
    const at = Date.parse("2026-11-02T20:00:00Z");
    const iso = (min: number) => new Date(at + min * 60_000).toISOString();
    const playing = { court: 9, startsAt: null, endsAt: iso(20), accounts: ["TLi", "Jay"] };
    const queued = { court: 8, startsAt: iso(10), endsAt: iso(55), accounts: ["Xiaoh", "Ryen"] };
    expect(replacedBy(playing, { court: 9, position: 0, accounts: ["Sail"] }, at)).toBe(true);
    expect(replacedBy(playing, { court: 9, position: 1, accounts: ["TLi"] }, at)).toBe(false);
    expect(replacedBy(playing, { court: 7, position: 0, accounts: ["TLi"] }, at)).toBe(false);
    expect(replacedBy(queued, { court: 8, position: 1, accounts: ["xiaoh"] }, at)).toBe(true);
    expect(replacedBy(queued, { court: 8, position: 1, accounts: ["Sail"] }, at)).toBe(false);
    expect(replacedBy(queued, { court: 8, position: 0, accounts: ["Sail"] }, at + 15 * 60_000)).toBe(true);
    expect(replacedBy(playing, { court: 9, position: 0, accounts: ["Sail"] }, at + 30 * 60_000)).toBe(false);
  });

  it("courtLeft: minutes left for the group playing on a court, for a queued group's wait", () => {
    const at = Date.parse("2026-11-02T20:00:00Z");
    const iso = (min: number) => new Date(at + min * 60_000).toISOString();
    const courts = [
      { court: 2, startsAt: iso(5), endsAt: iso(50) },
      { court: 2, startsAt: null, endsAt: iso(26) },
      { court: 3, startsAt: iso(-10), endsAt: iso(35) },
    ];
    expect(courtLeft(courts, 2, at)).toBe(26);
    expect(courtLeft(courts, 3, at)).toBe(35);
    expect(courtLeft(courts, 4, at)).toBeNull();
    expect(courtLeft(courts, 2, at + 30 * 60_000)).toBe(20);
  });

  it("idleAccounts: neither playing nor queued, any case; idleTooMany at the threshold", () => {
    const t = Date.parse("2030-01-01T20:00:00Z");
    const at = (min: number) => new Date(t + min * 60_000).toISOString();
    const courts = [
      { startsAt: null, endsAt: at(10), accounts: ["ann"] },
      { startsAt: at(5), endsAt: at(50), accounts: ["Ben"] },
      { startsAt: null, endsAt: at(-1), accounts: ["Cat"] }, // over
    ];
    expect(idleAccounts(["Ann", "Ben", "Cat", "Dan"], courts, t)).toEqual(["Cat", "Dan"]);
    expect(idleTooMany(2, 4, 50)).toBe(true);
    expect(idleTooMany(1, 4, 50)).toBe(false);
    expect(idleTooMany(4, 4, 0)).toBe(false);
    expect(idleTooMany(0, 0, 50)).toBe(false);
  });

  it("estimates the wait from the screen", () => {
    expect(queueWait(4, 1, 45)).toBe(4);
    expect(queueWait(4, 2, 45)).toBe(49);
    expect(queueWait(4, 3, 45)).toBe(94);
  });
});

describe("拍照登记", () => {
  afterEach(() => vi.restoreAllMocks());

  // A tiny JPEG header is all the check looks at; the model's answer is stubbed.
  const image = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));
  const withKey = async (asked: string, body: unknown) => {
    const { path, cookie } = await signedAs(asked);
    return worker.fetch(
      new Request(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { ...env, AZURE_FOUNDRY_API_KEY: "test-key" },
      {} as ExecutionContext,
    );
  };
  /** The Claude API answering with `ours` (and checking what it was sent). */
  function model(answer: object, seen: any[] = []) {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (
        !String(input instanceof Request ? input.url : input).startsWith(
          "https://happy-badminton-jay-main-1.openai.azure.com/",
        )
      )
        throw new Error(String(input));
      seen.push(JSON.parse(String(init?.body ?? (input as Request).body)));
      return Response.json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify(answer) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 2800, output_tokens: 300 },
      });
    });
    return seen;
  }

  it("is hidden and refused while the site has no key", async () => {
    const { alice, q, card } = await scenario();
    await anon.call(`${alice.base}${q}/accounts`, { username: "Peggy", password: "1" });
    expect((await card(alice.base))!.queue.photo).toBe(false);
    const res = await anon.call(`${alice.base}${q}/photo`, { image });
    expect(res.status).toBe(400);
    expect(res.data.error.message).toBe("拍照登记还没有开通，请手动填写");
  });

  it("reads our courts off the photo for the form, and keeps the photo", async () => {
    const { alice, bob, e, q } = await scenario();
    for (const username of ["Peggy", "Jayz", "Wenxi", "Orianne"])
      await anon.call(`${alice.base}${q}/accounts`, { username, password: "1" });
    const seen = model({
      ours: [
        {
          court: 2,
          minutes_left: 7,
          status: "playing",
          queue_position: null,
          accounts: [
            { name: "peggy", uncertain: false },
            { name: "Jayz", uncertain: false },
            { name: "Stranger", uncertain: false },
          ],
        },
        {
          court: 12,
          minutes_left: 12,
          status: "queue",
          queue_position: 1,
          accounts: [{ name: "Wenxi", uncertain: true }],
        },
        {
          court: 99,
          minutes_left: null,
          status: "queue",
          queue_position: 7,
          accounts: [{ name: "Orianne", uncertain: false }],
        },
      ],
      unreadable_courts: [15, 3, 3],
    });
    const res = await withKey(`${alice.base}${q}/photo`, { image });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      courts: [
        {
          court: 2,
          position: 0,
          minutesLeft: 7,
          accounts: [
            { username: "Peggy", uncertain: false },
            { username: "Jayz", uncertain: false },
          ],
        },
        { court: 12, position: 1, minutesLeft: 12, accounts: [{ username: "Wenxi", uncertain: true }] },
      ],
      unreadable: [3, 15],
    });
    // The default pick (Fable at low effort), told our accounts, sent the photo as JPEG.
    expect(seen[0].model).toBe("claude-fable-5-1");
    expect(seen[0].output_config.effort).toBe("low");
    expect(seen[0].messages[0].content[0].source).toMatchObject({ media_type: "image/jpeg", data: image });
    expect(seen[0].messages[0].content[1].text).toContain("Peggy, Jayz, Wenxi, Orianne");
    // Nothing is saved as a court; what was read is kept, the photo itself is not stored anywhere.
    const kept = await env.DB.prepare("SELECT * FROM queue_photos WHERE event_id = ?")
      .bind(e.id)
      .all<{ result: string }>();
    expect(kept.results).toHaveLength(1);
    expect(Object.keys(kept.results[0]!)).not.toContain("image");
    expect(JSON.parse(kept.results[0]!.result).courts).toHaveLength(2);
    expect(
      (
        await env.DB.prepare("SELECT COUNT(*) AS n FROM queue_courts WHERE event_id = ?")
          .bind(e.id)
          .first<{ n: number }>()
      )?.n,
    ).toBe(0);

    // Only players on the event; not a non-JPEG.
    expect((await withKey(`${bob.base}${q}/photo`, { image })).status).toBe(400);
    expect((await withKey(`${alice.base}${q}/photo`, { image: btoa("GIF89a") })).status).toBe(400);
  });

  it("says so when the model fails, and needs accounts first", async () => {
    const { alice, q } = await scenario();
    expect((await withKey(`${alice.base}${q}/photo`, { image })).status).toBe(400);
    await anon.call(`${alice.base}${q}/accounts`, { username: "Peggy", password: "1" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ type: "error", error: { type: "invalid_request_error", message: "bad" } }, { status: 400 }),
    );
    const res = await withKey(`${alice.base}${q}/photo`, { image });
    expect(res.status).toBe(502);
    expect(((await res.json()) as any).error.message).toBe("照片没有识别出来，请重拍一张或手动填写");
  });

  it("shows the photos' tokens and an estimated price on the admin event page (拍照登记用量)", async () => {
    const { ctx, alice, e, q } = await scenario();
    const page = async () => (await ctx.admin.call(`${ctx.base}/events/${e.id}`)).data.photoUsage;
    expect(await page()).toBeNull();
    await anon.call(`${alice.base}${q}/accounts`, { username: "Peggy", password: "1" });
    // Two photos read by the pick; a third the pick fails on and Sonnet reads.
    model({ ours: [], unreadable_courts: [] });
    expect((await withKey(`${alice.base}${q}/photo`, { image })).status).toBe(200);
    expect((await withKey(`${alice.base}${q}/photo`, { image })).status).toBe(200);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const body = JSON.parse(String(init?.body ?? (await (input as Request).text())));
      if (body.model === "claude-fable-5-1")
        return Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: body.model,
          content: [{ type: "text", text: "{" }],
          stop_reason: "max_tokens",
          stop_sequence: null,
          usage: { input_tokens: 2800, output_tokens: 1000 },
        });
      return Response.json({
        id: "msg_2",
        type: "message",
        role: "assistant",
        model: body.model,
        content: [{ type: "text", text: JSON.stringify({ ours: [], unreadable_courts: [] }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 2700, output_tokens: 200 },
      });
    });
    expect((await withKey(`${alice.base}${q}/photo`, { image })).status).toBe(200);
    // A fourth nobody can read: it still counts, with what was spent.
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ type: "error", error: { type: "api_error", message: "down" } }, { status: 500 }),
    );
    expect((await withKey(`${alice.base}${q}/photo`, { image })).status).toBe(502);
    vi.restoreAllMocks();

    const u = await page();
    expect(u).toMatchObject({ photos: 4, failed: 1, tokens: 2 * 3100 + 3800 + 2900 });
    expect(u.rows).toEqual([
      {
        model: "claude-fable-5-1",
        effort: "low",
        fallback: false,
        calls: 4,
        input: 3 * 2800,
        output: 2 * 300 + 1000,
        cost: (3 * 2800 * 10 + 1600 * 50) / 1e6,
      },
      {
        model: "claude-sonnet-5-5",
        effort: "low",
        fallback: true,
        calls: 2,
        input: 2700,
        output: 200,
        cost: (2700 * 2 + 200 * 10) / 1e6,
      },
    ]);
    expect(u.cost).toBeCloseTo(0.164 + 0.0074, 6);

    // A model without a price counts its tokens, not into the price.
    await env.DB.prepare(
      `INSERT INTO ai_usage (request, use, event_id, model, effort, input_tokens, output_tokens, ok, created_at)
       VALUES ('r9', 'photo', ?, 'gpt-6.1-sol', 'low', 1000, 100, 1, '2026-11-03T00:00:00Z')`,
    )
      .bind(e.id)
      .run();
    const more = await page();
    expect(more.photos).toBe(5);
    expect(more.cost).toBeCloseTo(u.cost, 9);
    expect(more.rows.find((r: any) => r.model === "gpt-6.1-sol").cost).toBeNull();
    // Nothing priced at all: no price rather than $0.
    await env.DB.prepare("DELETE FROM ai_usage WHERE model != 'gpt-6.1-sol'").run();
    expect(await page()).toMatchObject({ photos: 1, tokens: 1100, cost: null });
  });

  it("deletes the hall accounts, courts and photos once the event's queue is over", async () => {
    const { e, alice, q } = await scenario();
    const endAt = (await env.DB.prepare("SELECT end_at FROM events WHERE id = ?")
      .bind(e.id)
      .first<{ end_at: string }>())!.end_at;
    expect((await anon.call(`${alice.base}${q}/accounts`, { username: "ann", password: "pw1" })).status).toBe(200);
    await env.DB.prepare(
      `INSERT INTO queue_courts (event_id, court, position, ends_at, accounts, created_by, updated_by, created_at, updated_at)
       VALUES (?, 3, 0, ?, '["ann"]', ?, ?, ?, ?)`,
    )
      .bind(e.id, endAt, alice.id, alice.id, endAt, endAt)
      .run();
    await env.DB.prepare("INSERT INTO queue_photos (event_id, member_id, created_at) VALUES (?, ?, ?)")
      .bind(e.id, alice.id, endAt)
      .run();
    const rows = async () => {
      const n = async (t: string) =>
        (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE event_id = ?`).bind(e.id).first<{ n: number }>())!
          .n;
      return [await n("queue_accounts"), await n("queue_courts"), await n("queue_photos"), await n("queue_credits")];
    };
    const end = Date.parse(endAt);
    await purgeEndedQueues(env, new Date(end + 2 * 3600_000)); // the card still shows them
    expect(await rows()).toEqual([1, 1, 1, 1]);
    // 排队功臣 keeps Alice's credit for the account after the queue is gone.
    await purgeEndedQueues(env, new Date(end + 3 * 3600_000 + 60_000));
    expect(await rows()).toEqual([0, 0, 0, 1]);
  });

  it("forgets what photos showed after 7 days", async () => {
    const { e, alice } = await scenario();
    const member = alice.id;
    const put = (iso: string) =>
      env.DB.prepare("INSERT INTO queue_photos (event_id, member_id, created_at) VALUES (?, ?, ?)")
        .bind(e.id, member, iso)
        .run();
    const now = new Date("2026-10-20T12:00:00Z");
    await put("2026-10-13T11:00:00Z");
    await put("2026-10-14T12:00:00Z");
    await purgeCourtPhotos(env, now);
    const left = await env.DB.prepare("SELECT created_at FROM queue_photos WHERE event_id = ?").bind(e.id).all();
    expect(left.results.map((r: any) => r.created_at)).toEqual(["2026-10-14T12:00:00Z"]);
  });

  it("keeps only our accounts, a group at most, one entry per court and place", () => {
    const r = toPhotoResult(
      {
        ours: [
          {
            court: 5,
            minutes_left: 900,
            status: "playing",
            queue_position: null,
            accounts: [
              { name: "A", uncertain: false },
              { name: "b", uncertain: true },
              { name: "C", uncertain: false },
              { name: "D", uncertain: false },
              { name: "E", uncertain: false },
            ],
          },
          {
            court: 5,
            minutes_left: 9,
            status: "playing",
            queue_position: null,
            accounts: [{ name: "a", uncertain: false }],
          },
          {
            court: 0,
            minutes_left: 9,
            status: "playing",
            queue_position: null,
            accounts: [{ name: "A", uncertain: false }],
          },
          {
            court: 6,
            minutes_left: 9,
            status: "queue",
            queue_position: null,
            accounts: [{ name: "A", uncertain: false }],
          },
        ],
        unreadable_courts: "nope",
      },
      ["A", "B", "C", "D", "E"],
    );
    expect(r).toEqual({
      courts: [
        {
          court: 5,
          position: 0,
          minutesLeft: null,
          accounts: [
            { username: "A", uncertain: false },
            { username: "B", uncertain: true },
            { username: "C", uncertain: false },
            { username: "D", uncertain: false },
          ],
        },
      ],
      unreadable: [],
    });
    expect(toPhotoResult(null, ["A"])).toEqual({ courts: [], unreadable: [] });
  });
});
