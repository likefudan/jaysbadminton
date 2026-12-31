import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, createGroup, decide, directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { createEvent } from "../src/worker/events";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { createMember, issueMemberToken, type MemberRow } from "../src/worker/members";
import { MEMBER_COOKIE } from "../src/worker/googleAuth";
import { oldAddressMode, setOldAddressMode } from "../src/worker/oldAddress";
import { memberLinkBase } from "../src/worker/site";
import { drainPushes, keysAt, pageKeys, subscribe, vapidKeys } from "../src/worker/push";
import { futureDate } from "./helpers";

/**
 * The whole website at the address a group had as a website of its own (src/worker/oldAddress.ts, Ke Li
 * 2026-12-28): Rally and every group there, whoever was signed in still is, and what the address had at
 * its root leads on. Switched per address, and back.
 */
const ORIGIN = "https://rally.test";
const OLD = "old-club.test";
const ASSETS = {
  fetch: async (request: Request) =>
    new URL(request.url).pathname === "/manifest.webmanifest"
      ? Response.json({ name: "x", icons: [{ src: "/icon-192.png" }], shortcuts: [{ url: "/me" }, { url: "/board" }] })
      : new Response("<html><head><title>x</title></head><body></body></html>", {
          headers: { "Content-Type": "text/html" },
        }),
} as unknown as Env["ASSETS"];
const site = {
  ...env,
  ASSETS,
  SITE_ORIGIN: ORIGIN,
  HUB_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "Boss@x.co",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
} as unknown as Env;
const root = withStore(site);
const db = directory(env);
let old: Env, other: Env;
let code: string;
let inOld: MemberRow, inOther: MemberRow;

const ask = (path: string, cookie = "", init: RequestInit = {}) =>
  worker.fetch(
    new Request(`https://${OLD}${path}`, {
      redirect: "manual",
      ...init,
      headers: { ...(cookie && { Cookie: `${MEMBER_COOKIE}=${cookie}` }), ...init.headers },
    }),
    site,
    { waitUntil: () => {} } as unknown as ExecutionContext,
  );
const json = async (path: string, cookie = "", init: RequestInit = {}) =>
  (await (await ask(path, cookie, init)).json()) as Record<string, unknown>;
const to = async (path: string, cookie = "") => {
  const res = await ask(path, cookie);
  return res.status === 302 ? res.headers.get("Location") : `(${res.status})`;
};
const at = (path: string) => `https://${OLD}${path}`;

beforeAll(async () => {
  for (const [slug, oldHost] of [
    ["old-club", OLD],
    ["other-club", null],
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
    const own = await groupEnv(root, { ...g, old_host: oldHost });
    const m = await createMember(own, { username: "阿成", wechatNickname: "x", status: "active", googleSub: "g-in" });
    if (oldHost) {
      [old, inOld] = [own, m];
      const input = {
        date: futureDate(3),
        startTime: "19:00",
        endTime: "21:00",
        location: "球馆",
        address: "1 Main St",
      };
      code = (await createEvent(own, { ...input, deadlineDays: 0, deadlineHours: 2 })).event.code;
    } else [other, inOther] = [own, m];
  }
});
beforeEach(async () => {
  for (const [who, email] of [
    ["in", "in@x.co"],
    ["stranger", "stranger@x.co"],
    ["boss", "boss@x.co"],
  ])
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099')",
    )
      .bind(await sha256(who!), `g-${who}`, email)
      .run();
});

describe("the address a group had before", () => {
  it("is the group alone until switched, and Jay's and SBBC are switched already", async () => {
    expect(await oldAddressMode(root, OLD)).toBe("off");
    expect(await oldAddressMode(root, "jaysbadminton.llmat.dev")).toBe("on");
    expect(await oldAddressMode(root, "sbbc.llmat.dev")).toBe("on");
    await setOldAddressMode(root, OLD, "off");
    expect((await ask("/me")).status).toBe(200);
    expect(await (await ask("/me")).text()).not.toContain("data-whole-site");
    expect(await json("/api/public/site")).toMatchObject({ title: "群 old-club", address: `${ORIGIN}/g/old-club` });
    // A link from when the whole website was here still opens.
    expect(await to(`/g/old-club/e/${code}?x=1`)).toBe(at(`/e/${code}?x=1`));
    expect(await to("/g/old-club")).toBe(at("/"));
    expect(await to("/g/other-club/me")).toBe(at("/"));
    expect(await to("/groups/events")).toBe(at("/"));
    await expect(setOldAddressMode(root, OLD, "sometimes")).rejects.toThrow();
  });

  it("shows the whole website once switched on: Rally first, every group under /g/", async () => {
    await setOldAddressMode(root, OLD, "on");
    // The icon on a home screen opens "/".
    expect(await to("/")).toBe(at("/groups"));
    expect(await to("/login")).toBe(at("/groups"));
    // What the group had at its root is where it is now.
    expect(await to("/me")).toBe(at("/g/old-club/me"));
    expect(await to(`/e/${code}?from=push`)).toBe(at(`/g/old-club/e/${code}?from=push`));
    expect(await to("/board")).toBe(at("/g/old-club/board"));
    // An event's share link is the website's own page.
    expect(await to("/e/23456789ABCD")).toBe("(200)");
    // The 总入口 is not here: its /enter leads straight back, and never elsewhere.
    expect(await to("/enter?to=%2Fg%2Fold-club%2Fme")).toBe(at("/g/old-club/me"));
    expect(await to("/enter?to=%2F%2Fevil.test")).toBe(at("/groups"));
    expect(await to("/enter?to=https%3A%2F%2Fevil.test")).toBe(at("/groups"));

    const page = await ask("/groups", "in");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("data-whole-site");
    const info = await json("/api/public/site");
    expect(info).toMatchObject({ rally: true, groups: true });
    expect(info.address).toBeUndefined();
    expect(info.rallyAt).toBeUndefined();
    // Whoever was signed in at the address still is: the same cookie, the same sign-ins.
    expect(await json("/api/auth/session", "in")).toMatchObject({ signedIn: true, email: "in@x.co" });
    expect(await json("/api/groups", "in")).toMatchObject({ email: "in@x.co", rally: true });

    // Its own group, and another, for a member of both; nothing for anyone else.
    for (const slug of ["old-club", "other-club"]) {
      expect(await json(`/g/${slug}/api/public/site`, "in")).toMatchObject({
        title: `群 ${slug}`,
        rally: true,
        joinAt: at("/groups/join"),
        // What is shared from here names the website's own address.
        address: `${ORIGIN}/g/${slug}`,
      });
      expect(await json(`/g/${slug}/api/m/session/profile`, "in")).toMatchObject({ username: "阿成" });
      expect((await ask(`/g/${slug}/api/public/site`, "stranger")).status).toBe(404);
      expect(await (await ask(`/g/${slug}/me`, "stranger")).text()).toContain('"nogroup":true');
    }
    // Signing in comes back to this address.
    const google = new URL((await ask("/api/auth/google?next=/groups")).headers.get("Location")!);
    expect(google.searchParams.get("redirect_uri")).toBe(at("/api/auth/google/callback"));
    expect(await to("/g/other-club/api/auth/google?next=/me", "in")).toBe(
      `/api/auth/google?next=${encodeURIComponent("/g/other-club/me")}`,
    );
    // The app on the home screen is Rally from now on (Android reads this again), still opening "/".
    expect(await json("/manifest.webmanifest?lang=zh-CN")).toMatchObject({
      name: "Rally约球",
      start_url: "/",
      scope: "/",
      id: "/",
    });
  });

  it("keeps answering what was given the address itself", async () => {
    await setOldAddressMode(root, OLD, "on");
    // The group's API at the root, for the 卡路里 Shortcut, the Owner's Sheet and a page still open.
    expect(await json("/api/m/session/profile", "in")).toMatchObject({ username: "阿成" });
    expect((await ask("/export/nothing/all.json")).status).toBe(403);
    expect((await ask("/api/calories/nothing", "", { method: "POST", body: "{}" })).status).not.toBe(302);
    // A member's own link and the 管理页's open without a sign-in: the group's pages, as before.
    expect(await to("/m/abc")).toBe("(200)");
    expect(await to("/admin/abc")).toBe("(200)");
    expect(await json("/api/public/site", "", { headers: { Referer: at("/admin/abc") } })).toMatchObject({
      title: "群 old-club",
      address: `${ORIGIN}/g/old-club`,
    });
    // A page of the group left open at the root from before goes on as the group's.
    expect(await json("/api/auth/session", "in", { headers: { Referer: at("/me") } })).toMatchObject({
      hasMember: true,
    });
    expect(await json("/api/auth/session", "in", { headers: { Referer: at("/groups/me") } })).toMatchObject({
      hasMember: false,
    });
    // Anything else that is not a page is nobody's.
    expect((await ask("/logout?own=1", "in", { method: "POST" })).status).toBe(404);
  });

  it("binds Google on a member's own link, which opens there and never under /g/", async () => {
    await setOldAddressMode(root, OLD, "on");
    const input = { username: "老成员", wechatNickname: "x", status: "active" } as const;
    const m = await createMember(old, input);
    const token = await issueMemberToken(old, m.id);
    expect(old.GROUP?.linksAt).toBe(OLD);
    expect(memberLinkBase(old)).toBe(at(""));
    expect(memberLinkBase(other)).toBe(`${ORIGIN}/g/other-club`);

    const page = `/m/${token}/profile`;
    expect(await to(page)).toBe("(200)");
    expect(await json("/api/auth/session", "stranger", { headers: { Referer: at(page) } })).toMatchObject({
      signedIn: true,
      hasMember: false,
    });
    // Google leads back to that page.
    const start = await ask(`/api/auth/google?next=${encodeURIComponent(page)}`);
    expect(start.headers.get("Set-Cookie")).toContain(encodeURIComponent(page));
    const bind = { method: "POST", headers: { Origin: at("") }, body: JSON.stringify({ token }) };
    expect(await json("/api/auth/link", "stranger", bind)).toEqual({ ok: true });
    expect(await json("/g/old-club/api/m/session/profile", "stranger")).toMatchObject({ username: "老成员" });
    await old.DB.prepare("DELETE FROM members WHERE id = ?").bind(m.id).run();
  });

  it("finds the member from before Google when they sign in with the address on their record", async () => {
    await setOldAddressMode(root, OLD, "on");
    const input = { username: "早先", wechatNickname: "x", status: "active", email: "Early@x.co" } as const;
    const m = await createMember(old, input);
    const page = `/m/${await issueMemberToken(old, m.id)}/profile`;
    const start = await ask(`/api/auth/google?next=${encodeURIComponent(page)}`);
    const cookies = start.headers.getSetCookie().map((c) => c.split(";")[0]!);
    const google = new URL(start.headers.get("Location")!);
    const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
    const token = await new SignJWT({
      email: "early@x.co",
      email_verified: true,
      nonce: google.searchParams.get("nonce"),
    })
      .setProtectedHeader({ alg: "RS256", kid: "k" })
      .setSubject("g-early")
      .setIssuer("https://accounts.google.com")
      .setAudience("id")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const jwk = { ...(await exportJWK(publicKey)), kid: "k", alg: "RS256" };
    const net = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        Response.json(String(url).includes("certs") ? { keys: [jwk] } : { id_token: token }),
      );
    const back = await ask(`/api/auth/google/callback?state=${google.searchParams.get("state")}&code=c`, "", {
      headers: { Cookie: cookies.join("; ") },
    });
    net.mockRestore();
    // Their link is gone with the binding, so not back to it.
    expect(back.headers.get("Location")).toBe("/me");
    const signedIn = /jb_member=([^;,]+)/.exec(back.headers.get("Set-Cookie")!)![1]!;
    expect(await json("/g/old-club/api/m/session/profile", signedIn)).toMatchObject({ username: "早先" });
    // 群组 has the group at once.
    expect(JSON.stringify(await json("/api/groups", signedIn))).toContain("old-club");
    await old.DB.prepare("DELETE FROM members WHERE id = ?").bind(m.id).run();
  });

  it("can be shown to the 超级管理员 alone first", async () => {
    await setOldAddressMode(root, OLD, "me");
    expect(await to("/", "boss")).toBe(at("/groups"));
    expect(await to("/", "in")).toBe("(200)");
    expect(await to("/")).toBe("(200)");
    expect(await json("/api/public/site", "in")).toMatchObject({ title: "群 old-club" });
    expect(await json("/api/public/site", "boss")).toMatchObject({ rally: true });
  });

  it("has one push subscription for every group, signed with the address's own keys", async () => {
    await setOldAddressMode(root, OLD, "on");
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    await old.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('vapid_keys', ?)")
      .bind(JSON.stringify({ publicKey: "old-key", privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) }))
      .run();
    expect((await keysAt(root, OLD))?.publicKey).toBe("old-key");
    expect(await keysAt(root, "nobody.test")).toBeNull();
    // What a page there subscribes with: the address's, in Rally and in any group.
    const here = { ...root, AT: OLD };
    const there = { ...(await groupEnv(here, { id: other.GROUP!.id, slug: "other-club", name: "x" })) };
    expect((await pageKeys(here)).publicKey).toBe("old-key");
    expect((await pageKeys(there)).publicKey).toBe("old-key");
    expect((await pageKeys(other)).publicKey).toBe((await vapidKeys(root)).publicKey);

    const point = Buffer.from((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    const body = (n: string) => ({
      endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
      keys: { p256dh: point.toString("base64url"), auth: Buffer.alloc(16).toString("base64url") },
    });
    // Turned on at the old address for the other group, and at the website's own address for it too.
    await subscribe(there, inOther.id, body("at-old"));
    await subscribe(other, inOther.id, body("at-new"));
    expect((await other.DB.prepare("SELECT endpoint, host FROM push_address").all()).results).toEqual([
      { endpoint: body("at-old").endpoint, host: OLD },
    ]);
    await other.DB.prepare(
      `INSERT INTO push_outbox (endpoint, member_id, kind, payload, created_at)
       SELECT endpoint, member_id, 'welcome', '{"title":"t","body":"b","url":"/me","tag":"t"}', '2099' FROM push_subscriptions`,
    ).run();
    const sent: { url: string; auth: string }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: String(input), auth: new Headers(init?.headers).get("Authorization") ?? "" });
      return new Response(null, { status: String(input).endsWith("at-old") ? 410 : 201 });
    });
    // Sent as the group's own jobs do, with no request to say which address.
    await drainPushes(other);
    vi.restoreAllMocks();
    expect(sent.find((s) => s.url.endsWith("/at-old"))!.auth).toMatch(/k=old-key$/);
    expect(sent.find((s) => s.url.endsWith("/at-new"))!.auth).not.toContain("old-key");
    // The browser dropped it: forgotten here with its address.
    expect((await other.DB.prepare("SELECT 1 FROM push_address").all()).results).toEqual([]);
    void inOld;
  });
});
