import { MAINTAINER_CONTACT } from "../shared/contact";
import { sendEmail } from "./approvalEmail";
import { now } from "./db";
import { deviceLabel, deviceOf } from "./devices";
import type { Account } from "./directory";
import type { Env } from "./env";
import { badRequest, HttpError, str } from "./http";

/**
 * 问题反馈 under 我的 (Ke Li 2026-12-29, 「发邮件给我，网站不保存」): someone says what went wrong, and it
 * goes by email to the site maintainer, who answers by replying to it. With it, if they leave the switch
 * on, what their device says of itself (public/device.js), which they read on the page before sending.
 *
 * Nothing of what was written or attached is kept on the website: only a count per account and day, so that one
 * person can't fill the inbox. The privacy policy says so (问题反馈); change both together.
 */
export const FEEDBACK_MAX = 1000;
/** What a device says of itself is some twelve short lines; a long one is not from the page. */
export const FEEDBACK_DEVICE_MAX = 2000;
/**
 * One screenshot, if they add one (Ke Li 2026-12-30, 「服务器上不保存，只发邮件」): a JPEG the page shrank
 * (photo.ts, some 300 KB), as base64. It goes out as the email's attachment and is kept nowhere.
 */
export const FEEDBACK_SHOT_MAX = 2_000_000;
export const FEEDBACK_A_DAY = 5;
export const feedbackKey = (accountId: string) => `feedback_day:${accountId}`;

/** Counts of earlier days say nothing any more (also each night, tidy.ts). */
export const forgetFeedbackDays = (db: D1Database) =>
  db
    .prepare("DELETE FROM site_settings WHERE key LIKE 'feedback_day:%' AND substr(value, 1, 10) < ?")
    .bind(now().slice(0, 10));

export async function feedback(
  env: Env,
  db: D1Database,
  account: Account,
  input: { text?: unknown; device?: unknown; screenshot?: unknown },
  userAgent: string | null | undefined,
): Promise<void> {
  const text = str(input.text).trim();
  if (!text) throw badRequest("请写下遇到了什么问题");
  if (text.length > FEEDBACK_MAX) throw badRequest(`请不要超过 ${FEEDBACK_MAX} 个字`);
  const device = str(input.device).trim();
  if (device.length > FEEDBACK_DEVICE_MAX) throw badRequest("设备信息太长了");
  const shot = str(input.screenshot);
  if (shot.length > FEEDBACK_SHOT_MAX) throw badRequest("截图太大了，请换一张");
  // Only what the page makes: a JPEG in base64, nothing else to pass on by email.
  if (shot && !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(shot)) throw badRequest("截图读不出来，请换一张");
  const day = now().slice(0, 10);
  const [, counted] = await db.batch<{ value: string }>([
    forgetFeedbackDays(db),
    db
      .prepare(
        `INSERT INTO site_settings (key, value) VALUES (?1, ?2 || ':1')
         ON CONFLICT (key) DO UPDATE SET value = ?2 || ':' ||
           (CASE WHEN substr(value, 1, 10) = ?2 THEN CAST(substr(value, 12) AS INTEGER) + 1 ELSE 1 END)
         RETURNING value`,
      )
      .bind(feedbackKey(account.id), day),
  ]);
  if (Number((counted?.results[0]?.value ?? "").slice(11)) > FEEDBACK_A_DAY)
    throw badRequest(`今天反馈的次数已满，请明天再试，或者写邮件给网站维护者：${MAINTAINER_CONTACT}`);
  const { results: groups } = await db
    .prepare(
      `SELECT g.name FROM memberships m JOIN groups g ON g.id = m.group_id
       WHERE m.account_id = ? AND m.pending = 0 AND m.has_left = 0 ORDER BY g.name`,
    )
    .bind(account.id)
    .all<{ name: string }>();
  // The kind of device, as 管理 › 系统和浏览器 names it, only when they chose to send their device along.
  const kind = device ? deviceOf(userAgent) : null;
  const mail = {
    subject: `【问题反馈】${kind ? deviceLabel(kind) : account.name}`,
    text: [
      `${account.name}（${account.email}）在 Rally约球 反馈：`,
      "",
      text,
      "",
      device ? `设备信息：\n${kind ? `${deviceLabel(kind)}\n` : ""}${device}` : "没有附设备信息。",
      "",
      `加入的群：${groups.map((g) => g.name).join("、") || "没有"}`,
      shot ? "附了一张截图。" : "没有附截图。",
      "",
      "直接回复这封邮件，就是回复给反馈的人。网站没有保存这条反馈。",
    ].join("\n"),
  };
  const sent = await sendEmail(env, {
    to: MAINTAINER_CONTACT,
    replyTo: account.email,
    ...(shot && { attachments: [{ filename: "screenshot.jpg", content: shot }] }),
    ...mail,
    key: `feedback/${account.id}/${Date.now()}`,
  });
  // Said so when it went nowhere: feedback that reached nobody must not look sent.
  if (sent !== "sent")
    throw new HttpError(503, "not_sent", `反馈没有发出去，请直接写邮件给网站维护者：${MAINTAINER_CONTACT}`);
}
