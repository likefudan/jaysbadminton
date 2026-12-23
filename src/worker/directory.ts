import { isTheme } from "../shared/themes";
import { now } from "./db";
import type { Env } from "./env";
import { groupDb } from "./groupDb";
import { badRequest, HttpError, str } from "./http";

/*
 * The directory of all groups, for one website that holds every group (Ke Li 2026-12-23): accounts,
 * groups, who is in which, and applications to start a group. Anyone signed in may apply; the site's
 * 超级管理员 or a 审核员 approves; an approval lets that account make one group, with its own database
 * (groupDb.ts). The pages for it: routes/groups.ts.
 */

export type Role = "owner" | "admin" | "organizer" | "member";
export const GROUP_SIZES = ["1-10", "10-30", "30-100", "100+"] as const;
export const GROUP_NAME_MAX = 30;
export const PLACE_MAX = 80;
export const INTRO_MAX = 300;
/** At most this many applications waiting at once, so a flood of them stays small. */
export const MAX_WAITING = 200;

export interface SignedIn {
  provider: "google" | "apple";
  sub: string;
  email: string;
  name: string;
}
export interface Account extends SignedIn {
  id: string;
}
export interface Application {
  id: number;
  account_id: string;
  group_name: string;
  place: string;
  size: (typeof GROUP_SIZES)[number];
  intro: string;
  status: "pending" | "approved" | "rejected";
  applied_at: string;
  decided_at: string | null;
  /** The email of who decided it. */
  decided_by: string | null;
  group_id: string | null;
  used_at: string | null;
}
export interface Group {
  id: string;
  slug: string;
  name: string;
  theme: string;
  owner_id: string | null;
  created_at: string;
}

export function directory(env: Env): D1Database {
  if (!env.DIRECTORY) throw new HttpError(404, "not_found", "找不到这个地址");
  return groupDb(env.DIRECTORY, "directory");
}

/** The account behind a sign-in, made the first time; email and name follow what the provider says now. */
export async function accountFor(db: D1Database, who: SignedIn): Promise<Account> {
  return (await db
    .prepare(
      `INSERT INTO accounts (id, provider, sub, email, name, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (provider, sub) DO UPDATE SET email = excluded.email, name = excluded.name
       RETURNING id, provider, sub, email, name`,
    )
    .bind(crypto.randomUUID(), who.provider, who.sub, who.email.toLowerCase(), who.name, now())
    .first<Account>())!;
}

/** The account is gone, with its applications and memberships; a group it owned stays, with no owner here. */
export const forgetAccount = (db: D1Database, accountId: string) =>
  db.prepare("DELETE FROM accounts WHERE id = ?").bind(accountId).run();

const text = (v: unknown, max: number, missing: string, long: string): string => {
  const s = str(v).replace(/\s+/g, " ").trim();
  if (!s) throw badRequest(missing);
  if ([...s].length > max) throw badRequest(long);
  return s;
};
const groupName = (v: unknown) => text(v, GROUP_NAME_MAX, "请填写群名称", `群名称最多 ${GROUP_NAME_MAX} 个字`);

export async function apply(db: D1Database, accountId: string, body: Record<string, unknown>): Promise<Application> {
  const name = groupName(body.groupName);
  const place = text(body.place, PLACE_MAX, "请填写在哪里打球", `打球的地方最多 ${PLACE_MAX} 个字`);
  const intro = text(body.intro, INTRO_MAX, "请介绍一下你的群", `介绍最多 ${INTRO_MAX} 个字`);
  const size = GROUP_SIZES.find((s) => s === body.size);
  if (!size) throw badRequest("请选择大概多少人");
  let made: Application | null;
  try {
    made = await db
      .prepare(
        `INSERT INTO applications (account_id, group_name, place, size, intro, applied_at)
         SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM applications WHERE status = 'pending') < ?
         RETURNING *`,
      )
      .bind(accountId, name, place, size, intro, now(), MAX_WAITING)
      .first<Application>();
  } catch (err) {
    if (String(err).includes("UNIQUE")) throw badRequest("你已经有一个建群申请了");
    throw err;
  }
  if (!made) throw badRequest("现在等待审核的申请太多了，请过几天再试");
  return made;
}

/** The applications in one state, the longest waiting first; decided ones, the latest first. */
export async function applications(
  db: D1Database,
  status: Application["status"],
): Promise<(Application & { email: string; name: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*, a.email, a.name FROM applications p JOIN accounts a ON a.id = p.account_id WHERE p.status = ?
       ORDER BY ${status === "pending" ? "p.applied_at, p.id" : "p.decided_at DESC, p.id DESC"} LIMIT 200`,
    )
    .bind(status)
    .all<Application & { email: string; name: string }>();
  return results;
}

/** One decision each: the second one (another tab, another 审核员) finds nothing waiting. */
export async function decide(db: D1Database, id: number, approve: boolean, by: string): Promise<Application> {
  const done = await db
    .prepare(
      `UPDATE applications SET status = ?, decided_at = ?, decided_by = ?
       WHERE id = ? AND status = 'pending' RETURNING *`,
    )
    .bind(approve ? "approved" : "rejected", now(), by, id)
    .first<Application>();
  if (!done) throw badRequest("这个申请已经处理过了，请刷新页面");
  return done;
}

/** What an account applied for last. */
export const lastApplication = (db: D1Database, accountId: string) =>
  db
    .prepare("SELECT * FROM applications WHERE account_id = ? ORDER BY id DESC LIMIT 1")
    .bind(accountId)
    .first<Application>();

export async function reviewers(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare("SELECT email FROM reviewers ORDER BY added_at, email").all<{ email: string }>();
  return results.map((r) => r.email);
}

export async function addReviewer(db: D1Database, address: unknown): Promise<void> {
  const email = str(address).trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("请填写正确的邮箱");
  await db
    .prepare("INSERT INTO reviewers (email, added_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .bind(email, now())
    .run();
}

export const removeReviewer = (db: D1Database, email: unknown) =>
  db.prepare("DELETE FROM reviewers WHERE email = ?").bind(str(email)).run();

// Addresses the website may want for itself, and the groups that have sites of their own today.
const RESERVED = new Set(
  "admin api app apply assets auth badminton create dev group groups help hub login me new privacy rally root staging support terms test www jays jay sbbc bewithyou coco".split(
    " ",
  ),
);

/** What is wrong with an address for a group (/g/<slug>), or null. */
export function slugProblem(slug: string): string | null {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return "网址只能用小写英文、数字和中间的 -";
  if (slug.length < 3 || slug.length > 30) return "网址要 3 到 30 个字符";
  return RESERVED.has(slug) ? "这个网址已经有人用了，请换一个" : null;
}

export async function slugFree(db: D1Database, slug: string): Promise<boolean> {
  return !slugProblem(slug) && !(await db.prepare("SELECT 1 FROM groups WHERE slug = ?").bind(slug).first());
}

/** Makes the group an approval allows, its applicant as Owner. All or nothing, and once per approval. */
export async function createGroup(db: D1Database, accountId: string, body: Record<string, unknown>): Promise<Group> {
  const name = groupName(body.name);
  const slug = str(body.slug).trim();
  const problem = slugProblem(slug);
  if (problem) throw badRequest(problem);
  if (!isTheme(body.theme)) throw badRequest("请选择群的颜色");
  const id = crypto.randomUUID();
  const at = now();
  const OPEN = "account_id = ? AND status = 'approved' AND used_at IS NULL";
  try {
    const [made] = await db.batch<Group>([
      db
        .prepare(
          `INSERT INTO groups (id, slug, name, theme, owner_id, created_at)
           SELECT ?, ?, ?, ?, account_id, ? FROM applications WHERE ${OPEN} RETURNING *`,
        )
        .bind(id, slug, name, body.theme, at, accountId),
      db
        .prepare(
          `INSERT INTO memberships (account_id, group_id, role, joined_at)
           SELECT owner_id, id, 'owner', created_at FROM groups WHERE id = ?`,
        )
        .bind(id),
      db
        .prepare(
          `UPDATE applications SET used_at = ?, group_id = ? WHERE ${OPEN} AND EXISTS (SELECT 1 FROM groups WHERE id = ?)`,
        )
        .bind(at, id, accountId, id),
    ]);
    const group = made!.results[0];
    if (!group) throw badRequest("要先申请并通过审核才能建群");
    return group;
  } catch (err) {
    if (String(err).includes("UNIQUE")) throw badRequest("这个网址已经有人用了，请换一个");
    throw err;
  }
}

export const groupBySlug = (db: D1Database, slug: string) =>
  db.prepare("SELECT * FROM groups WHERE slug = ?").bind(slug).first<Group>();

/** The groups an account is in, as 「我的群」 lists them. */
export async function groupsOf(
  db: D1Database,
  accountId: string,
): Promise<(Group & { role: Role; pending: number })[]> {
  const { results } = await db
    .prepare(
      `SELECT g.*, m.role, m.pending FROM memberships m JOIN groups g ON g.id = m.group_id
       WHERE m.account_id = ? ORDER BY m.joined_at, g.id`,
    )
    .bind(accountId)
    .all<Group & { role: Role; pending: number }>();
  return results;
}

/** What a group's database now says about one account; null once it is no longer in the group. */
export async function noteMember(
  db: D1Database,
  groupId: string,
  accountId: string,
  is: { role: Role; pending: boolean } | null,
): Promise<void> {
  if (!is) {
    await db.prepare("DELETE FROM memberships WHERE group_id = ? AND account_id = ?").bind(groupId, accountId).run();
    return;
  }
  await db
    .prepare(
      `INSERT INTO memberships (account_id, group_id, role, pending, joined_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (account_id, group_id) DO UPDATE SET role = excluded.role, pending = excluded.pending`,
    )
    .bind(accountId, groupId, is.role, is.pending, now())
    .run();
}
