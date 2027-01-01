// What becomes of a group that stays stopped (Ke Li 2026-12-24: 停用满 90 天，你确认后删). Its Owner is
// told to take the data along when it is stopped, and again 30 and 7 days before the 90 days are up.
// After that it waits in 管理 for the 超级管理员, and is deleted only when they say so: every row of its
// database, its backups and everyone's place in it. Its 群号 and number are never given to another group.
import { dropGroupNoticeFiles } from "./notices";
import { MAINTAINER_CONTACT } from "../shared/contact";
import { KEPT_DAYS, keptUntil, REMINDERS } from "../shared/groupEnd";
import { sendEmail, site } from "./approvalEmail";
import { now } from "./db";
import { directory, type Group, noteMembers } from "./directory";
import type { Env } from "./env";
import { type BackupEnv, backupsOn } from "./groupBackup";
import { HttpError } from "./http";
import { forgetGroup } from "./knownGroups";
import { deletedMail, endingMail, langOf } from "./siteMail";

const LAST = REMINDERS[REMINDERS.length - 1]!;
const DAY_MS = 86_400_000;

type Stopped = Pick<Group, "suspended_at" | "end_told" | "end_told_at">;

/**
 * Where a stopped group stands: the day it can be deleted from, how many days are left, and whether it
 * can be now. It can once the 90 days are over and its Owner had the last reminder a week ago, so a
 * reminder that went out late (the cron was down, the rule is newer than the stop) still gives the week.
 */
export function endOf(g: Stopped, at = new Date()): { on: string; daysLeft: number; ready: boolean } | null {
  if (!g.suspended_at) return null;
  const on = keptUntil(g.suspended_at);
  const daysLeft = Math.max(0, Math.ceil((Date.parse(on) - at.getTime()) / DAY_MS));
  const told = g.end_told === String(LAST) && !!g.end_told_at;
  return {
    on,
    daysLeft,
    ready: daysLeft === 0 && told && Date.parse(g.end_told_at!) <= at.getTime() - LAST * DAY_MS,
  };
}

/** Of the directory's rows: the groups that can be deleted now. */
const READY = `suspended_at IS NOT NULL AND suspended_at <= ?1 AND end_told = '${LAST}' AND end_told_at <= ?2`;
const readyAt = (at: Date) => [
  new Date(at.getTime() - KEPT_DAYS * DAY_MS).toISOString(),
  new Date(at.getTime() - LAST * DAY_MS).toISOString(),
];

/** The groups that wait for the 超级管理员 to delete them. */
export async function readyToDelete(db: D1Database, at = new Date()) {
  const { results } = await db
    .prepare(`SELECT slug, name, suspended_at FROM groups WHERE ${READY} ORDER BY suspended_at LIMIT 50`)
    .bind(...readyAt(at))
    .all<{ slug: string; name: string; suspended_at: string }>();
  return results.map((g) => ({ slug: g.slug, name: g.name, stoppedAt: g.suspended_at }));
}
export const readyCount = async (db: D1Database, at = new Date()): Promise<number> =>
  (await db
    .prepare(`SELECT COUNT(*) AS n FROM groups WHERE ${READY}`)
    .bind(...readyAt(at))
    .first<number>("n")) ?? 0;

/**
 * From the cron: reminds the Owners whose stopped group has 30 days left, and again with 7. One reminder
 * for each group a run, the later one alone where both are due. A group with no Owner to write to is
 * marked the same, so that it comes to 管理 like the others.
 */
export async function remindOwners(env: Env, at = new Date()): Promise<number> {
  const db = directory(env);
  const due = (days: number) => new Date(at.getTime() - (KEPT_DAYS - days) * DAY_MS).toISOString();
  const { results } = await db
    .prepare(
      `SELECT g.id, g.slug, g.name, g.suspended_at, g.end_told, a.email FROM groups g
         LEFT JOIN accounts a ON a.id = g.owner_id
       WHERE g.suspended_at IS NOT NULL AND g.suspended_at <= ?1
         AND (g.end_told IS NULL OR (g.end_told != '${LAST}' AND g.suspended_at <= ?2))
       ORDER BY g.suspended_at LIMIT 50`,
    )
    .bind(due(REMINDERS[0]), due(LAST))
    .all<{
      id: string;
      slug: string;
      name: string;
      suspended_at: string;
      end_told: string | null;
      email: string | null;
    }>();
  let sent = 0;
  for (const g of results) {
    const days = g.suspended_at <= due(LAST) ? LAST : REMINDERS[0];
    // Marked first, and only once: two cron runs at the same moment send one reminder.
    const mine = await db
      .prepare("UPDATE groups SET end_told = ?, end_told_at = ? WHERE id = ? AND end_told IS ? AND suspended_at = ?")
      .bind(String(days), at.toISOString(), g.id, g.end_told, g.suspended_at)
      .run();
    if (!mine.meta.changes || !g.email) continue;
    // The day it says: when the 90 days are up, and never less than a week after the last reminder.
    const week = days === LAST ? at.getTime() + LAST * DAY_MS : 0;
    const on = new Date(Math.max(Date.parse(keptUntil(g.suspended_at)), week));
    const mail = endingMail[await langOf(db, g.email)]({
      group: g.name,
      days: Math.ceil((on.getTime() - at.getTime()) / DAY_MS),
      on: on.toISOString().slice(0, 10),
      contact: MAINTAINER_CONTACT,
      link: site(env, `/g/${g.slug}/`),
    });
    await sendEmail(env, { to: g.email, ...mail, key: `group-end/${g.id}/${g.suspended_at}/${days}` }).catch((e) =>
      console.error("reminding a stopped group's Owner failed:", e),
    );
    sent++;
  }
  return sent;
}

/**
 * Deletes a group for good. Its data first (the database, then the backups), the directory last, so that
 * one that failed halfway is still there, stopped, to be deleted again. Answers whom to tell.
 */
export async function deleteGroup(
  env: Env,
  slug: string,
  at = new Date(),
): Promise<{ name: string; owner: string | null }> {
  if (!backupsOn(env)) throw new HttpError(400, "bad_request", "这个网站不能删除群");
  const site: BackupEnv = env;
  const db = directory(site);
  const g = await db.prepare("SELECT * FROM groups WHERE slug = ?").bind(slug).first<Group>();
  if (!g) throw new HttpError(404, "not_found", "找不到这个群");
  if (!endOf(g, at)?.ready) throw new HttpError(400, "bad_request", "这个群还不能删除");
  const owner = g.owner_id
    ? await db.prepare("SELECT email FROM accounts WHERE id = ?").bind(g.owner_id).first<string>("email")
    : null;
  // Every row and its weekly alarm. The object is not started again: nothing asks for it any more, and
  // one that starts makes its empty tables and a backup of them.
  await site.GROUPS.get(site.GROUPS.idFromName(g.id), { locationHint: "wnam" }).wipe();
  // Every backup of it: the bucket lists a thousand at a time.
  for (let cursor: string | undefined; ; ) {
    const page = await site.BACKUPS.list({ prefix: `${g.id}/`, cursor });
    if (page.objects.length) await site.BACKUPS.delete(page.objects.map((o) => o.key));
    if (!page.truncated) break;
    cursor = page.cursor;
  }
  // And the pictures of its 群通知 (notices.ts).
  if (env.PICTURES) await dropGroupNoticeFiles(env.PICTURES, g.id);
  // Everyone's place in it, so that who is in no other group is forgotten here; then the group itself,
  // which takes its chats, notes and waiting names along. What stays holds its 群号 and number.
  await noteMembers(db, g.id, { name: g.name, theme: g.theme, tag: g.tag, members: [] });
  await db.batch([
    db
      .prepare("INSERT OR REPLACE INTO deleted_groups (slug, number, deleted_at) VALUES (?, ?, ?)")
      .bind(g.slug, g.number, now()),
    db.prepare("DELETE FROM groups WHERE id = ?").bind(g.id),
  ]);
  forgetGroup(g);
  return { name: g.name, owner };
}

/** Tells the Owner it is gone, in their language. */
export async function tellDeleted(env: Env, group: { name: string; owner: string | null }): Promise<void> {
  if (!group.owner) return;
  const mail = deletedMail[await langOf(directory(env), group.owner)]({
    group: group.name,
    contact: MAINTAINER_CONTACT,
  });
  await sendEmail(env, { to: group.owner, ...mail, key: `group-deleted/${group.name}/${Date.now()}` });
}
