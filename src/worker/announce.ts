// A word from who runs the website to every group's Owner, by email: a change of the terms, a planned
// stop, a new rule (the review of 2026-12-24, F6; Ke Li 2026-12-24 「只做给群主发公告」). Only the
// 超级管理员 sends one, with the 管理 PIN (routes/groups.ts), and what was said stays in 管理's record.
import { sendEmail } from "./approvalEmail";
import type { Env } from "./env";
import { superAdmin } from "./manage";
import { announceMail, toEach } from "./siteMail";

export const SUBJECT_MAX = 100;
export const TEXT_MAX = 4000;
/** The same title is not sent twice within this long: a second press, or a page sent again. */
const AGAIN_MINUTES = 10;

/** Who an announcement reaches: each Owner once, however many groups they have, stopped ones too. */
export async function ownerEmails(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT lower(a.email) AS email FROM groups g JOIN accounts a ON a.id = g.owner_id
       WHERE a.email LIKE '%_@_%' ORDER BY 1`,
    )
    .all<{ email: string }>();
  return results.map((r) => r.email);
}

/** The announcements sent so far, the latest first: what was said, and when. */
export async function announced(db: D1Database, limit = 10) {
  const { results } = await db
    .prepare("SELECT id, at, subject, detail AS text FROM manage_log WHERE what = 'announce' ORDER BY id DESC LIMIT ?")
    .bind(limit)
    .all<{ id: number; at: string; subject: string; text: string | null }>();
  return results;
}

export async function sentOfLate(db: D1Database, subject: string, at: number): Promise<boolean> {
  const since = new Date(at - AGAIN_MINUTES * 60_000).toISOString();
  return !!(await db
    .prepare("SELECT 1 FROM manage_log WHERE what = 'announce' AND subject = ? AND at > ? LIMIT 1")
    .bind(subject, since)
    .first());
}

/**
 * Sends it to every Owner, each in their language around the words as written, and to the sender,
 * who then sees what arrived. Answers how many it was for and how many went out. Sent while the
 * page waits: with some hundreds of Owners this wants a queue instead.
 */
export async function announce(
  env: Env,
  db: D1Database,
  subject: string,
  text: string,
  at = Date.now(),
): Promise<{ to: number; sent: number }> {
  const owners = await ownerEmails(db);
  const all = [...new Set([...owners, superAdmin(env)])].filter(Boolean);
  let sent = 0;
  await toEach(db, all, announceMail, { subject, text }, async (to, mail, i) => {
    if ((await sendEmail(env, { to, ...mail, key: `announce/${at}/${i}` })) === "sent" && owners.includes(to)) sent++;
  });
  return { to: owners.length, sent };
}
