import { checkPin } from "../shared/rules";
import { sendEmail, site } from "./approvalEmail";
import { now } from "./db";
import type { Env } from "./env";
import { badRequest, HttpError } from "./http";
import { hashPassword, sha256, timingSafeEqual, verifyPassword } from "./lib/crypto";

/*
 * 管理 PIN (Ke Li 2026-12-24): what is dangerous in 管理 (stopping or opening a group, naming or removing
 * a 审核员 or 网站管理员, 全站设置) asks whoever does it for six digits of their own, and not again for a
 * quarter of an hour on that browser. A sign-in lasts a month and is the same for every group's pages, so
 * by itself it should not be enough for these. The PIN is set, and set anew when forgotten, with a code
 * sent to the address the role goes by: as the Owner's 安全 PIN in a group (passwordReset.ts), but one
 * per person and kept in the directory.
 */

export const CONFIRMED_MINUTES = 15;
const CODE_MINUTES = 15;
const CODE_TRIES = 5;
/** A new code at most this often. */
const AGAIN_MS = 60_000;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

interface Row {
  pin_hash: string | null;
  failures: number;
  locked_until: string | null;
  code_hash: string | null;
  code_until: string | null;
}

/** Who asks: the address their role goes by, and the sign-in they ask with. */
export interface Asker {
  email: string;
  /** member_sessions.id_hash of the browser's sign-in. */
  session: string;
}

const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

function newCode(): string {
  // 8 digits, every one as likely: values past the last whole block are drawn again.
  const one = new Uint32Array(1);
  do crypto.getRandomValues(one);
  while (one[0]! >= 4_200_000_000);
  return String(one[0]! % 100_000_000).padStart(8, "0");
}
const masked = (email: string) => email.replace(/^(.)[^@]*/, "$1***");

const rowOf = (db: D1Database, email: string) =>
  db
    .prepare("SELECT pin_hash, failures, locked_until, code_hash, code_until FROM manage_pins WHERE email = ?")
    .bind(email)
    .first<Row>();

/** Whether they have a PIN, and whether this sign-in gave it lately. */
export async function pinStatus(db: D1Database, who: Asker): Promise<{ set: boolean; confirmed: boolean }> {
  const [row, ok] = await Promise.all([
    rowOf(db, who.email),
    db
      .prepare("SELECT 1 FROM manage_confirmed WHERE session = ? AND email = ? AND until > ?")
      .bind(who.session, who.email, now())
      .first(),
  ]);
  return { set: !!row?.pin_hash, confirmed: !!ok };
}

/** Stops what is dangerous unless this sign-in gave the PIN in the last quarter of an hour. */
export async function pinConfirmed(db: D1Database, who: Asker): Promise<void> {
  const { set, confirmed } = await pinStatus(db, who);
  if (confirmed) return;
  if (!set) throw new HttpError(400, "pin_needed", "还没有设置管理 PIN，请先设置");
  throw new HttpError(401, "pin_required", "请输入管理 PIN");
}

const confirm = (db: D1Database, who: Asker) =>
  db.batch([
    db.prepare("DELETE FROM manage_confirmed WHERE until < ?").bind(now()),
    db
      .prepare(
        `INSERT INTO manage_confirmed (session, email, until) VALUES (?1, ?2, ?3)
         ON CONFLICT (session) DO UPDATE SET email = ?2, until = ?3`,
      )
      .bind(who.session, who.email, later(CONFIRMED_MINUTES)),
  ]);

/** Takes the PIN for this sign-in. Five wrong ones in a row and none is taken for a quarter of an hour. */
export async function givePin(env: Env, db: D1Database, who: Asker, pin: string): Promise<void> {
  const row = await rowOf(db, who.email);
  if (!row?.pin_hash) throw new HttpError(400, "pin_needed", "还没有设置管理 PIN，请先设置");
  if (row.locked_until && row.locked_until > now())
    throw new HttpError(429, "locked", "PIN 输错次数太多，请 15 分钟后再试，或者用邮箱验证码重新设置");
  // Counted before it is looked at, so tries made at once are each counted.
  const tried = await db
    .prepare(
      `UPDATE manage_pins SET failures = CASE WHEN locked_until IS NOT NULL THEN 1 ELSE failures + 1 END,
         locked_until = NULL WHERE email = ? RETURNING failures`,
    )
    .bind(who.email)
    .first<{ failures: number }>();
  const right = await verifyPassword(pin, row.pin_hash, env.TOKEN_KEY);
  if (!right) {
    if ((tried?.failures ?? 0) >= MAX_FAILURES)
      await db
        .prepare("UPDATE manage_pins SET locked_until = ? WHERE email = ?")
        .bind(later(LOCK_MINUTES), who.email)
        .run();
    throw new HttpError(401, "wrong_pin", "管理 PIN 不对");
  }
  await db.prepare("UPDATE manage_pins SET failures = 0, locked_until = NULL WHERE email = ?").bind(who.email).run();
  await confirm(db, who);
}

/** Emails them a code to set the PIN with. Resolves to where it went, partly hidden. */
export async function sendPinCode(env: Env, db: D1Database, who: Asker): Promise<string> {
  // One statement, so that two taps at once send one email.
  const sent = await db
    .prepare(
      `INSERT INTO manage_pins (email, code_sent) VALUES (?1, ?2)
       ON CONFLICT (email) DO UPDATE SET code_sent = ?2 WHERE code_sent IS NULL OR code_sent < ?3 RETURNING email`,
    )
    .bind(who.email, now(), new Date(Date.now() - AGAIN_MS).toISOString())
    .first();
  if (!sent) throw new HttpError(429, "too_soon", "刚发过验证码，请等一分钟再试");
  const code = newCode();
  const hash = await sha256(code);
  await db
    .prepare("UPDATE manage_pins SET code_hash = ?, code_until = ?, code_tries = 0 WHERE email = ?")
    .bind(hash, later(CODE_MINUTES), who.email)
    .run();
  const status = await sendEmail(env, {
    to: who.email,
    subject: "设置管理 PIN 的验证码",
    text: `你的验证码是 ${code}，${CODE_MINUTES} 分钟内有效。\n\n在「管理」（${site(env, "/groups/manage")}）里填上它，设一个新的管理 PIN：6 位数字，停用群、任命审核员、改全站设置这些操作要用它确认。不要把验证码告诉任何人。\n\n不是你本人操作的话，不用理会，PIN 不会改变。`,
    key: `manage-pin/${hash.slice(0, 32)}`,
  });
  if (status !== "sent") throw new HttpError(502, "email", "验证码没能发出，请稍后再试");
  return masked(who.email);
}

/** Sets the PIN with the code, which is good once; this sign-in then counts as having given it. */
export async function setPin(env: Env, db: D1Database, who: Asker, code: string, next: string): Promise<void> {
  const wrong = checkPin(next);
  if (wrong) throw badRequest("管理 PIN 是 6 位数字");
  // Each try is counted before the code is looked at.
  const tried = await db
    .prepare("UPDATE manage_pins SET code_tries = code_tries + 1 WHERE email = ? AND code_tries < ? RETURNING email")
    .bind(who.email, CODE_TRIES)
    .first();
  const row = await rowOf(db, who.email);
  if (!tried || !row?.code_hash || !row.code_until || row.code_until < now())
    throw badRequest("验证码已经失效，请重新发送");
  if (!timingSafeEqual(await sha256(code.replace(/\s/g, "")), row.code_hash)) throw badRequest("验证码不对");
  // Spent as it is used: of two at once, one sets the PIN.
  const mine = await db
    .prepare(
      `UPDATE manage_pins SET pin_hash = ?, code_hash = NULL, code_until = NULL, code_tries = 0,
         failures = 0, locked_until = NULL WHERE email = ? AND code_hash = ? RETURNING email`,
    )
    .bind(await hashPassword(next, env.TOKEN_KEY), who.email, row.code_hash)
    .first();
  if (!mine) throw badRequest("验证码已经失效，请重新发送");
  // A new PIN: whoever gave the old one on another browser gives the new one.
  await db.prepare("DELETE FROM manage_confirmed WHERE email = ?").bind(who.email).run();
  await confirm(db, who);
}

/** Drops the PIN of someone who no longer runs the website. */
export const forgetPin = (db: D1Database, email: string) =>
  db.batch([
    db.prepare("DELETE FROM manage_pins WHERE lower(email) = lower(?)").bind(email),
    db.prepare("DELETE FROM manage_confirmed WHERE lower(email) = lower(?)").bind(email),
  ]);
