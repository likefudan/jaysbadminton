import { env } from "cloudflare:workers";
import { exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eraseMember } from "../src/worker/erase";
import worker from "../src/worker/index";
import type { MemberRow } from "../src/worker/members";

/**
 * Deleting an account revokes the iPhone app's Sign in with Apple access (appleTokens.ts, App Store
 * 5.1.1(v)): each Apple sign-in trades its one-time code for a refresh token, kept encrypted, and
 * eraseMember() hands it back to Apple.
 */
const ORIGIN = "https://jaysbadminton.test";
const base = {
  ...env,
  GOOGLE_CLIENT_ID: "web-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  SITE_ORIGIN: ORIGIN,
  APPLE_NATIVE_CLIENT_IDS: "dev.llmat.badminton",
};
let ready: typeof env;

const call = (path: string, body: unknown, bindings: typeof env) =>
  worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    bindings,
    {} as ExecutionContext,
  );

let appleKey: CryptoKey, appleJwk: object, signPublic: CryptoKey;
let calls: { url: string; form: URLSearchParams }[];
beforeAll(async () => {
  const a = await generateKeyPair("RS256", { extractable: true });
  appleKey = a.privateKey;
  appleJwk = { ...(await exportJWK(a.publicKey)), kid: "a", alg: "RS256", use: "sig" };
  const s = await generateKeyPair("ES256", { extractable: true });
  signPublic = s.publicKey;
  ready = {
    ...base,
    APPLE_TEAM_ID: "TEAM123456",
    APPLE_KEY_ID: "KEY1234567",
    APPLE_SIGNIN_KEY: await exportPKCS8(s.privateKey),
  } as typeof env;
});
beforeEach(() => {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [appleJwk] });
    const form = new URLSearchParams(String(init?.body ?? ""));
    if (url === "https://appleid.apple.com/auth/token" || url === "https://appleid.apple.com/auth/revoke") {
      // The client secret is signed with the app's key, for this team and app.
      const { payload, protectedHeader } = await jwtVerify(form.get("client_secret")!, signPublic, {
        issuer: "TEAM123456",
        audience: "https://appleid.apple.com",
        subject: "dev.llmat.badminton",
      });
      expect(protectedHeader.kid).toBe("KEY1234567");
      expect(payload.exp).toBeDefined();
      expect(form.get("client_id")).toBe("dev.llmat.badminton");
      calls.push({ url, form });
      return url.endsWith("/token") ? Response.json({ refresh_token: `rt-${form.get("code")}` }) : new Response("");
    }
    throw new Error(`unexpected fetch ${url}`);
  });
});
afterEach(() => vi.restoreAllMocks());

const appleToken = (sub: string) =>
  new SignJWT({ email: "xyz@privaterelay.appleid.com", email_verified: "true" })
    .setProtectedHeader({ alg: "RS256", kid: "a" })
    .setSubject(sub)
    .setIssuer("https://appleid.apple.com")
    .setAudience("dev.llmat.badminton")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(appleKey);
const stored = async (sub: string) =>
  (
    await env.DB.prepare("SELECT refresh_enc FROM apple_tokens WHERE apple_sub = ?")
      .bind(sub)
      .first<{ refresh_enc: string }>()
  )?.refresh_enc ?? null;

describe("Revoking Sign in with Apple when an account is deleted", () => {
  it("keeps Apple's token encrypted at sign-in and revokes it when the member is deleted", async () => {
    await env.DB.prepare(
      `INSERT INTO members (id, username, wechat_nickname, status, requested_at, approved_at, google_sub, google_email, apple_sub)
       VALUES ('m-bob', 'Bob', 'bob', 'active', 'x', 'x', 'google-bob', 'bob@gmail.com', 'apple.bob')`,
    ).run();
    const res = await call(
      "/api/auth/native/apple",
      { identityToken: await appleToken("apple.bob"), authorizationCode: "code1" },
      ready,
    );
    expect(await res.json()).toEqual({ ok: true, member: true });
    expect(calls.map((c) => [c.url, c.form.get("grant_type"), c.form.get("code")])).toEqual([
      ["https://appleid.apple.com/auth/token", "authorization_code", "code1"],
    ]);
    const enc = await stored("apple.bob");
    expect(enc).toBeTruthy();
    expect(enc).not.toContain("rt-code1");

    const m = await env.DB.prepare("SELECT * FROM members WHERE id = 'm-bob'").first<MemberRow>();
    expect(await eraseMember(ready, m!)).toBe(true);
    const revoke = calls.at(-1)!;
    expect(revoke.url).toBe("https://appleid.apple.com/auth/revoke");
    expect(revoke.form.get("token")).toBe("rt-code1");
    expect(revoke.form.get("token_type_hint")).toBe("refresh_token");
    expect(await stored("apple.bob")).toBeNull();
  });

  it("revokes for someone who joined with Apple alone", async () => {
    await call(
      "/api/auth/native/apple",
      { identityToken: await appleToken("apple.new"), authorizationCode: "c2" },
      ready,
    );
    await env.DB.prepare(
      `INSERT INTO members (id, username, wechat_nickname, status, requested_at, approved_at, google_sub, google_email)
       VALUES ('m-new', 'New', 'new', 'active', 'x', 'x', 'apple:apple.new', 'xyz@privaterelay.appleid.com')`,
    ).run();
    const m = await env.DB.prepare("SELECT * FROM members WHERE id = 'm-new'").first<MemberRow>();
    await eraseMember(ready, m!);
    expect(calls.at(-1)?.form.get("token")).toBe("rt-c2");
    expect(await stored("apple.new")).toBeNull();
  });

  it("does nothing with Apple until the key is set, and deleting never waits on Apple", async () => {
    await call(
      "/api/auth/native/apple",
      { identityToken: await appleToken("apple.x"), authorizationCode: "c3" },
      base as typeof env,
    );
    expect(calls).toEqual([]);
    expect(await stored("apple.x")).toBeNull();

    // Apple down: the member is still deleted, and the token forgotten.
    await call(
      "/api/auth/native/apple",
      { identityToken: await appleToken("apple.y"), authorizationCode: "c4" },
      ready,
    );
    await env.DB.prepare(
      `INSERT INTO members (id, username, wechat_nickname, status, requested_at, approved_at, google_sub, google_email, apple_sub)
       VALUES ('m-y', 'Yan', 'yan', 'active', 'x', 'x', 'google-y', 'y@gmail.com', 'apple.y')`,
    ).run();
    vi.mocked(fetch).mockRejectedValue(new Error("down"));
    const m = await env.DB.prepare("SELECT * FROM members WHERE id = 'm-y'").first<MemberRow>();
    expect(await eraseMember(ready, m!)).toBe(true);
    expect(await stored("apple.y")).toBeNull();
  });
});
