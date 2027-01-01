import { venueMaps, venueMapsOn } from "./venueMap";
import { avatarOf } from "./avatars";
import { buddiesAt } from "./buddies";
import { Hono } from "hono";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { toLocal } from "../shared/time";
import type { Kind } from "../shared/tournament";
import type { Buddy, NoticeSummary } from "../shared/types";
import { noticesOnTop } from "./notices";
import { APPLE_PREFIX } from "./appleTokens";
import { directory, groupsOf, lastApplication, runs } from "./directory";
import type { Env } from "./env";
import { besideHub, groupEnv, servedAt } from "./groupEnv";
import { HttpError } from "./http";
import { JUST_PLAYED_MIN_HOURS, PLAYED, likeSettings } from "./likes";
import { logins } from "./logins";
import { groupTagOf } from "../shared/groupTags";
import { manageRole, waitingFor } from "./manage";
import type { MemberRow } from "./members";
import { memberRole } from "./organizers";
import { siteTitle } from "./site";
import { isKind } from "./tournament";
import { zoneOf } from "./zone";

/**
 * What the 总入口 (Ke Li 2026-11-17: one entry, later one app, for every group) may ask a group's
 * site: whether a Google account is one of its members, and that member's coming events. The 总入口
 * signs each question (a short-lived token for this site only, naming the account it has just seen
 * sign in with Google) with a key only it holds; this site checks it against the 总入口's public
 * keys. Nothing here changes how the site itself works or signs people in, and it is off (404)
 * until HUB_ORIGIN is set.
 */

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function hubKeys(origin: string) {
  let keys = keySets.get(origin);
  if (!keys) {
    keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", origin));
    keySets.set(origin, keys);
  }
  return keys;
}

export interface HubEvent {
  /** The event's number here, which the member's own requests name it by. */
  id: number;
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  /** The venue's street address as its event has it, "" for none: today's card shows it whole. */
  address: string;
  /** The picture of the streets around that address (venueMap.ts), once it is drawn. */
  map?: string;
  title: string;
  /** What a 比赛 is of (男双, 混双 …); an ordinary event has no field. */
  kind?: Kind;
  status: "open" | "closed";
  headcount: number;
  /** Until when one can sign up, while one can and where the event has a deadline. */
  deadlineAt?: string;
  /** On the list themselves, or with friends under them. */
  signedUp: boolean;
  /** The moment it starts and the zone its date and clock times are in, for a page that shows several groups'. */
  startAt: string;
  timeZone: string;
  /**
   * 刚打完 (Ke Li 2026-12-27: 「刚打完的要留着点赞卡路里用」): it is over and they played it, a little while
   * ago (likes.ts justPlayed). Not a coming event: it is told for 点赞 and 卡路里 alone.
   */
  played?: true;
  /** 球友也来: up to three they often play with who are signed up; a coming event with none has no field. */
  buddies?: Buddy[];
}

export interface HubAnswer {
  site: { name: string };
  /** Null when the account is nobody here: the 总入口 doesn't list this group for them. */
  /**
   * `nickname` and `avatar` are the member's own here, for Rally's 我的 (Ke Li 2026-12-24): the 昵称 can
   * differ from group to group; `avatar` is a path under this group's address, or a picture's whole
   * address, or null for none.
   */
  member: {
    name: string;
    pending: boolean;
    role: string;
    unpaidCents: number;
    nickname?: string;
    avatar?: string | null;
    /** For who lets people in here (群主, 管理员): how many applications wait, for Rally's 管理. */
    waiting?: number;
    /** 退群: they left, and something of theirs is still open here: a bill, or a list not settled. */
    left?: boolean;
  } | null;
  events: HubEvent[];
  /** 群通知 still on top (notices.ts), the newest first; none has no field. Never for who waits or left. */
  notices?: NoticeSummary[];
}

/** What the 总入口 signed for this site (a short-lived token made out to this site only), or a 401. */
export async function hubSigned(env: Env, token: string | undefined, requiredClaims: string[]) {
  const refused = new HttpError(401, "hub_refused", "总入口的请求无效");
  if (!token || !env.HUB_ORIGIN) throw refused;
  try {
    const hub = new URL(env.HUB_ORIGIN).origin;
    const { payload } = await jwtVerify(token, hubKeys(hub), {
      issuer: hub,
      audience: servedAt(env),
      algorithms: ["ES256"],
      requiredClaims: ["exp", "iat", ...requiredClaims],
      maxTokenAge: 120,
    });
    return payload;
  } catch {
    throw refused;
  }
}

/** The account a question from the 总入口 is about: a Google account, or an Apple ID (the app). */
async function asker(
  env: Env,
  authorization: string | undefined,
): Promise<{ email: string; sub: string | null; apple: string | null }> {
  const payload = await hubSigned(env, authorization?.match(/^Bearer (.+)$/)?.[1], []);
  const apple = typeof payload.apple === "string" && /^[\w.-]{1,255}$/.test(payload.apple) ? payload.apple : null;
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  // About an Apple ID alone (no address, so a site from before this never goes by one), or a Google
  // account. A note that signs the app in (googleAuth.ts) is not a question, and the other way round.
  if ((apple ? !!email : !email) || payload.use !== undefined)
    throw new HttpError(401, "hub_refused", "总入口的请求无效");
  const sub = !apple && typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  // One of an account's ways in is asked about as the account it is a way in to (logins.ts).
  const to =
    apple || sub ? await logins(env)?.primary({ provider: apple ? "apple" : "google", sub: (apple ?? sub)! }) : null;
  if (to)
    return to.provider === "apple"
      ? { email: "", sub: null, apple: to.sub }
      : { email: to.email, sub: to.sub, apple: null };
  return { email, sub, apple };
}

/**
 * The member of this group an account is: by the Google account's own number, by its address only where
 * that is all there is, and an Apple ID (the app) as the member it is bound to or who joined with it alone.
 */
export const accountMember = (env: Env, email: string, sub: string | null, apple: string | null) =>
  apple
    ? env.DB.prepare(
        `SELECT * FROM members WHERE (apple_sub = ?1 OR google_sub = ?2)
           AND deleted_at IS NULL AND status != 'inactive' LIMIT 1`,
      )
        .bind(apple, APPLE_PREFIX + apple)
        .first<MemberRow>()
    : env.DB.prepare(
        `SELECT * FROM members WHERE ${sub ? "google_sub = ?" : "lower(google_email) = ? AND google_sub IS NOT NULL"}
           AND deleted_at IS NULL AND status != 'inactive'`,
      )
        .bind(sub ?? email)
        .first<MemberRow>();

/** The same account as someone who left the group (退群) and has not been deleted yet. */
const leftMember = (env: Env, email: string, sub: string | null, apple: string | null) =>
  apple
    ? env.DB.prepare(
        `SELECT * FROM members WHERE (apple_sub = ?1 OR google_sub = ?2)
           AND deleted_at IS NULL AND status = 'inactive' AND left_at IS NOT NULL LIMIT 1`,
      )
        .bind(apple, APPLE_PREFIX + apple)
        .first<MemberRow>()
    : env.DB.prepare(
        `SELECT * FROM members WHERE ${sub ? "google_sub = ?" : "lower(google_email) = ? AND google_sub IS NOT NULL"}
           AND deleted_at IS NULL AND status = 'inactive' AND left_at IS NOT NULL`,
      )
        .bind(sub ?? email)
        .first<MemberRow>();

const OWED_SQL = `SELECT COALESCE(SUM(p.amount_due_cents - p.amount_paid_cents), 0) AS cents FROM payments p
       JOIN events e ON e.id = p.event_id
       WHERE p.member_id = ? AND p.status != 'paid' AND e.status = 'finalized' AND p.amount_due_cents > p.amount_paid_cents`;

/**
 * Someone who left: the group is theirs to see only for what is still open between them, the bill they
 * owe or a list they are on that is not settled. With neither, the group is gone from their pages.
 */
async function leftAnswer(env: Env, m: MemberRow): Promise<HubAnswer["member"]> {
  const [owed, listed] = await env.DB.batch([
    env.DB.prepare(OWED_SQL).bind(m.id),
    env.DB.prepare(
      `SELECT 1 FROM registrations r JOIN events e ON e.id = r.event_id
       WHERE (r.member_id = ?1 OR r.paid_by = ?1) AND e.status IN ('closed', 'finalized') LIMIT 1`,
    ).bind(m.id),
  ]);
  const unpaidCents = (owed!.results[0] as { cents: number } | undefined)?.cents ?? 0;
  if (unpaidCents <= 0 && listed!.results.length === 0) return null;
  return { name: m.username, pending: false, role: "member", unpaidCents, left: true };
}

export async function hubAnswer(
  env: Env,
  email: string,
  sub: string | null = null,
  apple: string | null = null,
): Promise<HubAnswer> {
  // By the Google account's own number when the 总入口 sends it: an email address can change hands,
  // the number can't. By email only for a 总入口 from before it did. Side by side with the group's name.
  const [name, m] = await Promise.all([siteTitle(env), accountMember(env, email, sub, apple)]);
  const site = { name };
  if (!m) {
    const left = await leftMember(env, email, sub, apple);
    return { site, member: left && (await leftAnswer(env, left)), events: [] };
  }
  const pending = m.status === "pending";
  // Someone still waiting to be let in sees the group, not what it is doing.
  const own = { nickname: m.wechat_nickname ?? "", avatar: await avatarOf(env, m) };
  if (pending)
    return { site, member: { name: m.username, pending, role: "member", unpaidCents: 0, ...own }, events: [] };
  const now = new Date();
  // As long as likes may be given, and at least a day (justPlayed in likes.ts).
  const since = new Date(now.getTime() - Math.max((await likeSettings(env)).hours, JUST_PLAYED_MIN_HOURS) * 3600_000);
  const [events, owed, played] = await env.DB.batch([
    env.DB.prepare(
      `SELECT e.id, e.code, e.start_at, e.end_at, e.location, e.address, e.title, e.kind, e.status, e.deadline_at, e.no_deadline,
         (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS headcount,
         EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = e.id AND (r.member_id = ?1 OR r.paid_by = ?1)) AS mine
       FROM events e WHERE e.status IN ('open', 'closed') AND e.end_at > ?2
         AND (e.status = 'open' OR EXISTS
           (SELECT 1 FROM registrations r WHERE r.event_id = e.id AND (r.member_id = ?1 OR r.paid_by = ?1)))
       ORDER BY e.start_at LIMIT 30`,
    ).bind(m.id, now.toISOString()),
    env.DB.prepare(OWED_SQL).bind(m.id),
    env.DB.prepare(
      `SELECT e.id, e.code, e.start_at, e.end_at, e.location, e.address, e.title, e.kind, e.status, e.deadline_at, e.no_deadline,
         (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS headcount, 1 AS mine
       FROM events e JOIN registrations pr ON pr.event_id = e.id AND pr.member_id = ?1
         JOIN members pm ON pm.id = pr.member_id AND ${PLAYED("pr", "pm")}
       WHERE e.status != 'cancelled' AND e.end_at <= ?2 AND e.end_at > ?3
         AND NOT EXISTS (SELECT 1 FROM put_away pa WHERE pa.member_id = ?1 AND pa.event_id = e.id)
       ORDER BY e.start_at LIMIT 5`,
    ).bind(m.id, now.toISOString(), since.toISOString()),
  ]);
  type Row = {
    id: number;
    code: string;
    start_at: string;
    end_at: string;
    location: string;
    address: string | null;
    title: string;
    kind: string | null;
    status: string;
    deadline_at: string;
    no_deadline: number;
    headcount: number;
    mine: number;
  };
  const buddies = await buddiesAt(
    env,
    m.id,
    (events!.results as Row[]).map((e) => e.id),
  );
  const told = (e: Row, over: boolean): HubEvent => ({
    id: e.id,
    code: e.code,
    date: toLocal(e.start_at, zoneOf(env)).date,
    startTime: toLocal(e.start_at, zoneOf(env)).time,
    endTime: toLocal(e.end_at, zoneOf(env)).time,
    location: e.location,
    address: e.address ?? "",
    title: e.title,
    ...(isKind(e.kind) && { kind: e.kind }),
    status: e.status === "open" && !over ? "open" : "closed",
    headcount: e.headcount,
    ...(e.status === "open" && !over && !e.no_deadline && { deadlineAt: e.deadline_at }),
    signedUp: e.mine === 1,
    startAt: e.start_at,
    timeZone: zoneOf(env),
    ...(over && { played: true as const }),
    ...(!over && buddies.has(e.id) && { buddies: buddies.get(e.id) }),
  });
  const notices = m.status === "active" ? await noticesOnTop(env, now) : [];
  const role = memberRole(env, m);
  const lets = role === "owner" || role === "admin";
  const waiting = lets
    ? ((
        await env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE status = 'pending'").first<{
          n: number;
        }>()
      )?.n ?? 0)
    : undefined;
  return {
    site,
    member: {
      name: m.username,
      pending,
      role,
      ...(lets && { waiting }),
      unpaidCents: (owed!.results[0] as { cents: number } | undefined)?.cents ?? 0,
      ...own,
    },
    events: [
      ...(played!.results as Row[]).map((e) => told(e, true)),
      ...(events!.results as Row[]).map((e) => told(e, false)),
    ],
    ...(notices.length > 0 && { notices }),
  };
}

export const hubRoutes = new Hono<{ Bindings: Env }>();
hubRoutes.get("/me", async (c) => {
  if (!c.env.HUB_ORIGIN) throw new HttpError(404, "not_found", "找不到这个地址");
  const { email, sub, apple } = await asker(c.env, c.req.header("Authorization"));
  return c.json(await hubAnswer(c.env, email, sub, apple), 200, { "Cache-Control": "no-store" });
});

/** At most this many groups are looked into for one question. */
const MAX_GROUPS = 30;

const accountOf = (db: D1Database, email: string, sub: string | null, apple: string | null) =>
  db
    .prepare(`SELECT id FROM accounts WHERE provider = ? AND ${apple || sub ? "sub" : "email"} = ?`)
    .bind(apple ? "apple" : "google", apple ?? sub ?? email)
    .first<{ id: string }>();

/** What Rally shows of the website itself: 管理 for the two roles, with what waits, and their own application. */
export async function hubAccount(env: Env, email: string, sub: string | null, apple: string | null) {
  const db = directory(env);
  // As in routes/groups.ts, a role goes by the Google account's address.
  // Side by side: each is a trip to the directory.
  const [role, account] = await Promise.all([
    apple ? null : manageRole(env, db, email),
    accountOf(db, email, sub, apple),
  ]);
  const [a, groups, waiting] = await Promise.all([
    account && lastApplication(db, account.id),
    // 管理 is one place for the groups someone runs and for the website (Ke Li 2026-12-24).
    !role && account ? groupsOf(db, account.id) : [],
    waitingFor(db, role),
  ]);
  const manages = groups.some(runs);
  return {
    ...((role || manages) && { manage: { role, waiting } }),
    ...(a && !a.used_at && { application: { name: a.group_name, status: a.status, note: a.decision_note } }),
  };
}

/**
 * The same for every group the account is in on the website of all groups, each with its address and the colour its Owner gave it.
 * `partial`: a group didn't answer, so the list may not be whole. `more`: how many of their groups are
 * left out of one answer. The page says either, not nothing (the review of 2026-12-24, F10).
 */
export async function hubGroupsWhole(
  env: Env,
  email: string,
  sub: string | null,
  apple: string | null,
  /** Their account in the directory, where the caller has it already. */
  accountId?: string,
) {
  const db = directory(env);
  const id = accountId ?? (await accountOf(db, email, sub, apple))?.id;
  if (!id) return { groups: [], partial: false, more: 0 };
  const theirs = (await groupsOf(db, id)).filter((g) => !g.suspended_at);
  const groups = theirs.slice(0, MAX_GROUPS);
  /** The events of the groups that have 活动地图 on. */
  const mapped: HubEvent[] = [];
  const answers = await Promise.all(
    groups.map(async (g) => {
      try {
        const own = await groupEnv(env, g);
        const [answer, maps] = await Promise.all([hubAnswer(own, email, sub, apple), venueMapsOn(own)]);
        if (maps) for (const e of answer.events) mapped.push(e);
        return { slug: g.slug, color: groupTagOf(g), ...answer };
      } catch (err) {
        console.error("a group's answer to the 总入口 failed:", err);
        return null;
      }
    }),
  );
  const whole = answers.filter((a) => a !== null);
  // The cards do without a map as they do for a venue that has none, so nothing here may stop the answer.
  const maps = await venueMaps(
    db,
    mapped.map((e) => e.address),
  ).catch((err) => {
    console.error("looking up the venues' maps failed:", err);
    return new Map<string, string>();
  });
  for (const e of mapped) {
    const map = maps.get(e.address);
    if (map) e.map = map;
  }
  return { groups: whole, partial: whole.length < answers.length, more: theirs.length - groups.length };
}
hubRoutes.get("/groups", async (c) => {
  if (!c.env.HUB_ORIGIN || !c.env.DIRECTORY) throw new HttpError(404, "not_found", "找不到这个地址");
  const { email, sub, apple } = await asker(c.env, c.req.header("Authorization"));
  // `enter`: at this same address, and its groups can be opened signed in (/api/auth/hub in googleAuth.ts).
  const enter = besideHub(c.env) && { enter: true };
  // ?brief=1: 我的 in Rally shows no groups, so none is looked into.
  const brief = !!c.req.query("brief");
  const [{ groups, more }, account] = await Promise.all([
    brief ? { groups: [], more: 0 } : hubGroupsWhole(c.env, email, sub, apple),
    hubAccount(c.env, email, sub, apple),
  ]);
  return c.json({ groups, ...account, ...enter, ...(more > 0 && { more }) }, 200, { "Cache-Control": "no-store" });
});
