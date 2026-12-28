import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { accountFor, apply, createGroup, decide, directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { createEvent } from "../src/worker/events";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { createMember } from "../src/worker/members";
import { futureDate } from "./helpers";

/**
 * A group answers those in it and nobody else (src/worker/gate.ts, Ke Li 2026-12-26): to anyone else
 * every address under /g/<群号>/ is what it is under a 群号 of no group.
 */
const ORIGIN = "https://jaysbadminton.test";
const ASSETS = {
  fetch: async () =>
    new Response("<html><head><title>x</title></head><body></body></html>", {
      headers: { "Content-Type": "text/html" },
    }),
} as unknown as Env["ASSETS"];
const site = { ...env, ASSETS, SITE_ORIGIN: ORIGIN, HUB_ORIGIN: ORIGIN } as unknown as Env;
const root = withStore(site);
const db = directory(env);
let closed: Env;
let code: string;

const ask = (path: string, cookie = "", init: RequestInit = {}, origin = ORIGIN) =>
  worker.fetch(
    new Request(origin + path, {
      redirect: "manual",
      ...init,
      headers: { ...(cookie && { Cookie: `jb_member=${cookie}` }), ...init.headers },
    }),
    site,
    { waitUntil: () => {} } as unknown as ExecutionContext,
  );
const post = (path: string, cookie: string, body: unknown, origin = ORIGIN) =>
  ask(
    path,
    cookie,
    { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) },
    origin,
  );
/** All of an answer that a visitor could tell two addresses apart by. */
const told = async (res: Response) => ({
  status: res.status,
  type: res.headers.get("Content-Type"),
  cache: res.headers.get("Cache-Control"),
  to: res.headers.get("Location"),
  body: await res.text(),
});

beforeAll(async () => {
  for (const [slug, oldHost] of [
    ["closed-club", null],
    ["old-club", "old-club.test"],
  ] as const) {
    const a = await accountFor(db, { provider: "google", sub: `owner-${slug}`, email: `${slug}@x.co`, name: slug });
    await decide(
      db,
      (await apply(db, a.id, { groupName: slug, place: "x", size: "10-30", intro: "x" })).id,
      true,
      "b@x.co",
    );
    const g = await createGroup(db, a.id, { name: `群 ${slug}`, slug, theme: "court-coral" });
    if (oldHost) await db.prepare("UPDATE groups SET old_host = ? WHERE id = ?").bind(oldHost, g.id).run();
    const own = await groupEnv(root, g);
    await createMember(own, { username: "阿成", wechatNickname: "x", status: "active", googleSub: "g-in" });
    await createMember(own, { username: "小等", wechatNickname: "x", status: "pending", googleSub: "g-waiting" });
    const input = {
      date: futureDate(3),
      startTime: "19:00",
      endTime: "21:00",
      location: "秘密球馆",
      address: "1 Main St",
    };
    const made = (await createEvent(own, { ...input, deadlineDays: 0, deadlineHours: 2 })).event;
    if (!oldHost) [closed, code] = [own, made.code];
  }
});
// The website's own database, where the sign-ins are, starts empty for every test (test/setup.ts).
beforeEach(async () => {
  for (const who of ["in", "waiting", "stranger"])
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099')",
    )
      .bind(await sha256(who), `g-${who}`, `${who}@x.co`)
      .run();
});

describe("a group's address", () => {
  it("answers anyone outside the group exactly as an address of no group does", async () => {
    const paths = [
      "",
      "/",
      "/me",
      "/login",
      `/e/${code}`,
      "/admin/google",
      "/manifest.webmanifest",
      "/icon.svg",
      "/favicon.ico",
      "/robots.txt",
      "/api/health",
      "/api/public/site",
      "/api/public/home",
      `/api/public/events/${code}`,
      `/api/public/events/${code}/calendar.ics`,
      "/api/public/admin-setup",
      "/api/auth/session",
      "/api/auth/google?next=/me",
      "/api/auth/hub?next=/me",
      "/api/auth/hub?next=//evil.test",
      "/api/m/session",
      "/api/admin/google/members",
      "/api/developer/session",
      "/api/calories/nothing",
      "/export/nothing/all.json",
    ];
    for (const cookie of ["", "stranger", "expired"])
      for (const path of paths) {
        const [here, nowhere] = await Promise.all([
          ask(`/g/closed-club${path}`, cookie).then(told),
          ask(`/g/no-such-club${path}`, cookie).then(told),
        ]);
        // The one difference there may be: the 群号 itself, where the address goes on to its own page.
        expect({ ...here, to: here.to?.replace("closed-club", "no-such-club") ?? null }, `${cookie} ${path}`).toEqual(
          nowhere,
        );
        expect(here.body, path).not.toContain("秘密球馆");
        expect(here.body, path).not.toContain("群 closed-club");
      }
    for (const [path, body] of [
      ["/api/auth/register", { username: "x", wechatNickname: "x", agreed: true }],
      ["/api/auth/logout", {}],
      ["/api/auth/app", { note: "made-up" }],
      ["/api/calories/nothing", { kcal: 300 }],
      ["/api/relayed-email", {}],
      ["/api/public/admin-setup", { password: "x" }],
      ["/api/admin/anything/login", { password: "x" }],
    ] as const) {
      const [here, nowhere] = await Promise.all([
        post(`/g/closed-club${path}`, "stranger", body).then(told),
        post(`/g/no-such-club${path}`, "stranger", body).then(told),
      ]);
      expect(here, path).toEqual(nowhere);
      expect(here.status, path).toBe(404);
    }
    // The page itself says at once that nothing is there (pages/NoGroup.tsx), and names no group.
    const page = await (await ask("/g/closed-club/me", "stranger")).text();
    expect(page).toContain('{"/api/public/site":{"nogroup":true}}');
    // Nobody joined by asking.
    expect(await closed.DB.prepare("SELECT COUNT(*) AS n FROM members").first("n")).toBe(2);
  });

  it("goes on from the 总入口 to the page, whichever 群号 it is", async () => {
    for (const slug of ["closed-club", "no-such-club"]) {
      const res = await ask(`/g/${slug}/api/auth/hub?next=/e/26-0101`);
      expect([res.status, res.headers.get("Location")]).toEqual([302, `/g/${slug}/e/26-0101`]);
      expect(res.headers.get("Set-Cookie")).toContain("__Host-enter=;");
    }
  });

  it("answers its members as ever, and whoever waits for its review without its events", async () => {
    const home = async (cookie: string) =>
      (await ask("/g/closed-club/api/public/home", cookie)).json<{ currentEvents: { location: string }[] }>();
    expect((await ask("/g/closed-club/api/public/site", "in")).status).toBe(200);
    expect((await home("in")).currentEvents).toMatchObject([{ location: "秘密球馆" }]);
    expect((await ask(`/g/closed-club/api/public/events/${code}`, "in")).status).toBe(200);
    expect((await ask(`/g/closed-club/api/public/events/${code}/calendar.ics`, "in")).status).toBe(200);
    expect(await (await ask("/g/closed-club/me", "in")).text()).toContain("群 closed-club");
    // Waiting: the group is there for them, to see how their application stands, and no more.
    expect(await (await ask("/g/closed-club/api/auth/session", "waiting")).json()).toMatchObject({ pending: true });
    expect(await home("waiting")).toEqual({ currentEvents: [], pastEvents: [], leaderboard: null });
    expect((await ask(`/g/closed-club/api/public/events/${code}`, "waiting")).status).toBe(404);
    expect((await ask(`/g/closed-club/api/public/events/${code}/calendar.ics`, "waiting")).status).toBe(404);
    // Who left the group (退群) is still known to it, and sees no events until they come back.
    await closed.DB.prepare(
      "UPDATE members SET status = 'inactive', left_at = '2026-12-26' WHERE google_sub = 'g-in'",
    ).run();
    expect((await ask("/g/closed-club/api/auth/session", "in")).status).toBe(200);
    expect(await home("in")).toEqual({ currentEvents: [], pastEvents: [], leaderboard: null });
    await closed.DB.prepare("UPDATE members SET status = 'active', left_at = NULL WHERE google_sub = 'g-in'").run();
    // An event's page carries nothing for a link preview, whoever asks.
    expect(
      await (await ask(`/g/closed-club/e/${code}`, "in", { headers: { "X-Plain-Page": "1" } })).text(),
    ).not.toContain("秘密球馆");
  });

  it("at the address a group had before, lets people sign in but shows its events to its members only", async () => {
    const OLD = "https://old-club.test";
    const at = (path: string, cookie = "") => ask(path, cookie, {}, OLD);
    // The address names the group already: its first page is there, with the way to join.
    expect(await (await at("/api/public/site")).json()).toMatchObject({
      title: "群 old-club",
      joinAt: `${ORIGIN}/groups/join`,
    });
    expect(await (await at("/api/auth/session", "stranger")).json()).toMatchObject({
      signedIn: true,
      hasMember: false,
    });
    for (const cookie of ["", "stranger", "waiting"]) {
      expect(await (await at("/api/public/home", cookie)).json(), cookie).toEqual({
        currentEvents: [],
        pastEvents: [],
        leaderboard: null,
      });
      const events = await at("/api/public/events/26-0101", cookie);
      expect(events.status).toBe(404);
    }
    const mine = await (await at("/api/public/home", "in")).json<{ currentEvents: unknown[] }>();
    expect(mine.currentEvents).toHaveLength(1);
    // Nobody joins by the address alone: with an invite code, on the website's own 加群 page.
    const join = await post(
      "/api/auth/register",
      "stranger",
      { username: "生人", wechatNickname: "x", agreed: true },
      OLD,
    );
    expect([join.status, (await join.json<{ error: { code: string } }>()).error.code]).toEqual([
      403,
      "invite_required",
    ]);
  });

  it("gives its members today's invite code on its own pages, at the address it had before too", async () => {
    type Answer = { invite: { code: string; endsOn: string; link: string } };
    const old = await (await ask("/api/m/session/invite", "in", {}, "https://old-club.test")).json<Answer>();
    expect(old.invite.code).toMatch(/^[2-9A-Z]{8}$/);
    // The join address is the website's own, whichever address the page was opened at.
    expect(old.invite.link).toBe(`${ORIGIN}/j/${old.invite.code.slice(0, 4)}-${old.invite.code.slice(4)}`);
    // The same code a day, and the one Rally's 邀请 gives.
    expect(await (await ask("/api/m/session/invite", "in", {}, "https://old-club.test")).json()).toEqual(old);
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, 'owner-old-club', 'old-club@x.co', '2099')",
    )
      .bind(await sha256("owner"))
      .run();
    const rally = await (await ask("/api/groups/invite?group=old-club", "owner")).json<{ code: string }>();
    expect(rally.code).toBe(old.invite.code);
    // It lets a stranger in, on the website's join page.
    const opened = await post("/api/groups/invite/open", "stranger", { code: old.invite.code });
    expect(await opened.json()).toMatchObject({ name: "群 old-club" });

    // One event's own share link, asked for at the old address, is at the website's address as well.
    const [event] = (
      await (
        await ask("/api/public/home", "in", {}, "https://old-club.test")
      ).json<{ currentEvents: { id: number }[] }>()
    ).currentEvents;
    const shared = await ask(`/api/m/session/events/${event!.id}/share`, "in", {}, "https://old-club.test");
    expect((await shared.json<{ share: { url: string } }>()).share.url).toMatch(
      new RegExp(`^${ORIGIN}/e/[2-9A-Z]{12}$`),
    );

    const under = await (await ask("/g/closed-club/api/m/session/invite", "in")).json<Answer>();
    expect(under.invite.code).not.toBe(old.invite.code);
    // Not for who waits for the review, nor for anyone outside.
    expect((await ask("/api/m/session/invite", "waiting", {}, "https://old-club.test")).ok).toBe(false);
    expect((await ask("/api/m/session/invite", "stranger", {}, "https://old-club.test")).ok).toBe(false);
    expect((await ask("/api/m/session/invite", "", {}, "https://old-club.test")).ok).toBe(false);
  });

  it("is not found by its 群号, and asking which 群号 are taken has a limit", async () => {
    expect((await ask("/api/groups/find?name=closed-club")).status).toBe(404);
    expect((await ask("/api/groups/find?name=closed-club", "in")).status).toBe(404);
    const check = (slug: string) => ask(`/api/groups/address?slug=${slug}`, "stranger");
    expect(await (await check("closed-club")).json()).toMatchObject({
      problem: expect.stringContaining("已经有人用了"),
    });
    // What is wrong with how it is typed costs nothing: no group is told by it.
    for (let i = 0; i < 70; i++) expect((await check("x")).status).toBe(200);
    for (let i = 0; i < 59; i++) expect((await check(`club-${i}`)).status, String(i)).toBe(200);
    const over = await check("closed-club");
    expect([over.status, (await over.json<{ error: { code: string } }>()).error.code]).toEqual([429, "address_checks"]);
  });
});
