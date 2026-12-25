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

/** An Owner an announcement is for, with the groups they have; `email` is "" where there is no address to write to. */
export type Owner = { email: string; groups: string };
/** What became of one email: "unknown" while the email service has not answered (or never did). */
export type Result = "sent" | "failed" | "unknown" | "none";

/**
 * Who an announcement is for: each Owner once, however many groups they have, stopped ones too. The
 * groups whose Owner has no usable address come last, each by itself with `email` "".
 */
export async function owners(db: D1Database): Promise<Owner[]> {
  const { results } = await db
    .prepare(
      `SELECT g.name, CASE WHEN a.email LIKE '%_@_%' THEN lower(a.email) ELSE '' END AS email
       FROM groups g LEFT JOIN accounts a ON a.id = g.owner_id ORDER BY g.created_at, g.id`,
    )
    .all<{ name: string; email: string }>();
  const byEmail = new Map<string, string[]>();
  const none: Owner[] = [];
  for (const g of results) {
    if (!g.email) none.push({ email: "", groups: g.name });
    else byEmail.set(g.email, [...(byEmail.get(g.email) ?? []), g.name]);
  }
  const reached = [...byEmail].map(([email, names]) => ({ email, groups: names.join("、") }));
  return [...reached.sort((x, y) => (x.email < y.email ? -1 : 1)), ...none];
}

/** Who one announcement went to, and whether each email went out: those not sent first. */
export async function announcedTo(db: D1Database, logId: number) {
  const { results } = await db
    .prepare(
      `SELECT email, groups, result FROM announce_to WHERE log_id = ?
       ORDER BY CASE result WHEN 'sent' THEN 1 ELSE 0 END, email, groups`,
    )
    .bind(logId)
    .all<Owner & { result: Result }>();
  return results;
}

/** The announcements sent so far, the latest first: what was said, and when. */
export async function announced(db: D1Database, limit = 10) {
  const { results } = await db
    .prepare(
      `SELECT id, at, subject, detail AS text,
              (SELECT count(*) FROM announce_to t WHERE t.log_id = manage_log.id) AS listed
       FROM manage_log WHERE what = 'announce' ORDER BY id DESC LIMIT ?`,
    )
    .bind(limit)
    .all<{ id: number; at: string; subject: string; text: string | null; listed: number }>();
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
 * who then sees what arrived. Who it is for is written down under the announcement's row in 管理's
 * record (`logId`) before the first email leaves, and each answer of the email service beside it:
 * "sent" says the service took the email, not that it was read. Answers how many it was for and how
 * many went out. Sent while the page waits: with some hundreds of Owners this wants a queue instead.
 */
export async function announce(
  env: Env,
  db: D1Database,
  logId: number,
  subject: string,
  text: string,
  at = Date.now(),
): Promise<{ to: number; sent: number; none: number }> {
  const all = await owners(db);
  const reached = all.filter((o) => o.email).map((o) => o.email);
  if (all.length)
    await db.batch(
      all.map((o) =>
        db
          .prepare("INSERT INTO announce_to (log_id, email, groups, result) VALUES (?, ?, ?, ?)")
          .bind(logId, o.email, o.groups, o.email ? "unknown" : "none"),
      ),
    );
  const copy = superAdmin(env);
  let sent = 0;
  await toEach(
    db,
    [...new Set([...reached, copy])].filter(Boolean),
    announceMail,
    { subject, text },
    async (to, mail, i) => {
      const result = (await sendEmail(env, { to, ...mail, key: `announce/${at}/${i}` })) === "sent" ? "sent" : "failed";
      if (!reached.includes(to)) return; // the sender's own copy
      if (result === "sent") sent++;
      await db
        .prepare("UPDATE announce_to SET result = ? WHERE log_id = ? AND email = ?")
        .bind(result, logId, to)
        .run()
        .catch((err) => console.error("noting who an announcement went to failed:", err));
    },
  );
  return { to: reached.length, sent, none: all.length - reached.length };
}
