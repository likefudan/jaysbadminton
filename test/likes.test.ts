import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { likeCap } from "../src/shared/rules";
import { JUST_PLAYED_MIN_HOURS, justPlayed, likeOpen } from "../src/worker/likes";
import { Client, approveMember, createTestEvent, setUpAdmin } from "./helpers";

const anon = new Client();
const today = toLocal(new Date(), DEFAULT_TZ).date;
const HOUR = 3600_000;

/** An event that ended an hour ago (or `endedAgo` ms ago), with these members on it. */
async function played(names: string[], endedAgo = HOUR) {
  const ctx = await setUpAdmin();
  const people = [];
  for (const n of names) people.push(await approveMember(ctx, n));
  const e = await createTestEvent(ctx);
  for (const p of people) await anon.call(`${p.base}/events/${e.id}/signup`, { friends: [] });
  const end = Date.now() - endedAgo;
  await env.DB.prepare("UPDATE events SET status = 'closed', date = ?, start_at = ?, end_at = ? WHERE id = ?")
    .bind(today, new Date(end - 2 * HOUR).toISOString(), new Date(end).toISOString(), e.id)
    .run();
  return { ctx, e, people };
}

const like = (base: string, eventId: number, to: string, on = true) =>
  anon.call(`${base}/events/${eventId}/likes`, { to, on });

describe("点赞", () => {
  it("carries a 称号 if one is picked: counted for who got it, never from whom", async () => {
    const { ctx, e, people } = await played(["Amy", "Bob", "Cat", "Dan"]);
    const [amy, bob, cat] = people as [(typeof people)[0], ...typeof people];
    await ctx.admin.call(`${ctx.base}/settings`, { likePct: 60 });
    const give = (base: string, to: string, title: unknown, on = true) =>
      anon.call(`${base}/events/${e.id}/likes`, { to, on, title });
    const titleOf = (r: { data: { people: { id: string; has: string[] }[] } }, id: string) =>
      r.data.people.find((p) => p.id === id)?.has[0];

    expect((await give(amy.base, bob!.id, "best")).status).toBe(400);
    expect(titleOf(await give(amy.base, bob!.id, "save"), bob!.id)).toBe("save");
    // Another one takes its place; a plain like of the same person leaves it.
    expect(titleOf(await give(amy.base, bob!.id, "mood"), bob!.id)).toBe("mood");
    expect(titleOf(await like(amy.base, e.id, bob!.id), bob!.id)).toBe("mood");
    await give(cat!.base, bob!.id, "mood");
    const got = async () => (await anon.call(`${bob!.base}/events/${e.id}`)).data.event.likes;
    expect(await got()).toMatchObject({ received: 2, got: [{ id: "mood", n: 2 }] });
    // Bob's own panel shows no title on Amy or Cat: it is theirs alone.
    const panel = (await anon.call(`${bob!.base}/events/${e.id}/likes`)).data;
    expect(panel.people.every((p: { has: string[] }) => p.has.length === 0)).toBe(true);
    // Taken off, the like stays; taken back, both go.
    await give(cat!.base, bob!.id, null);
    expect(await got()).toMatchObject({ received: 2, got: [{ id: "mood", n: 1 }] });
    await like(amy.base, e.id, bob!.id, false);
    expect(await got()).toMatchObject({ received: 1, got: [] });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM like_titles").first<{ n: number }>())?.n).toBe(0);
  });

  it("has the group's own 称号: added, stopped, and as many to a like as the group says", async () => {
    const { ctx, e, people } = await played(["Amy", "Bob", "Cat"]);
    const [amy, bob] = people as [(typeof people)[0], ...typeof people];
    const set = (likeTitles: unknown) => ctx.admin.call(`${ctx.base}/settings`, { likeTitles });
    const give = (titles: string[]) => anon.call(`${amy.base}/events/${e.id}/likes`, { to: bob!.id, on: true, titles });
    const got = async () => (await anon.call(`${bob!.base}/events/${e.id}`)).data.event.likes.got;

    // One of their own gets an id that is the group's; a name twice or none is refused.
    expect((await set({ add: [{ zh: "人生导师" }] })).status).toBe(400);
    expect((await set({ add: [{ zh: "" }] })).status).toBe(400);
    expect((await set({ add: [{ zh: "铁人", tw: "鐵人", en: "Iron legs" }] })).status).toBe(200);
    const own = (await ctx.admin.call(`${ctx.base}/settings`)).data.likes.titles.at(-1);
    expect(own).toEqual({ id: "g1", zh: "铁人", tw: "鐵人", en: "Iron legs", builtin: false, off: false });

    // One to a like until the group says more; then two, in the group's order.
    expect((await give(["save", "g1"])).status).toBe(400);
    await ctx.admin.call(`${ctx.base}/settings`, { likeTitleMax: 2 });
    expect((await give(["g1", "save"])).data.people[0].has).toEqual(["save", "g1"]);
    expect((await give(["save", "g1", "mood"])).status).toBe(400);
    expect((await got()).map((x: { id: string; n: number }) => [x.id, x.n])).toEqual([
      ["save", 1],
      ["g1", 1],
    ]);

    // Stopped: no longer to be picked, but what was given stays and shows, and can be taken off.
    await set({
      turn: [
        { id: "save", on: false },
        { id: "g1", on: false },
      ],
    });
    expect((await got()).map((x: { id: string; off: boolean }) => [x.id, x.off])).toEqual([
      ["save", true],
      ["g1", true],
    ]);
    expect((await give(["save", "g1"])).status).toBe(200);
    expect((await give(["g1"])).data.people[0].has).toEqual(["g1"]);
    expect((await give(["save", "g1"])).status).toBe(400);
    // Back to one to a like: the two it has would stay, a new one has to fit.
    await set({ turn: [{ id: "save", on: true }] });
    await give(["save", "g1"]);
    await ctx.admin.call(`${ctx.base}/settings`, { likeTitleMax: 1 });
    expect((await give(["save", "g1"])).status).toBe(200);
    expect((await give(["g1", "mood"])).status).toBe(400);
    // A page from before sends one `title`.
    const old = await anon.call(`${amy.base}/events/${e.id}/likes`, { to: bob!.id, on: true, title: "mood" });
    expect(old.data.people[0].has).toEqual(["mood"]);

    // No more than twelve on at once, and the next one added never takes an id that was used.
    await set({ add: [{ zh: "甲" }, { zh: "乙" }, { zh: "丙" }] });
    expect((await set({ add: [{ zh: "丁" }] })).status).toBe(400);
    await set({ turn: [{ id: "g2", on: false }] });
    await set({ add: [{ zh: "丁" }] });
    const all = (await ctx.admin.call(`${ctx.base}/settings`)).data.likes.titles;
    expect(all.map((x: { id: string }) => x.id).slice(-4)).toEqual(["g2", "g3", "g4", "g5"]);
    const log = await env.DB.prepare("SELECT detail FROM group_audit ORDER BY id DESC LIMIT 1").first<{
      detail: string;
    }>();
    expect(log?.detail).toContain("新增称号「丁」");
  });

  it("opens once the event ends, for the hours set", () => {
    const end = new Date("2026-11-01T05:00:00Z");
    const e = { status: "closed" as const, end_at: end.toISOString() };
    expect(likeOpen(e, 24, new Date(end.getTime() - 1))).toBe(false);
    expect(likeOpen(e, 24, end)).toBe(true);
    expect(likeOpen(e, 24, new Date(end.getTime() + 24 * HOUR))).toBe(true);
    expect(likeOpen(e, 24, new Date(end.getTime() + 24 * HOUR + 1))).toBe(false);
    expect(likeOpen({ ...e, status: "cancelled" as const }, 24, end)).toBe(false);
  });

  it("lets each like a share of the players, rounded up, at least 1, never more than the others", () => {
    expect(likeCap(20, 15)).toBe(3);
    expect(likeCap(13, 15)).toBe(2);
    expect(likeCap(10, 15)).toBe(2);
    expect(likeCap(4, 15)).toBe(1);
    expect(likeCap(40, 15)).toBe(6);
    expect(likeCap(3, 100)).toBe(2);
    expect(likeCap(1, 15)).toBe(1);
  });

  it("gives likes up to the share set to others who played, anonymously, and ranks who got the most", async () => {
    const { ctx, e, people } = await played(["Amy", "Bob", "Cat", "Dan", "Eve"]);
    const [amy, bob, cat, dan, eve] = people as [(typeof people)[0], ...typeof people];

    // 5 played: 15% of them rounds up to 1 each; at 60%, 3 each.
    expect((await anon.call(`${amy.base}/events/${e.id}/likes`)).data).toMatchObject({ max: 1, hours: 24 });
    expect((await ctx.admin.call(`${ctx.base}/settings`, { likePct: 0 })).status).toBe(400);
    expect((await ctx.admin.call(`${ctx.base}/settings`, { likePct: 60 })).status).toBe(200);
    expect((await ctx.admin.call(`${ctx.base}/settings`)).data.likes).toMatchObject({ hours: 24, pct: 60 });
    const panel = (await anon.call(`${amy.base}/events/${e.id}/likes`)).data;
    expect(panel).toMatchObject({ open: true, max: 3, given: 0, received: 0 });
    // Everyone else who played, the Owner (Jay, not signed up) not among them, never Amy herself.
    expect(panel.people.map((p: { name: string }) => p.name)).toEqual(["Bob", "Cat", "Dan", "Eve"]);

    expect((await like(amy.base, e.id, bob!.id)).data.given).toBe(1);
    // A second tap on the same person changes nothing.
    expect((await like(amy.base, e.id, bob!.id)).data.given).toBe(1);
    await like(amy.base, e.id, cat!.id);
    await like(amy.base, e.id, dan!.id);
    const over = await like(amy.base, e.id, eve!.id);
    expect(over.status).toBe(400);
    expect(over.data.error.message).toBe("这场最多点 3 个赞");
    // Taking one back frees a like.
    await like(amy.base, e.id, dan!.id, false);
    expect((await like(amy.base, e.id, eve!.id)).data.given).toBe(3);

    // Not themselves, and not someone who didn't play.
    expect((await like(bob!.base, e.id, bob!.id)).status).toBe(400);
    const other = await approveMember(ctx, "Fay");
    expect((await like(bob!.base, e.id, other.id)).status).toBe(400);
    expect((await anon.call(`${other.base}/events/${e.id}/likes`)).status).toBe(400);
    await like(cat!.base, e.id, bob!.id);

    // Bob sees how many, never who: the card and the panel carry counts only.
    const card = (await anon.call(`${bob!.base}/events/${e.id}`)).data.event;
    expect(card.likes).toEqual({ open: true, max: 3, given: 0, received: 2, got: [] });
    const bobPanel = (await anon.call(`${bob!.base}/events/${e.id}/likes`)).data;
    expect(bobPanel.received).toBe(2);
    expect(JSON.stringify(bobPanel)).not.toContain("given_by");
    expect(bobPanel.people.every((p: { liked: boolean }) => !p.liked)).toBe(true);

    const { board } = (await ctx.admin.call(`${ctx.base}/leaderboard`)).data;
    expect(board.likes.map((r: { name: string; value: number }) => [r.name, r.value])).toEqual([
      ["Bob", 2],
      ["Cat", 1],
      ["Eve", 1],
    ]);
    expect(board.monthly.likes).toHaveLength(3);

    // Marked absent: their likes, given and got, stop counting.
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ? AND member_id = ?")
      .bind(e.id, cat!.id)
      .run();
    const after = (await ctx.admin.call(`${ctx.base}/leaderboard`)).data.board;
    expect(after.likes.map((r: { name: string; value: number }) => [r.name, r.value])).toEqual([
      ["Bob", 1],
      ["Eve", 1],
    ]);
    expect((await like(cat!.base, e.id, eve!.id)).status).toBe(400);
    // Amy's like for Cat still counts as given, and she can take it back: Cat stays at the end.
    const amyPanel = (await anon.call(`${amy.base}/events/${e.id}/likes`)).data;
    expect(amyPanel.given).toBe(3);
    expect(amyPanel.people.map((p: { name: string; liked: boolean }) => [p.name, p.liked])).toEqual([
      ["Bob", true],
      ["Dan", false],
      ["Eve", true],
      ["Cat", true],
    ]);
    expect((await like(amy.base, e.id, dan!.id)).status).toBe(400);
    // With Cat absent, 4 played: 60% of them rounds up to 3 each, so taking Cat's back frees one.
    expect((await like(amy.base, e.id, cat!.id, false)).data).toMatchObject({ given: 2, max: 3 });
    expect((await like(amy.base, e.id, dan!.id)).data.given).toBe(3);
  });

  it("only after the event ends and for the hours set, never on a cancelled one", async () => {
    const { ctx, e, people } = await played(["Amy", "Bob"], -HOUR);
    const [amy, bob] = people as [(typeof people)[0], (typeof people)[0]];
    // Still on: no 点赞 yet.
    expect((await anon.call(`${amy.base}/events/${e.id}`)).data.event.likes).toBeNull();
    expect((await like(amy.base, e.id, bob.id)).data.error.message).toBe("活动结束后才能点赞");

    const ago = (ms: number) =>
      env.DB.prepare("UPDATE events SET end_at = ? WHERE id = ?")
        .bind(new Date(Date.now() - ms).toISOString(), e.id)
        .run();
    await ago(HOUR);
    expect((await like(amy.base, e.id, bob.id)).status).toBe(200);
    await ago(25 * HOUR);
    const late = await like(amy.base, e.id, bob.id, false);
    expect(late.data.error.message).toBe("点赞已截止，活动结束后 24 小时内可以点赞");
    // Closed for changes, but the count stays on the card.
    expect((await anon.call(`${bob.base}/events/${e.id}`)).data.event.likes).toEqual({
      open: false,
      max: 0,
      given: 0,
      received: 1,
      got: [],
    });
    // Given 48 hours in 设置, it is open again.
    expect((await ctx.admin.call(`${ctx.base}/settings`, { likeHours: 721 })).status).toBe(400);
    expect((await ctx.admin.call(`${ctx.base}/settings`, { likeHours: 48 })).status).toBe(200);
    expect((await like(amy.base, e.id, bob.id, false)).status).toBe(200);

    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(e.id).run();
    expect((await anon.call(`${amy.base}/events/${e.id}/likes`)).status).toBe(400);
  });

  it("keeps a just-played event out of 历史 while 点赞 is open, at least a day, paid or not", async () => {
    const end = new Date("2026-11-01T05:00:00Z");
    const ev = { status: "settled" as const, end_at: end.toISOString() };
    const at = (h: number) => new Date(end.getTime() + h * HOUR);
    expect(justPlayed(ev, 2, at(JUST_PLAYED_MIN_HOURS))).toBe(true);
    expect(justPlayed(ev, 2, at(JUST_PLAYED_MIN_HOURS + 0.01))).toBe(false);
    expect(justPlayed(ev, 48, at(47))).toBe(true);
    expect(justPlayed({ ...ev, status: "cancelled" as const }, 24, at(1))).toBe(false);

    const { e, people } = await played(["Amy", "Bob"]);
    const [amy, bob] = people as [(typeof people)[0], (typeof people)[0]];
    // Over and nothing owed (settled): still among the current ones, marked 刚打完.
    await env.DB.prepare("UPDATE events SET status = 'settled' WHERE id = ?").bind(e.id).run();
    const mine = (await anon.call(`${amy.base}/events`)).data;
    expect(mine.history.map((h: { id: number }) => h.id)).not.toContain(e.id);
    expect(mine.events.find((x: { id: number }) => x.id === e.id)).toMatchObject({
      justPlayed: true,
      likes: { open: true },
    });
    // 收起: put away by themselves it is in 历史 at once, for them alone.
    const put = (base: string) => anon.call(`${base}/events/${e.id}/put-away`, {});
    expect((await put(amy.base)).status).toBe(200);
    expect((await put(amy.base)).status).toBe(200);
    const away = (await anon.call(`${amy.base}/events`)).data;
    expect(away.history.map((h: { id: number }) => h.id)).toContain(e.id);
    expect(away.events.some((x: { id: number }) => x.id === e.id)).toBe(false);
    expect((await anon.call(`${amy.base}/events/${e.id}`)).data.event).toMatchObject({ justPlayed: false });
    expect(
      (await anon.call(`${bob.base}/events`)).data.events.find((x: { id: number }) => x.id === e.id),
    ).toMatchObject({
      justPlayed: true,
    });
    // Marked absent: not theirs to like, so it goes to 历史 as before.
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ? AND member_id = ?")
      .bind(e.id, bob.id)
      .run();
    expect((await anon.call(`${bob.base}/events`)).data.history.map((h: { id: number }) => h.id)).toContain(e.id);
    // A day and more later it is in 历史.
    const old = new Date(Date.now() - (JUST_PLAYED_MIN_HOURS + 1) * HOUR).toISOString();
    await env.DB.prepare("UPDATE events SET end_at = ? WHERE id = ?").bind(old, e.id).run();
    const later = (await anon.call(`${amy.base}/events`)).data;
    expect(later.history.map((h: { id: number }) => h.id)).toContain(e.id);
    expect(later.events.some((x: { id: number }) => x.id === e.id)).toBe(false);
    // Nothing to put away any more.
    expect((await put(amy.base)).status).toBe(400);
    expect((await put(bob.base)).status).toBe(400);
  });
});
