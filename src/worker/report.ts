import { MAINTAINER_CONTACT } from "../shared/contact";
import { sendEmail } from "./approvalEmail";
import { now } from "./db";
import type { Env } from "./env";
import { badRequest, HttpError, str } from "./http";
import type { MemberRow } from "./members";
import { siteTitle } from "./site";

/**
 * 举报 (Ke Li 2026-12-26, for the App Store's rule on what people write themselves: names, 昵称,
 * 头像, friends' names): a member says what is wrong, and it goes by email to the group's Owner and
 * to the site maintainer, who can change or remove it (管理 › 成员). About the group or its Owner
 * themselves it goes to the maintainer alone.
 *
 * Nothing of what was written is kept on the website, and the group's record doesn't say who reported:
 * only a count per member and day, so that one person can't fill those inboxes (deleted with the member).
 */
export const reportKey = (memberId: string) => `report_day:${memberId}`;
export const REPORT_ABOUT = {
  member: "成员的名字、昵称或头像",
  event: "活动或球场排队里的内容",
  group: "这个群或群主",
  other: "其他",
} as const;
export type ReportAbout = keyof typeof REPORT_ABOUT;
export const REPORT_MAX = 500;
/** One member's in a day: enough for a real problem, not for filling someone's inbox. */
export const REPORTS_A_DAY = 5;

export async function report(env: Env, m: MemberRow, aboutRaw: unknown, textRaw: unknown): Promise<void> {
  const about = str(aboutRaw) as ReportAbout;
  if (!Object.hasOwn(REPORT_ABOUT, about)) throw badRequest("请选择举报的是什么");
  const text = str(textRaw).trim();
  if (!text) throw badRequest("请写下哪里不合适");
  if (text.length > REPORT_MAX) throw badRequest(`举报内容请不要超过 ${REPORT_MAX} 个字`);
  // Counts of earlier days say nothing any more.
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'report_day:%' AND substr(value, 1, 10) < ?")
    .bind(now().slice(0, 10))
    .run();
  // Counted per member and day in the group's settings: who reported is in no list that the group's staff read.
  const day = now().slice(0, 10);
  const counted = await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES (?1, ?2 || ':1')
     ON CONFLICT (key) DO UPDATE SET value = ?2 || ':' ||
       (CASE WHEN substr(value, 1, 10) = ?2 THEN CAST(substr(value, 12) AS INTEGER) + 1 ELSE 1 END)
     RETURNING value`,
  )
    .bind(reportKey(m.id), day)
    .first<string>("value");
  if (Number((counted ?? "").slice(11)) > REPORTS_A_DAY)
    throw badRequest(`今天举报的次数已满，请明天再试，或者写邮件给网站维护者：${MAINTAINER_CONTACT}`);
  const owner = await env.DB.prepare(
    "SELECT id, google_email, email FROM members WHERE is_owner = 1 AND deleted_at IS NULL",
  ).first<{ id: string; google_email: string | null; email: string | null }>();
  const ownerMail = owner?.google_email || owner?.email || null;
  // Not to the Owner what is about the Owner, nor their own report back to them.
  const to = new Set([MAINTAINER_CONTACT]);
  if (ownerMail && about !== "group" && owner?.id !== m.id) to.add(ownerMail);
  const group = await siteTitle(env);
  const mail = {
    subject: `【举报】${group}：${REPORT_ABOUT[about]}`,
    text: [
      `${group} 的成员 ${m.username}（${m.id}）举报了：${REPORT_ABOUT[about]}`,
      "",
      text,
      "",
      "请尽快查看。成员的名字、昵称和头像，群主和管理员可以在「管理」›「成员」里修改、停用或删除成员。",
      about === "group" ? "这封只发给了网站维护者。" : "这封发给了群主和网站维护者。",
    ].join("\n"),
  };
  const at = Date.now();
  const sent = await Promise.all(
    [...to].map((address, i) => sendEmail(env, { to: address, ...mail, key: `report/${m.id}/${at}/${i}` })),
  );
  // Said so when it reached nobody: a report that went nowhere must not look sent.
  if (!sent.includes("sent"))
    throw new HttpError(503, "not_sent", `举报没有发出去，请直接写邮件给网站维护者：${MAINTAINER_CONTACT}`);
}
