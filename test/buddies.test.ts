import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { buddiesAt } from "../src/worker/buddies";
import { Client, approveMember, createTestEvent, futureDate, setUpAdmin } from "./helpers";

const anon = new Client();
const DAY = 86_400_000;

type Ctx = Awaited<ReturnType<typeof setUpAdmin>>;
type Person = Awaited<ReturnType<typeof approveMember>>;
const join = async (e: { id: number }, people: Person[]) => {
  for (const p of people)
    expect((await anon.call(`${p.base}/events/${e.id}/signup`, { friends: [] })).status).toBe(200);
};
/** An event these people were on, over `daysAgo` days ago. */
async function past(ctx: Ctx, people: Person[], daysAgo: number) {
  const e = await createTestEvent(ctx);
  await join(e, people);
  const end = Date.now() - daysAgo * DAY;
  await env.DB.prepare("UPDATE events SET status = 'closed', start_at = ?, end_at = ? WHERE id = ?")
    .bind(new Date(end - 7_200_000).toISOString(), new Date(end).toISOString(), e.id)
    .run();
  return e;
}

describe("球友也来", () => {
  it("names the three they played with most of late, before they sign up themselves", async () => {
    const ctx = await setUpAdmin();
    const p: Person[] = [];
    for (const n of ["Amy", "Bob", "Cat", "Dan", "Eve", "Fay"]) p.push(await approveMember(ctx, n));
    const [A, B, C, D, E, F] = p as [Person, Person, Person, Person, Person, Person];
    await past(ctx, [A, B, C, D, E], 1);
    await past(ctx, [A, B, C, D, E], 2);
    await past(ctx, [A, B, C, D, E], 3);
    await past(ctx, [A, C, F], 4);
    await past(ctx, [A, F], 5);
    // Too long ago to count: Fay stays at two.
    await past(ctx, [A, F], 100);
    const next = await createTestEvent(ctx, { date: futureDate(3) });
    await join(next, [B, C, D, E, F]);
    const names = async (who: Person) => (await buddiesAt(env, who.id, [next.id])).get(next.id)?.map((x) => x.name);
    // Cat four times, the rest three, by name; no more than three; Fay not often enough.
    expect(await names(A)).toEqual(["Cat", "Bob", "Dan"]);
    // The event's own page says the same.
    const own = (await anon.call(`${A.base}/events/${next.id}`)).data.event;
    expect(own.buddies.map((x: { name: string }) => x.name)).toEqual(["Cat", "Bob", "Dan"]);
    // Never themselves, and nobody for someone who seldom plays.
    expect(await names(B)).toEqual(["Cat", "Dan", "Eve"]);
    expect(await names(F)).toBeUndefined();
    // Someone marked absent once didn't play that time.
    await env.DB.prepare(
      "UPDATE registrations SET attended = 0 WHERE member_id = ? AND event_id = (SELECT MIN(event_id) FROM registrations)",
    )
      .bind(B.id)
      .run();
    expect(await names(A)).toEqual(["Cat", "Dan", "Eve"]);
    expect((await buddiesAt(env, A.id, [])).size).toBe(0);
  });
});

describe("欢迎新人", () => {
  it("marks who is on their first event until it is over, but nobody at the group's own first", async () => {
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const bob = await approveMember(ctx, "Bob");
    const firsts = async (e: { id: number }) => {
      const { roster } = (await anon.call(`${amy.base}/events/${e.id}`)).data.event;
      return roster.filter((r: { first: boolean }) => r.first).map((r: { name: string }) => r.name);
    };
    // Two days off: sign-up ends a day before, which for tomorrow is already over from 19:00 on.
    const one = await createTestEvent(ctx, { date: futureDate(2) });
    await join(one, [amy]);
    expect(await firsts(one)).toEqual([]);
    const old = await past(ctx, [amy], 7);
    const two = await createTestEvent(ctx, { date: futureDate(3) });
    await anon.call(`${bob.base}/events/${two.id}/signup`, { friends: ["Tom"] });
    await join(two, [amy]);
    expect(await firsts(two)).toEqual(["Bob"]);
    // Marked absent at the only one before, Amy hasn't come yet either; her sign-up for `one` goes first.
    await env.DB.prepare("DELETE FROM registrations WHERE event_id = ?").bind(one.id).run();
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ?").bind(old.id).run();
    expect(await firsts(two)).toEqual([]); // nobody has ever come: the group's own first
    await past(ctx, [bob], 3);
    expect(await firsts(two)).toEqual(["Amy"]);
    await env.DB.prepare("UPDATE events SET end_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), two.id)
      .run();
    expect(await firsts(two)).toEqual([]);
  });
});
