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
const site = {
  ...env,
  HUB_ORIGIN: HUB,
  SITE_ORIGIN: ORIGIN,
  GOOGLE_CLIENT_ID: "web-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  APPLE_NATIVE_CLIENT_IDS: "dev.llmat.badminton",
};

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

const enter = (body: unknown, bindings: object = site, origin = ORIGIN, cookie = "") =>
  worker.fetch(
    new Request(`${ORIGIN}/api/auth/app`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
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

  it("takes a note once: shown again within its two minutes it signs nobody in", async () => {
    const once = await note(alice);
    expect((await enter({ note: once })).status).toBe(200);
    const again = await enter({ note: once });
    expect(again.status).toBe(401);
    expect(again.headers.get("Set-Cookie") ?? "").not.toContain("jb_member=");
    // Another note for the same account is another sign-in; and the numbers go when the notes have run out.
    expect((await enter({ note: await note(alice) })).status).toBe(200);
    const kept = () => env.DB.prepare("SELECT COUNT(*) AS n FROM oauth_states WHERE id_hash LIKE 'note:%'").first("n");
    expect(await kept()).toBe(2);
    await env.DB.prepare("UPDATE oauth_states SET expires_at = '2020-01-01T00:00:00.000Z'").run();
    expect((await enter({ note: await note(alice) })).status).toBe(200);
    expect(await kept()).toBe(1);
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

  it("leaves a member signed in by hand as they are when the app's account is nobody here", async () => {
    const mine = await enter({ note: await note(alice) });
    const cookie = mine.headers.get("Set-Cookie")!.match(/jb_member=([^; ,]+)/)![0];
    const stranger = { use: "signin", google: { sub: "google-new", email: "new@gmail.com" } };
    let res = await enter({ note: await note(stranger) }, site, ORIGIN, cookie);
    expect(await res.json()).toEqual({ ok: true, member: true, kept: true });
    expect(res.headers.get("Set-Cookie") ?? "").not.toContain("jb_member=");
    res = await enter(
      { note: await note({ use: "signin", apple: { sub: "apple-new", email: "n@privaterelay.appleid.com" } }) },
      site,
      ORIGIN,
      cookie,
    );
    expect(await res.json()).toEqual({ ok: true, member: true, kept: true });
    // An app account that is a member here takes over, as it is who the app is.
    res = await enter(
      { note: await note({ use: "signin", google: { sub: "google-bob", email: "bob@gmail.com" } }) },
      site,
      ORIGIN,
      cookie,
    );
    expect(await session(res)).toMatchObject({ email: "bob@gmail.com", hasMember: true });
  });

  it("signs in each kind of account only where the site itself does", async () => {
    const bob = { use: "signin", apple: { sub: "apple-bob", email: "r@privaterelay.appleid.com" } };
    expect((await enter({ note: await note(bob) }, { ...site, APPLE_NATIVE_CLIENT_IDS: "" })).status).toBe(401);
    expect((await enter({ note: await note(alice) }, { ...site, GOOGLE_CLIENT_ID: "" })).status).toBe(401);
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
    expect((await ask({ apple: "apple-bob" })).data.member).toMatchObject({ name: "Bob" });
    expect((await ask({ apple: "apple-stranger" })).data.member).toBeNull();
    // By the Apple ID alone: a question that also names an address, or names nobody, is refused.
    expect((await ask({ email: "alice@gmail.com", apple: "apple-stranger" })).status).toBe(401);
    expect((await ask({})).status).toBe(401);
  });
});

describe("coming from the 总入口 at the same address", () => {
  const beside = { ...site, HUB_ORIGIN: ORIGIN };
  const number = "n".repeat(32);
  const browser = async (n = number) =>
    [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(n)))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  const come = async (n: string, o: { cookie?: string; next?: string; bindings?: object } = {}) => {
    const query = new URLSearchParams({ note: n, next: o.next ?? "/me" });
    return worker.fetch(
      new Request(`${ORIGIN}/api/auth/hub?${query}`, {
        headers: { Cookie: o.cookie ?? `__Host-enter=${number}` },
        redirect: "manual",
      }),
      (o.bindings ?? beside) as typeof env,
      {} as ExecutionContext,
    );
  };
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ keys: [jwk] }));
  });
  const mine = async (claims: object = alice) => note({ ...claims, browser: await browser() }, { iss: ORIGIN });

  it("opens the page signed in, and a used note's cookie is gone", async () => {
    const res = await come(await mine(), { next: "/e/26-1105" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/e/26-1105");
    expect(res.headers.get("set-cookie")).toMatch(/__Host-enter=;/);
    expect(await session(res)).toMatchObject({ signedIn: true, email: "alice@gmail.com", hasMember: true });
  });

  it("signs in once by a note: the same link again, even with its cookie, only opens the page", async () => {
    const once = await mine();
    expect(await session(await come(once))).toMatchObject({ signedIn: true });
    const again = await come(once);
    expect(again.status).toBe(302);
    expect(again.headers.get("set-cookie") ?? "").not.toContain("jb_member=");
  });

  it("signs nobody in by a link from someone else, but still opens the page", async () => {
    const plain = async (res: Response) => {
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/me");
      expect(res.headers.get("set-cookie") ?? "").not.toContain("jb_member=");
    };
    await plain(await come(await mine(), { cookie: "" }));
    await plain(await come(await mine(), { cookie: "__Host-enter=another" }));
    await plain(await come(await note(alice, { iss: ORIGIN })));
    await plain(await come(await mine({ ...alice, use: "ask" })));
    await plain(await come("nonsense"));
    await plain(await come(await mine(), { next: "//evil.example", cookie: "" }));
    // Not where the 总入口 is at another address.
    await plain(await come(await note({ ...alice, browser: await browser() }), { bindings: site }));
  });

  it("keeps who is signed in already as the same account", async () => {
    const first = (await come(await mine())).headers.get("set-cookie")!.match(/jb_member=[^; ,]+/)![0];
    const again = await come(await mine(), { cookie: `__Host-enter=${number}; ${first}` });
    expect(again.headers.get("set-cookie")).not.toContain("jb_member=");
    // Another account signed in to the 总入口 since then: that one.
    const bob = await come(await mine({ use: "signin", google: { sub: "google-bob", email: "bob@gmail.com" } }), {
      cookie: `__Host-enter=${number}; ${first}`,
    });
    expect((await session(bob)).email).toBe("bob@gmail.com");
  });

  it("brings the account's Google picture, also to who was signed in long before (Ke Li 2026-12-28)", async () => {
    const PIC = "https://lh3.googleusercontent.com/a/alice=s96-c";
    const pictures = async () =>
      (
        await env.DB.prepare(
          "SELECT picture FROM member_sessions WHERE google_sub = 'google-alice' ORDER BY rowid",
        ).all<{ picture: string | null }>()
      ).results.map((r) => r.picture);
    // An old sign-in, from when the 总入口 said nothing of a picture: 头像 was empty.
    const first = (await come(await mine())).headers.get("set-cookie")!.match(/jb_member=[^; ,]+/)![0];
    expect(await pictures()).toEqual([null]);
    // The same browser comes by again, still signed in: no new sign-in, and the picture is there.
    const withPicture = { use: "signin", google: { ...alice.google, picture: PIC } };
    const again = await come(await mine(withPicture), { cookie: `__Host-enter=${number}; ${first}` });
    expect(again.headers.get("set-cookie")).not.toContain("jb_member=");
    expect(await pictures()).toEqual([PIC]);
    // Not any address: only Google's own picture hosts.
    await come(await mine({ use: "signin", google: { ...alice.google, picture: "https://evil.example/a.png" } }), {
      cookie: `__Host-enter=${number}; ${first}`,
    });
    expect(await pictures()).toEqual([PIC]);
    // Another browser signs in by a note without one: it has the picture her other sign-in knows.
    await come(await mine());
    expect(await pictures()).toEqual([PIC, PIC]);
  });

  it("signs out of the 总入口 too", async () => {
    const out = (bindings: object) =>
      worker.fetch(
        new Request(`${ORIGIN}/api/auth/logout`, { method: "POST", headers: { Origin: ORIGIN } }),
        bindings as typeof env,
        {} as ExecutionContext,
      );
    expect((await out(beside)).headers.get("set-cookie")).toMatch(/__Host-ops=;.*__Host-ops-sub=;/);
    expect((await out(site)).headers.get("set-cookie")).not.toContain("__Host-ops");
  });
});
