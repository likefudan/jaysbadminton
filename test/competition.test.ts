import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eraseMember } from "../src/worker/erase";
import { deleteEvent, getEvent } from "../src/worker/events";
import { getMember } from "../src/worker/members";
import { approveMember, Client, createTestEvent, setUpAdmin } from "./helpers";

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
    expect(t.sides).toEqual([{ id: 0, names: ["Ann", "Dan"], mine: true }]);
    expect(t.myPartner).toEqual({ id: null, name: "Dan" });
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
    expect((await anon.call(`${at(b, e.id)}/draw`, {})).status).toBe(400); // a player
    expect((await anon.call(`${at(a, e.id)}/draw`, {})).status).toBe(400); // two sides
    await env.DB.prepare("UPDATE events SET status = 'open' WHERE id = ?").bind(e.id).run();
    await signup(c, e.id);
    await close(e.id);
    expect((await anon.call(`${at(a, e.id)}/draw`, {})).status).toBe(200);
    const t = (await see(b, e.id)).tournament;
    expect(t).toMatchObject({ drawn: true, format: "rr", count: 3, canRedraw: false, canDraw: false });
    expect(t.rounds.flat()).toHaveLength(3);
    expect(t.sides.filter((s: any) => s.mine)).toHaveLength(1);
  });

  it("pairs up players without a partner and leaves out an odd one", async () => {
    const names = ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay", "Gus"];
    const { ctx, e, people } = await competition("WD", names);
    await admin(ctx, people[0]!);
    for (const p of people) await signup(p, e.id);
    await close(e.id);
    const res = await anon.call(`${at(people[0]!, e.id)}/draw`, {});
    expect(res.data.left).toHaveLength(1);
    const t = (await see(people[0]!, e.id)).tournament;
    expect(
      t.sides
        .flatMap((s: any) => s.names)
        .concat(res.data.left)
        .sort(),
    ).toEqual(names);
  });

  async function drawnSingles() {
    const c = await competition("MS", ["Ann", "Bob", "Cat", "Org"]);
    const org = c.people[3]!;
    await admin(c.ctx, org);
    for (const p of c.people.slice(0, 3)) await signup(p, c.e.id);
    await close(c.e.id);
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
    expect((await see(ann, e.id)).tournament.table.every((r: any) => r.played === 0)).toBe(true);
    expect((await anon.call(url(ann, "confirm"), { games })).status).toBe(400); // their own
    expect((await anon.call(url(cat, "confirm"), { games })).status).toBe(400);
    expect((await anon.call(url(bob, "confirm"), { games })).status).toBe(200);
    expect(await now(bob)).toMatchObject({ state: "done", canRecord: false });
    expect((await see(ann, e.id)).tournament.table[0]).toMatchObject({ side: side("Ann"), won: 1, net: 6 });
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
    expect((await see(zoe, e.id)).tournament).toMatchObject({ count: 3, sides: [], rounds: [], table: [] });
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
