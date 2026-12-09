import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../src/worker/index";

/**
 * Sign in with Apple in the iPhone app (googleAuth.ts, POST /api/auth/native/apple and
 * /api/auth/apple/link): a member who joined with Google binds their Apple ID, and someone new can
 * sign in with Apple alone and apply to join.
 */
const ORIGIN = "https://jaysbadminton.test";
// No app IDs: wrangler.jsonc gives the bundle ID to every site, so the off case clears it.
const web = {
  ...env,
  GOOGLE_CLIENT_ID: "web-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  SITE_ORIGIN: ORIGIN,
  APPLE_NATIVE_CLIENT_IDS: "",
};
const withApps = { ...web, GOOGLE_NATIVE_CLIENT_IDS: "ios-client", APPLE_NATIVE_CLIENT_IDS: "dev.llmat.badminton" };

const call = (path: string, body: unknown, cookie = "", bindings: object = withApps, origin = ORIGIN) =>
  worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    }),
    bindings as typeof env,
    {} as ExecutionContext,
  );
const cookieOf = (res: Response) => res.headers.get("Set-Cookie")?.match(/jb_member=([^; ,]+)/)?.[0] ?? "";
async function session(cookie: string) {
  const s = await worker.fetch(
    new Request(`${ORIGIN}/api/auth/session`, { headers: { Cookie: cookie } }),
    web as typeof env,
    {} as ExecutionContext,
  );
  return (await s.json()) as { signedIn: boolean; email: string | null; hasMember: boolean };
}

let googleKey: CryptoKey, appleKey: CryptoKey;
let googleJwk: object, appleJwk: object;
beforeAll(async () => {
  const g = await generateKeyPair("RS256", { extractable: true });
  const a = await generateKeyPair("RS256", { extractable: true });
  googleKey = g.privateKey;
  appleKey = a.privateKey;
  googleJwk = { ...(await exportJWK(g.publicKey)), kid: "g", alg: "RS256", use: "sig" };
  appleJwk = { ...(await exportJWK(a.publicKey)), kid: "a", alg: "RS256", use: "sig" };
});
beforeEach(async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [googleJwk] });
    if (url === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [appleJwk] });
    throw new Error(`unexpected fetch ${url}`);
  });
  await env.DB.prepare(
    `INSERT INTO members (id, username, wechat_nickname, status, requested_at, approved_at, google_sub, google_email, google_picture)
     VALUES ('m-alice', 'Alice', 'alice', 'active', 'x', 'x', 'google-alice', 'alice@gmail.com', 'https://lh3.googleusercontent.com/a')`,
  ).run();
});
afterEach(() => vi.restoreAllMocks());

const appleToken = (o: { sub?: string; aud?: string; iat?: number; claims?: Record<string, unknown> } = {}) =>
  new SignJWT({ email: "xyz@privaterelay.appleid.com", email_verified: "true", ...o.claims })
    .setProtectedHeader({ alg: "RS256", kid: "a" })
    .setSubject(o.sub ?? "001234.apple-alice.0001")
    .setIssuer("https://appleid.apple.com")
    .setAudience(o.aud ?? "dev.llmat.badminton")
    .setIssuedAt(o.iat)
    .setExpirationTime("1h")
    .sign(appleKey);
const googleToken = (sub = "google-alice", email = "alice@gmail.com") =>
  new SignJWT({ email, email_verified: true })
    .setProtectedHeader({ alg: "RS256", kid: "g" })
    .setSubject(sub)
    .setIssuer("https://accounts.google.com")
    .setAudience("ios-client")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(googleKey);
const appleSubOf = async (id: string) =>
  (await env.DB.prepare("SELECT apple_sub FROM members WHERE id = ?").bind(id).first<{ apple_sub: string | null }>())
    ?.apple_sub ?? null;

describe("Sign in with Apple in the iPhone app", () => {
  it("is off until the app's bundle ID is set", async () => {
    const res = await call("/api/auth/native/apple", { identityToken: await appleToken() }, "", web);
    expect(res.status).toBe(404);
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });

  it("refuses tokens for another app, old, forged or from another site", async () => {
    const refused = async (token: string, origin?: string, status = 401) => {
      const res = await call("/api/auth/native/apple", { identityToken: token }, "", withApps, origin);
      expect(res.status).toBe(status);
      expect(res.headers.get("Set-Cookie")).toBeNull();
    };
    await refused(await appleToken({ aud: "com.someone.else" }));
    await refused(await appleToken({ iat: Math.floor(Date.now() / 1000) - 900 }));
    await refused(await googleToken());
    await refused("not-a-token");
    await refused(await appleToken(), "https://evil.example", 403);
  });

  it("an existing member binds Apple through a Google sign-in, then Apple alone signs them in", async () => {
    // Apple first: nobody yet, signed in as the Apple ID alone.
    const first = await call("/api/auth/native/apple", { identityToken: await appleToken() });
    expect(await first.json()).toEqual({ ok: true, member: false });
    const appleCookie = cookieOf(first);
    expect(await session(appleCookie)).toMatchObject({ signedIn: true, hasMember: false });
    // 「我已经是群成员」: Google sign-in with linkApple binds it.
    const google = await call(
      "/api/auth/native/google",
      { idToken: await googleToken(), linkApple: true },
      appleCookie,
    );
    expect(await google.json()).toEqual({ ok: true, appleLinked: true });
    expect(await appleSubOf("m-alice")).toBe("001234.apple-alice.0001");
    await env.DB.prepare(
      "UPDATE members SET google_picture = 'https://lh3.googleusercontent.com/a' WHERE id = 'm-alice'",
    ).run();
    // From then on Apple signs in as Alice, with her Google email; her Google picture stays.
    const again = await call("/api/auth/native/apple", { identityToken: await appleToken() });
    expect(await again.json()).toEqual({ ok: true, member: true });
    expect(await session(cookieOf(again))).toMatchObject({ signedIn: true, email: "alice@gmail.com", hasMember: true });
    const pic = await env.DB.prepare("SELECT google_picture FROM members WHERE id = 'm-alice'").first<{
      google_picture: string;
    }>();
    expect(pic?.google_picture).toBe("https://lh3.googleusercontent.com/a");
  });

  it("binds only when asked, and only an Apple ID nobody holds", async () => {
    const first = await call("/api/auth/native/apple", { identityToken: await appleToken() });
    const plain = await call("/api/auth/native/google", { idToken: await googleToken() }, cookieOf(first));
    expect(await plain.json()).toEqual({ ok: true });
    expect(await appleSubOf("m-alice")).toBeNull();
    // A Google sign-in with linkApple but no Apple session binds nothing.
    const none = await call("/api/auth/native/google", { idToken: await googleToken(), linkApple: true });
    expect(await none.json()).toEqual({ ok: true, appleLinked: false });
    expect(await appleSubOf("m-alice")).toBeNull();
  });

  it("someone new signs in with Apple alone and applies to join", async () => {
    const first = await call("/api/auth/native/apple", { identityToken: await appleToken({ sub: "009.new.1" }) });
    const cookie = cookieOf(first);
    const apply = await call("/api/auth/register", { username: "Bob", wechatNickname: "bob" }, cookie);
    expect(apply.status).toBe(200);
    const row = await env.DB.prepare("SELECT google_sub, google_email FROM members WHERE username = 'Bob'").first();
    expect(row).toEqual({ google_sub: "apple:009.new.1", google_email: "xyz@privaterelay.appleid.com" });
    // Their next Apple sign-in finds them.
    const again = await call("/api/auth/native/apple", { identityToken: await appleToken({ sub: "009.new.1" }) });
    expect(await again.json()).toEqual({ ok: true, member: true });
  });

  it("asks for an email when someone new withholds it", async () => {
    const res = await call("/api/auth/native/apple", {
      identityToken: await appleToken({ claims: { email: undefined } }),
    });
    expect(res.status).toBe(400);
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });

  it("a member signed in with Google binds the phone's Apple ID in 个人信息", async () => {
    const g = await call("/api/auth/native/google", { idToken: await googleToken() });
    const cookie = cookieOf(g);
    const link = await call("/api/auth/apple/link", { identityToken: await appleToken() }, cookie);
    expect(link.status).toBe(200);
    expect(await appleSubOf("m-alice")).toBe("001234.apple-alice.0001");
    // Another Apple ID now is refused; the same one again is fine.
    expect(
      (await call("/api/auth/apple/link", { identityToken: await appleToken({ sub: "777.other" }) }, cookie)).status,
    ).toBe(409);
    expect((await call("/api/auth/apple/link", { identityToken: await appleToken() }, cookie)).status).toBe(200);
    // Someone else can't take Alice's Apple ID.
    await env.DB.prepare(
      `INSERT INTO members (id, username, wechat_nickname, status, requested_at, google_sub, google_email)
       VALUES ('m-carol', 'Carol', 'carol', 'active', 'x', 'google-carol', 'carol@gmail.com')`,
    ).run();
    const c = cookieOf(
      await call("/api/auth/native/google", { idToken: await googleToken("google-carol", "carol@gmail.com") }),
    );
    expect((await call("/api/auth/apple/link", { identityToken: await appleToken() }, c)).status).toBe(409);
    expect(await appleSubOf("m-carol")).toBeNull();
  });
});
