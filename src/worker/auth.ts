import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context } from "hono";
import {
  decryptToken,
  encryptToken,
  hashPassword,
  hmac,
  passwordHashIsOld,
  randomToken,
  sha256,
  verifyPassword,
} from "./lib/crypto";
import { getSettings, now, setSetting } from "./db";
import type { Env } from "./env";
import { basePath } from "./groupEnv";
import { HttpError, invalidLink } from "./http";

export const SESSION_COOKIE = "jb_admin";
/**
 * The 安全 PIN of a group under /g/ (Ke Li 2026-12-24): "none" in a group made in one step (newGroup.ts)
 * until its Owner sets one with a code sent to their email (passwordReset.ts), "set" from then on. A
 * group that moved here has neither until it sets a PIN: it goes on with the 群主密码 of its old website.
 * The PIN confirms what is dangerous and never signs anyone in (`noPasswordSignIn`): six digits would
 * be a poor key to the door, and the Owner of such a group comes in with their account.
 */
export const OWNER_PIN = "admin_pin";
export type PinState = "none" | "set" | null;
export async function pinState(env: Env): Promise<PinState> {
  if (!env.GROUP) return null;
  const is = (await getSettings(env.DB, [OWNER_PIN]))[OWNER_PIN];
  return is === "none" || is === "set" ? is : null;
}
/** Stops a sign-in by password where what the group has is a PIN, or nothing yet. */
export async function noPasswordSignIn(env: Env): Promise<void> {
  if (await pinState(env)) throw new HttpError(403, "account_only", "这个群用账号登录，不用密码");
}
const SESSION_DAYS = 30;

/**
 * Makes the stored password follow the ADMIN_PASSWORD secret: when the secret changes (the
 * recovery path), the stored hash is replaced and every session is signed out. Password changes
 * made in the admin page are kept until the secret itself changes again.
 */
export async function syncEnvPassword(env: Env): Promise<void> {
  if (!env.ADMIN_PASSWORD || !env.TOKEN_KEY) throw new HttpError(500, "misconfigured", "系统尚未配置群主密码");
  const fp = await hmac(`admin-password:${env.ADMIN_PASSWORD}`, env.TOKEN_KEY);
  const s = await getSettings(env.DB, ["admin_password_env_fp"]);
  if (s.admin_password_env_fp === fp) return;
  await env.DB.batch([
    setSetting(env.DB, "admin_password_hash", await hashPassword(env.ADMIN_PASSWORD, env.TOKEN_KEY)),
    setSetting(env.DB, "admin_password_env_fp", fp),
    env.DB.prepare("DELETE FROM admin_sessions"),
  ]);
}

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

/**
 * Verifies the admin password. After 5 wrong attempts, all password checks are refused for
 * 15 minutes, which keeps the login and first-time setup forms from being brute-forced.
 *
 * Each attempt is counted with one atomic increment before the password is checked, so a burst
 * of parallel requests can't all read the same count and slip past the limit.
 */
export async function checkPassword(env: Env, password: string): Promise<boolean> {
  await syncEnvPassword(env);
  const s = await getSettings(env.DB, ["admin_password_hash", "admin_password_key_enc", "admin_login_locked_until"]);
  const lockedUntil = s.admin_login_locked_until;
  if (lockedUntil && lockedUntil > now()) throw locked();
  if (lockedUntil) {
    // The lock ran out: whichever request removes it starts the count again.
    const cleared = await env.DB.prepare(
      "DELETE FROM settings WHERE key = 'admin_login_locked_until' AND value = ? RETURNING key",
    )
      .bind(lockedUntil)
      .first();
    if (cleared) await setSetting(env.DB, "admin_login_failures", "0").run();
  }
  const attempt = await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('admin_login_failures', '1')
     ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value`,
  ).first<{ value: string }>();
  const n = Number(attempt!.value);
  if (n > MAX_FAILURES) {
    // Parallel attempts past the limit: refuse without checking, and make sure a lock exists
    // (the attempt that reached the limit normally sets it) so the count can start over later.
    await lock(env, "ON CONFLICT (key) DO NOTHING");
    throw locked();
  }
  // The password a group had on its own website (takePassword()), until it is used here once.
  const from = s.admin_password_key_enc ? await decryptToken(s.admin_password_key_enc, env.TOKEN_KEY) : null;
  const ok = !!s.admin_password_hash && (await verifyPassword(password, s.admin_password_hash, from ?? env.TOKEN_KEY));
  if (ok) {
    await setSetting(env.DB, "admin_login_failures", "0").run();
    // A hash from before the iterations went up is made again now that the password is at hand.
    // Only if it is still the one that was checked: a password changed meanwhile stays.
    if (from !== null || passwordHashIsOld(s.admin_password_hash!))
      await env.DB.batch([
        env.DB.prepare(
          `DELETE FROM settings WHERE key = 'admin_password_key_enc'
             AND EXISTS (SELECT 1 FROM settings WHERE key = 'admin_password_hash' AND value = ?)`,
        ).bind(s.admin_password_hash),
        env.DB.prepare("UPDATE settings SET value = ?1 WHERE key = 'admin_password_hash' AND value = ?2").bind(
          await hashPassword(password, env.TOKEN_KEY),
          s.admin_password_hash,
        ),
      ]);
    return true;
  }
  if (n === MAX_FAILURES) await lock(env, "ON CONFLICT (key) DO UPDATE SET value = excluded.value");
  return false;
}

function locked(): HttpError {
  return new HttpError(429, "locked", `密码错误次数过多，请 ${LOCK_MINUTES} 分钟后再试`);
}

async function lock(env: Env, onConflict: string): Promise<void> {
  const until = new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString();
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('admin_login_locked_until', ?) ${onConflict}`)
    .bind(until)
    .run();
}

/** `pin`: what is set is a group's 安全 PIN, not a password. */
export async function setPassword(env: Env, password: string, pin = false): Promise<void> {
  await env.DB.batch([
    setSetting(env.DB, "admin_password_hash", await hashPassword(password, env.TOKEN_KEY)),
    env.DB.prepare("DELETE FROM settings WHERE key = 'admin_password_key_enc'"),
    pin ? setSetting(env.DB, OWNER_PIN, "set") : env.DB.prepare(`DELETE FROM settings WHERE key = '${OWNER_PIN}'`),
    env.DB.prepare("DELETE FROM admin_sessions"),
  ]);
}

/**
 * A group that moved here (newGroup.ts) goes on with the 群主密码 of its old website: the hash as it was
 * there, and that website's key, which is part of it, encrypted for this group. Not once a password was
 * set here. Whether it did.
 */
export async function takePassword(env: Env, hash: string, keyEnc: string): Promise<boolean> {
  await syncEnvPassword(env); // or it would put its own over this one later
  const { admin_password_hash: here } = await getSettings(env.DB, ["admin_password_hash"]);
  if (!here || !(await verifyPassword(env.ADMIN_PASSWORD!, here, env.TOKEN_KEY))) return false;
  await decryptToken(keyEnc, env.TOKEN_KEY);
  await env.DB.batch([
    setSetting(env.DB, "admin_password_hash", hash),
    setSetting(env.DB, "admin_password_key_enc", keyEnc),
  ]);
  return true;
}

export async function adminLinkExists(env: Env): Promise<boolean> {
  const s = await getSettings(env.DB, ["admin_token_hash"]);
  return !!s.admin_token_hash;
}

/**
 * Creates (or replaces) the admin link token and returns the raw token. It is kept hashed (to
 * check links) and encrypted (so the Owner's Telegram can be sent the link again).
 */
export async function issueAdminToken(env: Env): Promise<string> {
  const token = randomToken();
  await env.DB.batch([
    setSetting(env.DB, "admin_token_hash", await sha256(token)),
    setSetting(env.DB, "admin_token_enc", await encryptToken(token, env.TOKEN_KEY)),
  ]);
  return token;
}

/**
 * The current admin link token, or a new one when the stored link can't be read back: it predates
 * encryption, or TOKEN_KEY has been replaced since.
 */
export async function currentAdminToken(env: Env): Promise<{ token: string; renewed: boolean }> {
  const s = await getSettings(env.DB, ["admin_token_hash", "admin_token_enc"]);
  if (s.admin_token_hash && s.admin_token_enc) {
    const token = await decryptToken(s.admin_token_enc, env.TOKEN_KEY).catch(() => null);
    if (token !== null && (await sha256(token)) === s.admin_token_hash) return { token, renewed: false };
  }
  return { token: await issueAdminToken(env), renewed: true };
}

export async function assertAdminToken(env: Env, token: string): Promise<void> {
  const s = await getSettings(env.DB, ["admin_token_hash"]);
  if (!s.admin_token_hash || s.admin_token_hash !== (await sha256(token))) throw invalidLink();
}

export async function startSession<E extends { Bindings: Env }>(c: Context<E>): Promise<void> {
  const raw = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(now()),
    c.env.DB.prepare("INSERT INTO admin_sessions (id_hash, created_at, expires_at) VALUES (?, ?, ?)").bind(
      await sha256(raw),
      now(),
      expires.toISOString(),
    ),
  ]);
  setCookie(c, SESSION_COOKIE, raw, {
    path: `${basePath(c.env)}/api/admin`,
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    expires,
  });
}

export async function hasSession<E extends { Bindings: Env }>(c: Context<E>): Promise<boolean> {
  const raw = getCookie(c, SESSION_COOKIE);
  if (!raw) return false;
  await syncEnvPassword(c.env);
  const row = await c.env.DB.prepare("SELECT 1 FROM admin_sessions WHERE id_hash = ? AND expires_at > ?")
    .bind(await sha256(raw), now())
    .first();
  return !!row;
}

export async function endSession<E extends { Bindings: Env }>(c: Context<E>): Promise<void> {
  const raw = getCookie(c, SESSION_COOKIE);
  if (raw)
    await c.env.DB.prepare("DELETE FROM admin_sessions WHERE id_hash = ?")
      .bind(await sha256(raw))
      .run();
  deleteCookie(c, SESSION_COOKIE, { path: `${basePath(c.env)}/api/admin` });
}
