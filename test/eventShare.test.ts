import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_VIEWS_PER_HOUR, typedShare } from "../src/shared/invite";
import { directory } from "../src/worker/directory";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { futureDate, pinGiven } from "./helpers";

/**
 * 分享活动 (Ke Li 2026-12-26): one event passed on to people outside its group by a link of its own.
 * Whoever has the link sees that event alone and can join the group through it until the event ends.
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

async function ask(path: string, body?: unknown, cookie = "") {
  const work: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(ORIGIN + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    site as unknown as typeof env,
    { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
  );
  await Promise.all(work);
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}
async function signIn(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  await pinGiven(db, raw, `${name}@example.com`);
  return (path: string, body?: unknown) => ask(path, body, `jb_member=${raw}`);
}
const FORM = {
  groupName: "分享测试群",
  slug: "share-test",
  approval: true,
  username: "Kevin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "每周六",
  agreed: true,
};
const G = "/g/share-test";
const A = `${G}/api/admin/google`;
const M = `${G}/api/m/session`;
const WHO = { username: "Lily", wechatNickname: "莉莉", message: "" };
let kevin: Awaited<ReturnType<typeof signIn>>;
let lily: typeof kevin;
let mona: typeof kevin;
let boss: typeof kevin;
let eventId: number;

const newEvent = async (overrides: Record<string, unknown> = {}) => {
  const made = await kevin(`${A}/events`, {
    date: futureDate(7),
    startTime: "19:00",
    endTime: "21:00",
    location: "Bay Badminton Center",
    address: "1404 S 7th St",
    notes: "3 号场",
    deadlineDays: 1,
    deadlineHours: 0,
    ...overrides,
  });
  expect(made.status).toBe(200);
  return made.data.id as number;
};
const linkOf = async (id = eventId) => (await kevin(`${M}/events/${id}/share`)).data.share;
const tokenOf = (url: string) => url.split("/").pop()!;

describe("an event's share link", () => {
  beforeAll(async () => {
    await db.batch(
      ["event_share_views", "event_shares", "renames", "applications", "memberships", "groups", "accounts"].map((t) =>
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

  it("is the event's own, the same for everyone in the group, and names neither group nor event", async () => {
    const sent = (await kevin("/api/groups/apply", FORM)).data;
    expect((await boss(`/api/groups/applications/${sent.id}/approve`, {})).status).toBe(200);
    eventId = await newEvent();
    const share = await linkOf();
    expect(share.state).toBe("on");
    const token = tokenOf(share.url);
    expect(share.url).toBe(`${ORIGIN}/e/${token}`);
    expect(typedShare(token)).toBe(token);
    expect(share.url).not.toContain("share-test");
    expect((await linkOf()).url).toBe(share.url);
    // Another event has another link.
    const other = await newEvent({ date: futureDate(9) });
    expect((await linkOf(other)).url).not.toBe(share.url);
    // Someone outside the group gets no link from the group's pages.
    expect((await lily(`${M}/events/${eventId}/share`)).status).not.toBe(200);
  });

  it("shows that one event to anyone, with its address, without the notes or who is coming", async () => {
    const token = tokenOf((await linkOf()).url);
    const seen = await ask(`/api/groups/shared/${token}`);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(seen.data).toMatchObject({
      group: "分享测试群",
      review: true,
      startTime: "19:00",
      endTime: "21:00",
      location: "Bay Badminton Center",
      address: "1404 S 7th St",
      signedIn: false,
      mine: null,
    });
    const all = JSON.stringify(seen.data);
    for (const hidden of ["3 号场", "Kevin", "share-test"]) expect(all).not.toContain(hidden);
    // Lower case and a wrong token: the first is read, the second says only that it is over.
    expect((await ask(`/api/groups/shared/${token.toLowerCase()}`)).status).toBe(200);
    const wrong = await ask("/api/groups/shared/AAAAAAAAAAAA");
    expect(wrong.status).toBe(404);
    expect(wrong.data.error.code).toBe("share_gone");
    // The page behind the link: the event in the preview, no group name, not for search engines.
    const page = await ask(`/e/${token}`);
    expect(page.headers.get("X-Robots-Tag")).toContain("noindex");
    // Someone in the group is led to the event's own page.
    expect((await kevin(`/api/groups/shared/${token}`)).data.mine).toMatchObject({ pending: false });
  });

  it("signs someone new up once the group has approved them", async () => {
    const token = tokenOf((await linkOf()).url);
    // Not signed in: nothing happens.
    expect((await ask(`/api/groups/shared/${token}/join`, WHO)).status).toBe(401);
    const joined = await lily(`/api/groups/shared/${token}/join`, WHO);
    expect(joined.data).toMatchObject({ state: "pending", name: "分享测试群" });
    expect((await lily(`/api/groups/shared/${token}`)).data.mine).toMatchObject({ pending: true });
    // Asked again while waiting: still one wish.
    expect((await lily(`/api/groups/shared/${token}/join`, {})).data.state).toBe("pending");
    const pending = (await kevin(`${A}/members`)).data.pending.find((m: { username: string }) => m.username === "Lily");
    expect((await kevin(`${A}/members/${pending.id}/approve`, {})).status).toBe(200);
    const roster = (await kevin(`${A}/events/${eventId}`)).data;
    expect(JSON.stringify(roster)).toContain("Lily");
    // In the group now: the link leads on to the event's page.
    expect((await lily(`/api/groups/shared/${token}/join`, {})).data).toMatchObject({ state: "member" });
  });

  it("signs up at once where the group does not review who joins", async () => {
    expect((await kevin(`${A}/settings`, { autoJoin: true })).status).toBe(200);
    const token = tokenOf((await linkOf()).url);
    expect((await ask(`/api/groups/shared/${token}`)).data.review).toBe(false);
    const joined = await mona(`/api/groups/shared/${token}/join`, { ...WHO, username: "Mona", wechatNickname: "梦" });
    expect(joined.data).toMatchObject({ state: "signed" });
    expect(JSON.stringify((await kevin(`${A}/events/${eventId}`)).data)).toContain("Mona");
    await kevin(`${A}/settings`, { autoJoin: false });
  });

  it("can be ended for one event by whoever runs it, and comes back as a new link", async () => {
    const url = (await linkOf()).url as string;
    expect((await kevin(`${A}/events/${eventId}/share`)).data).toEqual({ available: true, off: false, ended: false });
    expect((await kevin(`${A}/events/${eventId}/share`, { ended: true })).status).toBe(200);
    expect((await ask(`/api/groups/shared/${tokenOf(url)}`)).status).toBe(404);
    expect(await linkOf()).toEqual({ state: "ended" });
    expect((await kevin(`${A}/events/${eventId}/share`)).data.ended).toBe(true);
    expect((await kevin(`${A}/events/${eventId}/share`, { ended: false })).status).toBe(200);
    const again = await linkOf();
    expect(again.state).toBe("on");
    expect(again.url).not.toBe(url);
    expect((await ask(`/api/groups/shared/${tokenOf(url)}`)).status).toBe(404);
  });

  it("is off for the whole group when its Owner says so", async () => {
    const url = (await linkOf()).url as string;
    expect((await kevin(`${A}/settings`)).data.shareOut).toBe(true);
    expect((await kevin(`${A}/settings`, { shareOut: false })).status).toBe(200);
    expect(await linkOf()).toEqual({ state: "off" });
    expect((await ask(`/api/groups/shared/${tokenOf(url)}`)).status).toBe(404);
    expect((await kevin(`${A}/settings`, { shareOut: true })).status).toBe(200);
    expect((await ask(`/api/groups/shared/${tokenOf(url)}`)).status).toBe(200);
  });

  it("stops with the event's sign-up, and is opened only so often in an hour", async () => {
    const url = (await linkOf()).url as string;
    const token = tokenOf(url);
    await db.prepare("UPDATE event_share_views SET n = ? WHERE token = ?").bind(SHARE_VIEWS_PER_HOUR, token).run();
    const busy = await ask(`/api/groups/shared/${token}`);
    expect(busy.status).toBe(429);
    await db.prepare("DELETE FROM event_share_views").run();
    expect((await kevin(`${A}/events/${eventId}/cancel`, {})).status).toBe(200);
    expect((await ask(`/api/groups/shared/${token}`)).status).toBe(404);
    expect((await kevin(`${M}/events/${eventId}/share`)).data.share).toBeNull();
  });
});
