import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { hubAnswer } from "../src/worker/hub";
import { tendLeft } from "../src/worker/leaving";
import {
  Client,
  appoint,
  approveMember,
  billingScenario,
  createTestEvent,
  googleCookie,
  request,
  setUpAdmin,
} from "./helpers";

const anon = new Client();
const member = (id: string) => env.DB.prepare("SELECT * FROM members WHERE id = ?").bind(id).first<any>();
const on = async (eventId: number) =>
  (
    await env.DB.prepare("SELECT member_id, friend_index FROM registrations WHERE event_id = ? ORDER BY id")
      .bind(eventId)
      .all<{ member_id: string; friend_index: number }>()
  ).results;
const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const google = (id: string, sub: string) =>
  env.DB.prepare("UPDATE members SET google_sub = ?, google_email = ? WHERE id = ?")
    .bind(sub, `${sub}@gmail.com`, id)
    .run();

describe("退群 (Ke Li 2026-12-26)", () => {
  it("takes effect at once, and with nothing owed they are deleted after the group's days", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    const e = await createTestEvent(ctx);
    await anon.call(`${alice.base}/events/${e.id}/signup`, { friends: ["Tom"] });
    await anon.call(`${bob.base}/events/${e.id}/signup`, { friends: [] });

    const before = (await anon.call(`${alice.base}/leave`)).data;
    expect(before).toMatchObject({ refused: null, owingCents: 0, days: 30, stays: [] });
    expect(before.cancels).toHaveLength(1);
    // Asked twice: nothing happens without the confirmation.
    expect((await anon.call(`${alice.base}/leave`, {})).status).toBe(400);
    expect((await anon.call(`${alice.base}/leave`, { confirm: true })).data).toMatchObject({ ok: true, owingCents: 0 });

    expect(await member(alice.id)).toMatchObject({ status: "inactive", username: "Alice" });
    expect((await member(alice.id)).left_at).toBeTruthy();
    // Off the open list with the friend they brought; Bob stays.
    expect((await on(e.id)).map((r) => r.member_id)).toEqual([bob.id]);
    expect((await anon.call(`${alice.base}/me`)).data).toMatchObject({ active: false, left: true });
    expect((await anon.call(`${alice.base}/events/${e.id}/signup`, { friends: [] })).status).toBe(400);
    // Whoever runs the group sees them under 已退群, with when they left.
    const list = (await ctx.admin.call(`${ctx.base}/members`)).data;
    expect(list.inactive.find((m: any) => m.id === alice.id).leftAt).toBeTruthy();
    const log = await env.DB.prepare("SELECT detail FROM group_audit WHERE action = 'leave'").first<any>();
    expect(log.detail).toBe("Alice 退群");
    expect((await anon.call(`${alice.base}/leave`, { confirm: true })).status).toBe(400);

    // Not yet after 29 days; after 30 everything about the person is gone, as with 删除.
    await tendLeft(env, days(29));
    expect((await member(alice.id)).username).toBe("Alice");
    await tendLeft(env, days(31));
    expect(await member(alice.id)).toMatchObject({ username: `已删除成员（${alice.id}）`, left_at: null });
    expect((await member(alice.id)).deleted_at).toBeTruthy();
    // The group may set its own number of days.
    expect((await ctx.admin.call(`${ctx.base}/settings`, { leaveDays: 0 })).status).toBe(400);
    expect((await ctx.admin.call(`${ctx.base}/settings`, { leaveDays: 7 })).status).toBe(200);
    await anon.call(`${bob.base}/events/${e.id}/cancel`, {});
    await env.DB.prepare("DELETE FROM registrations WHERE member_id = ?").bind(bob.id).run();
    await anon.call(`${bob.base}/leave`, { confirm: true });
    await tendLeft(env, days(8));
    expect((await member(bob.id)).deleted_at).toBeTruthy();
  });

  it("with money owed they stay until someone who runs the group sees to it, and are reminded weekly", async () => {
    const s = await billingScenario();
    await s.admin.call(`${s.eb}/finalize`, s.fees);
    await google(s.alice.id, "g-alice");
    await env.DB.prepare(
      "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES ('https://fcm.googleapis.com/x', ?, 'k', 'a', ?)",
    )
      .bind(s.alice.id, new Date().toISOString())
      .run();
    const before = (await anon.call(`${s.alice.base}/leave`)).data;
    expect(before.owingCents).toBeGreaterThan(0);
    expect(before.stays).toHaveLength(1);
    const left = (await anon.call(`${s.alice.base}/leave`, { confirm: true })).data;
    expect(left.owingCents).toBe(before.owingCents);

    // Under their account the group shows only by what is owed there.
    expect((await hubAnswer(env, "g-alice@gmail.com", "g-alice")).member).toMatchObject({
      left: true,
      unpaidCents: before.owingCents,
    });
    // No reminder in the first week, one after it, and not another the day after.
    const pushes = async () =>
      (await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox WHERE kind = 'left'").first<{ n: number }>())!.n;
    await tendLeft(env, days(6));
    expect(await pushes()).toBe(0);
    await tendLeft(env, days(8));
    expect(await pushes()).toBe(1);
    await tendLeft(env, days(9));
    expect(await pushes()).toBe(1);
    // Never deleted by itself while they owe.
    await tendLeft(env, days(400));
    expect(await member(s.alice.id)).toMatchObject({ username: "Alice", deleted_at: null });
    // They can still pay, and the bill is theirs to see.
    expect((await anon.call(`${s.alice.base}/events`)).status).toBe(200);

    // Marked paid by whoever runs it: the event settles, and they go when their days are up.
    const { results: unpaid } = await env.DB.prepare("SELECT id FROM payments WHERE status != 'paid'").all<any>();
    for (const p of unpaid) await s.admin.call(`${s.base}/payments/${p.id}/mark-paid`, {});
    expect((await hubAnswer(env, "g-alice@gmail.com", "g-alice")).member).toBeNull();
    await tendLeft(env, days(401));
    expect((await member(s.alice.id)).deleted_at).toBeTruthy();
  });

  it("the Owner hands the group over first; an organizer gives the role up by leaving, once no event is theirs", async () => {
    const ctx = await setUpAdmin();
    const owner = (await ctx.admin.call(`${ctx.base}/members`)).data.active.find((m: any) => m.isOwner);
    await google(owner.id, "g-jay");
    const jay = await googleCookie("g-jay", "g-jay@gmail.com");
    expect(((await (await request("/api/m/session/leave", jay)).json()) as any).refused).toContain("群主不能退群");
    expect((await request("/api/m/session/leave", jay, { confirm: true })).status).toBe(400);

    const olive = await approveMember(ctx, "Olive");
    const cookie = await appoint(olive.id, "olive");
    const made = await request("/api/admin/google/events", cookie, {
      date: "2099-01-01",
      startTime: "19:00",
      endTime: "21:00",
      location: "Bay Badminton Center",
      deadlineDays: 1,
      deadlineHours: 0,
    });
    expect(made.status).toBe(200);
    const e = (await made.json()) as { id: number };
    const refused = await request("/api/m/session/leave", cookie, { confirm: true });
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as any).error.message ?? "").toContain("还没收齐归档");
    await ctx.admin.call(`${ctx.base}/events/${e.id}/cancel`, {});
    expect((await request("/api/m/session/leave", cookie, { confirm: true })).status).toBe(200);
    expect(await member(olive.id)).toMatchObject({ status: "inactive", role: "member" });
  });

  it("they come back as the member they were: at once without a review, else when let back in", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    expect((await anon.call(`${alice.base}/rejoin`, {})).status).toBe(400);
    await anon.call(`${alice.base}/leave`, { confirm: true });
    // The group reviews who joins: asked, and 恢复 lets them back.
    expect((await anon.call(`${alice.base}/rejoin`, {})).data).toMatchObject({ back: false });
    expect((await anon.call(`${alice.base}/me`)).data).toMatchObject({ left: true, rejoinAsked: true });
    await ctx.admin.call(`${ctx.base}/members/${alice.id}/reactivate`, {});
    expect(await member(alice.id)).toMatchObject({ status: "active", left_at: null, rejoin_asked_at: null });
    await tendLeft(env, days(400));
    expect((await member(alice.id)).deleted_at).toBeNull();

    // 入群不需要审核: back at once.
    await ctx.admin.call(`${ctx.base}/settings`, { autoJoin: true });
    await anon.call(`${alice.base}/leave`, { confirm: true });
    expect((await anon.call(`${alice.base}/rejoin`, {})).data).toMatchObject({ back: true });
    expect(await member(alice.id)).toMatchObject({ status: "active", left_at: null });
  });
});
