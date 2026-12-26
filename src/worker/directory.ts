import { OWNER_TERMS_VERSION } from "../shared/ownerTerms";
import type { SiteLang } from "../shared/rules";
import { isZone } from "../shared/time";
import { type GroupColorId, ownGroupColor } from "../shared/groupColors";
import { DEFAULT_THEME } from "../shared/themes";
import { now } from "./db";
import type { Env } from "./env";
import { DIRECTORY_NAME, groupDb } from "./groupDb";
import { badRequest, HttpError, str } from "./http";
import { forgetGroup } from "./knownGroups";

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
  /** What whoever decided it wrote to the applicant. */
  decision_note: string | null;
  /**
   * All that making the group takes, said when applying (Ke Li 2026-12-24): its 群号, colours, whether
   * new members wait for the Owner, and the Owner's name in it. Null on an application from before,
   * whose applicant makes the group after the approval.
   */
  slug: string | null;
  theme: string | null;
  approval: number | null;
  username: string | null;
  /** The zone they play in, an IANA name; null (none said) is Pacific time. */
  time_zone: string | null;
  /** The 群主条款 they agreed to, by its date (shared/ownerTerms.ts); null on one from before those were written. */
  terms_version: string | null;
  /** Since when an approval is making its group (claim). */
  making_at: string | null;
}
export interface Group {
  id: string;
  slug: string;
  /** Its number, counted from 0: its own for good, also once it is stopped or gone (group_numbers). */
  number: number;
  name: string;
  theme: string;
  owner_id: string | null;
  created_at: string;
  suspended_at: string | null;
  /** Why, as whoever stopped it wrote for its Owner. */
  suspended_reason: string | null;
  /** Its own icon colour (public/site-icons/), or null for the usual icon. */
  icon: string | null;
  /** The host it had as a website of its own, where it is still open too, or null. */
  old_host: string | null;
  /** 群概况 as its jobs last sent it (figures.ts); null until they first run. */
  figures: string | null;
  /** Its own AI limit, photos a day: null as the site's, 0 with the AI off (siteSettings.ts). */
  ai_cap: number | null;
  /** The zone its dates and clock times are in, an IANA name; null is Pacific time (zone.ts). */
  time_zone: string | null;
  /** Stopped: the last reminder its Owner got that it will be deleted ("30" or "7" days before), and when (groupEnd.ts). */
  end_told: string | null;
  end_told_at: string | null;
}

/** Another time zone for a group: its Owner's to change (zoneChange.ts, which moves its events with it). */
export async function setGroupZone(
  db: D1Database,
  group: Pick<Group, "id" | "slug"> & { old_host?: string | null },
  timeZone: string,
) {
  if (!isZone(timeZone)) throw badRequest("请选择时区");
  await db.prepare("UPDATE groups SET time_zone = ? WHERE id = ?").bind(timeZone, group.id).run();
  // The Worker remembers a group for a minute: here it reads the new zone at once.
  forgetGroup(group);
}

/** A group's zone as the directory has it this moment, not as the Worker remembers the group. */
export const groupZoneNow = async (db: D1Database, groupId: string): Promise<string | null> =>
  (await db.prepare("SELECT time_zone FROM groups WHERE id = ?").bind(groupId).first<string | null>("time_zone")) ??
  null;

/** The group that had this host as a website of its own. */
export const groupByOldHost = (db: D1Database, host: string) =>
  db.prepare("SELECT * FROM groups WHERE old_host = ?").bind(host).first<Group>();

export function directory(env: Env): D1Database {
  if (!env.DIRECTORY) throw new HttpError(404, "not_found", "找不到这个地址");
  return groupDb(env.DIRECTORY, DIRECTORY_NAME);
}

/** The account behind a sign-in, made the first time; email and name follow what the provider says now. */
/** `lang`: the language the request was made in, where it says one; kept for the emails to them (siteMail.ts). */
export async function accountFor(db: D1Database, who: SignedIn, lang: SiteLang | null = null): Promise<Account> {
  return (await db
    .prepare(
      `INSERT INTO accounts (id, provider, sub, email, name, created_at, lang) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (provider, sub) DO UPDATE SET email = excluded.email, name = excluded.name,
         lang = COALESCE(excluded.lang, accounts.lang)
       RETURNING id, provider, sub, email, name`,
    )
    .bind(crypto.randomUUID(), who.provider, who.sub, who.email.toLowerCase(), who.name, now(), lang)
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

/**
 * An application with all that making the group takes; `username` is the Owner's name in the group, which
 * the caller has checked (newGroup.ts applyForGroup). Without it: an application as they were before, saying only what the reviewer reads, whose group its
 * applicant makes after the approval (createGroup). The pages send none of those any more.
 */
/** The application of this account that waits, unless its group is being made this moment. */
const WAITING = "account_id = ? AND status = 'pending' AND (making_at IS NULL OR making_at < ?)";
const makingSince = () => new Date(Date.now() - MAKING_MS).toISOString();

/** Takes back one's own application while it waits: gone, and its 群号 free again. Null when none waits. */
export const withdraw = (db: D1Database, accountId: string): Promise<Application | null> =>
  db
    .prepare(`DELETE FROM applications WHERE ${WAITING} RETURNING *`)
    .bind(accountId, makingSince())
    .first<Application>();

/*
 * Applying again and again (Ke Li's review 2026-12-24, S7). Someone refused may send a better application
 * at once; refused twice within REFUSED_DAYS, the next one waits AGAIN_DAYS from the last refusal. And
 * the reviewers are emailed about one account's applications at most once in TOLD_MS, whatever it sends:
 * what waits shows in 管理 at once either way.
 */
export const REFUSALS = 2;
export const REFUSED_DAYS = 30;
export const AGAIN_DAYS = 3;
const TOLD_MS = 3_600_000;
const DAY = 86_400_000;

/** From when this account may apply again; null when it may now. */
export async function applyAfter(db: D1Database, accountId: string, at = now()): Promise<string | null> {
  const { results } = await db
    .prepare(
      `SELECT decided_at FROM applications WHERE account_id = ? AND status = 'rejected' AND decided_at > ?
       ORDER BY decided_at DESC LIMIT ?`,
    )
    .bind(accountId, new Date(Date.parse(at) - REFUSED_DAYS * DAY).toISOString(), REFUSALS)
    .all<{ decided_at: string }>();
  if (results.length < REFUSALS) return null;
  const again = new Date(Date.parse(results[0]!.decided_at) + AGAIN_DAYS * DAY).toISOString();
  return again > at ? again : null;
}

/** Whether the reviewers are to be emailed about this account's application now; noted as done when so. */
export async function tellsReviewers(db: D1Database, accountId: string, at = now()): Promise<boolean> {
  const mine = await db
    .prepare("UPDATE accounts SET told_at = ?1 WHERE id = ?2 AND (told_at IS NULL OR told_at < ?3) RETURNING id")
    .bind(at, accountId, new Date(Date.parse(at) - TOLD_MS).toISOString())
    .first();
  return !!mine;
}

/** Signed in once and never in a group nor applying for one: forgotten after this long. */
export const IDLE_DAYS = 90;

/**
 * From the cron: forgets the accounts of people who signed in, joined no group and applied for none
 * in IDLE_DAYS. Whoever comes back gets a new record as they sign in. `keep`: the 超级管理员's email.
 */
export async function forgetIdleAccounts(db: D1Database, keep: string | null, at = now()): Promise<number> {
  const { results } = await db
    .prepare(
      `DELETE FROM accounts WHERE id IN (
         SELECT a.id FROM accounts a WHERE a.created_at < ?1 AND lower(a.email) != ?2
           AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.account_id = a.id)
           AND NOT EXISTS (SELECT 1 FROM applications p WHERE p.account_id = a.id)
           AND NOT EXISTS (SELECT 1 FROM groups g WHERE g.owner_id = a.id)
           AND NOT EXISTS (SELECT 1 FROM reviewers r WHERE r.email = lower(a.email))
         LIMIT 500) RETURNING id`,
    )
    .bind(new Date(Date.parse(at) - IDLE_DAYS * DAY).toISOString(), (keep ?? "").toLowerCase())
    .all();
  return results.length;
}

/** `replace`: in place of the one of theirs that waits, which goes as this one is taken, or stays. */
export async function apply(
  db: D1Database,
  accountId: string,
  body: Record<string, unknown>,
  username?: string,
  replace = false,
): Promise<Application> {
  const name = groupName(body.groupName);
  const slug = username ? str(body.slug).trim() : null;
  if (await applyAfter(db, accountId)) throw badRequest("最近两次申请都没有通过，请过几天再申请");
  const old = replace
    ? await db
        .prepare(`SELECT id FROM applications WHERE ${WAITING}`)
        .bind(accountId, makingSince())
        .first<number>("id")
    : null;
  if (slug !== null) {
    const problem = slugProblem(slug);
    if (problem) throw badRequest(problem);
    if (!(await slugFree(db, slug, old))) throw badRequest(SLUG_TAKEN);
  }
  const place = text(body.place, PLACE_MAX, "请填写在哪里打球", `打球的地方最多 ${PLACE_MAX} 个字`);
  const intro = text(body.intro, INTRO_MAX, "请介绍一下你的群", `介绍最多 ${INTRO_MAX} 个字`);
  const size = GROUP_SIZES.find((s) => s === body.size);
  if (!size) throw badRequest("请选择大概多少人");
  // Where they play: a page from before this was asked says none, which is Pacific time as it was then.
  const zone = body.timeZone === undefined || body.timeZone === null ? null : str(body.timeZone);
  if (zone !== null && !isZone(zone)) throw badRequest("请选择时区");
  let sent: Application | null;
  try {
    const insert = db
      .prepare(
        `INSERT INTO applications (account_id, group_name, place, size, intro, applied_at, slug, theme, approval, username, time_zone, terms_version)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM applications WHERE status = 'pending') < ?
         RETURNING *`,
      )
      .bind(
        accountId,
        name,
        place,
        size,
        intro,
        now(),
        slug,
        // No colour is asked for (Ke Li 2026-12-26): a group starts in the app's own coral.
        username ? DEFAULT_THEME : null,
        username ? (body.approval === false ? 0 : 1) : null,
        username ?? null,
        zone,
        OWNER_TERMS_VERSION,
        MAX_WAITING,
      );
    if (old === null) sent = await insert.first<Application>();
    else {
      // One step: the old one goes only if the new one is taken.
      const [, made] = await db.batch<Application>([
        db.prepare("DELETE FROM applications WHERE id = ? AND status = 'pending'").bind(old),
        insert,
      ]);
      sent = made!.results[0] ?? null;
    }
  } catch (err) {
    // Two indexes: one open application an account, and a 群号 held by one that waits.
    if (String(err).includes("applications.slug")) throw badRequest(SLUG_TAKEN);
    if (String(err).includes("UNIQUE")) throw badRequest("你已经有一个建群申请了");
    throw err;
  }
  if (!sent) throw badRequest("现在等待审核的申请太多了，请过几天再试");
  return sent;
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
export async function decide(
  db: D1Database,
  id: number,
  approve: boolean,
  by: string,
  note: string | null = null,
): Promise<Application> {
  const done = await db
    .prepare(
      // A 群号 refused is free again: only an application that waits holds one.
      `UPDATE applications SET status = ?, decided_at = ?, decided_by = ?, decision_note = ?
       WHERE id = ? AND status = 'pending' RETURNING *`,
    )
    .bind(approve ? "approved" : "rejected", now(), by, note, id)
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

/** Everyone the 超级管理员 named, 网站管理员 and 审核员 alike: all of them decide applications. */
export async function reviewers(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare("SELECT email FROM reviewers ORDER BY added_at, email").all<{ email: string }>();
  return results.map((r) => r.email);
}

/** The two roles the 超级管理员 gives out (the third, their own, is in the configuration). */
export type Named = "reviewer" | "admin";
export const namedAs = (db: D1Database, email: string) =>
  db.prepare("SELECT role FROM reviewers WHERE email = ?").bind(email).first<Named>("role");

/** Names someone, or changes which of the two they are. */
export async function addReviewer(db: D1Database, address: unknown, role: Named = "reviewer"): Promise<void> {
  const email = str(address).trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("请填写正确的邮箱");
  await db
    .prepare(
      "INSERT INTO reviewers (email, added_at, role) VALUES (?, ?, ?) ON CONFLICT (email) DO UPDATE SET role = excluded.role",
    )
    .bind(email, now(), role)
    .run();
}

export const removeReviewer = (db: D1Database, email: unknown) =>
  db.prepare("DELETE FROM reviewers WHERE email = ?").bind(str(email)).run();

// Addresses the website may want for itself, and the groups that have sites of their own today.
const RESERVED = new Set(
  (
    "admin api app apply assets auth badminton create dev group groups help hub login me new privacy rally root staging support terms test www jays jay sbbc bewithyou coco " +
    "about account accounts billing contact email event events home join legal logout mail manage manager moderator news null official owner " +
    "pay payment payments public review reviewer security settings signin signup staff status system team undefined user users"
  ).split(" "),
);
// Nor one that reads as the website's own voice: "rally-support", "sunnyvale-official".
const OURS = /^(rally|official|admin|support|staff)-|-(official|admin|support|staff)$/;

/**
 * What is wrong with a new group's 群号 (its address, /g/<slug>, and what one types to join it), or null:
 * 4 to 30 of a-z, 0-9 and single hyphens in between, a letter first (Ke Li 2026-12-24). The groups from
 * before keep theirs.
 */
export function slugProblem(slug: string): string | null {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug)) return "群号只能用小写字母、数字和中间的 -，并以字母开头";
  if (slug.length < 4 || slug.length > 30) return "群号要 4 到 30 个字符";
  return RESERVED.has(slug) || OURS.test(slug) ? SLUG_TAKEN : null;
}
const SLUG_TAKEN = "这个群号已经有人用了，请换一个";

/** Free: no group has it or had it, and no application that waits holds it (but `mine`, the asker's own). */
export async function slugFree(db: D1Database, slug: string, mine: number | null = null): Promise<boolean> {
  return (
    !slugProblem(slug) &&
    !(await db
      .prepare(
        `SELECT 1 FROM groups WHERE slug = ?1
         UNION ALL SELECT 1 FROM deleted_groups WHERE slug = ?1
         UNION ALL SELECT 1 FROM applications WHERE slug = ?1 AND status = 'pending' AND id IS NOT ?2`,
      )
      .bind(slug, mine)
      .first())
  );
}

/** Throws unless this account may make this group now. createGroup() has the last word. */
export async function mayCreate(db: D1Database, accountId: string, body: Record<string, unknown>): Promise<void> {
  groupName(body.name);
  const slug = str(body.slug).trim();
  const problem = slugProblem(slug);
  if (problem) throw badRequest(problem);
  if (!(await slugFree(db, slug))) throw badRequest(SLUG_TAKEN);
  const last = await lastApplication(db, accountId);
  if (last?.status !== "approved" || last.used_at) throw badRequest("要先申请并通过审核才能建群");
}

/**
 * What gives a group its number and its place here, with its Owner, for the one application `open`
 * picks; nothing where it picks none. The number is the next one never given (group_numbers).
 */
function placing(
  db: D1Database,
  is: { id: string; slug: string; name: string; theme: string; at: string },
  open: string,
  ...picked: (string | number)[]
) {
  return [
    db
      .prepare(`INSERT INTO group_numbers (group_id, given_at) SELECT ?, ? FROM applications WHERE ${open}`)
      .bind(is.id, is.at, ...picked),
    db
      .prepare(
        `INSERT INTO groups (id, slug, number, name, theme, owner_id, created_at, time_zone)
         SELECT ?, ?, (SELECT number FROM group_numbers WHERE group_id = ?), ?, ?, account_id, ?, time_zone
         FROM applications WHERE ${open} RETURNING *`,
      )
      .bind(is.id, is.slug, is.id, is.name, is.theme, is.at, ...picked),
    db
      .prepare(
        `INSERT INTO memberships (account_id, group_id, role, joined_at)
         SELECT owner_id, id, 'owner', created_at FROM groups WHERE id = ?`,
      )
      .bind(is.id),
  ];
}

/**
 * Makes the group an approval from before allows (an application that said only what was asked then),
 * its applicant as Owner. All or nothing, and once per approval.
 */
export async function createGroup(
  db: D1Database,
  accountId: string,
  body: Record<string, unknown>,
  id: string = crypto.randomUUID(),
): Promise<Group> {
  const name = groupName(body.name);
  const slug = str(body.slug).trim();
  const problem = slugProblem(slug);
  if (problem) throw badRequest(problem);
  const at = now();
  const OPEN = "account_id = ? AND status = 'approved' AND used_at IS NULL";
  try {
    const [, made] = await db.batch<Group>([
      ...placing(db, { id, slug, name, theme: DEFAULT_THEME, at }, OPEN, accountId),
      db
        .prepare(
          `UPDATE applications SET used_at = ?, group_id = ? WHERE ${OPEN} AND EXISTS (SELECT 1 FROM groups WHERE id = ?)`,
        )
        .bind(at, id, accountId, id),
    ]);
    const group = made!.results[0];
    if (!group) throw badRequest("要先申请并通过审核才能建群");
    // Its address may have been tried before it was a group: the Worker looks again.
    forgetGroup(group);
    return group;
  } catch (err) {
    if (String(err).includes("UNIQUE")) throw badRequest(SLUG_TAKEN);
    throw err;
  }
}

/** How long an approval may take to make the group's database before another may try. */
const MAKING_MS = 120_000;

/**
 * Takes a waiting application for one approval to make its group: null when it is decided already, or
 * someone else's approval is at it right now.
 */
export async function claim(db: D1Database, id: number): Promise<Application | null> {
  const at = Date.now();
  return db
    .prepare(
      `UPDATE applications SET making_at = ? WHERE id = ? AND status = 'pending' AND (making_at IS NULL OR making_at < ?)
       RETURNING *`,
    )
    .bind(new Date(at).toISOString(), id, new Date(at - MAKING_MS).toISOString())
    .first<Application>();
}
/** Lets go of it again, when the group could not be made. */
export const unclaim = (db: D1Database, id: number) =>
  db.prepare("UPDATE applications SET making_at = NULL WHERE id = ? AND status = 'pending'").bind(id).run();

/**
 * Approves an application that says all the group needs, and gives the group its place in the same step:
 * its number, its Owner, the application marked as decided and used. One decision each: null when another
 * tab or another 审核员 was first. The group's own database is the caller's to make (newGroup.ts).
 */
export async function approveAndPlace(
  db: D1Database,
  a: Application,
  id: string,
  by: string,
  note: string | null,
): Promise<{ application: Application; group: Group } | null> {
  const at = now();
  const OPEN = "id = ? AND status = 'pending'";
  try {
    const [, made, , done] = await db.batch<Group | Application>([
      ...placing(db, { id, slug: a.slug!, name: a.group_name, theme: a.theme!, at }, OPEN, a.id),
      db
        .prepare(
          `UPDATE applications SET status = 'approved', decided_at = ?, decided_by = ?, decision_note = ?,
             used_at = ?, group_id = ?
           WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 FROM groups WHERE id = ?) RETURNING *`,
        )
        .bind(at, by, note, at, id, a.id, id),
    ]);
    const group = made!.results[0] as Group | undefined;
    const application = done!.results[0] as Application | undefined;
    return group && application ? { application, group } : null;
  } catch (err) {
    // A group that moved here in the meantime took the 群号 (adoptGroup asks nobody).
    if (String(err).includes("UNIQUE")) throw badRequest("这个群号刚刚被别的群用了，请拒绝这个申请并请申请人换一个");
    throw err;
  }
}

/** What someone typed to join a group, as its 群号: a link to the group will do too. Null: not one. */
export function typedSlug(typed: string): string | null {
  const text = typed.trim().toLowerCase();
  const slug = /\/g\/([a-z0-9-]+)/.exec(text)?.[1] ?? text;
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 40 ? slug : null;
}

export const groupBySlug = (db: D1Database, slug: string) =>
  db.prepare("SELECT * FROM groups WHERE slug = ?").bind(slug).first<Group>();

/** Whether this is a group the account runs: its Owner, an admin or an organizer of one that is open. */
export const runs = (g: { role: Role; pending: number | boolean; suspended_at: string | null; has_left?: number }) =>
  g.role !== "member" && !g.pending && !g.suspended_at && !g.has_left;

/** A group they are in now: let in, and not one they left (退群) that only keeps a bill of theirs. */
export const within = (g: { pending: number | boolean; suspended_at: string | null; has_left: number }) =>
  !g.suspended_at && !g.pending && !g.has_left;

/**
 * The groups an account is in, as 「我的群」 lists them, each with the colour it goes by for this person
 * (`mine`): the one they picked (`picked`), else the next in turn by when they joined.
 */
export async function groupsOf(
  db: D1Database,
  accountId: string,
): Promise<(Group & { role: Role; pending: number; has_left: number; picked: string | null; mine: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT g.*, m.role, m.pending, m.has_left, m.color AS picked FROM memberships m JOIN groups g ON g.id = m.group_id
       WHERE m.account_id = ? ORDER BY m.joined_at, g.id`,
    )
    .bind(accountId)
    .all<Group & { role: Role; pending: number; has_left: number; picked: string | null }>();
  return results.map((g, nth) => ({ ...g, mine: ownGroupColor(g.picked, nth) }));
}

/** One's own colour for a group of theirs; null is back to the one in turn. False: they are not in it. */
export async function pickGroupColor(
  db: D1Database,
  accountId: string,
  slug: string,
  color: GroupColorId | null,
): Promise<boolean> {
  const done = await db
    .prepare(
      "UPDATE memberships SET color = ? WHERE account_id = ? AND group_id = (SELECT id FROM groups WHERE slug = ?)",
    )
    .bind(color, accountId, slug)
    .run();
  return done.meta.changes > 0;
}

export interface GroupMember extends SignedIn {
  role: Role;
  pending: number;
  /** 1: they left the group (退群) and it has not let go of them yet. */
  left?: number;
  /** The Apple ID a member with a Google account bound in the group (members.apple_sub). */
  apple?: string;
}

/**
 * What a group's database says now: its name, its colours and everyone in it who signs in. Someone
 * who left it and is in no other group, and never applied for one, is forgotten here altogether.
 */
export async function noteMembers(
  db: D1Database,
  groupId: string,
  is: { name: string; theme: string; members: GroupMember[] },
): Promise<void> {
  const list = JSON.stringify(is.members);
  const HERE = `SELECT a.id, j.value ->> 'role' AS role, j.value ->> 'pending' AS pending,
      COALESCE(j.value ->> 'left', 0) AS has_left
    FROM json_each(?) j JOIN accounts a ON a.provider = j.value ->> 'provider' AND a.sub = j.value ->> 'sub'`;
  const [, , , , gone] = await db.batch<{ account_id: string }>([
    db.prepare("UPDATE groups SET name = ?, theme = ? WHERE id = ?").bind(is.name, is.theme, groupId),
    db
      .prepare(
        `INSERT INTO accounts (id, provider, sub, email, name, created_at)
         SELECT lower(hex(randomblob(16))), value ->> 'provider', value ->> 'sub', value ->> 'email', value ->> 'name', ?
         FROM json_each(?) WHERE true ON CONFLICT (provider, sub) DO NOTHING`,
      )
      .bind(now(), list),
    db
      .prepare(
        `INSERT INTO memberships (account_id, group_id, role, pending, has_left, joined_at)
         SELECT id, ?, role, pending, has_left, ? FROM (${HERE}) WHERE true
         ON CONFLICT (account_id, group_id) DO UPDATE
           SET role = excluded.role, pending = excluded.pending, has_left = excluded.has_left`,
      )
      .bind(groupId, now(), list),
    db
      .prepare(
        `UPDATE groups SET owner_id = (SELECT account_id FROM memberships WHERE group_id = ?1 AND role = 'owner') WHERE id = ?1`,
      )
      .bind(groupId),
    db
      .prepare(
        `DELETE FROM memberships WHERE group_id = ? AND account_id NOT IN (SELECT id FROM (${HERE})) RETURNING account_id`,
      )
      .bind(groupId, list),
  ]);
  const ids = gone!.results.map((r) => r.account_id);
  if (ids.length)
    await db
      .prepare(
        `DELETE FROM accounts WHERE id IN (SELECT value FROM json_each(?))
           AND NOT EXISTS (SELECT 1 FROM memberships WHERE account_id = accounts.id)
           AND NOT EXISTS (SELECT 1 FROM applications WHERE account_id = accounts.id)`,
      )
      .bind(JSON.stringify(ids))
      .run();
  // An Apple ID bound to a member inside a group is a way in to that member's account (logins.ts),
  // unless it is an account of its own: before this the directory kept a copy of it as one, which is
  // gone above once every group it was bound in has said so, and it is linked then.
  if (is.members.some((m) => m.apple))
    await db
      .prepare(
        `INSERT INTO account_logins (provider, sub, account_id, email, added_at)
         SELECT 'apple', j.value ->> 'apple', a.id, '', ?1
         FROM json_each(?2) j JOIN accounts a ON a.provider = 'google' AND a.sub = j.value ->> 'sub'
         WHERE j.value ->> 'apple' IS NOT NULL AND NOT EXISTS
           (SELECT 1 FROM accounts x WHERE x.provider = 'apple' AND x.sub = j.value ->> 'apple')
         ON CONFLICT DO NOTHING`,
      )
      .bind(now(), list)
      .run();
}

/** Every group, for 管理: who runs it and how many are in it, and nothing from inside. */
export async function allGroups(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT g.slug, g.number, g.name, g.theme, g.icon, g.created_at, g.suspended_at, g.figures, a.name AS owner, a.email AS owner_email,
         (SELECT place FROM applications p WHERE p.group_id = g.id LIMIT 1) AS place,
         (SELECT COUNT(*) FROM memberships m WHERE m.group_id = g.id AND m.pending = 0 AND m.has_left = 0) AS members
       FROM groups g LEFT JOIN accounts a ON a.id = g.owner_id ORDER BY g.created_at DESC, g.id`,
    )
    .all<{
      slug: string;
      number: number;
      name: string;
      theme: string;
      icon: string | null;
      created_at: string;
      suspended_at: string | null;
      figures: string | null;
      place: string | null;
      owner: string | null;
      owner_email: string | null;
      members: number;
    }>();
  return results;
}

/** 停用 and 恢复. The Worker goes by it within a minute (groupEnv.ts). */
export async function suspendGroup(
  db: D1Database,
  slug: string,
  stop: boolean,
  by: string | null = null,
  reason: string | null = null,
): Promise<void> {
  const done = await db
    .prepare(
      // Opened again or stopped anew, its 90 days and the reminders start over (groupEnd.ts).
      `UPDATE groups SET suspended_at = ?, suspended_by = ?, suspended_reason = ?, end_told = NULL, end_told_at = NULL
       WHERE slug = ? RETURNING slug, old_host`,
    )
    .bind(stop ? now() : null, stop ? by : null, stop ? reason : null, slug)
    .first<{ slug: string; old_host: string | null }>();
  if (!done) throw new HttpError(404, "not_found", "找不到这个群");
  // This Worker stops or opens it at once; the others within a minute (knownGroups.ts).
  forgetGroup(done);
}
