import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, decide, directory, groupBySlug } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { objectEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";

/**
 * One account, several ways in (src/worker/logins.ts, Ke Li 2026-12-25): an Apple ID and a Google account
 * of the same person are one account on Rally and in every group; two accounts that both hold something
 * are never made one.
 */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  GOOGLE_CLIENT_ID: "web-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  GOOGLE_NATIVE_CLIENT_IDS: "ios-client",
  APPLE_NATIVE_CLIENT_IDS: "dev.llmat.badminton",
} as unknown as Env;
const db = directory(env);
const G = "/g/ways-club";

type Answer = { status: number; data: any; cookie: string };
/** A request as one browser: `cookie` is its sign-in, and the answer's is the one it has from then on. */
async function ask(path: string, body?: unknown, cookie = ""): Promise<Answer> {
  const work: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(ORIGIN + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    site,
    { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
  );
  await Promise.all(work);
  return {
    status: res.status,
    data: (await res.json().catch(() => null)) as any,
    cookie: res.headers.get("Set-Cookie")?.match(/jb_member=[^; ,]+/)?.[0] ?? cookie,
  };
}
/** Signed in on the web with Google, as the sign-in itself would leave it. */
async function google(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  return `jb_member=${raw}`;
}

let googleKey: CryptoKey, appleKey: CryptoKey;
let googleJwk: object, appleJwk: object;
const HIDDEN = "xyz@privaterelay.appleid.com";
const appleToken = (sub: string, email = HIDDEN) =>
  new SignJWT({ email, email_verified: "true" })
    .setProtectedHeader({ alg: "RS256", kid: "a" })
    .setSubject(sub)
    .setIssuer("https://appleid.apple.com")
    .setAudience("dev.llmat.badminton")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(appleKey);
const googleToken = (name: string) =>
  new SignJWT({ email: `${name}@example.com`, email_verified: true })
    .setProtectedHeader({ alg: "RS256", kid: "g" })
    .setSubject(`sub-${name}`)
    .setIssuer("https://accounts.google.com")
    .setAudience("ios-client")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(googleKey);
/** Signs in with the phone's Apple sheet, on Rally's own address. */
const apple = async (sub: string, email?: string) =>
  ask("/api/auth/native/apple", { identityToken: await appleToken(sub, email) });

const accounts = async (sub: string) =>
  (await db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE sub = ?").bind(sub).first<{ n: number }>())!.n;
const loginOf = (sub: string) =>
  db
    .prepare(
      "SELECT a.sub FROM account_logins l JOIN accounts a ON a.id = l.account_id WHERE l.provider = 'apple' AND l.sub = ?",
    )
    .bind(sub)
    .first<string>("sub");
const group = async () => (await objectEnv(site, (await groupBySlug(db, "ways-club"))!.id))!;
const join = (name: string) => ({ username: name, wechatNickname: name, message: "", agreed: true });
/** Joining Kevin's group with its invite code of today. */
async function joins(name: string, cookie: string) {
  const { code } = (await ask("/api/groups/invite?group=ways-club", undefined, await google("kevin"))).data as {
    code: string;
  };
  return ask("/api/groups/invite/join", { code, ...join(name) }, cookie);
}

beforeAll(async () => {
  const g = await generateKeyPair("RS256", { extractable: true });
  const a = await generateKeyPair("RS256", { extractable: true });
  [googleKey, appleKey] = [g.privateKey, a.privateKey];
  googleJwk = { ...(await exportJWK(g.publicKey)), kid: "g", alg: "RS256", use: "sig" };
  appleJwk = { ...(await exportJWK(a.publicKey)), kid: "a", alg: "RS256", use: "sig" };
  // Kevin's group, which Lily is in too.
  const kevin = await accountFor(db, {
    provider: "google",
    sub: "sub-kevin",
    email: "kevin@example.com",
    name: "Kevin",
  });
  const form = { groupName: "登录方式羽毛球", place: "Sunnyvale", size: "10-30", intro: "每周六" };
  await decide(db, (await apply(db, kevin.id, form)).id, true, "boss@example.com");
  const made = await ask(
    "/api/groups/create",
    {
      name: "登录方式羽毛球",
      slug: "ways-club",
      theme: "court-coral",
      approval: false,
      username: "Kevin",
      password: "kevins-own-password",
    },
    await google("kevin"),
  );
  expect(made.status).toBe(200);
  expect((await joins("Lily", await google("lily"))).status).toBe(200);
});
beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [googleJwk] });
    if (url === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [appleJwk] });
    throw new Error(`unexpected fetch ${url}`);
  });
});
afterEach(() => vi.restoreAllMocks());

describe("登录方式: one account, several ways in", () => {
  it("an Apple ID with the Google account's own address is that account, without asking", async () => {
    const kevin = await apple("apple-kevin", "Kevin@Example.com");
    expect(kevin.data).toMatchObject({ ok: true });
    const me = (await ask("/api/groups", undefined, kevin.cookie)).data;
    expect(me).toMatchObject({ email: "kevin@example.com", ways: ["google", "apple"] });
    expect(me.groups).toMatchObject([{ slug: "ways-club", role: "owner" }]);
    expect(await loginOf("apple-kevin")).toBe("sub-kevin");
    expect(await accounts("apple-kevin")).toBe(0);
    // In the group too: Kevin, its Owner.
    expect((await ask(`${G}/api/auth/session`, undefined, kevin.cookie)).data).toMatchObject({
      hasMember: true,
      role: "owner",
      apple: false,
    });
    // 登录方式 shows both, the one the account was made with first.
    expect((await ask("/api/groups/logins", undefined, kevin.cookie)).data).toEqual({
      ways: [
        { provider: "google", email: "kevin@example.com", first: true },
        { provider: "apple", email: "kevin@example.com", first: false },
      ],
      can: { apple: true, google: true },
    });
  });

  it("a hidden address links nothing: asked, a Google sign-in makes the empty Apple account a way in", async () => {
    const first = await apple("apple-lily");
    let me = (await ask("/api/groups", undefined, first.cookie)).data;
    expect(me).toMatchObject({ ways: ["apple"], groups: [] });
    expect(await accounts("apple-lily")).toBe(1);

    const linked = await ask(
      "/api/groups/logins/link",
      { provider: "google", token: await googleToken("lily") },
      first.cookie,
    );
    expect(linked).toMatchObject({ status: 200, data: { ok: true, switched: true } });
    // This page is Lily's Google account now, and the sign-in as the Apple ID alone is over.
    me = (await ask("/api/groups", undefined, linked.cookie)).data;
    expect(me).toMatchObject({ email: "lily@example.com", ways: ["google", "apple"] });
    expect(me.groups).toMatchObject([{ slug: "ways-club" }]);
    expect(await accounts("apple-lily")).toBe(0);
    expect((await ask("/api/groups", undefined, first.cookie)).status).toBe(401);
    // Apple from now on is the same account; the address stays hidden on the page.
    const again = await apple("apple-lily");
    expect((await ask("/api/groups", undefined, again.cookie)).data.email).toBe("lily@example.com");
    expect((await ask("/api/groups/logins", undefined, again.cookie)).data.ways[1]).toEqual({
      provider: "apple",
      email: "",
      first: false,
    });
    expect((await ask(`${G}/api/auth/session`, undefined, again.cookie)).data).toMatchObject({ hasMember: true });
    // Linking it once more changes nothing; another Apple ID is refused, as one of a kind is enough.
    const same = { provider: "apple", token: await appleToken("apple-lily") };
    expect((await ask("/api/groups/logins/link", same, again.cookie)).data).toEqual({ ok: true, switched: false });
    const other = { provider: "apple", token: await appleToken("apple-lily-2") };
    expect((await ask("/api/groups/logins/link", other, again.cookie)).data.error.code).toBe("login_same_kind");
    // And nobody else can take it.
    const kevins = await ask("/api/groups/logins/link", same, await google("nora"));
    expect(kevins.data.error.code).toBe("login_taken");
  });

  it("two accounts that both hold something are not made one", async () => {
    // Nora joined the group with her Apple ID alone; her Google account applied to start a group.
    const nora = await apple("apple-nora");
    expect((await joins("Nora", nora.cookie)).status).toBe(200);
    const g = await accountFor(db, { provider: "google", sub: "sub-nora", email: "nora@example.com", name: "Nora" });
    await apply(db, g.id, { groupName: "诺拉的群", place: "San Jose", size: "1-10", intro: "周三" });

    const clash = await ask(
      "/api/groups/logins/link",
      { provider: "google", token: await googleToken("nora") },
      nora.cookie,
    );
    expect(clash.status).toBe(409);
    expect(clash.data.error).toEqual({ code: "accounts_clash", message: "" });
    // The other way round the page can say which group the Apple account is in.
    const back = await ask(
      "/api/groups/logins/link",
      { provider: "apple", token: await appleToken("apple-nora") },
      await google("nora"),
    );
    expect(back.data.error).toEqual({ code: "accounts_clash", message: "登录方式羽毛球" });
    expect([await accounts("apple-nora"), await accounts("sub-nora")]).toEqual([1, 1]);
    expect((await ask("/api/groups", undefined, nora.cookie)).data.ways).toEqual(["apple"]);
  });

  it("a Google account with nothing becomes a way in to an account made with Apple, also on the web", async () => {
    const nora = await apple("apple-nora");
    const linked = await ask(
      "/api/groups/logins/link",
      { provider: "google", token: await googleToken("nora-2") },
      nora.cookie,
    );
    expect(linked.data).toEqual({ ok: true, switched: false });
    expect((await ask("/api/groups", undefined, nora.cookie)).data.ways).toEqual(["apple", "google"]);
    // Google's own sheet in the app signs in as the Apple account, in its group too.
    const web = await ask("/api/auth/native/google", { idToken: await googleToken("nora-2") });
    expect((await ask(`${G}/api/auth/session`, undefined, web.cookie)).data).toMatchObject({
      hasMember: true,
      apple: true,
    });
  });

  it("解绑 takes a linked way off, never the one the account was made with, and it stays off", async () => {
    const kevin = await google("kevin");
    expect((await ask("/api/groups/logins/unlink", { provider: "google" }, kevin)).data.error.code).toBe("login_first");
    const off = await ask("/api/groups/logins/unlink", { provider: "apple" }, kevin);
    expect(off.data.ways).toEqual([{ provider: "google", email: "kevin@example.com", first: true }]);
    // The Apple ID is an account of its own again, empty, and its address doesn't link it straight back.
    const alone = await apple("apple-kevin", "kevin@example.com");
    expect((await ask("/api/groups", undefined, alone.cookie)).data).toMatchObject({ ways: ["apple"], groups: [] });
    expect(await loginOf("apple-kevin")).toBeNull();
    // Linked again by hand, it is.
    const again = { provider: "apple", token: await appleToken("apple-kevin", "kevin@example.com") };
    expect((await ask("/api/groups/logins/link", again, kevin)).data).toEqual({ ok: true, switched: false });
    expect(await loginOf("apple-kevin")).toBe("sub-kevin");
  });

  it("an Apple ID bound inside a group before this becomes a way in to that member's account", async () => {
    // As the app left it: Lily's member has the Apple ID, and the directory a copy of it as an account.
    const there = await group();
    await db.prepare("DELETE FROM account_logins WHERE sub = 'apple-lily'").run();
    await there.DB.prepare("UPDATE members SET apple_sub = 'apple-old' WHERE google_sub = 'sub-lily'").run();
    const copy = await accountFor(db, { provider: "apple", sub: "apple-old", email: "lily@example.com", name: "Lily" });
    await db
      .prepare(
        "INSERT INTO memberships (account_id, group_id, role, pending, joined_at) SELECT ?, id, 'member', 0, 'x' FROM groups WHERE slug = 'ways-club'",
      )
      .bind(copy.id)
      .run();
    // Any change in the group has it tell the directory who is in it: the copy goes, the way in comes.
    const lily = await google("lily");
    expect((await ask(`${G}/api/m/session/wechat`, { wechatNickname: "莉莉" }, lily)).status).toBe(200);
    expect(await accounts("apple-old")).toBe(0);
    expect(await loginOf("apple-old")).toBe("sub-lily");
    const signedIn = await apple("apple-old");
    expect((await ask("/api/groups", undefined, signedIn.cookie)).data).toMatchObject({
      email: "lily@example.com",
      ways: ["google", "apple"],
    });
    // Unlinked, the group lets go of it too, or its next word would link it again.
    await ask("/api/groups/logins/unlink", { provider: "apple" }, lily);
    expect(
      await there.DB.prepare("SELECT apple_sub FROM members WHERE google_sub = 'sub-lily'").first("apple_sub"),
    ).toBeNull();
  });
});
