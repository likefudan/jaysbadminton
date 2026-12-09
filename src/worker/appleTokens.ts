import { importPKCS8, SignJWT } from "jose";
import { now } from "./db";
import type { Env } from "./env";
import { decryptToken, encryptToken } from "./lib/crypto";

/**
 * Apple asks an app that offers Sign in with Apple to revoke its access when the person deletes their
 * account (App Store 5.1.1(v)). Revoking needs a token from Apple, which a site only gets by trading the
 * one-time code from the sign-in for it, signed with the app's Sign in with Apple key. So: every Apple
 * sign-in trades its code and keeps the refresh token (encrypted), and eraseMember() revokes it.
 * Dormant until the key is set (APPLE_TEAM_ID, APPLE_KEY_ID vars + APPLE_SIGNIN_KEY secret).
 */
const APPLE = "https://appleid.apple.com";

/** An Apple ID that signed in bound to nobody uses 'apple:<sub>' in place of a Google account. */
export const APPLE_PREFIX = "apple:";

/** The Apple ID a member signs in with, if any. */
export const appleSubOf = (m: { apple_sub?: string | null; google_sub?: string | null }) =>
  m.apple_sub ?? (m.google_sub?.startsWith(APPLE_PREFIX) ? m.google_sub.slice(APPLE_PREFIX.length) : null);

export const appleRevokeReady = (env: Env) =>
  !!(env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_SIGNIN_KEY && env.APPLE_NATIVE_CLIENT_IDS && env.TOKEN_KEY);

/** The app's bundle ID: the first of APPLE_NATIVE_CLIENT_IDS. */
const clientId = (env: Env) => (env.APPLE_NATIVE_CLIENT_IDS ?? "").split(",")[0]!.trim();

/** Apple's "client secret": a short JWT signed with the .p8 key. */
async function clientSecret(env: Env): Promise<string> {
  const pem = env.APPLE_SIGNIN_KEY!.replace(/\\n/g, "\n").trim();
  const key = await importPKCS8(pem, "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: env.APPLE_KEY_ID! })
    .setIssuer(env.APPLE_TEAM_ID!)
    .setSubject(clientId(env))
    .setAudience(APPLE)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

const form = (fields: Record<string, string>) =>
  ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  }) satisfies RequestInit;

/**
 * Trades a sign-in's one-time code for a refresh token and keeps it for this Apple ID. Never fails the
 * sign-in: without a token the account can still be deleted, only Apple's side stays as it is.
 */
export async function keepAppleToken(env: Env, appleSub: string, code: unknown): Promise<void> {
  if (!appleRevokeReady(env) || typeof code !== "string" || !code || code.length > 2000) return;
  try {
    const res = await fetch(
      `${APPLE}/auth/token`,
      form({
        client_id: clientId(env),
        client_secret: await clientSecret(env),
        code,
        grant_type: "authorization_code",
      }),
    );
    const out = (await res.json().catch(() => ({}))) as { refresh_token?: string };
    if (!res.ok || !out.refresh_token) {
      console.warn(`apple token: ${res.status}`);
      return;
    }
    await env.DB.prepare(
      `INSERT INTO apple_tokens (apple_sub, refresh_enc, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(apple_sub) DO UPDATE SET refresh_enc = excluded.refresh_enc, updated_at = excluded.updated_at`,
    )
      .bind(appleSub, await encryptToken(out.refresh_token, env.TOKEN_KEY), now())
      .run();
  } catch (e) {
    console.warn("apple token failed", e);
  }
}

/**
 * Revokes the app's access to an Apple ID (deleting an account) and forgets the token. Best effort:
 * the deletion goes ahead even when Apple can't be reached. Apple then asks the person to allow the
 * app again on their next Apple sign-in, in any group.
 */
export async function revokeAppleToken(env: Env, appleSub: string | null): Promise<void> {
  if (!appleSub) return;
  const row = await env.DB.prepare("SELECT refresh_enc FROM apple_tokens WHERE apple_sub = ?")
    .bind(appleSub)
    .first<{ refresh_enc: string }>();
  if (!row) return;
  try {
    if (appleRevokeReady(env)) {
      const res = await fetch(
        `${APPLE}/auth/revoke`,
        form({
          client_id: clientId(env),
          client_secret: await clientSecret(env),
          token: await decryptToken(row.refresh_enc, env.TOKEN_KEY),
          token_type_hint: "refresh_token",
        }),
      );
      if (!res.ok) console.warn(`apple revoke: ${res.status}`);
    }
  } catch (e) {
    console.warn("apple revoke failed", e);
  }
  await env.DB.prepare("DELETE FROM apple_tokens WHERE apple_sub = ?").bind(appleSub).run();
}
