import { sendEmail, site } from "./approvalEmail";
import { checkPassword, pinState, setPassword } from "./auth";
import { getSettings, now, setSetting } from "./db";
import type { Env } from "./env";
import { HttpError, badRequest } from "./http";
import { sha256, timingSafeEqual } from "./lib/crypto";

/*
 * 忘记群主密码 in a group under /g/, which has no website maintainer to ask: the Owner, signed in with
 * their account, gets a code at that account's email address and sets a new password with it. A phone
 * left signed in is not enough, the inbox is needed too. Websites of their own reset it with their
 * ADMIN_PASSWORD secret instead.
 *
 * In a group under /g/ that password is the 安全 PIN (Ke Li 2026-12-24): six digits that confirm what is
 * dangerous (收款账户, deleting for good) and nothing else, as its Owner signs in with their account. It
 * is not called a password, which would be taken for the way in. A group made in one step starts with
 * none, and its Owner sets the first one with the same code; a group that moved here goes on with the
 * password it had, as its PIN, until it is set anew.
 */

const MINUTES = 15;
const TRIES = 5;
/** A new code at most this often. */
const AGAIN_MS = 60_000;

function newCode(): string {
  // 8 digits, every one as likely: values past the last whole block are drawn again.
  const one = new Uint32Array(1);
  do crypto.getRandomValues(one);
  while (one[0]! >= 4_200_000_000);
  return String(one[0]! % 100_000_000).padStart(8, "0");
}

/** The address with most of it hidden, to say where to look. */
const masked = (email: string) => email.replace(/^(.)[^@]*/, "$1***");

function groupsOnly(env: Env): void {
  if (!env.GROUP) throw new HttpError(404, "not_found", "找不到这个地址");
}

/** Emails a code to the Owner. Resolves to where it went, partly hidden. */
export async function sendResetCode(env: Env): Promise<string> {
  groupsOnly(env);
  const owner = await env.DB.prepare("SELECT google_email FROM members WHERE is_owner = 1").first<{
    google_email: string | null;
  }>();
  if (!owner?.google_email) throw badRequest("你的账号没有邮箱，请联系网站维护者");
  // One statement, so that two taps at once send one email.
  const sent = await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('admin_reset_sent', ?1)
     ON CONFLICT (key) DO UPDATE SET value = ?1 WHERE value < ?2 RETURNING key`,
  )
    .bind(now(), new Date(Date.now() - AGAIN_MS).toISOString())
    .first();
  if (!sent) throw new HttpError(429, "too_soon", "刚发过验证码，请等一分钟再试");
  const code = newCode();
  const hash = await sha256(code);
  await env.DB.batch([
    setSetting(env.DB, "admin_reset_hash", hash),
    setSetting(env.DB, "admin_reset_until", new Date(Date.now() + MINUTES * 60_000).toISOString()),
    setSetting(env.DB, "admin_reset_tries", "0"),
  ]);
  const status = await sendEmail(env, {
    to: owner.google_email,
    subject: `设置安全 PIN 的验证码：${env.SITE_NAME ?? ""}`,
    text: `你的验证码是 ${code}，${MINUTES} 分钟内有效。\n\n在「${env.SITE_NAME ?? ""}」（${site(env, "/")}）里填上它，设一个新的安全 PIN：6 位数字，改收款账户、永久删除这些危险操作要用它确认。不要把验证码告诉任何人。\n\n不是你本人操作的话，不用理会，PIN 不会改变。`,
    key: `password-reset/${env.GROUP!.id}/${hash.slice(0, 32)}`,
  });
  if (status !== "sent") throw new HttpError(502, "email", "验证码没能发出，请稍后再试");
  return masked(owner.google_email);
}

/** Takes the code, which is good once. Each try is counted before the code is looked at. */
async function takeCode(env: Env, code: string): Promise<void> {
  groupsOnly(env);
  const tried = await env.DB.prepare(
    `UPDATE settings SET value = CAST(value AS INTEGER) + 1
     WHERE key = 'admin_reset_tries' AND CAST(value AS INTEGER) < ? RETURNING value`,
  )
    .bind(TRIES)
    .first();
  const s = await getSettings(env.DB, ["admin_reset_hash", "admin_reset_until"]);
  if (!tried || !s.admin_reset_hash || !s.admin_reset_until || s.admin_reset_until < now())
    throw badRequest("验证码已经失效，请重新发送");
  if (!timingSafeEqual(await sha256(code.replace(/\s/g, "")), s.admin_reset_hash)) throw badRequest("验证码不对");
  // Spent before it is used: of two at once, one sets the password.
  const mine = await env.DB.prepare("DELETE FROM settings WHERE key = 'admin_reset_hash' AND value = ? RETURNING key")
    .bind(s.admin_reset_hash)
    .first();
  if (!mine) throw badRequest("验证码已经失效，请重新发送");
  await env.DB.prepare("DELETE FROM settings WHERE key IN ('admin_reset_until', 'admin_reset_tries')").run();
}

/** Sets a new one with the code: in a group under /g/, where alone there is a code, its 安全 PIN. */
export async function resetPassword(env: Env, code: string, next: string): Promise<void> {
  await takeCode(env, code);
  await setPassword(env, next, !!env.GROUP);
  // The wrong guesses that led here no longer count.
  await env.DB.prepare("DELETE FROM settings WHERE key IN ('admin_login_locked_until', 'admin_login_failures')").run();
}

/**
 * Stops unless it is the Owner who asks for something dangerous: the 安全 PIN in a group under /g/ (which
 * says so when it has none yet), the 群主密码 on a website of its own.
 */
export async function ownerConfirms(env: Env, secret: string): Promise<void> {
  const pin = await pinState(env);
  if (pin === "none") throw new HttpError(400, "pin_needed", "还没有设置安全 PIN，请先设置");
  if (!(await checkPassword(env, secret)))
    throw new HttpError(401, "wrong_password", pin ? "安全 PIN 不对" : "群主密码不正确");
}
