import { eraseFromTournaments } from "../src/worker/tournament";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eraseMember } from "../src/worker/erase";
import { deleteEvent, getEvent } from "../src/worker/events";
import { getMember } from "../src/worker/members";
import { approveMember, billingScenario, Client, createTestEvent, expire, setUpAdmin } from "./helpers";

const anon = new Client();
type Ctx = Awaited<ReturnType<typeof setUpAdmin>>;
type P = Awaited<ReturnType<typeof approveMember>>;

async function competition(kind: string, names: string[], scoring = "1x21") {
  const ctx = await setUpAdmin();
  const e = await createTestEvent(ctx, { kind, scoring });
  const people: P[] = [];
  for (const n of names) people.push(await approveMember(ctx, n));
  return { ctx, e, people };
}
const at = (p: { base: string }, id: number) => `${p.base}/events/${id}`;
const signup = (p: P, id: number, body: Record<string, unknown> = {}) =>
  anon.call(`${at(p, id)}/signup`, { friends: [], ...body });
const see = async (p: { base: string }, id: number) => (await anon.call(at(p, id))).data.event;
const close = (id: number) => env.DB.prepare("UPDATE events SET status = 'closed' WHERE id = ?").bind(id).run();
const list = (p: { base: string }, id: number) => anon.call(`${at(p, id)}/list`, {});
/** Makes this player the Owner, who runs every event (admins and organizers need a flag on). */
async function admin(_ctx: Ctx, p: P) {
  await env.DB.prepare("UPDATE members SET is_owner = 0").run();
  await env.DB.prepare("UPDATE members SET is_owner = 1 WHERE id = ?").bind(p.id).run();
}

describe("比赛: sign-up", () => {
  it("an ordinary event has none, and an unknown kind makes an ordinary event", async () => {
    const { e, people } = await competition("nope", ["Ann"]);
    await signup(people[0]!, e.id);
    const mine = await see(people[0]!, e.id);
    expect(mine.kind).toBeNull();
    expect(mine.tournament).toBeNull();
    expect((await anon.call(`${at(people[0]!, e.id)}/partners`)).status).toBe(200);
    expect((await signup(people[0]!, e.id, { partner: "x" })).status).toBe(400);
  });

  it("naming a partner puts them on the list, and each has one partner only", async () => {
    const { e, people } = await competition("XD", ["Ann", "Bob", "Cat"]);
    const [a, b, c] = people as [P, P, P];
    expect((await signup(a, e.id, { partner: b.id })).status).toBe(200);
    const seen = await see(b, e.id);
    expect(seen.selfSignedUp).toBe(true);
    expect(seen.tournament).toMatchObject({ kind: "XD", count: 1, myPartner: { id: a.id, name: "Ann" } });
    // Bob is taken for Cat, but not for Ann, who has him.
    const names = async (p: P) => (await anon.call(`${at(p, e.id)}/partners`)).data.members.map((m: any) => m.name);
    expect(await names(c)).not.toContain("Bob");
    expect(await names(a)).toContain("Bob");
    expect((await signup(c, e.id, { partner: b.id })).status).toBe(400);
    expect((await signup(c, e.id, { partner: c.id })).status).toBe(400);
    // Bob takes himself off: Ann waits for a partner, and Bob back on the list is not hers again.
    await anon.call(`${at(b, e.id)}/cancel`, {});
    expect((await see(a, e.id)).tournament).toMatchObject({ myPartner: null, waiting: ["Ann", "Cat"] });
    await signup(b, e.id);
    expect((await see(a, e.id)).tournament.myPartner).toBeNull();
  });

  it("a friend by name is a partner too, and singles counts every player", async () => {
    const { e, people } = await competition("MD", ["Ann"]);
    await signup(people[0]!, e.id, { friends: ["Dan"], partner: null });
    const t = (await see(people[0]!, e.id)).tournament;
    expect(t.sides).toEqual([{ id: 0, names: ["Ann", "Dan"], faces: [null, null], mine: true }]);
    expect(t.myPartner).toEqual({ id: null, name: "Dan" });
    // A member's own photo goes with their name; a friend by name has none.
    await env.DB.prepare("UPDATE members SET avatar = 'pic1' WHERE id = ?").bind(people[0]!.id).run();
    expect((await see(people[0]!, e.id)).tournament.sides[0].faces).toEqual(["/api/public/avatars/pic1", null]);
    await env.DB.prepare("UPDATE events SET kind = 'MS' WHERE id = ?").bind(e.id).run();
    expect((await see(people[0]!, e.id)).tournament.count).toBe(2);
  });
});

describe("比赛: draw and scores", () => {
  it("only whoever runs it draws, after sign-up closes, with enough sides", async () => {
    const { ctx, e, people } = await competition("MS", ["Ann", "Bob", "Cat"]);
    const [a, b, c] = people as [P, P, P];
    await admin(ctx, a);
    await signup(a, e.id);
    await signup(b, e.id);
    expect((await anon.call(`${at(a, e.id)}/draw`, {})).status).toBe(400); // still open
    await close(e.id);
    expect((await list(b, e.id)).status).toBe(400); // a player
    expect((await list(a, e.id)).status).toBe(400); // two sides
    await env.DB.prepare("UPDATE events SET status = 'open' WHERE id = ?").bind(e.id).run();
    await signup(c, e.id);
    expect((await list(a, e.id)).status).toBe(400); // open again
    await close(e.id);
    expect((await anon.call(`${at(a, e.id)}/draw`, {})).status).toBe(400); // the list first
    expect((await list(a, e.id)).status).toBe(200);
    expect((await anon.call(`${at(b, e.id)}/draw`, {})).status).toBe(400); // a player
    expect((await anon.call(`${at(a, e.id)}/draw`, {})).status).toBe(200);
    expect((await list(a, e.id)).status).toBe(400); // drawn
    const t = (await see(b, e.id)).tournament;
    expect(t).toMatchObject({ drawn: true, format: "rr", count: 3, canRedraw: false, canDraw: false });
    expect(t.rounds.flat()).toHaveLength(3);
    expect(t.sides.filter((s: any) => s.mine)).toHaveLength(1);
  });

  it("确认名单 pairs up players without a partner and takes the odd one, the last to sign up, off the list", async () => {
    const names = ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay", "Gus"];
    const { ctx, e, people } = await competition("WD", names);
    const org = people[0]!;
    await admin(ctx, org);
    for (const p of people) await signup(p, e.id);
    const now = async (p: P) => (await see(p, e.id)).tournament;
    expect(await now(org)).toMatchObject({ canConfirm: false, confirmed: false, leftOut: "Gus" });
    await close(e.id);
    expect(await now(org)).toMatchObject({ canConfirm: true, canDraw: false, count: 3 });
    expect((await now(people[1]!)).leftOut).toBeNull(); // only for whoever runs it
    expect((await list(org, e.id)).status).toBe(200);
    const t = await now(org);
    expect(t).toMatchObject({
      canConfirm: false,
      canDraw: true,
      confirmed: true,
      count: 3,
      waiting: [],
      leftOut: null,
    });
    expect(t.sides.flatMap((s: any) => s.names).sort()).toEqual(names.slice(0, 6));
    const { results } = await env.DB.prepare("SELECT member_id FROM registrations WHERE event_id = ?").bind(e.id).all();
    expect(results.map((r) => r.member_id)).not.toContain(people[6]!.id);
    // The draw keeps the sides as they were confirmed.
    await anon.call(`${at(org, e.id)}/draw`, {});
    const pairs = (x: any) => x.sides.map((s: any) => s.names.join()).sort();
    expect(pairs(await now(org))).toEqual(pairs(t));
  });

  it("someone coming off the list after it was confirmed asks for it again; the other pairs stay", async () => {
    const { ctx, e, people } = await competition("WD", ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay", "Gus", "Hal"]);
    const org = people[0]!;
    await admin(ctx, org);
    for (const p of people) await signup(p, e.id);
    await close(e.id);
    await list(org, e.id);
    const before = (await see(org, e.id)).tournament;
    await env.DB.prepare("DELETE FROM registrations WHERE event_id = ? AND member_id = ?")
      .bind(e.id, people[7]!.id)
      .run();
    const t = (await see(org, e.id)).tournament;
    expect(t).toMatchObject({ confirmed: false, canConfirm: true, canDraw: false, count: 3 });
    expect(t.waiting).toEqual([t.leftOut]);
    expect((await anon.call(`${at(org, e.id)}/draw`, {})).status).toBe(400);
    expect((await list(org, e.id)).status).toBe(200);
    const pairs = (x: any) => x.sides.map((s: any) => [...s.names].sort().join());
    for (const pair of pairs((await see(org, e.id)).tournament)) expect(pairs(before)).toContain(pair);
  });

  it("has no court queue, always a deadline, and leaves the venue's usual settings alone", async () => {
    const ctx = await setUpAdmin();
    const venue = { location: "Hall X", queueRoundMin: 45 };
    await createTestEvent(ctx, venue);
    const e = await createTestEvent(ctx, { ...venue, kind: "MS", noDeadline: true, deadlineDays: 1 });
    const row = await getEvent(env, e.id);
    expect(row).toMatchObject({ queue_round_min: null, no_deadline: 0 });
    expect(await env.DB.prepare("SELECT queue_round_min AS q FROM locations WHERE name = 'Hall X'").first()).toEqual({
      q: 45,
    });
  });

  async function drawnSingles() {
    const c = await competition("MS", ["Ann", "Bob", "Cat", "Org"]);
    const org = c.people[3]!;
    await admin(c.ctx, org);
    for (const p of c.people.slice(0, 3)) await signup(p, c.e.id);
    await close(c.e.id);
    await list(org, c.e.id);
    await anon.call(`${at(org, c.e.id)}/draw`, {});
    const [ann, bob, cat] = c.people as [P, P, P];
    const t = (await see(ann, c.e.id)).tournament;
    const side = (name: string) => t.sides.find((s: any) => s.names[0] === name).id;
    const match = t.rounds
      .flat()
      .find((x: any) => [x.a, x.b].sort().join() === [side("Ann"), side("Bob")].sort().join());
    // The match Ann v Bob, her points first in `score`.
    const score = (hers: number, his: number) => [match.a === side("Ann") ? [hers, his] : [his, hers]];
    const url = (p: P, what: string) => `${at(p, c.e.id)}/matches/${match.id}/${what}`;
    const now = async (p: P) => (await see(p, c.e.id)).tournament.rounds.flat().find((x: any) => x.id === match.id);
    return { ...c, org, ann, bob, cat, side, score, url, now };
  }

  it("one side records, one of the other confirms; only then it counts", async () => {
    const { e, ann, bob, cat, side, score, url, now } = await drawnSingles();
    const games = score(21, 15);
    expect((await anon.call(url(cat, "score"), { games })).status).toBe(400); // not their match
    expect((await anon.call(url(ann, "score"), { games: score(21, 20) })).status).toBe(400); // can't end so
    expect((await anon.call(url(ann, "score"), { games })).status).toBe(200);
    expect(await now(ann)).toMatchObject({ state: "pending", canConfirm: false, canRecord: true });
    expect(await now(bob)).toMatchObject({ state: "pending", canConfirm: true });
    expect((await see(ann, e.id)).tournament.tables[0].every((r: any) => r.played === 0)).toBe(true);
    expect((await anon.call(url(ann, "confirm"), { games })).status).toBe(400); // their own
    expect((await anon.call(url(cat, "confirm"), { games })).status).toBe(400);
    expect((await anon.call(url(bob, "confirm"), { games })).status).toBe(200);
    expect(await now(bob)).toMatchObject({ state: "done", canRecord: false });
    expect((await see(ann, e.id)).tournament.tables[0][0]).toMatchObject({ side: side("Ann"), won: 1, net: 6 });
    expect((await anon.call(url(bob, "score"), { games: score(15, 21) })).status).toBe(400); // settled
  });

  it("the other side changes a wrong score, and the first confirms what it now says", async () => {
    const { ann, bob, score, url, now } = await drawnSingles();
    await anon.call(url(ann, "score"), { games: score(21, 15) });
    await anon.call(url(bob, "score"), { games: score(21, 18) });
    expect(await now(bob)).toMatchObject({ canConfirm: false });
    // Ann's page still shows the old score: that is not what she would confirm.
    expect((await anon.call(url(ann, "confirm"), { games: score(21, 15) })).status).toBe(400);
    expect((await anon.call(url(ann, "confirm"), { games: score(21, 18) })).status).toBe(200);
  });

  it("whoever runs it records and corrects at once, and no redraw after a score", async () => {
    const { e, org, ann, score, url, now } = await drawnSingles();
    expect((await see(org, e.id)).tournament.canRedraw).toBe(true);
    await anon.call(url(org, "score"), { games: score(21, 15) });
    expect(await now(ann)).toMatchObject({ state: "done" });
    await anon.call(url(org, "score"), { games: score(10, 21) });
    expect((await now(ann)).games).toEqual(score(10, 21));
    expect((await anon.call(`${at(org, e.id)}/draw`, {})).status).toBe(400);
  });

  it("shows no sides or scores to a member who isn't on it", async () => {
    const { ctx, e } = await drawnSingles();
    const zoe = await approveMember(ctx, "Zoe");
    expect((await see(zoe, e.id)).tournament).toMatchObject({
      count: 3,
      sides: [],
      rounds: [],
      tables: [],
      knockout: [],
    });
  });

  it("goes with its event, and with a member erased for good", async () => {
    const { e, ann } = await drawnSingles();
    await eraseMember(env as any, (await getMember(env as any, ann.id))!);
    const count = async (t: string) =>
      (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;
    expect([await count("t_sides"), await count("t_matches")]).toEqual([2, 1]);
    await deleteEvent(env as any, await getEvent(env as any, e.id));
    expect([await count("t_sides"), await count("t_matches")]).toEqual([0, 0]);
  });
});

describe("比赛: 小组赛 + 淘汰赛", () => {
  const names = ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay"];
  async function groups() {
    const { ctx, e, people } = await competition("MS", names);
    const org = people[0]!;
    await admin(ctx, org);
    for (const p of people) await signup(p, e.id);
    await close(e.id);
    await list(org, e.id);
    const res = await anon.call(`${at(org, e.id)}/draw`, { format: "groups" });
    expect(res.status).toBe(200);
    const see1 = async () => (await see(org, e.id)).tournament;
    const score = (id: number, a: number, b: number) =>
      anon.call(`${at(org, e.id)}/matches/${id}/score`, { games: [[a, b]] });
    return { e, people, org, see1, score };
  }

  it("draws two groups, fills the semi-finals from them and ends with a champion", async () => {
    const { see1, score } = await groups();
    let t = await see1();
    expect(t).toMatchObject({ format: "groups", podium: null, count: 6 });
    expect(t.tables.map((x: any) => x.length)).toEqual([3, 3]);
    expect(t.rounds.flat()).toHaveLength(6);
    expect(t.knockout.map((r: any) => r.length)).toEqual([2, 1]);
    expect(t.knockout[0][0]).toMatchObject({ a: null, b: null, canRecord: false });
    expect((await score(t.knockout[0][0].id, 21, 10)).status).toBe(400); // nobody there yet

    // The side drawn first wins every group match, so each group ends in the order of its ids.
    for (const m of t.rounds.flat()) await score(m.id, m.a < m.b ? 21 : 10, m.a < m.b ? 10 : 21);
    t = await see1();
    const [ga, gb] = t.tables.map((x: any) => x.map((r: any) => r.side));
    expect(t.knockout[0].map((m: any) => [m.a, m.b])).toEqual([
      [ga[0], gb[1]],
      [gb[0], ga[1]],
    ]);
    await score(t.knockout[0][0].id, 21, 15);
    expect((await see1()).knockout[1][0]).toMatchObject({ a: ga[0], b: null });
    await score(t.knockout[0][1].id, 12, 21);
    t = await see1();
    expect(t.knockout[1][0]).toMatchObject({ a: ga[0], b: ga[1], state: "open", canRecord: true });
    await score(t.knockout[1][0].id, 19, 21);
    expect((await see1()).podium).toEqual([ga[1], ga[0]]);
  });

  it("a correction moves who goes on, until the match they go to has a score", async () => {
    const { see1, score } = await groups();
    let t = await see1();
    for (const m of t.rounds.flat()) await score(m.id, m.a < m.b ? 21 : 10, m.a < m.b ? 10 : 21);
    t = await see1();
    const [semi, other] = t.knockout[0];
    await score(semi.id, 21, 15);
    await score(semi.id, 15, 21);
    expect((await see1()).knockout[1][0].a).toBe(semi.b);
    await score(other.id, 21, 15);
    await score(t.knockout[1][0].id, 21, 15);
    // The final was played by the one who came out of that semi-final: its winner stands, its points don't.
    expect((await score(semi.id, 21, 15)).status).toBe(400);
    expect((await score(semi.id, 18, 21)).status).toBe(200);
    // And a group result that would send someone else to the semi-finals is refused too.
    const [first, second] = t.tables[0].map((r: any) => r.side);
    const m = t.rounds.flat().find((x: any) => [x.a, x.b].includes(first) && [x.a, x.b].includes(second));
    expect((await score(m.id, m.winner === 0 ? 10 : 21, m.winner === 0 ? 21 : 10)).status).toBe(400);
  });

  it("plays a knockout match by the same rule: the other side confirms, then the winner moves on", async () => {
    const { e, people, org, see1, score } = await groups();
    let t = await see1();
    for (const m of t.rounds.flat()) await score(m.id, m.a < m.b ? 21 : 10, m.a < m.b ? 10 : 21);
    t = await see1();
    const who = (id: number) => people[names.indexOf(t.sides.find((s: any) => s.id === id).names[0])]!;
    const m = t.knockout[0].find((x: any) => who(x.a) !== org && who(x.b) !== org) ?? null;
    if (!m) throw new Error("one semi-final is always without the organizer");
    const post = (p: P, what: string) => anon.call(`${at(p, e.id)}/matches/${m.id}/${what}`, { games: [[21, 9]] });
    expect((await post(who(m.a), "score")).status).toBe(200);
    expect((await see1()).knockout[1][0]).toMatchObject({ a: null, b: null });
    expect((await post(who(m.a), "confirm")).status).toBe(400);
    expect((await post(who(m.b), "confirm")).status).toBe(200);
    const final = (await see1()).knockout[1][0];
    expect([final.a, final.b]).toContain(m.a);
  });

  it("a knockout with byes: whoever loses their first match plays on in 安慰赛", async () => {
    const { e, people, org, see1, score } = await groups();
    await anon.call(`${at(org, e.id)}/draw`, { format: "ko" });
    let t = await see1();
    expect(t).toMatchObject({ format: "ko", tables: [], rounds: [], podium: null });
    expect(t.knockout.map((r: any) => r.length)).toEqual([4, 2, 1]);
    expect(t.consolation.map((r: any) => r.length)).toEqual([2, 1]);
    // Six sides: two byes, one in each half, and those two are already in the semi-finals.
    const [r1, semis] = t.knockout;
    expect(r1.map((m: any) => m.b === -1)).toEqual([true, false, false, true]);
    expect(semis.map((m: any) => [m.a, m.b])).toEqual([
      [r1[0].a, null],
      [null, r1[3].a],
    ]);
    expect((await score(r1[0].id, 21, 5)).status).toBe(400); // nobody to play
    await score(r1[1].id, 21, 5);
    await score(r1[2].id, 21, 5);
    t = await see1();
    // The losers of the first round wait: a side with a bye may still lose its first match.
    expect(t.consolation[0].map((m: any) => [m.a, m.b])).toEqual([
      [null, r1[1].b],
      [r1[2].b, null],
    ]);
    // One of them loses it and comes; the other wins, so the loser waiting there goes on without a match.
    await score(semis[0].id, 5, 21);
    await score(semis[1].id, 5, 21);
    t = await see1();
    expect(t.consolation[0].map((m: any) => [m.a, m.b])).toEqual([
      [r1[0].a, r1[1].b],
      [r1[2].b, -1],
    ]);
    expect(t.consolation[1][0]).toMatchObject({ a: null, b: r1[2].b, canRecord: false });
    await score(t.consolation[0][0].id, 21, 5);
    // The second round's result now has a consolation match behind it: turning it round is refused.
    expect((await score(semis[0].id, 21, 5)).status).toBe(400);
    // A player is asked, and the other side confirms, as anywhere.
    t = await see1();
    const last = t.consolation[1][0];
    const who = (id: number) => people[names.indexOf(t.sides.find((s: any) => s.id === id).names[0])]!;
    // The organizer's own score would count at once, so the other one records it.
    const [by, other] = who(last.a) === org ? [last.b, last.a] : [last.a, last.b];
    await anon.call(`${at(who(by), e.id)}/matches/${last.id}/score`, { games: [[21, 9]] });
    expect((await anon.call(`${at(who(other), e.id)}/matches/${last.id}/confirm`, { games: [[21, 9]] })).status).toBe(
      200,
    );
    await score(t.knockout[2][0].id, 21, 19);
    t = await see1();
    expect(t.podium).toEqual([r1[1].a, r1[3].a]);
    expect(t.consolation[1][0]).toMatchObject({ state: "done", winner: 0 });
    // Someone erased for good: the page still opens, and the champion stands.
    const gone = who(r1[2].b);
    await env.DB.batch(eraseFromTournaments(env, gone.id));
    expect((await see(gone === org ? people[1]! : org, e.id)).tournament.podium).toEqual(t.podium);
  });

  it("没来 is the organizer's to record, 中途退赛 the players' too; both win without points", async () => {
    const { e, people, org, see1 } = await groups();
    const t = await see1();
    const who = (id: number) => people[names.indexOf(t.sides.find((s: any) => s.id === id).names[0])]!;
    const put = (p: P, id: number, what: string, body: object) =>
      anon.call(`${at(p, e.id)}/matches/${id}/${what}`, body);
    const free = t.rounds.flat().filter((m: any) => who(m.a) !== org && who(m.b) !== org);
    const [m, n] = free;
    const wo = { games: [], ended: "wo", winner: 1 };
    expect((await put(who(m.a), m.id, "score", wo)).status).toBe(400);
    expect((await put(org, m.id, "score", { games: [], ended: "wo" })).status).toBe(400);
    expect((await put(org, m.id, "score", wo)).status).toBe(200);
    // Retired at 11:8: the other side says it's so, and only to what it saw.
    const ret = { games: [[11, 8]], ended: "ret", winner: 1 };
    expect((await put(who(n.a), n.id, "score", { ...ret, games: [[21, 8]] })).status).toBe(400);
    expect((await put(who(n.a), n.id, "score", ret)).status).toBe(200);
    expect((await put(who(n.b), n.id, "confirm", { ...ret, winner: 0 })).status).toBe(400);
    expect((await put(who(n.b), n.id, "confirm", { games: [[11, 8]] })).status).toBe(400);
    expect((await put(who(n.b), n.id, "confirm", ret)).status).toBe(200);
    const after = await see1();
    const now = (id: number) => after.rounds.flat().find((x: any) => x.id === id);
    expect(now(m.id)).toMatchObject({ state: "done", winner: 1, ended: "wo", games: [] });
    expect(now(n.id)).toMatchObject({ state: "done", winner: 1, ended: "ret", games: [[11, 8]] });
    for (const r of after.tables.flat()) expect(r.net).toBe(0);
    expect(after.tables.flat().reduce((sum: number, r: any) => sum + r.won, 0)).toBe(2);
  });

  it("recommends itself from six sides on, and refuses a format that doesn't fit", async () => {
    const { ctx, e, people } = await competition("MS", names);
    await admin(ctx, people[0]!);
    for (const p of people.slice(0, 5)) await signup(p, e.id);
    await close(e.id);
    await list(people[0]!, e.id);
    const draw = (body: object) => anon.call(`${at(people[0]!, e.id)}/draw`, body);
    expect((await draw({ format: "groups" })).status).toBe(400);
    expect((await draw({ format: "nope" })).status).toBe(400);
    expect((await draw({})).status).toBe(200);
    expect((await see(people[0]!, e.id)).tournament.format).toBe("rr");
  });
});

describe("比赛报名费", () => {
  it("everyone on the list owes the price set beforehand, whoever comes or goes, and free is free", async () => {
    const s = await billingScenario();
    const e = await createTestEvent(s, { kind: "MS", entryFee: "20" });
    const eb = `${s.base}/events/${e.id}`;
    const setFee = (id: number, entryFee: string) =>
      s.admin.call(`${s.base}/events/${id}/edit`, {
        date: e.date,
        startTime: "19:00",
        endTime: "21:00",
        location: "Bay Badminton Center",
        entryFee,
      });
    await signup(s.alice, e.id, { friends: ["Tom"] });
    await signup(s.bob, e.id);
    expect(await see(s.bob, e.id)).toMatchObject({ entryFeeCents: 2000, noFee: false });
    expect((await setFee(e.id, "15")).status).toBe(200);
    await expire(e.id);
    // Whatever is typed at 结算 doesn't count, and someone marked absent still owes it.
    const roster = (await s.admin.call(eb)).data.roster;
    const bob = roster.find((r: any) => r.name === "Bob");
    await s.admin.call(`${eb}/attendance`, { registrationId: bob.id, attended: false });
    const typed = { courtTotal: "999", shuttleCount: 9, shuttlePrice: "9" };
    expect((await s.admin.call(`${eb}/preview`, typed)).data).toMatchObject({
      totalCents: 4500,
      courtShareCents: 1500,
    });
    expect((await s.admin.call(`${eb}/finalize`, typed)).status).toBe(200);
    const due = async (p: P) => (await see(p, e.id)).payment?.amountCents;
    expect([await due(s.alice), await due(s.bob)]).toEqual([3000, 1500]);
    // Tom comes off the list: the others still owe the same each.
    const tom = roster.find((r: any) => r.name === "Tom");
    expect((await s.admin.call(`${eb}/roster/${tom.id}/remove`, {})).status).toBe(200);
    expect([await due(s.alice), await due(s.bob)]).toEqual([1500, 1500]);
    expect(JSON.stringify((await setFee(e.id, "10")).data)).toContain("不能再改报名费");

    const free = await createTestEvent(s, { kind: "MS", entryFee: "" });
    expect(await getEvent(env, free.id)).toMatchObject({ no_fee: 1, entry_fee_cents: 0 });
    await setFee(free.id, "8.50");
    expect(await getEvent(env, free.id)).toMatchObject({ no_fee: 0, entry_fee_cents: 850 });
    await expect(createTestEvent(s, { kind: "MS", entryFee: "abc" })).rejects.toThrow("每人报名费");
    await expect(createTestEvent(s, { kind: "MS", entryFee: "501" })).rejects.toThrow("多打了一个 0");
  });
});
