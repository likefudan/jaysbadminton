import type { ApprovalEmailStatus } from "../shared/types";
import type { Env } from "./env";
import { now, setSetting } from "./db";
import { memberLink, requireMember, revealMemberToken, type MemberRow } from "./members";
import { memberLinkBase } from "./site";
import { type BotLang, bt } from "./botLang";
import { escapeHtml, sendToAdmins, sendToOwner } from "./telegram";

/**
 * 新成员申请: to the Owner and every admin (Ke Li 2026-10-15); sent once anyone got it. `joined`:
 * 入群不需要审核 already let them in, so the notice says so instead of asking for a review.
 */
export async function sendApplicationNotice(env: Env, m: MemberRow, joined = false): Promise<boolean> {
  const text = (l: BotLang) => {
    const lines = [
      bt(l, joined ? "新成员已入群（入群不需要审核）" : "新成员申请待审核"),
      bt(l, "用户名：{name}", { name: m.username }),
      bt(l, "昵称：{name}", { name: m.wechat_nickname }),
      m.google_email
        ? bt(l, "Google 邮箱：{email}", { email: m.google_email })
        : m.email
          ? bt(l, "邮箱：{email}", { email: m.email })
          : "",
      m.application_message ? bt(l, "留言：{message}", { message: m.application_message }) : "",
      bt(l, joined ? "不认识的话，可以在管理页「成员」里停用。" : "请在管理页「成员」处理。"),
    ];
    return escapeHtml(lines.filter(Boolean).join("\n"));
  };
  const [owner, admins] = await Promise.all([sendToOwner(env, text), sendToAdmins(env, text)]);
  return owner || admins;
}

export type SendResult = "sent" | "failed" | "not_configured";

/** `replyTo`: whom an answer goes to, when that is not the website; `attachments`: files in base64 (问题反馈, feedback.ts). */
type Mail = {
  to: string;
  subject: string;
  text: string;
  key: string;
  replyTo?: string;
  attachments?: { filename: string; content: string }[];
};

/** One plain-text email through Resend. Never logs credentials, addresses or provider responses. */
export async function sendEmail(env: Env, mail: Mail): Promise<SendResult> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return "not_configured";
  if (!(await underCap(env))) return "failed";
  const result = await post(env, mail);
  // For the check of all groups (groupCheck.ts): emails that stop going out show nowhere else.
  await noteMail(env.DB, result === "sent").catch((err) => console.error("noting an email failed:", err));
  return result;
}

/**
 * What one group may email in a day (UTC). Every group sends through the one account the website has,
 * so one that asks for codes over and over would use up what the others need (the review of
 * 2026-12-24, R5). A group's own days are a handful of emails: approvals, codes, appointments.
 */
export const GROUP_MAIL_A_DAY = 50;
/** Counts this email in the group's day; false once the day is full, which the check of all groups reports. */
async function underCap(env: Env): Promise<boolean> {
  if (!env.GROUP) return true; // the website's own emails
  const day = now().slice(0, 10);
  const counted = await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('mail_day', ?1 || ':1')
     ON CONFLICT (key) DO UPDATE SET value = ?1 || ':' ||
       (CASE WHEN substr(value, 1, 10) = ?1 THEN CAST(substr(value, 12) AS INTEGER) + 1 ELSE 1 END)
     RETURNING value`,
  )
    .bind(day)
    .first<string>("value");
  if (Number((counted ?? "").slice(11)) <= GROUP_MAIL_A_DAY) return true;
  console.warn("a group reached its emails for the day");
  await setSetting(env.DB, "mail_capped_at", now()).run();
  return false;
}

/** When the last email went out, when one last failed, how many failed in a row since one went, and when a day was full. */
export const MAIL_KEYS = ["mail_ok_at", "mail_failed_at", "mail_failures", "mail_capped_at"] as const;
const noteMail = (db: D1Database, ok: boolean) =>
  ok
    ? db.batch([setSetting(db, "mail_ok_at", now()), setSetting(db, "mail_failures", "0")])
    : db.batch([
        setSetting(db, "mail_failed_at", now()),
        db.prepare(
          `INSERT INTO settings (key, value) VALUES ('mail_failures', '1')
           ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`,
        ),
      ]);

/**
 * Who every email is from: Rally约球, the one app all groups are in (Ke Li 2026-12-29), at the address
 * EMAIL_FROM holds, whatever name that secret has beside it.
 */
export const MAIL_SENDER = "Rally约球";
export function mailFrom(configured: string): string {
  const address = (/<([^<>]+)>\s*$/.exec(configured)?.[1] ?? configured).trim();
  return `${MAIL_SENDER} <${address}>`;
}

async function post(env: Env, mail: Mail): Promise<SendResult> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": mail.key,
      },
      body: JSON.stringify({
        from: mailFrom(env.EMAIL_FROM ?? ""),
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        ...(mail.replyTo && { reply_to: mail.replyTo }),
        ...(mail.attachments && { attachments: mail.attachments }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export const site = (env: Env, path: string) => `${env.SITE_ORIGIN}${path}`;
export const SPAM_HINT = "如果没在收件箱里找到我们的邮件，请看一下垃圾邮件文件夹。";

/** The member's own link, written for someone who registered with email (or asked for it again). */
function linkEmailText(m: MemberRow, link: string, intro: string): string {
  return `${m.username}，你好！\n${intro}\n\n你的专属链接：\n${link}\n\n以后报名活动、查看账单都用这个链接，在微信里也能直接打开。请收藏好，不要转发给别人：拿到链接的人可以用你的身份报名。\n链接丢了的话，可以在网站的「登录 / 注册」页点「找回我的专属链接」。\n\n${SPAM_HINT}`;
}

/**
 * 审核通过的通知: Google applicants are told to sign in with Google; email applicants get their
 * link. Approval stands even if the email can't be sent; the admin can retry from 成员.
 */
/** `also`: lines about the events they asked to be signed up for when they applied (eventShares.ts). */
export async function sendApprovalEmail(env: Env, id: string, also = ""): Promise<ApprovalEmailStatus> {
  const m = await requireMember(env, id);
  if (m.status !== "active" || m.deleted_at || !m.approved_at) return "not_needed";
  const to = m.google_sub ? m.google_email : m.email;
  if (!to || (!m.google_sub && !m.token_enc)) return "not_needed";
  if (m.approval_email_sent_at) return "sent";
  const mail = m.google_sub
    ? {
        subject: "你的羽毛球社群申请已通过审核",
        text: `${m.username}，你好！\n你的入群申请已通过审核。\n${also ? `${also}\n` : ""}请使用申请时的 Google 账号登录，即可报名活动、查看自己的活动和账单。\n${site(env, "/login")}`,
      }
    : {
        subject: "你的羽毛球群专属链接",
        text: linkEmailText(
          m,
          memberLink(memberLinkBase(env), await revealMemberToken(env, m)),
          "你的入群申请已通过审核。",
        ),
      };
  const status = await sendEmail(env, { to, ...mail, key: `member-approval/${id}/${m.approved_at}` });
  await env.DB.prepare(
    "UPDATE members SET approval_email_status = ?, approval_email_sent_at = COALESCE(approval_email_sent_at, ?) WHERE id = ?",
  )
    .bind(status, status === "sent" ? now() : null, id)
    .run();
  return status;
}
