import type { AiPrices } from "../shared/ai";
import { now } from "./db";
import { type AiMonth, activityOf, type Figures, rising, spentOn } from "../shared/figures";
import { toLocal } from "../shared/time";
import { ICON_COLORS, normalizeSiteTheme, themeById } from "../shared/themes";
import { type Account, allGroups, type Application, type Group, namedAs } from "./directory";
import type { Env } from "./env";
import { readyCount } from "./groupEnd";
import { badRequest, HttpError, str } from "./http";
import { pricesOf } from "./siteSettings";
import { SITE_TZ } from "./zone";

/*
 * 管理 in Rally (Ke Li 2026-12-24), out of the directory: what the 超级管理员 and the 审核员 see of
 * every group, their notes on groups, and the record of what they did. Only figures about a group as a
 * whole: no names of members but the Owner's, and nothing about money. Routes: routes/groups.ts.
 */

export const NOTE_MAX = 300;

/**
 * Above the groups: the 超级管理员 (one, in the configuration), who alone names the others and reads the
 * record; a 网站管理员 (Ke Li 2026-12-24), who is a 审核员 and also changes 全站设置 and stops a group or
 * opens it again; a 审核员. None of them deletes anything.
 */
export type ManageRole = "super" | "admin" | "reviewer" | null;
/** Who runs the website: 全站设置, stopping groups, the flags and the whole site's figures. */
export const runsSite = (role: ManageRole) => role === "super" || role === "admin";

export const superAdmin = (env: Env) => env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;

/** What the owner of a Google account with this email may do above the groups. */
export async function manageRole(env: Env, db: D1Database, email: string): Promise<ManageRole> {
  if (email === superAdmin(env)) return "super";
  return namedAs(db, email);
}

/** How much waits for them (new groups and new names): the number on Rally's 管理 tab. Only who runs the site handles flagged groups. */
export async function waitingFor(db: D1Database, role: ManageRole): Promise<number> {
  if (!role) return 0;
  const count = (sql: string) => db.prepare(sql).first<number>("n");
  const counts = await Promise.all([
    count("SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'"),
    count("SELECT COUNT(*) AS n FROM renames WHERE status = 'pending'"),
    ...(runsSite(role)
      ? [
          count("SELECT COUNT(*) AS n FROM group_notes WHERE flagged = 1 AND handled_at IS NULL"),
          risingGroups(db).then((g) => g.length),
        ]
      : []),
    // Stopped for 90 days and waiting to be deleted: only the 超级管理员 can.
    ...(role === "super" ? [readyCount(db)] : []),
  ]);
  return counts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

const readFigures = (json: string | null): Figures | null => (json ? (JSON.parse(json) as Figures) : null);
/** A group's figures were sent when something last changed: the months of a quiet one may be behind. */
const thisMonth = (ai: AiMonth[] | undefined) => {
  const month = toLocal(new Date(), SITE_TZ).date.slice(0, 7);
  return ai?.find((m) => m.month === month)?.used ?? [];
};

/**
 * Which groups' rise someone who runs the website has seen (知道了), and in which month: {"<群号>": "2026-12"}.
 * It comes back with the next month's rise.
 */
const RISING_SEEN = "rising_seen";
async function risingSeen(db: D1Database): Promise<Record<string, string>> {
  const value = await db.prepare("SELECT value FROM site_settings WHERE key = ?").bind(RISING_SEEN).first("value");
  try {
    return typeof value === "string" ? (JSON.parse(value) as Record<string, string>) : {};
  } catch {
    return {};
  }
}
const monthNow = () => toLocal(new Date(), SITE_TZ).date.slice(0, 7);

/** 知道了 on a group's rise: off the list of what waits until another month's. */
export async function sawRising(db: D1Database, slug: string): Promise<void> {
  const month = monthNow();
  // Other months' are of no use any more.
  const seen = Object.fromEntries(Object.entries(await risingSeen(db)).filter(([, m]) => m === month));
  await db
    .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
    .bind(RISING_SEEN, JSON.stringify({ ...seen, [slug]: month }))
    .run();
}

/** The groups whose AI cost shot up this month, less those someone has seen. */
export async function risingGroups(db: D1Database): Promise<{ slug: string; name: string }[]> {
  const [{ results }, seen] = await Promise.all([
    db
      .prepare("SELECT slug, name, figures FROM groups WHERE figures IS NOT NULL AND suspended_at IS NULL")
      .all<{ slug: string; name: string; figures: string }>(),
    risingSeen(db),
  ]);
  const month = monthNow();
  return results
    .filter((g) => {
      const ai = readFigures(g.figures)!.ai ?? [];
      // A group's figures are sent when something changes: a quiet one's last month is not this one.
      return seen[g.slug] !== month && ai.at(-1)?.month === month && rising(ai);
    })
    .map(({ slug, name }) => ({ slug, name }));
}

/** What the list of all groups shows of one's figures. */
export function inShort(g: { figures: string | null; created_at: string }, prices?: AiPrices) {
  const f = readFigures(g.figures);
  return {
    // What 群概况 says, where it is there: the directory counts those with an account only.
    ...(f && { members: f.members }),
    activity: activityOf(f, toLocal(g.created_at, SITE_TZ).date, toLocal(new Date(), SITE_TZ).date),
    last: f?.last ?? null,
    next: f?.next ?? null,
    events: f?.events ?? 0,
    venues: f?.venues ?? [],
    ai: spentOn(thisMonth(f?.ai), prices).cost,
  };
}

/** The whole site's figures, for the 超级管理员: every group's put together. */
export async function wholeSite(db: D1Database) {
  const prices = await pricesOf(db);
  const { results } = await db
    .prepare("SELECT slug, name, theme, icon, created_at, suspended_at, figures FROM groups")
    .all<Pick<Group, "slug" | "name" | "theme" | "icon" | "created_at" | "suspended_at" | "figures">>();
  const months = new Map<string, AiMonth>();
  let active = 0;
  let events = 0;
  const groups = results.map((g) => {
    const f = readFigures(g.figures);
    const short = inShort(g, prices);
    if (!g.suspended_at) {
      if (short.activity === "active") active++;
      events += short.events;
    }
    for (const m of f?.ai ?? []) {
      const all = months.get(m.month) ?? { month: m.month, photos: 0, used: [] };
      all.photos += m.photos;
      for (const u of m.used) {
        const same = all.used.find((x) => x.use === u.use && x.model === u.model);
        if (same) {
          same.input += u.input;
          same.output += u.output;
        } else all.used.push({ ...u });
      }
      months.set(m.month, all);
    }
    return { slug: g.slug, name: g.name, color: groupColor(g), ...spentOn(thisMonth(f?.ai), prices) };
  });
  return {
    active,
    events,
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-6),
    rising: await risingGroups(db),
    groups: groups.filter((g) => g.tokens > 0).sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0) || b.tokens - a.tokens),
  };
}

/** Groups that play in the city an application names. */
export async function groupsNear(db: D1Database, place: string) {
  const at = place.toLowerCase();
  const prices = await pricesOf(db);
  const near = (await allGroups(db)).filter((g) => {
    if (g.suspended_at) return false;
    const cities = [...(readFigures(g.figures)?.venues.map((v) => v.city) ?? []), g.place?.split(/[,，]/)[0] ?? ""];
    return cities.some((c) => c.trim().length > 2 && at.includes(c.trim().toLowerCase()));
  });
  return near.slice(0, 5).map((g) => ({
    slug: g.slug,
    name: g.name,
    color: groupColor(g),
    members: g.members,
    ...inShort(g, prices),
  }));
}

/**
 * The colour its Owner gave a group: that of the 默认外观 they set in the group's 设置, the same for everyone
 * (Ke Li 2026-12-28: 「让群主自己来设颜色。然后每个人呢只能设自己的主题色」). The mark on its events' cards
 * (src/web/groupMark.tsx) goes by this one alone, so that what the Owner sets always shows.
 */
export const lookColor = (g: { theme: string }) => themeById(normalizeSiteTheme(g.theme)).swatch[0];

/** The colour a group goes by in 管理 and on invitations: its icon's if it moved from a website of its own, else its look's. */
export const groupColor = (g: { theme: string; icon: string | null }) => ICON_COLORS[g.icon ?? ""] ?? lookColor(g);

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
  | "rename"
  | "keep_name"
  | "stop"
  | "resume"
  | "delete"
  | "owner"
  | "flag"
  | "note"
  | "handled"
  | "add_reviewer"
  | "remove_reviewer"
  | "add_admin"
  | "remove_admin"
  | "ai_models"
  | "ai_cap"
  | "ai_budget"
  | "ai_prices"
  | "new_groups"
  | "group_cap"
  | "shortcut"
  | "pin"
  | "announce";

export const log = (db: D1Database, by: string, what: Did, subject: string, detail: string | null = null) =>
  db
    .prepare("INSERT INTO manage_log (at, by_email, what, subject, detail) VALUES (?, ?, ?, ?, ?)")
    .bind(now(), by, what, subject, detail)
    .run();

/** How many rows of the record one answer holds: the page asks for older ones after it. */
export const LOG_PAGE = 100;
/**
 * The record, the latest first: all of it is kept, read a page at a time. `before`: rows older than
 * this one; `find`: only those that name this group, person or thing, in any of what a row says.
 */
export async function logged(db: D1Database, { before, find }: { before?: number; find?: string } = {}) {
  const words = (find ?? "").trim().slice(0, 80);
  const like = words ? `%${words.replace(/[\\%_]/g, "\\$&")}%` : null;
  const { results } = await db
    .prepare(
      `SELECT id, at, ${NAMED("by_email")} AS by, what, subject, detail FROM manage_log
       WHERE (?1 IS NULL OR id < ?1)
         AND (?2 IS NULL OR subject LIKE ?2 ESCAPE '\\' OR by_email LIKE ?2 ESCAPE '\\'
              OR detail LIKE ?2 ESCAPE '\\' OR ${NAMED("by_email")} LIKE ?2 ESCAPE '\\')
       ORDER BY id DESC LIMIT ${LOG_PAGE}`,
    )
    .bind(before && Number.isInteger(before) && before > 0 ? before : null, like)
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
           (SELECT COUNT(*) FROM renames WHERE status = 'pending') AS renames,
           (SELECT COUNT(*) FROM applications WHERE decided_by = ?) AS decided,
           (SELECT COUNT(*) FROM groups) AS groups,
           (SELECT COUNT(*) FROM groups WHERE suspended_at IS NOT NULL) AS stopped,
           (SELECT COUNT(DISTINCT account_id) FROM memberships WHERE pending = 0 AND has_left = 0) AS members,
           (SELECT COUNT(*) FROM reviewers WHERE role = 'reviewer') AS reviewers,
           (SELECT COUNT(*) FROM reviewers WHERE role = 'admin') AS admins`,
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
      renames: number;
      decided: number;
      groups: number;
      stopped: number;
      members: number;
      reviewers: number;
      admins: number;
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
  const prices = await pricesOf(db);
  const figures = readFigures(g.figures);
  const [facts, notes] = await db.batch([
    db
      .prepare(
        `SELECT a.name AS owner, a.email AS owner_email,
           (SELECT COUNT(*) FROM memberships m WHERE m.group_id = g.id AND m.pending = 0 AND m.has_left = 0) AS members,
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
    figures: figures && { ...figures, prices },
    short: inShort(g, prices),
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
      // p.slug is the 群号 asked for; the group's own, once there is one, goes by another name.
      `SELECT p.*, a.name, a.email, a.created_at AS since, g.slug AS made_slug, g.number AS made_number, CASE WHEN p.decided_by IS NOT NULL THEN ${NAMED("p.decided_by")} END AS decider,
         (SELECT COUNT(*) FROM memberships m WHERE m.account_id = a.id AND m.pending = 0 AND m.has_left = 0) AS joined,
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
          made_slug: string | null;
          made_number: number | null;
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

/** The 网站管理员 and the 审核员, with what each has decided so far. */
export async function reviewerList(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT email, role, ${NAMED("r.email")} AS name, (SELECT COUNT(*) FROM applications WHERE decided_by = r.email) AS decided
       FROM reviewers r ORDER BY role, added_at, email`,
    )
    .all<{ email: string; role: "reviewer" | "admin"; name: string; decided: number }>();
  return results;
}
