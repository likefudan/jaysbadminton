import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { createMember, issueMemberToken } from "../src/worker/members";
import { createTestEvent, setUpAdmin } from "./helpers";

const ORIGIN = "https://jaysbadminton.test";
const bindings = () => ({
  ...env,
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  SITE_ORIGIN: ORIGIN,
});
const request = (path: string, cookie = "", body?: unknown, origin = ORIGIN) =>
  worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    bindings(),
    {} as ExecutionContext,
  );

let privateKey: CryptoKey, jwk: Awaited<ReturnType<typeof exportJWK>>;
beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "google-test", alg: "RS256", use: "sig" };
});
afterEach(() => vi.restoreAllMocks());

async function begin() {
  const res = await request("/api/auth/google");
  expect(res.status).toBe(302);
  const url = new URL(res.headers.get("Location")!);
  return { url, state: url.searchParams.get("state")!, cookie: res.headers.get("Set-Cookie")!.split(";")[0]! };
}
async function login(
  claims: Record<string, unknown> = {},
  options: { audience?: string; issuer?: string; expires?: string; badSignature?: boolean } = {},
) {
  const start = await begin();
  const token = await new SignJWT({
    email: "alice@gmail.com",
    email_verified: true,
    nonce: start.url.searchParams.get("nonce"),
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "google-test" })
    .setSubject("google-alice")
    .setIssuer(options.issuer ?? "https://accounts.google.com")
    .setAudience(options.audience ?? "test-client")
    .setIssuedAt()
    .setExpirationTime(options.expires ?? "5m")
    .sign(options.badSignature ? (await generateKeyPair("RS256")).privateKey : privateKey);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [jwk] });
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(String(init?.body)).toContain("code_verifier=");
    expect(String(init?.body)).toContain("client_secret=test-secret");
    return Response.json({ id_token: token });
  });
  const response = await request(`/api/auth/google/callback?state=${start.state}&code=valid-code`, start.cookie);
  const cookie = response.headers.get("Set-Cookie")?.match(/jb_member=([^; ,]+)/)?.[0] ?? "";
  return { response, cookie, start };
}
async function session(
  sub = "google-alice",
  expires = new Date(Date.now() + 60_000).toISOString(),
  email = "alice@gmail.com",
) {
  const token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), sub, email, expires)
    .run();
  return `jb_member=${token}`;
}

describe("Google authorization flow", () => {
  it("uses state, nonce, PKCE, profile scopes and the configured callback", async () => {
    const { url } = await begin();
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(url.searchParams.get("client_secret")).toBeNull();
  });
  it("validates a signed Google ID token and issues an HttpOnly session, rejecting replay", async () => {
    const { response, cookie, start } = await login();
    expect(response.headers.get("Location")).toBe("/me");
    expect(response.headers.get("Set-Cookie")).toContain("HttpOnly");
    expect(response.headers.get("Set-Cookie")).toContain("Secure");
    expect(response.headers.get("Set-Cookie")).toContain("SameSite=Lax");
    expect(((await (await request("/api/auth/session", cookie)).json()) as any).signedIn).toBe(true);
    const replay = await request(`/api/auth/google/callback?state=${start.state}&code=valid-code`, start.cookie);
    expect(replay.headers.get("Location")).toBe("/login?error=invalid_state");
  });
  it.each([
    ["https://lh3.googleusercontent.com/a/avatar", "https://lh3.googleusercontent.com/a/avatar"],
    [undefined, null],
    ["http://lh3.googleusercontent.com/avatar", null],
    ["https://googleusercontent.com.evil.test/avatar", null],
    ["not-a-url", null],
  ])("stores a safe optional profile picture %s", async (picture, expected) => {
    const { response, cookie } = await login({ picture });
    expect(response.headers.get("Location")).toBe("/me");
    const result = await (await request("/api/auth/session", cookie)).json();
    expect(result).toMatchObject({ signedIn: true, email: "alice@gmail.com", picture: expected });
  });
  it.each([{ email_verified: false }, { nonce: "wrong-nonce" }])(
    "rejects invalid identity claims %j",
    async (claims) => {
      const { response, cookie } = await login(claims);
      expect(response.headers.get("Location")).toBe("/login?error=failed");
      expect(cookie).toBe("");
    },
  );
  it("rejects state without the same browser cookie and handles cancellation", async () => {
    const start = await begin();
    expect((await request(`/api/auth/google/callback?state=${start.state}&code=x`)).headers.get("Location")).toContain(
      "invalid_state",
    );
    expect(
      (await request(`/api/auth/google/callback?state=${start.state}&error=access_denied`, start.cookie)).headers.get(
        "Location",
      ),
    ).toContain("cancelled");
  });
  it.each([
    ["/groups/apply", "/groups?error=cancelled"],
    // 加群 and an event's share link have the button themselves: back there, not to a /login that is not this site's.
    ["/groups/join", "/groups/join?error=cancelled"],
    ["/e/K7MP4XQ9AB2C", "/e/K7MP4XQ9AB2C?error=cancelled"],
    ["/e/26-1228", "/login?error=cancelled"],
    ["/g/sv-weekend/me", "/g/sv-weekend/login?error=cancelled"],
    ["/me/profile", "/login?error=cancelled"],
  ])("says that signing in for %s failed where it began", async (next, back) => {
    const start = await request(`/api/auth/google?next=${next}`);
    const cookie = start.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const state = new URL(start.headers.get("Location")!).searchParams.get("state");
    const res = await request(`/api/auth/google/callback?state=${state}&error=access_denied`, cookie);
    expect(res.headers.get("Location")).toBe(back);
  });
  it("asks Google unseen for the picture of who has been signed in long since (Ke Li 2026-12-28)", async () => {
    const PIC = "https://lh3.googleusercontent.com/a/alice=s96-c";
    const old = await session("google-alice", new Date(Date.now() + 20 * 86400_000).toISOString());
    const info = async (cookie = old) => (await (await request("/api/auth/session", cookie)).json()) as any;
    // The page is told to ask, since this sign-in knows no picture.
    expect(await info()).toMatchObject({ signedIn: true, picture: null, askPicture: true });
    const quiet = async (answer: string, claims: Record<string, unknown> = {}, sub = "google-alice") => {
      const start = await request("/api/auth/google?quiet=1&next=/groups/me", old);
      const url = new URL(start.headers.get("Location")!);
      expect(url.searchParams.get("prompt")).toBe("none");
      expect(url.searchParams.get("login_hint")).toBe("alice@gmail.com");
      const token = await new SignJWT({
        email: "alice@gmail.com",
        email_verified: true,
        nonce: url.searchParams.get("nonce"),
        ...claims,
      })
        .setProtectedHeader({ alg: "RS256", kid: "google-test" })
        .setSubject(sub)
        .setIssuer("https://accounts.google.com")
        .setAudience("test-client")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
        String(input instanceof Request ? input.url : input).endsWith("/certs")
          ? Response.json({ keys: [jwk] })
          : Response.json({ id_token: token }),
      );
      const cookies = [old, ...start.headers.getSetCookie().map((c) => c.split(";")[0])].join("; ");
      const res = await request(`/api/auth/google/callback?state=${url.searchParams.get("state")}&${answer}`, cookies);
      // Always back to the page, never an error page, and nobody is signed in anew.
      expect(res.headers.get("Location")).toBe("/groups/me");
      expect(res.headers.get("Set-Cookie") ?? "").not.toContain("jb_member=");
      vi.restoreAllMocks();
    };
    // Google has nothing to say (signed out there), or answers for another account: nothing changes.
    await quiet("error=login_required");
    await quiet("code=c", { picture: PIC }, "google-someone-else");
    expect((await info()).picture).toBeNull();
    await quiet("code=c", { picture: PIC });
    const now = await info();
    expect(now).toMatchObject({ signedIn: true, email: "alice@gmail.com", picture: PIC });
    expect(now.askPicture).toBeUndefined();
    // Her other browser, signed in as long ago, has it at its next page without asking anyone.
    const other = await session("google-alice");
    expect(await info(other)).toMatchObject({ picture: PIC });
    // By a tap on 用 Google 头像 Google may show its page: no prompt=none, the rest the same.
    const shown = new URL((await request("/api/auth/google?quiet=show&next=/groups/me", old)).headers.get("Location")!);
    expect([shown.searchParams.get("prompt"), shown.searchParams.get("login_hint")]).toEqual([null, "alice@gmail.com"]);
    // Nobody signed in, or an Apple sign-in: the quiet way does nothing at all.
    expect((await request("/api/auth/google?quiet=1&next=/groups/me")).headers.get("Location")).toBe("/groups/me");
    const apple = await session("apple:001", undefined, "a@privaterelay.appleid.com");
    expect((await info(apple)).askPicture).toBeUndefined();
    expect((await request("/api/auth/google?quiet=1&next=/groups/me", apple)).headers.get("Location")).toBe(
      "/groups/me",
    );
  });
  it.each([
    { audience: "different-client" },
    { issuer: "https://evil.test" },
    { expires: "-1m" },
    { badSignature: true },
  ])("rejects untrusted or expired tokens %j", async (options) => {
    const { response, cookie } = await login({}, options);
    expect(response.headers.get("Location")).toBe("/login?error=failed");
    expect(cookie).toBe("");
  });
  it("rejects an expired authorization request", async () => {
    const start = await begin();
    await env.DB.prepare("UPDATE oauth_states SET expires_at = ?")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run();
    expect(
      (await request(`/api/auth/google/callback?state=${start.state}&code=x`, start.cookie)).headers.get("Location"),
    ).toContain("invalid_state");
  });
});

describe("Google member access", () => {
  it("asks for just a username and a nickname, with an optional note to the admin", async () => {
    const cookie = await session();
    expect((await request("/api/auth/register", cookie, { username: "Alice" })).status).toBe(400); // no nickname
    expect(
      (
        await request("/api/auth/register", cookie, {
          username: "Alice",
          wechatNickname: "a",
          message: "x".repeat(201),
        })
      ).status,
    ).toBe(400);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM members").first<{ n: number }>())?.n).toBe(0);
    expect(
      (
        await request("/api/auth/register", cookie, {
          username: "Alice",
          wechatNickname: "alice_wx",
          message: " 小明介绍的 ",
        })
      ).status,
    ).toBe(200);
    expect(
      await env.DB.prepare(
        "SELECT username, wechat_nickname, application_message FROM members WHERE username = 'Alice'",
      ).first(),
    ).toEqual({
      username: "Alice",
      wechat_nickname: "alice_wx",
      application_message: "小明介绍的",
    });
  });
  it("registers a newcomer as 待审核: no sign-up until the Owner approves", async () => {
    const ctx = await setUpAdmin();
    const event = await createTestEvent(ctx);
    const cookie = await session();
    const reg = await request("/api/auth/register", cookie, {
      username: "Alice",
      wechatNickname: "Alice微信",
      message: "小明介绍的",
    });
    expect(reg.status).toBe(200);
    const { id } = (await reg.json()) as { id: string };

    // Waiting: the session says so, member pages and sign-up are closed, applying twice is refused.
    expect(await (await request("/api/auth/session", cookie)).json()).toMatchObject({
      signedIn: true,
      hasMember: false,
      pending: true,
    });
    const me = await request("/api/m/session/me", cookie);
    expect(me.status).toBe(403);
    expect(((await me.json()) as any).error.code).toBe("pending_approval");
    expect((await request(`/api/m/session/events/${event.id}/signup`, cookie, { friends: [] })).status).toBe(403);
    expect((await request("/api/auth/register", cookie, { username: "Other", wechatNickname: "Other" })).status).toBe(
      409,
    );

    // The Owner sees who applied, Google email included, and approves.
    const pending = (await ctx.admin.call(`${ctx.base}/members`)).data.pending;
    expect(pending).toEqual([
      expect.objectContaining({
        id,
        username: "Alice",
        wechatNickname: "Alice微信",
        googleEmail: "alice@gmail.com",
        applicationMessage: "小明介绍的",
      }),
    ]);
    // Applied with Google, so there is no link to send: they just sign in.
    const approved = await ctx.admin.call(`${ctx.base}/members/${id}/approve`, {});
    expect(approved.data).toMatchObject({ link: null, googleEmail: "alice@gmail.com", emailStatus: "not_configured" });
    expect(
      (await ctx.admin.call(`${ctx.base}/members`)).data.active.find((m: { id: string }) => m.id === id),
    ).toMatchObject({ hasLink: false });

    expect(await (await request("/api/auth/session", cookie)).json()).toMatchObject({
      hasMember: true,
      pending: false,
    });
    expect(await (await request("/api/m/session/me", cookie)).json()).toMatchObject({
      id,
      username: "Alice",
      active: true,
      isOwner: false,
    });
    expect((await request(`/api/m/session/events/${event.id}/signup`, cookie, { friends: [] })).status).toBe(200);
    expect((await request(`${ctx.base}/members`, cookie)).status).toBe(401);
    expect((await request("/api/auth/register", cookie, { username: "Other", wechatNickname: "Other" })).status).toBe(
      409,
    );
  });
  it("frees the Google account of a rejected applicant to apply again", async () => {
    const ctx = await setUpAdmin();
    const cookie = await session("google-bob");
    const { id } = (await (
      await request("/api/auth/register", cookie, { username: "Bob", wechatNickname: "Bob" })
    ).json()) as { id: string };
    await ctx.admin.call(`${ctx.base}/members/${id}/reject`, {});
    expect(await (await request("/api/auth/session", cookie)).json()).toMatchObject({
      hasMember: false,
      pending: false,
    });
    expect((await request("/api/auth/register", cookie, { username: "Bob", wechatNickname: "Bob" })).status).toBe(200);
  });
  it("counts Google applications toward the 待审核 cap", async () => {
    await env.DB.prepare("DELETE FROM members WHERE status = 'pending'").run();
    for (let i = 0; i < 30; i++)
      await createMember(env, { username: `Wait${i}`, wechatNickname: "w", status: "pending" });
    const res = await request("/api/auth/register", await session("google-flood"), {
      username: "Flood",
      wechatNickname: "f",
    });
    expect(res.status).toBe(429);
    await env.DB.prepare("DELETE FROM members WHERE status = 'pending'").run();
  });
  it("requires login and rejects expired sessions and cross-origin writes", async () => {
    expect((await request("/api/m/session/me")).status).toBe(401);
    const expired = await session("expired", new Date(Date.now() - 1000).toISOString());
    expect((await request("/api/m/session/me", expired)).status).toBe(401);
    const cookie = await session();
    expect(
      (await request("/api/auth/register", cookie, { username: "Alice", wechatNickname: "Alice" }, "https://evil.test"))
        .status,
    ).toBe(403);
    expect((await request("/api/m/session/rename", cookie, { username: "Oops" }, "https://evil.test")).status).toBe(
      403,
    );
  });
  it("knows a member from before Google by the address on their record, at the sign-in and when applying", async () => {
    const early = { username: "Alice", wechatNickname: "Alice", status: "active", email: "Alice@Gmail.com" } as const;
    const m = await createMember(env, early);
    const token = await issueMemberToken(env, m.id);
    const { cookie } = await login();
    expect(((await (await request("/api/m/session/me", cookie)).json()) as any).id).toBe(m.id);
    expect((await request(`/api/m/${token}/me`)).status).toBe(404); // bound: the 专属链接 is gone

    // Signed in since before this, applying finds them too: no second member.
    await env.DB.prepare("UPDATE members SET google_sub = NULL, google_email = NULL WHERE id = ?").bind(m.id).run();
    const reg = await request("/api/auth/register", await session(), { username: "Alice2", wechatNickname: "A" });
    expect(await reg.json()).toMatchObject({ id: m.id, pending: false });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE username LIKE 'Alice%'").first("n")).toBe(1);
  });
  it("binds nobody by an address that is the Owner's, a bound member's or on a deleted record", async () => {
    const input = { username: "Alice", wechatNickname: "A", status: "active", email: "alice@gmail.com" } as const;
    const m = await createMember(env, input);
    const sub = () => env.DB.prepare("SELECT google_sub FROM members WHERE id = ?").bind(m.id).first("google_sub");
    await env.DB.prepare("UPDATE members SET is_owner = 1 WHERE id = ?").bind(m.id).run();
    await login();
    expect(await sub()).toBeNull();
    await env.DB.prepare("UPDATE members SET is_owner = 0, google_sub = 'g-else' WHERE id = ?").bind(m.id).run();
    await login();
    expect(await sub()).toBe("g-else");
    await env.DB.prepare("UPDATE members SET google_sub = NULL, deleted_at = '2026-01-01' WHERE id = ?")
      .bind(m.id)
      .run();
    await login();
    expect(await sub()).toBeNull();
  });
  it("refuses a Google account whose email another member already holds", async () => {
    const holder = await createMember(env, {
      username: "Ally",
      wechatNickname: "Ally",
      status: "active",
      email: "Alice@Gmail.com",
    });
    const holds = (sub: string | null) =>
      env.DB.prepare("UPDATE members SET google_sub = ? WHERE id = ?").bind(sub, holder.id).run();
    await holds("google-ally");
    const cookie = await session();
    const reg = await request("/api/auth/register", cookie, { username: "Alice", wechatNickname: "Alice" });
    expect(reg.status).toBe(409);
    expect(((await reg.json()) as any).error.code).toBe("email_taken");
    expect(await env.DB.prepare("SELECT 1 FROM members WHERE username = 'Alice'").first()).toBeNull();

    // Linking someone else's link is refused too; linking the member who holds the email is fine.
    const other = await createMember(env, { username: "Other", wechatNickname: "Other", status: "active" });
    expect((await request("/api/auth/link", cookie, { token: await issueMemberToken(env, other.id) })).status).toBe(
      409,
    );
    await holds(null);
    expect((await request("/api/auth/link", cookie, { token: await issueMemberToken(env, holder.id) })).status).toBe(
      200,
    );
    // Once linked, trying another link says it is already linked rather than blaming the email.
    const again = await request("/api/auth/link", cookie, { token: await issueMemberToken(env, other.id) });
    expect(((await again.json()) as any).error.code).toBe("already_linked");
  });

  it("binds an existing member without changing ID or records, drops their link and prevents reassignment", async () => {
    const m = await createMember(env, { username: "Alice", wechatNickname: "Alice", status: "active" });
    const token = await issueMemberToken(env, m.id);
    const cookie = await session();
    expect((await request("/api/auth/link", cookie, { token })).status).toBe(200);
    expect(((await (await request("/api/m/session/me", cookie)).json()) as any).id).toBe(m.id);
    // Bound to Google, the 专属链接 is gone (Ke Li 2026-11-04).
    expect((await request(`/api/m/${token}/me`)).status).toBe(404);
    const row = await env.DB.prepare("SELECT token_hash, token_enc FROM members WHERE id = ?").bind(m.id).first();
    expect(row).toEqual({ token_hash: null, token_enc: null });
    expect((await request("/api/auth/link", await session("other-google"), { token })).status).toBe(403);
    const other = await createMember(env, { username: "Other", wechatNickname: "Other", status: "active" });
    const otherToken = await issueMemberToken(env, other.id);
    expect((await request("/api/auth/link", cookie, { token: otherToken })).status).toBe(409);
    expect((await request("/api/auth/link", cookie, { token: "wrong" })).status).toBe(403);
  });
  it("does not merge people by matching usernames and keeps disabled/deleted restrictions", async () => {
    const ctx = await setUpAdmin();
    const event = await createTestEvent(ctx);
    const m = await createMember(env, {
      username: "Alice",
      wechatNickname: "Alice",
      status: "inactive",
      googleSub: "google-alice",
    });
    const cookie = await session();
    expect((await request("/api/m/session/me", cookie)).status).toBe(200);
    expect((await request(`/api/m/session/events/${event.id}/signup`, cookie, { friends: [] })).status).toBe(400);
    expect(
      (await request("/api/auth/register", await session("other"), { username: "Alice", wechatNickname: "Alice" }))
        .status,
    ).toBe(409);
    // A member deleted before deletions released the account (still holding google_sub) no longer
    // opens anything, and the person can apply again as someone new.
    await env.DB.prepare("UPDATE members SET deleted_at = ? WHERE id = ?").bind(new Date().toISOString(), m.id).run();
    expect((await request("/api/m/session/me", cookie)).status).toBe(409);
    expect(await (await request("/api/auth/session", cookie)).json()).toMatchObject({
      hasMember: false,
      pending: false,
    });
    const again = await request("/api/auth/register", cookie, { username: "Again", wechatNickname: "Again" });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { id: string }).id).not.toBe(m.id);
  });
  it("lets a deleted member's Google account apply again for a new member number, keeping the old record", async () => {
    const ctx = await setUpAdmin();
    const old = await createMember(env, {
      username: "Carol",
      wechatNickname: "Carol",
      status: "active",
      googleSub: "google-carol",
      googleEmail: "carol@gmail.com",
    });
    expect((await ctx.admin.call(`${ctx.base}/members/${old.id}/deactivate`, {})).status).toBe(200);
    expect((await ctx.admin.call(`${ctx.base}/members/${old.id}/delete`, {})).status).toBe(200);
    const row = await env.DB.prepare("SELECT google_sub, google_email, deleted_at FROM members WHERE id = ?")
      .bind(old.id)
      .first<Record<string, string | null>>();
    expect(row).toMatchObject({ google_sub: null, google_email: null });
    expect(row!.deleted_at).not.toBeNull();

    const cookie = await session("google-carol");
    const res = await request("/api/auth/register", cookie, { username: "Carol2", wechatNickname: "Carol" });
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    expect(id).not.toBe(old.id);
    expect(Number(id.slice(1))).toBeGreaterThan(Number(old.id.slice(1)));
    expect((await ctx.admin.call(`${ctx.base}/members`)).data.pending).toEqual([
      expect.objectContaining({ id, googleEmail: "alice@gmail.com" }),
    ]);
  });
  it("revokes a session on logout", async () => {
    const cookie = await session();
    expect((await request("/api/auth/logout", cookie, {})).status).toBe(200);
    expect(((await (await request("/api/auth/session", cookie)).json()) as any).signedIn).toBe(false);
  });
  it("signs out on every device when asked, and nobody else", async () => {
    const signedIn = async (cookie: string) =>
      ((await (await request("/api/auth/session", cookie)).json()) as any).signedIn as boolean;
    const [phone, laptop, tablet] = [await session(), await session(), await session()];
    const bob = await session("google-bob", undefined, "bob@gmail.com");
    // An ordinary sign-out ends this browser's only.
    expect((await request("/api/auth/logout", tablet, {})).status).toBe(200);
    expect(await signedIn(laptop)).toBe(true);
    // 退出所有设备: every sign-in of the account.
    expect((await request("/api/auth/logout", phone, { everywhere: true })).status).toBe(200);
    expect(await signedIn(phone)).toBe(false);
    expect(await signedIn(laptop)).toBe(false);
    expect(await signedIn(bob)).toBe(true);
    // With no sign-in, or one already ended, it ends nothing.
    expect((await request("/api/auth/logout", phone, { everywhere: true })).status).toBe(200);
    expect((await request("/api/auth/logout", "", { everywhere: true })).status).toBe(200);
    expect(await signedIn(bob)).toBe(true);
  });
});

describe("Google login for the admin", () => {
  const jay = () => session("google-jay", undefined, "jay@gmail.com");
  async function bindJay() {
    const ctx = await setUpAdmin();
    const google = await jay();
    const res = await request(`${ctx.base}/settings/google/bind`, `${ctx.admin.cookie}; ${google}`, {});
    expect(res.status).toBe(200);
    return { ctx, google };
  }

  it("opens /admin/google only for the Google account bound to the Owner", async () => {
    await setUpAdmin();
    expect((await request("/api/admin/google/members")).status).toBe(401);
    const res = await request("/api/admin/google/members", await jay());
    expect(res.status).toBe(401);
    expect(((await res.json()) as any).error.code).toBe("google_admin_required");
  });

  it("binds the signed-in account from the admin page, then lets it in without link or password", async () => {
    const { ctx, google } = await bindJay();
    const members = await request("/api/admin/google/members", google);
    expect(members.status).toBe(200);
    expect(((await members.json()) as any).active[0]).toMatchObject({ isOwner: true });
    expect(await (await request("/api/auth/session", google)).json()).toMatchObject({ role: "owner", hasMember: true });
    expect(await (await request(`${ctx.base}/settings/google`, `${ctx.admin.cookie}; ${google}`)).json()).toMatchObject(
      {
        bound: "jay@gmail.com",
        current: { isOwner: true, holder: null },
      },
    );
    // The Owner's own sign-ups work through the same session.
    const e = await createTestEvent(ctx);
    expect((await request(`/api/admin/google/events/${e.id}/self-signup`, google, { friends: [] })).status).toBe(200);
    // Lax cookie: writes from another site are refused.
    expect(
      (await request(`/api/admin/google/events/${e.id}/self-cancel`, google, {}, "https://evil.example")).status,
    ).toBe(403);
    // Someone else's Google account still can't get in.
    expect((await request("/api/admin/google/members", await session("google-alice"))).status).toBe(401);
  });

  it("keeps one Google account to one person", async () => {
    const ctx = await setUpAdmin();
    await createMember(env, {
      username: "Alice",
      wechatNickname: "Alice",
      status: "active",
      googleSub: "google-alice",
      googleEmail: "alice@gmail.com",
    });
    const alice = await session("google-alice");
    const taken = await request(`${ctx.base}/settings/google/bind`, `${ctx.admin.cookie}; ${alice}`, {});
    expect(taken.status).toBe(409);
    expect(((await taken.json()) as any).error.message).toContain("Alice");
    expect(await (await request(`${ctx.base}/settings/google`, `${ctx.admin.cookie}; ${alice}`)).json()).toMatchObject({
      bound: null,
      current: { holder: "Alice" },
    });
    // Alice's account stays a member's: it doesn't open the admin page.
    expect((await request("/api/admin/google/members", alice)).status).toBe(401);

    expect((await request(`${ctx.base}/settings/google/bind`, `${ctx.admin.cookie}; ${await jay()}`, {})).status).toBe(
      200,
    );
    // Bound already: a second account needs an unbind first.
    expect(
      (await request(`${ctx.base}/settings/google/bind`, `${ctx.admin.cookie}; ${await session("google-other")}`, {}))
        .status,
    ).toBe(409);
  });

  it("refuses a Google account whose email another member holds", async () => {
    const ctx = await setUpAdmin();
    await createMember(env, { username: "Carol", wechatNickname: "Carol", status: "active", email: "Jay@Gmail.com" });
    const res = await request(`${ctx.base}/settings/google/bind`, `${ctx.admin.cookie}; ${await jay()}`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).error.code).toBe("email_taken");
    expect((await env.DB.prepare("SELECT google_sub FROM members WHERE is_owner = 1").first())?.google_sub).toBeNull();
  });

  it("unbinding shuts the Google way in; the link and password still work", async () => {
    const { ctx, google } = await bindJay();
    expect((await request("/api/admin/google/settings/google/unbind", google, {})).status).toBe(200);
    expect((await request("/api/admin/google/members", google)).status).toBe(401);
    expect((await request(`${ctx.base}/members`, ctx.admin.cookie)).status).toBe(200);
    expect(await (await request("/api/auth/session", google)).json()).toMatchObject({ role: "member" });
  });

  it("returns to the page that asked for Google, and only to this site's pages", async () => {
    for (const [next, landing] of <[string, string][]>[
      ["/admin/google", "/admin/google"],
      ["//evil.example/x", "/me"],
      ["https://evil.example", "/me"],
    ]) {
      const res = await request(`/api/auth/google?next=${encodeURIComponent(next)}`);
      const cookies = res.headers.getSetCookie().map((c) => c.split(";")[0]!);
      const url = new URL(res.headers.get("Location")!);
      const token = await new SignJWT({
        email: "jay@gmail.com",
        email_verified: true,
        nonce: url.searchParams.get("nonce"),
      })
        .setProtectedHeader({ alg: "RS256", kid: "google-test" })
        .setSubject("google-jay")
        .setIssuer("https://accounts.google.com")
        .setAudience("test-client")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
        String(input instanceof Request ? input.url : input).includes("certs")
          ? Response.json({ keys: [jwk] })
          : Response.json({ id_token: token }),
      );
      const back = await request(
        `/api/auth/google/callback?state=${url.searchParams.get("state")}&code=c`,
        cookies.join("; "),
      );
      expect(back.headers.get("Location")).toBe(landing);
      vi.restoreAllMocks();
    }
  });
});
