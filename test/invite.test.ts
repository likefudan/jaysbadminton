import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { INVITE_ALPHABET, scannedInvite, shownInvite, typedInvite } from "../src/shared/invite";
import { directory, groupBySlug } from "../src/worker/directory";
import worker from "../src/worker/index";
import { groupByInvite, inviteOf } from "../src/worker/invites";
import { sha256 } from "../src/worker/lib/crypto";
import { pinGiven } from "./helpers";

/**
 * 邀请码 (Ke Li 2026-12-26): a group is joined with a code someone in it gave, typed or scanned. A new
 * one a day, each good for the days its Owner set; every member can share it.
 */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
};
const db = directory(env);

async function signIn(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  await pinGiven(db, raw, `${name}@example.com`);
  return async (path: string, body?: unknown) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(ORIGIN + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site as unknown as typeof env,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
const FORM = {
  groupName: "邀请码测试群",
  slug: "invite-test",
  approval: true,
  username: "Kevin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "每周六",
  agreed: true,
};
const A = "/g/invite-test/api/admin/google";
let kevin: Awaited<ReturnType<typeof signIn>>;
let lily: typeof kevin;
let mona: typeof kevin;
let boss: typeof kevin;
const code = async () => (await kevin("/api/groups/invite?group=invite-test")).data.code as string;

describe("the code itself", () => {
  it("is read as typed, pasted or scanned", () => {
    expect(INVITE_ALPHABET).toHaveLength(31);
    expect(INVITE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(typedInvite(" k7mp-4xq9 ")).toBe("K7MP4XQ9");
    expect(typedInvite("K7MP 4XQ9")).toBe("K7MP4XQ9");
    for (const wrong of ["", "K7MP4XQ", "K7MP4XQ9A", "K7MP4XQ0", "K7MP4XQI"]) expect(typedInvite(wrong)).toBeNull();
    expect(shownInvite("K7MP4XQ9")).toBe("K7MP-4XQ9");
    expect(scannedInvite(`${ORIGIN}/j/K7MP-4XQ9`, ORIGIN)).toBe("K7MP4XQ9");
    expect(scannedInvite(`${ORIGIN}/j/k7mp4xq9/`, ORIGIN)).toBe("K7MP4XQ9");
    expect(scannedInvite(`https://elsewhere.test/j/K7MP-4XQ9`, ORIGIN)).toBeNull();
    expect(scannedInvite(`${ORIGIN}/g/invite-test`, ORIGIN)).toBeNull();
    expect(scannedInvite("K7MP-4XQ9", ORIGIN)).toBeNull();
  });
});

describe("joining a group with an invite code", () => {
  beforeAll(async () => {
    await db.batch(
      ["invite_tries", "invite_codes", "renames", "applications", "memberships", "groups", "accounts"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });
  beforeEach(async () => {
    [kevin, lily, mona, boss] = [
      await signIn("kevin"),
      await signIn("lily"),
      await signIn("mona"),
      await signIn("boss"),
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}));
  });
  afterEach(() => vi.restoreAllMocks());

  it("gives everyone in the group the same code of today, and nobody else", async () => {
    const sent = (await kevin("/api/groups/apply", FORM)).data;
    expect((await boss(`/api/groups/applications/${sent.id}/approve`, {})).status).toBe(200);
    const first = (await kevin("/api/groups/invite?group=invite-test")).data;
    expect(first).toMatchObject({ days: 3, manages: true });
    expect(typedInvite(first.code)).toBe(first.code);
    expect(first.endsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await code()).toBe(first.code);
    // Not in the group: no code, and nothing about the group.
    expect((await lily("/api/groups/invite?group=invite-test")).status).toBe(403);
    expect((await lily("/api/groups/invite?group=no-such-group")).status).toBe(403);
  });

  it("shows the group to whoever has the code, and takes them in as the group's own page would", async () => {
    const c = await code();
    expect((await lily("/api/groups/invite/open", { code: "nonsense" })).status).toBe(400);
    const wrong = await lily("/api/groups/invite/open", { code: "22222222" });
    expect(wrong.status).toBe(404);
    expect(wrong.data.error.code).toBe("invite_wrong");
    // As typed: small letters and the dash.
    const open = await lily("/api/groups/invite/open", { code: shownInvite(c).toLowerCase() });
    expect(open.data).toEqual({
      name: "邀请码测试群",
      color: expect.any(String),
      members: 1,
      review: true,
      mine: null,
    });
    // The group reviews who joins: an application that waits.
    const joined = await lily("/api/groups/invite/join", { code: c, username: "Lily", wechatNickname: "lily-wx" });
    expect(joined.data).toEqual({ slug: "invite-test", name: "邀请码测试群", pending: true });
    expect((await lily("/api/groups")).data.groups).toMatchObject([{ slug: "invite-test", pending: true }]);
    expect((await lily("/api/groups/invite/open", { code: c })).data.mine).toEqual({
      slug: "invite-test",
      pending: true,
    });
    expect((await lily("/api/groups/invite/join", { code: c, username: "Lily2", wechatNickname: "x" })).status).toBe(
      409,
    );
    // Waiting is not being in it: no code to pass on yet.
    expect((await lily("/api/groups/invite?group=invite-test")).status).toBe(403);
    const pending = (await kevin(`${A}/members`)).data.pending.find((m: { username: string }) => m.username === "Lily");
    expect((await kevin(`${A}/members/${pending.id}/approve`, {})).status).toBe(200);
    // A member shares the same code; changing it is for the Owner and admins.
    const hers = (await lily("/api/groups/invite?group=invite-test")).data;
    expect(hers).toMatchObject({ code: c, manages: false });
    expect((await lily("/api/groups/invite/new", { group: "invite-test" })).status).toBe(403);
    expect((await lily("/api/groups/invite/revoke", { group: "invite-test" })).status).toBe(403);
  });

  it("lets people straight in where the group doesn't review", async () => {
    expect((await kevin(`${A}/settings`, { autoJoin: true })).status).toBe(200);
    const c = await code();
    expect((await mona("/api/groups/invite/open", { code: c })).data).toMatchObject({ review: false, members: 2 });
    expect(
      (await mona("/api/groups/invite/join", { code: c, username: "Mona", wechatNickname: "m" })).data,
    ).toMatchObject({ pending: false });
    expect((await mona("/api/groups")).data.groups).toMatchObject([{ slug: "invite-test", pending: false }]);
  });

  it("makes a new code on request and ends the old ones only when asked", async () => {
    const old = await code();
    const fresh = (await kevin("/api/groups/invite/new", { group: "invite-test" })).data.code;
    expect(fresh).not.toBe(old);
    expect(await code()).toBe(fresh);
    // The one sent out earlier today still works.
    expect((await boss("/api/groups/invite/open", { code: old })).status).toBe(200);
    const after = (await kevin("/api/groups/invite/revoke", { group: "invite-test" })).data.code;
    expect(after).not.toBe(fresh);
    for (const c of [old, fresh]) {
      const gone = await boss("/api/groups/invite/open", { code: c });
      expect(gone.status).toBe(410);
      expect(gone.data.error.code).toBe("invite_expired");
    }
    expect((await boss("/api/groups/invite/open", { code: after })).status).toBe(200);
    // Who is in the group stays in it.
    expect((await lily("/api/groups")).data.groups).toMatchObject([{ slug: "invite-test", pending: false }]);
  });

  it("keeps a code for the days the group set, then makes the next day's", async () => {
    const g = (await groupBySlug(db, "invite-test"))!;
    const me = (await db.prepare("SELECT id FROM accounts WHERE email = 'boss@example.com'").first<string>("id"))!;
    const day = (d: number) => new Date(Date.UTC(2031, 0, d, 20)); // noon in California
    const one = await inviteOf(db, g, 3, false, day(10));
    expect(one.endsOn).toBe("2031-01-13");
    expect((await inviteOf(db, g, 3, false, day(10))).code).toBe(one.code);
    const next = await inviteOf(db, g, 1, false, day(11));
    expect(next).toMatchObject({ endsOn: "2031-01-12" });
    expect(next.code).not.toBe(one.code);
    expect((await groupByInvite(db, me, one.code, day(13))).slug).toBe("invite-test");
    await expect(groupByInvite(db, me, one.code, day(14))).rejects.toMatchObject({ code: "invite_expired" });
    await expect(groupByInvite(db, me, next.code, day(13))).rejects.toMatchObject({ code: "invite_expired" });
    // The setting: 1, 3 or 7 days, for the codes made from then on.
    expect((await kevin(`${A}/settings`, { inviteDays: 2 })).status).toBe(400);
    expect((await kevin(`${A}/settings`, { inviteDays: 7 })).status).toBe(200);
    expect((await kevin(`${A}/settings`)).data.inviteDays).toBe(7);
    expect((await kevin("/api/groups/invite?group=invite-test")).data.days).toBe(7);
  });

  it("stops an account that tries codes", async () => {
    const c = await code();
    for (let i = 0; i < 10; i++)
      expect((await boss("/api/groups/invite/open", { code: "22222223" })).status, String(i)).toBe(404);
    const stopped = await boss("/api/groups/invite/open", { code: "22222224" });
    expect(stopped.status).toBe(429);
    // Even the right one, until the hour is over; someone else is not held up.
    expect((await boss("/api/groups/invite/open", { code: c })).status).toBe(429);
    expect((await mona("/api/groups/invite/open", { code: c })).status).toBe(200);
    await db.prepare("UPDATE invite_tries SET at = '2020-01-01T00:00:00.000Z'").run();
    expect((await boss("/api/groups/invite/open", { code: c })).status).toBe(200);
  });

  it("says nothing of a stopped group", async () => {
    const c = await code();
    await db.prepare("UPDATE groups SET suspended_at = '2031-01-01' WHERE slug = 'invite-test'").run();
    expect((await boss("/api/groups/invite/open", { code: c })).status).toBe(404);
    await db.prepare("UPDATE groups SET suspended_at = NULL WHERE slug = 'invite-test'").run();
    await db.prepare("DELETE FROM invite_tries").run();
  });
});
