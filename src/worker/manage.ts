import { now } from "./db";
import { ICON_COLORS, normalizeTheme, themeById } from "../shared/themes";
import { type Account, type Application, type Group, reviewers } from "./directory";
import type { Env } from "./env";
import { badRequest, HttpError, str } from "./http";

/*
 * 管理 in Rally (Ke Li 2026-12-24), out of the directory: what the 超级管理员 and the 审核员 see of
 * every group, their notes on groups, and the record of what they did. Only figures about a group as a
 * whole: no names of members but the Owner's, and nothing about money. Routes: routes/groups.ts.
 */

export const NOTE_MAX = 300;

export type ManageRole = "super" | "reviewer" | null;

export const superAdmin = (env: Env) => env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;

/** What the owner of a Google account with this email may do above the groups. */
export async function manageRole(env: Env, db: D1Database, email: string): Promise<ManageRole> {
  if (email === superAdmin(env)) return "super";
  return (await reviewers(db)).includes(email) ? "reviewer" : null;
}

/** How much waits for them: the number on Rally's 管理 tab. Only the 超级管理员 handles flagged groups. */
export async function waitingFor(db: D1Database, role: ManageRole): Promise<number> {
  if (!role) return 0;
  const flags =
    role === "super" ? " + (SELECT COUNT(*) FROM group_notes WHERE flagged = 1 AND handled_at IS NULL)" : "";
  return (
    (await db
      .prepare(`SELECT (SELECT COUNT(*) FROM applications WHERE status = 'pending')${flags} AS n`)
      .first<number>("n")) ?? 0
  );
}

/** The colour a group goes by in Rally: its icon's if it moved from a website of its own, else its look's. */
export const groupColor = (g: { theme: string; icon: string | null }) =>
  ICON_COLORS[g.icon ?? ""] ?? themeById(normalizeTheme(g.theme)).swatch[0];

/** The name an email signs in under, else the part before the @. */
const NAMED = (email: string) =>
  `COALESCE((SELECT name FROM accounts WHERE provider = 'google' AND email = ${email} LIMIT 1), substr(${email}, 1, instr(${email}, '@') - 1))`;

/** What someone wrote, or null for nothing. */
export function noteText(v: unknown): string | null {
  const s = str(v).trim();
  if ([...s].length > NOTE_MAX) throw badRequest(`最多写 ${NOTE_MAX} 个字`);
  return s || null;
}

export type Did =
  | "approve"
  | "reject"
  | "stop"
  | "resume"
  | "flag"
  | "note"
  | "handled"
  | "add_reviewer"
  | "remove_reviewer";

export const log = (db: D1Database, by: string, what: Did, subject: string, detail: string | null = null) =>
  db
    .prepare("INSERT INTO manage_log (at, by_email, what, subject, detail) VALUES (?, ?, ?, ?, ?)")
    .bind(now(), by, what, subject, detail)
    .run();

export async function logged(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT id, at, ${NAMED("by_email")} AS by, what, subject, detail FROM manage_log ORDER BY id DESC LIMIT 200`,
    )
    .all<{ id: number; at: string; by: string; what: Did; subject: string; detail: string | null }>();
  return results;
}

/** 管理's first page: what waits, and how much there is of everything. */
export async function overview(db: D1Database, by: string) {
  const [counts, flags] = await db.batch([
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM applications WHERE status = 'pending') AS pending,
           (SELECT MIN(applied_at) FROM applications WHERE status = 'pending') AS oldest,
           (SELECT COUNT(*) FROM applications WHERE decided_by = ?) AS decided,
           (SELECT COUNT(*) FROM groups) AS groups,
           (SELECT COUNT(*) FROM groups WHERE suspended_at IS NOT NULL) AS stopped,
           (SELECT COUNT(DISTINCT account_id) FROM memberships WHERE pending = 0) AS members,
           (SELECT COUNT(*) FROM reviewers) AS reviewers`,
      )
      .bind(by),
    db.prepare(
      `SELECT n.id, n.text, ${NAMED("n.by_email")} AS by, g.slug, g.name FROM group_notes n JOIN groups g ON g.id = n.group_id
       WHERE n.flagged = 1 AND n.handled_at IS NULL ORDER BY n.at LIMIT 50`,
    ),
  ]);
  return {
    ...(counts!.results[0] as {
      pending: number;
      oldest: string | null;
      decided: number;
      groups: number;
      stopped: number;
      members: number;
      reviewers: number;
    }),
    flags: flags!.results as { id: number; text: string; by: string; slug: string; name: string }[],
  };
}

export async function groupNamed(db: D1Database, slug: string): Promise<Group> {
  const g = await db.prepare("SELECT * FROM groups WHERE slug = ?").bind(slug).first<Group>();
  if (!g) throw new HttpError(404, "not_found", "找不到这个群");
  return g;
}

/** One group: the directory's own figures, how it came to be, and the notes on it. */
export async function groupDetail(db: D1Database, slug: string) {
  const g = await groupNamed(db, slug);
  const [facts, notes] = await db.batch([
    db
      .prepare(
        `SELECT a.name AS owner, a.email AS owner_email,
           (SELECT COUNT(*) FROM memberships m WHERE m.group_id = g.id AND m.pending = 0) AS members,
           (SELECT COUNT(*) FROM memberships m WHERE m.group_id = g.id AND m.role IN ('admin', 'organizer')) AS helpers,
           p.id AS application, p.decided_at, ${NAMED("p.decided_by")} AS decided_by,
           CASE WHEN g.suspended_by IS NOT NULL THEN ${NAMED("g.suspended_by")} END AS stopped_by, g.suspended_reason
         FROM groups g LEFT JOIN accounts a ON a.id = g.owner_id LEFT JOIN applications p ON p.group_id = g.id
         WHERE g.id = ?`,
      )
      .bind(g.id),
    db
      .prepare(
        `SELECT id, ${NAMED("by_email")} AS by, text, flagged, at, handled_at FROM group_notes
         WHERE group_id = ? ORDER BY id DESC LIMIT 50`,
      )
      .bind(g.id),
  ]);
  return {
    group: g,
    facts: facts!.results[0] as {
      owner: string | null;
      owner_email: string | null;
      members: number;
      helpers: number;
      application: number | null;
      decided_at: string | null;
      decided_by: string | null;
      stopped_by: string | null;
      suspended_reason: string | null;
    },
    notes: notes!.results as {
      id: number;
      by: string;
      text: string;
      flagged: number;
      at: string;
      handled_at: string | null;
    }[],
  };
}

export async function addNote(db: D1Database, g: Group, by: string, text: unknown, flagged: boolean): Promise<void> {
  const words = noteText(text);
  if (!words) throw badRequest(flagged ? "请写一下原因" : "请写点什么");
  await db
    .prepare("INSERT INTO group_notes (group_id, by_email, text, flagged, at) VALUES (?, ?, ?, ?, ?)")
    .bind(g.id, by, words, flagged ? 1 : 0, now())
    .run();
  await log(db, by, flagged ? "flag" : "note", g.name, words);
}

export async function handleNote(db: D1Database, id: number, by: string): Promise<void> {
  const done = await db
    .prepare(
      `UPDATE group_notes SET handled_at = ? WHERE id = ? AND flagged = 1 AND handled_at IS NULL
       RETURNING text, (SELECT name FROM groups WHERE id = group_id) AS name`,
    )
    .bind(now(), id)
    .first<{ text: string; name: string }>();
  if (!done) throw badRequest("这条标记已经处理过了，请刷新页面");
  await log(db, by, "handled", done.name, done.text);
}

/** The applications decided already, the latest first: everyone's, or one person's. */
export async function decidedApplications(db: D1Database, by: string | null) {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.group_name, p.status, p.decided_at, p.decision_note, a.name, ${NAMED("p.decided_by")} AS decider,
         g.slug FROM applications p JOIN accounts a ON a.id = p.account_id LEFT JOIN groups g ON g.id = p.group_id
       WHERE p.status != 'pending'${by ? " AND p.decided_by = ?" : ""} ORDER BY p.decided_at DESC, p.id DESC LIMIT 200`,
    )
    .bind(...(by ? [by] : []))
    .all<
      Pick<Application, "id" | "group_name" | "status" | "decided_at" | "decision_note"> & {
        name: string;
        decider: string | null;
        slug: string | null;
      }
    >();
  return results;
}

/** An application with what helps to decide it: how long its applicant has been here and what they did before. */
export async function applicationDetail(db: D1Database, id: number) {
  const a = await db
    .prepare(
      `SELECT p.*, a.name, a.email, a.created_at AS since, g.slug, CASE WHEN p.decided_by IS NOT NULL THEN ${NAMED("p.decided_by")} END AS decider,
         (SELECT COUNT(*) FROM memberships m WHERE m.account_id = a.id AND m.pending = 0) AS joined,
         (SELECT COUNT(*) FROM groups o WHERE o.owner_id = a.id) AS owns,
         (SELECT COUNT(*) FROM applications e WHERE e.account_id = a.id AND e.id < p.id) AS before,
         (SELECT COUNT(*) FROM applications e WHERE e.account_id = a.id AND e.id < p.id AND e.status = 'rejected') AS refused
       FROM applications p JOIN accounts a ON a.id = p.account_id LEFT JOIN groups g ON g.id = p.group_id WHERE p.id = ?`,
    )
    .bind(id)
    .first<
      Application &
        Pick<Account, "name" | "email"> & {
          since: string;
          slug: string | null;
          decider: string | null;
          joined: number;
          owns: number;
          before: number;
          refused: number;
        }
    >();
  if (!a) throw new HttpError(404, "not_found", "找不到这个申请");
  return a;
}

/** The 审核员, with what each has decided so far. */
export async function reviewerList(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT email, ${NAMED("r.email")} AS name, (SELECT COUNT(*) FROM applications WHERE decided_by = r.email) AS decided
       FROM reviewers r ORDER BY added_at, email`,
    )
    .all<{ email: string; name: string; decided: number }>();
  return results;
}
