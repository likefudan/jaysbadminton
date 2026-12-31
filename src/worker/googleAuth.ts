import { keepGooglePicture, syncGooglePicture } from "./avatars";
import { developerMember, endDeveloperSession } from "./developer";
import { APPLE_PREFIX, keepAppleToken } from "./appleTokens";
import { applyToJoin } from "./joining";
import { pinState } from "./auth";
import { directory, type Group } from "./directory";
import { basePath, besideHub, groupEnv, servedAt } from "./groupEnv";
import { hubSigned } from "./hub";
import { logins, sessionSub } from "./logins";
import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { parse as parseCookie } from "hono/utils/cookie";
import { type JWTPayload, createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./env";
import { now } from "./db";
import { randomToken, sha256, timingSafeEqual } from "./lib/crypto";
import { emailTaken, memberByToken, type MemberRow } from "./members";
import { HttpError, readJson, str } from "./http";
import { memberRole, organizersEnabled } from "./organizers";
import { typedShare } from "../shared/invite";

type Ctx = Context<{ Bindings: Env }>;
export const MEMBER_COOKIE = "jb_member";
const STATE_COOKIE = "jb_google_state";
const NEXT_COOKIE = "jb_google_next";
const QUIET_COOKIE = "jb_google_quiet";
/** Where to land after Google: only this site's own pages, never another host. */
const safeNext = (v: string | undefined) =>
  v &&
  /^(\/g\/[a-z0-9-]+)?\/(me|m\/[\w-]+\/profile|groups(\/[\w-]+){0,3}|admin\/[\w-]+|e\/[\w-]+)(\?[\w=&-]*)?$/.test(v)
    ? v
    : null;
/** The page of a member's own 专属链接. */
const isMemberLink = (next: string | null) => !!next && /^\/m\//.test(next);
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export const googleEnabled = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const cookieOptions = (c: Ctx) => ({
  path: "/",
  httpOnly: true,
  secure: new URL(c.req.url).protocol === "https:",
  sameSite: "Lax" as const,
});
/** Where it is kept who is signed in: the site's database, shared by all groups of one website. */
const sessionsDb = (env: Env) => env.SESSIONS ?? env.DB;

/** Every sign-in of an account, on whichever browser or phone: its account was deleted (accountDelete.ts). */
export const forgetSessions = async (env: Env, googleSub: string | null) => {
  if (googleSub)
    await sessionsDb(env).prepare("DELETE FROM member_sessions WHERE google_sub = ?").bind(googleSub).run();
};
const loginRequired = () => new HttpError(401, "login_required", "请先使用 Google 登录");
/** One email is one person: a Google account whose email another member already holds is refused. */
const googleEmailTaken = () =>
  new HttpError(409, "email_taken", "这个 Google 账号的邮箱已经登记在另一位成员名下，请联系群主");

/** Accept only HTTPS avatar URLs from Google's image hosts. Missing profiles still sign in. */
function profilePicture(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "googleusercontent.com" || url.hostname.endsWith(".googleusercontent.com"))
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Cookie-authenticated writes require a same-origin browser request. */
export function requireSameOrigin<E extends { Bindings: Env }>(c: Context<E>) {
  if (c.req.header("Origin") !== new URL(c.req.url).origin)
    throw new HttpError(403, "csrf", "请求来源无效，请刷新页面重试");
}

export type SessionRow = { google_sub: string; email: string; picture: string | null };
type SessionMember = { session: SessionRow | null; member: MemberRow | null };
/*
 * A page's request asks who is signed in several times over (the events, each board, the answer
 * itself), and each time was a trip to the database or two. A request that only reads (GET) asks once:
 * nothing it does changes the answer. What a request that changes things reads is never kept.
 */
const sessions = new WeakMap<Request, Promise<SessionRow | null>>();
const sessionMembers = new WeakMap<Request, Promise<SessionMember>>();
const reads = (c: { req: { method: string } }) => c.req.method === "GET" || c.req.method === "HEAD";
function once<E extends { Bindings: Env }, T>(
  c: Context<E>,
  known: WeakMap<Request, Promise<T>>,
  ask: () => Promise<T>,
): Promise<T> {
  if (!reads(c)) return ask();
  const key = c.req.raw;
  let answer = known.get(key);
  if (!answer) {
    answer = ask();
    known.set(key, answer);
    // One that failed is asked again.
    answer.catch(() => known.get(key) === answer && known.delete(key));
  }
  return answer;
}
/** After this request itself signed someone in or out. */
function forgetSession<E extends { Bindings: Env }>(c: Context<E>) {
  sessions.delete(c.req.raw);
  sessionMembers.delete(c.req.raw);
}

/**
 * A sign-in from before the picture came along (Ke Li 2026-12-28) takes the one another sign-in of the
 * same account knows, once, with nobody signing in again.
 */
async function withKnownPicture(db: D1Database, hash: string, row: SessionRow | null) {
  if (!row || row.picture || row.google_sub.startsWith(APPLE_PREFIX)) return row;
  const known = await db
    .prepare(
      "UPDATE member_sessions SET picture = (SELECT picture FROM member_sessions WHERE google_sub = ?1 AND picture IS NOT NULL ORDER BY expires_at DESC LIMIT 1) WHERE id_hash = ?2 AND EXISTS (SELECT 1 FROM member_sessions WHERE google_sub = ?1 AND picture IS NOT NULL) RETURNING picture",
    )
    .bind(row.google_sub, hash)
    .first<string>("picture");
  return known ? { ...row, picture: known } : row;
}
export function googleSession<E extends { Bindings: Env }>(c: Context<E>): Promise<SessionRow | null> {
  return once(c, sessions, async () => {
    const raw = getCookie(c, MEMBER_COOKIE);
    if (!raw) return null;
    const db = sessionsDb(c.env),
      hash = await sha256(raw);
    const row = await db
      .prepare("SELECT google_sub, email, picture FROM member_sessions WHERE id_hash = ? AND expires_at > ?")
      .bind(hash, now())
      .first<SessionRow>();
    return withKnownPicture(db, hash, row);
  });
}
/** The live member a Google account belongs to; deleted members no longer hold their account. */
export const memberByGoogle = (env: Env, sub: string) =>
  env.DB.prepare("SELECT * FROM members WHERE google_sub = ? AND deleted_at IS NULL").bind(sub).first<MemberRow>();

/**
 * A member from before Google who signs in with the very address on their own record is that member
 * (Ke Li 2026-12-30: 自动认出本人): Google has proved the address is theirs, so the account is bound as with
 * their 专属链接, which goes. Not the Owner, who binds in 设置, nor an address on more than one record.
 * Returns them, or null when nobody was waiting for this account.
 */
async function claimMember(env: Env, session: SessionRow): Promise<MemberRow | null> {
  const { google_sub: sub, email, picture } = session;
  if (sub.startsWith(APPLE_PREFIX) || (await memberByGoogle(env, sub))) return null;
  const { results } = await env.DB.prepare(
    `SELECT id, google_sub, is_owner FROM members WHERE deleted_at IS NULL
       AND (lower(email) = lower(?1) OR (google_sub IS NOT NULL AND lower(google_email) = lower(?1))) LIMIT 2`,
  )
    .bind(email)
    .all<Pick<MemberRow, "id" | "google_sub" | "is_owner">>();
  const [m] = results;
  if (!m || results.length > 1 || m.google_sub || m.is_owner) return null;
  await env.DB.batch([
    // A deleted member keeps their history but lets go of the Google account.
    env.DB.prepare("UPDATE members SET google_sub = NULL WHERE google_sub = ? AND deleted_at IS NOT NULL").bind(sub),
    env.DB.prepare(
      "UPDATE members SET google_sub = ?, google_email = ?, google_picture = ?, token_hash = NULL, token_enc = NULL WHERE id = ? AND google_sub IS NULL AND deleted_at IS NULL",
    ).bind(sub, email, picture, m.id),
  ]);
  return memberByGoogle(env, sub);
}

/**
 * claimMember where the sign-in is: this website's one group, or on the website of all groups those that
 * had a website of their own before, the only ones with members from before Google. Signing in never fails by it.
 */
async function claimMembers(env: Env, session: SessionRow): Promise<boolean> {
  if (session.google_sub.startsWith(APPLE_PREFIX)) return false;
  try {
    const own = env.DIRECTORY && env.GROUPS && besideHub(env) ? null : await claimMember(env, session);
    if (!env.DIRECTORY || !env.GROUPS) return !!own;
    const { results } = await directory(env)
      .prepare("SELECT * FROM groups WHERE old_host IS NOT NULL AND suspended_at IS NULL")
      .all<Group>();
    const claimed = await Promise.all(
      results.map(async (g) => {
        const group = await groupEnv(env, g);
        if (!(await claimMember(group, session))) return false;
        // 群组 shows the group at once. Not imported above: newGroup.ts imports this file.
        await (await import("./newGroup")).noteGroup(env, group);
        return true;
      }),
    );
    return !!own || claimed.includes(true);
  } catch (err) {
    console.error("looking for the member of a new sign-in failed:", err);
    return false;
  }
}

/**
 * The Google session on this browser and the live member it belongs to, in one trip to the database:
 * nearly every request starts here.
 */
export function googleSessionMember<E extends { Bindings: Env }>(c: Context<E>): Promise<SessionMember> {
  return once(c, sessionMembers, () => sessionMemberNow(c));
}
async function sessionMemberNow<E extends { Bindings: Env }>(c: Context<E>): Promise<SessionMember> {
  const raw = getCookie(c, MEMBER_COOKIE);
  if (!raw) return { session: null, member: null };
  const hash = await sha256(raw),
    at = now();
  if (c.env.SESSIONS) {
    // Two databases: who is signed in, then who that is in this group.
    const session = await googleSession(c);
    const member = session && (await memberByGoogle(c.env, session.google_sub));
    // Signing in happened at the website, so the group hears of the account's picture here (avatars.ts).
    return { session, member: session && member && (await keepGooglePicture(c.env, member, session)) };
  }
  const [s, m] = await c.env.DB.batch([
    c.env.DB.prepare(
      "SELECT google_sub, email, picture FROM member_sessions WHERE id_hash = ? AND expires_at > ?",
    ).bind(hash, at),
    c.env.DB.prepare(
      `SELECT * FROM members WHERE deleted_at IS NULL AND google_sub =
         (SELECT google_sub FROM member_sessions WHERE id_hash = ? AND expires_at > ?)`,
    ).bind(hash, at),
  ]);
  const session = await withKnownPicture(c.env.DB, hash, (s!.results[0] as SessionRow | undefined) ?? null);
  return { session, member: session ? ((m!.results[0] as MemberRow | undefined) ?? null) : null };
}

/**
 * As googleSessionMember, from the request alone: for the Worker's gate (gate.ts), which answers before
 * any route does. Null when nobody is signed in, or it is nobody of this group.
 */
export async function requestMember(request: Request, env: Env): Promise<MemberRow | null> {
  const raw = parseCookie(request.headers.get("Cookie") ?? "", MEMBER_COOKIE)[MEMBER_COOKIE];
  if (!raw) return null;
  const sub = await sessionsDb(env)
    .prepare("SELECT google_sub FROM member_sessions WHERE id_hash = ? AND expires_at > ?")
    .bind(await sha256(raw), now())
    .first<string>("google_sub");
  return sub ? memberByGoogle(env, sub) : null;
}

/** The member signed in on this browser: the test site's developer, else the Google account's. */
async function sessionMember<E extends { Bindings: Env }>(c: Context<E>): Promise<MemberRow | null | "signed_out"> {
  const developer = await developerMember(c);
  if (developer) return developer;
  const { session, member } = await googleSessionMember(c);
  return session ? member : "signed_out";
}

/** The member signed in on this browser, whatever their standing in the group, else null. */
export async function memberOnPage<E extends { Bindings: Env }>(c: Context<E>): Promise<MemberRow | null> {
  const m = await sessionMember(c);
  return m === "signed_out" ? null : m;
}

/** The active member signed in on this browser, else null: who may see the members-only 排行榜. */
export async function signedInMember<E extends { Bindings: Env }>(c: Context<E>): Promise<MemberRow | null> {
  const m = await sessionMember(c);
  return m !== "signed_out" && m?.status === "active" ? m : null;
}

export async function googleMember<E extends { Bindings: Env }>(c: Context<E>): Promise<MemberRow> {
  const m = await sessionMember(c);
  if (m === "signed_out") throw loginRequired();
  if (!m) throw new HttpError(409, "profile_required", "请先完善成员资料");
  if (m.status === "pending")
    throw new HttpError(403, "pending_approval", "你的入群申请正在等待审核，通过后才能报名活动");
  return m;
}

/**
 * Signs this browser (or the app's page) in as a Google account for 30 days, replacing who was.
 * `picture` undefined (an Apple sign-in) leaves the member's Google picture as it is.
 */
async function startSession(c: Ctx, sub: string, email: string, picture: string | null | undefined) {
  const raw = randomToken(),
    expires = new Date(Date.now() + 30 * 86400_000);
  const old = getCookie(c, MEMBER_COOKIE);
  const db = sessionsDb(c.env);
  // A sign-in that says nothing of a picture (Apple, a way linked to this account, the 总入口 handing
  // the browser over) keeps the one this account's other sign-ins know: 头像 would be empty without.
  const known =
    picture ??
    (await db
      .prepare(
        "SELECT picture FROM member_sessions WHERE google_sub = ? AND picture IS NOT NULL ORDER BY expires_at DESC LIMIT 1",
      )
      .bind(sub)
      .first<string>("picture"));
  await db.batch([
    db
      .prepare("DELETE FROM member_sessions WHERE expires_at < ? OR id_hash = ?")
      .bind(now(), old ? await sha256(old) : ""),
    db
      .prepare("INSERT INTO member_sessions (id_hash, google_sub, email, expires_at, picture) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha256(raw), sub, email, expires.toISOString(), known ?? null),
    ...(picture === undefined ? [] : [syncGooglePicture(db, sub, picture)]),
  ]);
  setCookie(c, MEMBER_COOKIE, raw, { ...cookieOptions(c), expires });
  forgetSession(c);
}

/**
 * Signs in as a Google account, or as the account it was linked to as a second way in (logins.ts):
 * an account made with Apple, to which its Google picture means nothing. Returns who that is, and
 * whether a member from before was found to be them (claimMembers).
 */
async function startGoogleSession(c: Ctx, sub: string, email: string, picture: string | null | undefined) {
  const to = await logins(c.env)?.signsInAs({ provider: "google", sub }, email);
  if (to) await startSession(c, to.sub, to.email, undefined);
  else await startSession(c, sub, email, picture);
  const claimed = !to && (await claimMembers(c.env, { google_sub: sub, email, picture: picture ?? null }));
  return { sub: to?.sub ?? sub, claimed };
}
/** Signs this page in as someone else, after 登录方式 made two accounts one (routes/groups.ts). */
export const switchSession = (c: Ctx, sub: string, email: string) => startSession(c, sub, email, undefined);

/**
 * The phone apps' own Google client IDs (GOOGLE_NATIVE_CLIENT_IDS, comma-separated). Google refuses
 * its sign-in page inside an app's web view, so the app signs in with the phone's Google account
 * and hands the page the ID token it got (POST /api/auth/native/google). None while missing.
 */
const nativeClientIds = (env: Env) =>
  (env.GOOGLE_NATIVE_CLIENT_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export const nativeSignInEnabled = (env: Env) => googleEnabled(env) && nativeClientIds(env).length > 0;
/** How old an app's ID token may be: it is used the moment it is made. */
const NATIVE_TOKEN_MAX_AGE_S = 300;

export const googleRoutes = new Hono<{ Bindings: Env }>();
googleRoutes.use("*", async (c, next) => {
  if (c.req.method !== "GET") requireSameOrigin(c);
  await next();
});
/** Who is signed in on this browser: /api/auth/session, and written into every page (boot.ts). */
export async function sessionInfo<E extends { Bindings: Env }>(c: Context<E>) {
  if (await developerMember(c))
    return {
      enabled: googleEnabled(c.env),
      signedIn: true,
      email: null,
      picture: null,
      hasMember: true,
      pending: false,
      role: "member",
      organizers: organizersEnabled(c.env),
      developer: true,
    };
  const { session, member } = await googleSessionMember(c);
  // What the admin pages let them do: owner, organizer (only while the flag is on) or member.
  const role = member && member.status === "active" ? memberRole(c.env, member) : "member";
  const stop = c.env.GROUP?.suspended;
  return {
    enabled: googleEnabled(c.env),
    signedIn: !!session,
    email: session?.email ?? null,
    picture: session?.picture ?? null,
    hasMember: !!member && member.status !== "pending",
    pending: member?.status === "pending",
    emailNotificationsEnabled: !!(c.env.RESEND_API_KEY && c.env.EMAIL_FROM),
    role,
    // Whether the 组织者 feature is on, so pages keep their old wording while it is off.
    organizers: organizersEnabled(c.env),
    // Signed in with an Apple ID alone (the iPhone app): 申请加入 then offers binding it to a member.
    apple: !!session?.google_sub.startsWith(APPLE_PREFIX),
    // A Google sign-in that knows no picture: the page asks Google for it once, unseen (askPicture.ts).
    ...(session &&
      !session.picture &&
      !session.google_sub.startsWith(APPLE_PREFIX) &&
      googleEnabled(c.env) && { askPicture: true }),
    // Why a stopped group was stopped, for its Owner and admins: it was written for the Owner, and may be
    // about someone. Everyone else reads on its page only that it is stopped, and since when.
    ...(stop?.reason && (role === "owner" || role === "admin") && { stopReason: stop.reason }),
    // To the Owner of a group under /g/, whether it has a 安全 PIN: what asks for one has them set it
    // first, and a group still on the password of its old website asks for that (auth.ts).
    ...(role === "owner" && { pin: (await pinState(c.env)) ?? undefined }),
    // To whoever lets people in, how many are waiting: the number on 管理这个群 of their own 我的.
    ...((role === "owner" || role === "admin") && {
      waiting:
        (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE status = 'pending'").first<{ n: number }>())
          ?.n ?? 0,
    }),
  };
}
googleRoutes.get("/session", async (c) => c.json(await sessionInfo(c)));
/**
 * Where a sign-in that failed says so: the group it was for, 我的群, or the site's own sign-in page. One
 * begun on an event's share link or on 加群 comes back there, where the same button is: the website of
 * all groups has no /login of its own (that address is the 总入口's).
 */
const failedAt = (next: string | null, error: string) => {
  // 绑定 Google 账号 on a member's own link: they are still there, and told there.
  if (isMemberLink(next)) return `${next}?error=${error}`;
  if (next === "/groups/join" || (next?.startsWith("/e/") && typedShare(next.slice(3))))
    return `${next}?error=${error}`;
  const at = /^\/g\/[a-z0-9-]+(?=\/|$)/.exec(next ?? "")?.[0];
  return `${/^\/groups(\/|$)/.test(next ?? "") ? "/groups" : `${at ?? ""}/login`}?error=${error}`;
};
googleRoutes.get("/google", async (c) => {
  // Google knows one address to come back to: the website's own, which then goes on to the group.
  if (basePath(c.env)) {
    const page = basePath(c.env) + (safeNext(c.req.query("next")) ?? "/me");
    return c.redirect(`/api/auth/google?next=${encodeURIComponent(page)}`);
  }
  const next = safeNext(c.req.query("next"));
  // Only to ask Google for the picture of who is signed in already (askPicture.ts): nothing is shown,
  // and whatever comes of it the page they were on opens again.
  const quiet = c.req.query("quiet") ? await googleSession(c) : null;
  if (c.req.query("quiet") && (!quiet || quiet.google_sub.startsWith(APPLE_PREFIX) || !googleEnabled(c.env)))
    return c.redirect(next ?? "/");
  if (!googleEnabled(c.env)) return c.redirect(failedAt(next, "not_configured"));
  const state = randomToken(),
    nonce = randomToken(),
    verifier = randomToken();
  const challenge = btoa(
    String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now()),
    c.env.DB.prepare("INSERT INTO oauth_states VALUES (?, ?, ?, ?)").bind(
      await sha256(state),
      nonce,
      verifier,
      new Date(Date.now() + 600_000).toISOString(),
    ),
  ]);
  setCookie(c, STATE_COOKIE, state, { ...cookieOptions(c), maxAge: 600 });
  if (next) setCookie(c, NEXT_COOKIE, next, { ...cookieOptions(c), maxAge: 600 });
  if (quiet) setCookie(c, QUIET_COOKIE, "1", { ...cookieOptions(c), maxAge: 600 });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${servedAt(c.env)}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    // "show": asked for by a tap on 用 Google 头像, so Google may show its page if it has to.
    ...(quiet
      ? { ...(c.req.query("quiet") !== "show" && { prompt: "none" }), login_hint: quiet.email }
      : { prompt: "select_account" }),
  }).toString();
  return c.redirect(url.toString());
});
googleRoutes.get("/google/callback", async (c) => {
  const state = c.req.query("state") ?? "",
    cookie = getCookie(c, STATE_COOKIE) ?? "";
  const next = safeNext(getCookie(c, NEXT_COOKIE)) ?? "/me";
  deleteCookie(c, STATE_COOKIE, cookieOptions(c));
  if (getCookie(c, NEXT_COOKIE)) deleteCookie(c, NEXT_COOKIE, cookieOptions(c));
  // Asked without a word (see /google): no error page whatever Google said, and nobody is signed in
  // or out by it. Only the picture of the very account that is signed in here is kept.
  const quiet = !!getCookie(c, QUIET_COOKIE);
  if (quiet) deleteCookie(c, QUIET_COOKIE, cookieOptions(c));
  const signInPage = quiet ? () => next : failedAt;
  if (!googleEnabled(c.env) || !state || !cookie || !timingSafeEqual(state, cookie))
    return c.redirect(signInPage(next, "invalid_state"));
  const saved = await c.env.DB.prepare(
    "DELETE FROM oauth_states WHERE id_hash = ? AND expires_at > ? RETURNING nonce, verifier",
  )
    .bind(await sha256(state), now())
    .first<{ nonce: string; verifier: string }>();
  if (!saved) return c.redirect(signInPage(next, "invalid_state"));
  if (c.req.query("error")) return c.redirect(signInPage(next, "cancelled"));
  const code = c.req.query("code");
  if (!code) return c.redirect(signInPage(next, "failed"));
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: c.env.GOOGLE_CLIENT_ID!,
        client_secret: c.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${servedAt(c.env)}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("token exchange failed");
    const tokens = (await response.json()) as { id_token?: string };
    if (!tokens.id_token) throw new Error("missing ID token");
    const { payload } = await jwtVerify(tokens.id_token, keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: c.env.GOOGLE_CLIENT_ID!,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "nonce", "email"],
    });
    if (
      payload.nonce !== saved.nonce ||
      payload.email_verified !== true ||
      typeof payload.email !== "string" ||
      !payload.sub ||
      (payload.azp !== undefined && payload.azp !== c.env.GOOGLE_CLIENT_ID)
    )
      throw new Error("invalid claims");
    if (quiet) {
      const session = await googleSession(c),
        picture = profilePicture(payload.picture),
        raw = getCookie(c, MEMBER_COOKIE);
      if (raw && picture && session?.google_sub === payload.sub)
        await sessionsDb(c.env)
          .prepare("UPDATE member_sessions SET picture = ? WHERE id_hash = ?")
          .bind(picture, await sha256(raw))
          .run();
      return c.redirect(next);
    }
    const { claimed } = await startGoogleSession(c, payload.sub, payload.email, profilePicture(payload.picture));
    // Their 专属链接 is gone now that they are bound, and with it the page they came from.
    return c.redirect(claimed && isMemberLink(next) ? "/me" : next);
  } catch {
    // Never log codes, tokens, or provider responses.
    return c.redirect(signInPage(next, "failed"));
  }
});
/** The Google account a token from the phone's own sheet proves (the apps; nothing is logged). */
export async function verifyNativeGoogle(env: Env, idToken: string) {
  if (!nativeSignInEnabled(env)) throw new HttpError(404, "not_found", "这个网站还不支持 App 登录");
  const ids = nativeClientIds(env);
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(idToken, keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      // An iPhone's token is made out to the app's own ID; Android's to the website's, on behalf
      // of the app (azp).
      audience: [...ids, env.GOOGLE_CLIENT_ID!],
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "email"],
      maxTokenAge: NATIVE_TOKEN_MAX_AGE_S,
    }));
  } catch {
    // Never log tokens.
    throw new HttpError(401, "login_failed", "登录失败，请重试");
  }
  const forApp = [payload.aud].flat().some((a) => ids.includes(a!)) || ids.includes(String(payload.azp ?? ""));
  if (!forApp || payload.email_verified !== true || typeof payload.email !== "string" || !payload.sub)
    throw new HttpError(401, "login_failed", "登录失败，请重试");
  return { sub: payload.sub, email: payload.email, picture: profilePicture(payload.picture) };
}
googleRoutes.post("/native/google", async (c) => {
  if (!nativeSignInEnabled(c.env)) throw new HttpError(404, "not_found", "这个网站还不支持 App 登录");
  const body = await readJson(c.req.raw);
  // 「我已经是群成员」: signed in with Apple just now and found nobody, so this Google sign-in also
  // binds that Apple ID to the Google account's member. Read before the new session replaces it.
  const appleSub = body.linkApple === true ? await unmatchedAppleSub(c) : null;
  const google = await verifyNativeGoogle(c.env, str(body.idToken));
  await startGoogleSession(c, google.sub, google.email, google.picture);
  const appleLinked = appleSub ? await bindApple(c.env, google.sub, appleSub) : false;
  return c.json({ ok: true, ...(body.linkApple === true ? { appleLinked } : {}) });
});

/**
 * Sign in with Apple in the iPhone app (Ke Li 2026-12-08: the App Store asks for it next to Google).
 * A member who joined with Google binds their Apple ID once, and from then on Apple signs them in as
 * that Google account. An Apple ID bound to nobody signs in as 'apple:<sub>' in place of a Google
 * account: such a person can apply to join like anyone, and is kept that way from then on.
 */
const appleIds = (env: Env) =>
  (env.APPLE_NATIVE_CLIENT_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export const appleSignInEnabled = (env: Env) => appleIds(env).length > 0;
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
export { APPLE_PREFIX };

export async function verifyApple(env: Env, token: string): Promise<{ sub: string; email: string | null }> {
  try {
    const { payload } = await jwtVerify(token, appleKeys, {
      issuer: "https://appleid.apple.com",
      audience: appleIds(env),
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat"],
      maxTokenAge: NATIVE_TOKEN_MAX_AGE_S,
    });
    if (typeof payload.sub !== "string" || !/^[\w.-]{1,255}$/.test(payload.sub)) throw new Error("sub");
    // Apple sends email_verified as "true" or true; its relay addresses count as verified.
    const verified = payload.email_verified === true || payload.email_verified === "true";
    const email = verified && typeof payload.email === "string" && payload.email.length <= 320 ? payload.email : null;
    return { sub: payload.sub, email };
  } catch {
    // Never log tokens.
    throw new HttpError(401, "login_failed", "登录失败，请重试");
  }
}

/** The live member an Apple ID signs in as: bound to a member, or joined with it alone. */
const memberByApple = (env: Env, sub: string) =>
  env.DB.prepare("SELECT * FROM members WHERE deleted_at IS NULL AND (apple_sub = ?1 OR google_sub = ?2) LIMIT 1")
    .bind(sub, APPLE_PREFIX + sub)
    .first<MemberRow>();

/** The Apple ID this browser is signed in with, if it belongs to no member yet. */
async function unmatchedAppleSub(c: Ctx): Promise<string | null> {
  const { session, member } = await googleSessionMember(c);
  if (!session?.google_sub.startsWith(APPLE_PREFIX) || member) return null;
  return session.google_sub.slice(APPLE_PREFIX.length);
}

/** Binds an Apple ID to the live member of a Google account; false if either is taken or missing. */
async function bindApple(env: Env, googleSub: string, appleSub: string): Promise<boolean> {
  if (googleSub.startsWith(APPLE_PREFIX) || (await memberByApple(env, appleSub))) return false;
  try {
    const [, bound] = await env.DB.batch([
      // A deleted member lets go of their Apple ID, as of their Google account.
      env.DB.prepare("UPDATE members SET apple_sub = NULL WHERE apple_sub = ? AND deleted_at IS NOT NULL").bind(
        appleSub,
      ),
      env.DB.prepare(
        "UPDATE members SET apple_sub = ? WHERE google_sub = ? AND deleted_at IS NULL AND apple_sub IS NULL",
      ).bind(appleSub, googleSub),
    ]);
    return !!bound!.meta.changes;
  } catch {
    return false;
  }
}

/** The account an Apple ID was linked to as a second way in (logins.ts), as a sign-in names it; null for none. */
const appleSignsInAs = async (env: Env, sub: string, email: string | null) =>
  (await logins(env)?.signsInAs({ provider: "apple", sub }, email)) ?? null;

/**
 * Signs this page in as an Apple ID that Apple (or the 总入口, for the app) has vouched for. `to`: who
 * it signs in as, where the caller has asked already.
 */
async function signInApple(
  c: Ctx,
  sub: string,
  email: string | null,
  authorizationCode: unknown,
  to?: { sub: string; email: string } | null,
) {
  await keepAppleToken(c.env, sub, authorizationCode);
  // Linked to an account: that account, in every group alike.
  if (to === undefined) to = await appleSignsInAs(c.env, sub, email);
  if (to) {
    await startSession(c, to.sub, to.email, undefined);
    return !!(await memberByGoogle(c.env, to.sub));
  }
  const m = await memberByApple(c.env, sub);
  if (m?.google_sub) {
    await startSession(c, m.google_sub, m.google_email ?? email ?? "", undefined);
    return true;
  }
  // Every member has an email (Apple's relay address is fine): only a first sign-in may withhold it.
  if (!email) throw new HttpError(400, "apple_email_required", "请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱");
  // Nobody yet: signed in as the Apple ID alone. The app then offers 「我已经是群成员」 (a Google
  // sign-in that binds it) or applying to join.
  await startSession(c, APPLE_PREFIX + sub, email, undefined);
  return false;
}

googleRoutes.post("/native/apple", async (c) => {
  if (!appleSignInEnabled(c.env)) throw new HttpError(404, "not_found", "这个网站还不支持 Apple 登录");
  const body = await readJson(c.req.raw);
  const { sub, email } = await verifyApple(c.env, str(body.identityToken));
  return c.json({ ok: true, member: await signInApple(c, sub, email, body.authorizationCode) });
});

/**
 * A note from the 总入口 signs in once: its number is kept, with the sign-in states, until the note
 * would have run out anyway, and a second showing of it is refused (the review of 2026-12-24, S10).
 */
async function firstUse(env: Env, payload: JWTPayload): Promise<boolean> {
  if (typeof payload.jti !== "string" || !payload.jti) return false;
  const until = new Date(((payload.exp ?? 0) + 60) * 1000).toISOString();
  const [, kept] = await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now()),
    env.DB.prepare(
      "INSERT INTO oauth_states (id_hash, nonce, verifier, expires_at) VALUES (?, '', '', ?) ON CONFLICT (id_hash) DO NOTHING",
    ).bind(`note:${await sha256(payload.jti)}`, until),
  ]);
  return (kept?.meta.changes ?? 0) > 0;
}

/**
 * One sign-in for every group in the app (Ke Li 2026-12-09): the app signed in to the 总入口 once
 * with the phone's Apple ID or Google account, and on opening this group hands the page a note the
 * 总入口 signed for this site alone, two minutes long, naming that account. The page is then signed
 * in exactly as if the phone's own sheet had been used here (above). Off (404) without HUB_ORIGIN;
 * signing in on the website, and in the app by hand, stays as it is.
 */
googleRoutes.post("/app", async (c) => {
  if (!c.env.HUB_ORIGIN) throw new HttpError(404, "not_found", "这个网站还不支持 App 登录");
  const body = await readJson(c.req.raw);
  const payload = await hubSigned(c.env, str(body.note), ["jti"]);
  const failed = new HttpError(401, "login_failed", "登录失败，请重试");
  // Only a note made for signing in: a question to /api/hub/me is not one.
  if (payload.use !== "signin" || !(await firstUse(c.env, payload))) throw failed;
  const who = (v: unknown) => {
    const o = (v && typeof v === "object" ? v : {}) as { sub?: unknown; email?: unknown; picture?: unknown };
    return typeof o.sub === "string" && o.sub && typeof o.email === "string" && o.email.length <= 320 && o.email
      ? { sub: o.sub, email: o.email, picture: o.picture }
      : null;
  };
  const google = who(payload.google),
    apple = who(payload.apple);
  // Someone signed in here by hand as a member, opening the group with an app account this group
  // doesn't know (they joined with another Google account): they stay signed in as they are.
  const keep = async (known: boolean) => !known && !!(await googleSessionMember(c)).member;
  // Each kind of account only where the site itself signs it in.
  if (google && !apple && /^[\w-]{1,255}$/.test(google.sub) && googleEnabled(c.env)) {
    const to = await logins(c.env)?.signsInAs({ provider: "google", sub: google.sub }, google.email);
    const member = !!(await memberByGoogle(c.env, to?.sub ?? google.sub));
    if (await keep(member)) return c.json({ ok: true, member: true, kept: true });
    if (to) await startSession(c, to.sub, to.email, undefined);
    else await startSession(c, google.sub, google.email, profilePicture(google.picture));
    return c.json({ ok: true, member });
  }
  if (apple && !google && /^[\w.-]{1,255}$/.test(apple.sub) && appleSignInEnabled(c.env)) {
    const to = await appleSignsInAs(c.env, apple.sub, apple.email);
    const known = to ? await memberByGoogle(c.env, to.sub) : await memberByApple(c.env, apple.sub);
    if (await keep(!!known)) return c.json({ ok: true, member: true, kept: true });
    return c.json({ ok: true, member: await signInApple(c, apple.sub, apple.email, body.authorizationCode, to) });
  }
  throw failed;
});

/**
 * 「我的群」 → a group on a phone or a computer (Ke Li 2026-12-23: 同一个 app 的体验): the 总入口 at this
 * same address sends its signed-in visitor here with a note, as it does for the app, and the group opens
 * signed in. The note counts only in the browser it was made for, which holds its number in a cookie, so
 * that nobody can be signed in as someone else by a link. Whatever is wrong with it, the page opens.
 */
const ENTER_COOKIE = "__Host-enter";
/** The page of a group to open after it: only one of its own. */
const hubNext = (to: string | undefined) =>
  to && /^\/(me|groups(\/(apply|create|manage|join|looks|push|events|me))?|admin\/google|e\/[\w-]+)$/.test(to)
    ? to
    : "/me";
/**
 * The same address under a 群号 that is no group's: it opens the page as a group's does (above), so
 * that this address tells nobody which 群号 are taken (gate.ts). That page then says there is none.
 */
export function hubOfNoGroup(c: Context<{ Bindings: Env }>, slug: string) {
  deleteCookie(c, ENTER_COOKIE, { path: "/", secure: true });
  return c.redirect(`/g/${slug}${hubNext(c.req.query("next"))}`);
}
googleRoutes.get("/hub", async (c) => {
  const next = hubNext(c.req.query("next"));
  const open = () => c.redirect(basePath(c.env) + next);
  const number = getCookie(c, ENTER_COOKIE);
  deleteCookie(c, ENTER_COOKIE, { path: "/", secure: true });
  if (!besideHub(c.env) || !googleEnabled(c.env) || !number) return open();
  const payload = await hubSigned(c.env, c.req.query("note"), ["jti"]).catch(() => null);
  const who =
    payload?.use === "signin"
      ? (payload.google as { sub?: unknown; email?: unknown; picture?: unknown } | undefined)
      : undefined;
  if (
    !payload ||
    typeof payload.browser !== "string" ||
    !timingSafeEqual(payload.browser, await sha256(number)) ||
    typeof who?.sub !== "string" ||
    !/^[\w-]{1,255}$/.test(who.sub) ||
    typeof who.email !== "string" ||
    !(await firstUse(c.env, payload))
  )
    return open();
  // A Google account linked to an account made with Apple is that account (logins.ts).
  const linked = await logins(c.env)?.primary({ provider: "google", sub: who.sub });
  const as = linked ? { sub: sessionSub(linked), email: linked.email } : { sub: who.sub, email: who.email };
  // Signed in here already as the same account, or by hand as a member with another one: left so.
  const { session, member } = await googleSessionMember(c);
  // The account's own Google picture, which the 总入口 passes on from its sign-in; not a linked one's.
  const picture = linked ? null : profilePicture(who.picture);
  if (session?.google_sub !== as.sub && !(member && !(await memberByGoogle(c.env, as.sub)))) {
    await startSession(c, as.sub, as.email, picture ?? undefined);
    if (!linked) await claimMembers(c.env, { google_sub: as.sub, email: as.email, picture });
  } else if (picture && session?.google_sub === as.sub && session.picture !== picture) {
    // Signed in here already, by a sign-in that knew of no picture or an older one: it has it now.
    const raw = getCookie(c, MEMBER_COOKIE);
    if (raw)
      await sessionsDb(c.env)
        .prepare("UPDATE member_sessions SET picture = ? WHERE id_hash = ?")
        .bind(picture, await sha256(raw))
        .run();
    forgetSession(c);
  }
  return open();
});

/** 个人信息 in the app: a member signed in with Google binds the phone's Apple ID. */
googleRoutes.post("/apple/link", async (c) => {
  if (!appleSignInEnabled(c.env)) throw new HttpError(404, "not_found", "这个网站还不支持 Apple 登录");
  const session = await googleSession(c);
  if (!session) throw loginRequired();
  const body = await readJson(c.req.raw);
  const { sub } = await verifyApple(c.env, str(body.identityToken));
  await keepAppleToken(c.env, sub, body.authorizationCode);
  const m = await memberByGoogle(c.env, session.google_sub);
  if (!m) throw new HttpError(409, "profile_required", "请先完善成员资料");
  if (m.apple_sub === sub) return c.json({ ok: true });
  if (m.apple_sub) throw new HttpError(409, "apple_linked", "你已经关联了另一个 Apple 账号");
  if (!(await bindApple(c.env, session.google_sub, sub)))
    throw new HttpError(409, "apple_taken", "这个 Apple 账号已经关联了另一位成员");
  return c.json({ ok: true });
});
/**
 * 申请加入 as whoever is signed in, in the group `env` is: from the group's own page, and from the
 * website's join page with an invite code (routes/groups.ts).
 */
export async function registerMember(env: Env, session: SessionRow, body: Record<string, unknown>) {
  const existing = await memberByGoogle(env, session.google_sub);
  if (existing?.status === "pending") throw new HttpError(409, "already_applied", "你的入群申请已经提交，请等待审核");
  if (existing) throw new HttpError(409, "already_registered", "此 Google 账号已关联成员，请返回我的页面");
  const claimed = await claimMember(env, session);
  if (claimed) return { id: claimed.id, pending: claimed.status === "pending" };
  if (await emailTaken(env, session.email)) throw googleEmailTaken();
  // A deleted member keeps their history but lets go of the Google account, so it can apply anew.
  await env.DB.prepare("UPDATE members SET google_sub = NULL WHERE google_sub = ? AND deleted_at IS NOT NULL")
    .bind(session.google_sub)
    .run();
  // Like 申请加入: the Owner or an admin approves every newcomer before they can sign up for
  // anything, unless 入群不需要审核 is on. Same two names as 申请加入 (用户名 for the roster, 昵称
  // for the admin), plus an optional note.
  const { member, approved } = await applyToJoin(env, {
    username: str(body.username),
    wechatNickname: str(body.wechatNickname),
    message: str(body.message),
    googleSub: session.google_sub,
    googleEmail: session.email,
  });
  await syncGooglePicture(env.DB, session.google_sub, session.picture).run();
  return { id: member.id, pending: !approved };
}
googleRoutes.post("/register", async (c) => {
  const session = await googleSession(c);
  if (!session) throw loginRequired();
  // A group among the others is joined with an invite code or an event's share link, which is how its
  // members decide who hears of it (routes/groups.ts): the group's address alone lets nobody in.
  if (c.env.GROUP) throw new HttpError(403, "invite_required", "加入这个群需要邀请码，请向群里的朋友要一个");
  return c.json(await registerMember(c.env, session, await readJson(c.req.raw)));
});
googleRoutes.post("/link", async (c) => {
  const session = await googleSession(c);
  if (!session) throw loginRequired();
  const body = await readJson(c.req.raw);
  const m = await memberByToken(c.env, str(body.token));
  if (!m) throw new HttpError(403, "invalid_link", "原成员链接无效，请联系群主");
  if (m.google_sub === session.google_sub) return c.json({ ok: true });
  const holder = await memberByGoogle(c.env, session.google_sub);
  if (holder) throw new HttpError(409, "already_linked", "此成员或 Google 账号已绑定，请使用原账号登录");
  // The member's own email may match; anyone else's may not.
  if (await emailTaken(c.env, session.email, m.id)) throw googleEmailTaken();
  try {
    const result = await c.env.DB.prepare(
      // Bound to Google, the old link stops working: 专属链接 are going away (Ke Li 2026-11-04).
      "UPDATE members SET google_sub = ?, google_email = ?, google_picture = ?, token_hash = NULL, token_enc = NULL WHERE id = ? AND google_sub IS NULL AND deleted_at IS NULL",
    )
      .bind(session.google_sub, session.email, session.picture, m.id)
      .run();
    if (!result.meta.changes) throw new Error("already linked");
  } catch {
    throw new HttpError(409, "already_linked", "此成员或 Google 账号已绑定，请使用原账号登录");
  }
  return c.json({ ok: true });
});
googleRoutes.post("/logout", async (c) => {
  await endDeveloperSession(c);
  const raw = getCookie(c, MEMBER_COOKIE);
  // 退出所有设备: every sign-in of the same account, on whichever browser or phone it was made.
  const { everywhere } = (await c.req.json().catch(() => ({}))) as { everywhere?: unknown };
  if (raw)
    await sessionsDb(c.env)
      .prepare(
        everywhere === true
          ? `DELETE FROM member_sessions WHERE google_sub =
               (SELECT google_sub FROM member_sessions WHERE id_hash = ?1) OR id_hash = ?1`
          : "DELETE FROM member_sessions WHERE id_hash = ?1",
      )
      .bind(await sha256(raw))
      .run();
  deleteCookie(c, MEMBER_COOKIE, cookieOptions(c));
  // One sign-in with the 总入口 at the same address (ops/src/index.ts), so one sign-out.
  if (besideHub(c.env))
    for (const name of ["__Host-ops", "__Host-ops-sub"]) deleteCookie(c, name, { path: "/", secure: true });
  return c.json({ ok: true });
});
