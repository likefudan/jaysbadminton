import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../src/worker/index";

/**
 * One sign-in for every group in the app (googleAuth.ts, POST /api/auth/app): the app signed in to
 * the 总入口 once, and opens a group's site with a note the 总入口 signed for that site.
 */
const ORIGIN = "https://jaysbadminton.test";
const HUB = "https://hub.test";
const site = { ...env, HUB_ORIGIN: HUB, SITE_ORIGIN: ORIGIN };

let key: CryptoKey, jwk: object;
beforeAll(async () => {
  const pair = await generateKeyPair("ES256", { extractable: true });
  key = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "hub-test", alg: "ES256", use: "sig" };
});
beforeEach(async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${HUB}/.well-known/jwks.json`) return Response.json({ keys: [jwk] });
    throw new Error(`unexpected fetch ${url}`);
  });
  await env.DB.prepare(
    `INSERT INTO members (id, username, wechat_nickname, status, requested_at, approved_at, google_sub, google_email, apple_sub)
     VALUES ('m-alice', 'Alice', 'alice', 'active', 'x', 'x', 'google-alice', 'alice@gmail.com', NULL),
            ('m-bob', 'Bob', 'bob', 'active', 'x', 'x', 'google-bob', 'bob@gmail.com', 'apple-bob')`,
  ).run();
});
afterEach(() => vi.restoreAllMocks());

type Opt = { aud?: string; iss?: string; iat?: number; key?: CryptoKey; jti?: string | null };
async function note(claims: Record<string, unknown>, o: Opt = {}) {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", kid: "hub-test" })
    .setIssuer(o.iss ?? HUB)
    .setAudience(o.aud ?? ORIGIN)
    .setIssuedAt(o.iat)
    .setExpirationTime("2m");
  if (o.jti !== null) jwt.setJti(o.jti ?? crypto.randomUUID());
  return jwt.sign(o.key ?? key);
}
const alice = { use: "signin", google: { sub: "google-alice", email: "alice@gmail.com" } };

const enter = (body: unknown, bindings: object = site, origin = ORIGIN) =>
  worker.fetch(
    new Request(`${ORIGIN}/api/auth/app`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    bindings as typeof env,
    {} as ExecutionContext,
  );
async function session(res: Response) {
  const cookie = res.headers.get("Set-Cookie")?.match(/jb_member=([^; ,]+)/)?.[0] ?? "";
  const s = await worker.fetch(
    new Request(`${ORIGIN}/api/auth/session`, { headers: { Cookie: cookie } }),
    site as typeof env,
    {} as ExecutionContext,
  );
  return (await s.json()) as { signedIn: boolean; email: string | null; hasMember: boolean; apple?: boolean };
}

describe("signing a group's page in with the app's account", () => {
  it("is off without the 总入口's address, and only this site's own page may ask", async () => {
    expect((await enter({ note: await note(alice) }, { ...site, HUB_ORIGIN: undefined })).status).toBe(404);
    expect((await enter({ note: await note(alice) }, site, "capacitor://localhost")).status).toBe(403);
  });

  it("signs a member in as their Google account", async () => {
    const res = await enter({ note: await note(alice) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, member: true });
    expect(await session(res)).toMatchObject({ signedIn: true, email: "alice@gmail.com", hasMember: true });
  });

  it("signs in a Google account nobody here holds, to apply to join", async () => {
    const res = await enter({
      note: await note({ use: "signin", google: { sub: "google-new", email: "new@gmail.com" } }),
    });
    expect(await res.json()).toEqual({ ok: true, member: false });
    expect(await session(res)).toMatchObject({ signedIn: true, email: "new@gmail.com", hasMember: false });
  });

  it("signs in the member an Apple ID is bound to, and an unknown Apple ID as itself", async () => {
    let res = await enter({
      note: await note({ use: "signin", apple: { sub: "apple-bob", email: "r@privaterelay.appleid.com" } }),
    });
    expect(await res.json()).toEqual({ ok: true, member: true });
    expect(await session(res)).toMatchObject({ signedIn: true, email: "bob@gmail.com", hasMember: true });
    res = await enter({
      note: await note({ use: "signin", apple: { sub: "apple-new", email: "n@privaterelay.appleid.com" } }),
    });
    expect(await res.json()).toEqual({ ok: true, member: false });
    expect(await session(res)).toMatchObject({ signedIn: true, hasMember: false, apple: true });
  });

  it("refuses anything the 总入口 didn't sign as a sign-in for this site just now", async () => {
    const refused = async (n: string) => {
      const res = await enter({ note: n });
      expect(res.status).toBe(401);
      expect(res.headers.get("Set-Cookie") ?? "").not.toContain("jb_member=");
    };
    await refused("nonsense");
    await refused(await note(alice, { aud: "https://other.test" }));
    await refused(await note(alice, { iss: "https://evil.test" }));
    await refused(await note(alice, { iat: Math.floor(Date.now() / 1000) - 600 }));
    await refused(await note(alice, { key: (await generateKeyPair("ES256")).privateKey }));
    await refused(await note(alice, { jti: null }));
    // A question to /api/hub/me is not a sign-in, whatever else it says.
    await refused(await note({ email: "alice@gmail.com", sub: "google-alice" }));
    await refused(await note({ ...alice, use: "ask" }));
    // One account, of one kind, and never an Apple ID dressed as a Google account.
    await refused(await note({ use: "signin" }));
    await refused(await note({ ...alice, apple: { sub: "apple-bob", email: "b@x.com" } }));
    await refused(await note({ use: "signin", google: { sub: "apple:apple-bob", email: "b@x.com" } }));
    await refused(await note({ use: "signin", google: { sub: "google-alice" } }));
  });

  it("doesn't answer the 总入口's questions with a sign-in note, and finds members by Apple ID", async () => {
    const ask = async (claims: Record<string, unknown>) => {
      const res = await worker.fetch(
        new Request(`${ORIGIN}/api/hub/me`, { headers: { Authorization: `Bearer ${await note(claims)}` } }),
        site as typeof env,
        {} as ExecutionContext,
      );
      return { status: res.status, data: (await res.json()) as { member?: { name: string } | null } };
    };
    expect((await ask({ ...alice, email: "alice@gmail.com" })).status).toBe(401);
    expect((await ask({ email: "r@privaterelay.appleid.com", apple: "apple-bob" })).data.member).toMatchObject({
      name: "Bob",
    });
    // By the Apple ID alone: an address a member holds doesn't make an Apple ID theirs.
    expect((await ask({ email: "alice@gmail.com", apple: "apple-stranger" })).data.member).toBeNull();
  });
});
