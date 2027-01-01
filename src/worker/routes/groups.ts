import type { CodeSent } from "../../shared/types";
import type { OwnerChanged } from "../../shared/rallyTypes";
import { AI_PROVIDERS, type AiMenu, type AiProvider } from "../../shared/ai";
import type { PriceFound, SiteSettingsAnswer } from "../../shared/types";
import type {
  AddressCheck,
  AnnouncedTo,
  Announcements,
  AnnounceSent,
  ApplicationDetail,
  DecidedApplication,
  DeviceCounts,
  GroupApplication,
  GroupDetail,
  GroupInvitation,
  GroupMade,
  HomeGroups,
  InvitedGroup,
  InviteJoined,
  ListedGroup,
  ManageHome,
  RallyMe,
  OwnApplication,
  PushTest,
  Reviewer,
  SharedEventView,
  SharedJoined,
  SignInWays,
  SiteAiUse,
  SiteLogEntry,
  SitePush,
  WaitingApplication,
  WaitingRename,
} from "../../shared/rallyTypes";
import { accountAvatar, everywhere, keepAccountPicture, keepOnAccount, membersOf } from "../accountAvatar";
import { keepGooglePicture } from "../avatars";
import { deleteAccount, GroupRefuses } from "../accountDelete";
import { errorText, requestLang } from "../errorText";
import { type Context, Hono } from "hono";
import { isSiteLang } from "../../shared/rules";
import { DEFAULT_TZ } from "../../shared/time";
import { announce, announced, announcedTo, owners, SUBJECT_MAX, sentOfLate, TEXT_MAX } from "../announce";
import { sendEmail, site } from "../approvalEmail";
import { APPLE_PREFIX } from "../appleTokens";
import { MAINTAINER_CONTACT } from "../../shared/contact";
import { groupNo } from "../../shared/groupNumber";
import { spentOn } from "../../shared/figures";
import { groupTagOf } from "../../shared/groupTags";
import { isTheme, LEGACY_THEMES, normalizeTheme, type ThemeId } from "../../shared/themes";
import { aiChoicesIn, aiMenu } from "../ai";
import { lookUpPrice } from "../priceLookup";
import {
  type Account,
  accountFor,
  addReviewer,
  allGroups,
  type Application,
  applyAfter,
  tellsReviewers,
  applications,
  decide,
  directory,
  groupsOf,
  lastApplication,
  removeReviewer,
  type Group,
  type Named,
  namedAs,
  reviewers,
  slugFree,
  runs,
  within,
  slugProblem,
  suspendGroup,
  withdraw,
} from "../directory";
import type { Env } from "../env";
import { KEPT_DAYS } from "../../shared/groupEnd";
import { deleteGroup, endOf, readyToDelete, tellDeleted } from "../groupEnd";
import { candidates, changeOwner } from "../ownerChange";
import { besideHub, groupEnv } from "../groupEnv";
import { oldAddressMode, setOldAddressMode } from "../oldAddress";
import { accountMember, hubGroupsWhole } from "../hub";
import { venueMapSvg } from "../venueMap";
import {
  drainPushes,
  endpointOf,
  pushKinds,
  pushTest,
  pushWelcome,
  setPushKind,
  subscribe,
  unsubscribe,
  pageKeys,
} from "../push";
import {
  appleSignInEnabled,
  googleSession,
  googleSessionMember,
  memberByGoogle,
  MEMBER_COOKIE,
  registerMember,
  nativeSignInEnabled,
  requireSameOrigin,
  switchSession,
  verifyApple,
  verifyNativeGoogle,
} from "../googleAuth";
import { AccountsClash, link, sessionSub, unlink, waysOf } from "../logins";
import { keepAppleToken } from "../appleTokens";
import { badRequest, HttpError, readJson, str } from "../http";
import {
  addNote,
  applicationDetail,
  decidedApplications,
  groupColor,
  groupDetail,
  groupNamed,
  groupsNear,
  handleNote,
  inShort,
  type Did,
  log,
  logged,
  type ManageRole,
  noteText,
  overview,
  reviewerList,
  risingGroups,
  runsSite,
  sawRising,
  superAdmin,
  waitingFor,
  wholeSite,
} from "../manage";
import { applyForGroup, approveGroup, makeGroup, noteGroup } from "../newGroup";
import { groupByInvite, inviteOf, revokeInvites } from "../invites";
import { sharedEvent, wishSignup } from "../eventShares";
import { signUpIfOpen, summaries } from "../events";
import { autoJoinEnabled, inviteDays } from "../joining";
import { typedInvite, typedShare } from "../../shared/invite";
import { decideRename, tellAsker, waitingRenames } from "../renames";
import { tellFlagged } from "../siteAlerts";
import { applicationMail, decisionMail, langOf, stoppedByMail, stoppedMail, toEach } from "../siteMail";
import {
  allSiteSettings,
  BUDGET_MAX,
  budgetLevel,
  forgetSiteSettings,
  newGroupDefaults,
  priceList,
  pricesOf,
  readAiPicks,
  readCap,
  readNewGroupDefaults,
  readPrices,
  setSiteSettings,
  siteAiCap,
  siteBudget,
  sitePrices,
  thisMonth,
} from "../siteSettings";
import { readShortcut, shortcutIn } from "../calories";
import {
  type Asker,
  CONFIRMED_MINUTES,
  forgetPin,
  givePin,
  pinConfirmed,
  pinStatus,
  sendPinCode,
  setPin,
} from "../managePin";
import { checkNow, healthOf, troubleCount } from "../siteHealth";
import { deviceCounts } from "../devices";
import { feedback } from "../feedback";
import { getCookie } from "hono/cookie";
import { sha256 } from "../lib/crypto";

/*
 * 我的群, 申请创建群 and its 审批 (Ke Li 2026-12-23), on the website that will hold every group: the
 * test site and badminton.llmat.dev, as nothing else has the directory (404 there). Signed in as on the rest of the site.
 * Three roles above the groups, all by Google email, who work in 管理 (manage.ts): the 超级管理员
 * decides applications, stops groups, changes 全站设置 and names the others. A 网站管理员 (Ke Li
 * 2026-12-24) does the same but names nobody and doesn't read the record. A 审核员 decides
 * applications (not their own), sees each group's figures and flags one for those two. None sees
 * the members or the money of a group here, and none deletes anything.
 */

type C = Context<{ Bindings: Env }>;

/** Who is signed in, and what they may do. An Apple account's email names nobody: roles go by Google's. */
async function who(c: C) {
  const db = directory(c.env);
  const { session, member } = await googleSessionMember(c);
  if (!session) throw new HttpError(401, "login_required", "请先用 Google 登录");
  const apple = session.google_sub.startsWith(APPLE_PREFIX);
  // The pages say which language they are read in (X-Lang): the website's emails to them follow it.
  const lang = c.req.header("X-Lang");
  const signedIn = {
    provider: apple ? ("apple" as const) : ("google" as const),
    sub: apple ? session.google_sub.slice(APPLE_PREFIX.length) : session.google_sub,
    email: session.email.toLowerCase(),
    name: member?.username ?? session.email.split("@")[0]!,
  };
  // One trip to the directory for both, and nothing written when the account is as it was: every
  // page of 群组 and 管理, and each group's own for the look, starts here.
  const [found, named] = await db.batch<{
    id: string;
    email: string;
    name: string;
    lang: string | null;
    google_picture: string | null;
    role: Named;
  }>([
    db
      .prepare("SELECT id, email, name, lang, google_picture FROM accounts WHERE provider = ? AND sub = ?")
      .bind(signedIn.provider, signedIn.sub),
    db.prepare("SELECT role FROM reviewers WHERE email = ?").bind(signedIn.email),
  ]);
  const kept = found!.results[0];
  const same =
    kept && kept.email === signedIn.email && kept.name === signedIn.name && (!isSiteLang(lang) || kept.lang === lang);
  const account: Account = same
    ? { id: kept.id, ...signedIn }
    : await accountFor(db, signedIn, isSiteLang(lang) ? lang : null);
  // The Google picture this sign-in came with is the account's (accountAvatar.ts): every group shows
  // it from there, whether or not its own member ever had one. Written only when it is another.
  if (!apple && session.picture && session.picture !== kept?.google_picture)
    await keepAccountPicture(c.env, account.id, session.picture);
  const role: ManageRole = apple
    ? null
    : account.email === superAdmin(c.env)
      ? "super"
      : (named!.results[0]?.role ?? null);
  // As a group knows them (hub.ts): for what is done in each group of theirs from here.
  const known = {
    email: apple ? "" : session.email,
    sub: apple ? null : session.google_sub,
    apple: apple ? session.google_sub.slice(APPLE_PREFIX.length) : null,
  };
  return { db, account, role, known };
}

async function reviewer(c: C) {
  const me = await who(c);
  if (!me.role) throw new HttpError(403, "forbidden", "你没有审核的权限");
  return { ...me, role: me.role };
}

/** The 超级管理员 or a 网站管理员 (Ke Li 2026-12-24): every guard for what both may do is this one. */
async function runner(c: C) {
  const me = await who(c);
  if (!runsSite(me.role)) throw new HttpError(403, "forbidden", "只有超级管理员和网站管理员能做这个操作");
  return me;
}

async function boss(c: C) {
  const me = await who(c);
  if (me.role !== "super") throw new HttpError(403, "forbidden", "只有超级管理员能做这个操作");
  return me;
}

/** As the 管理 PIN knows whoever asks (managePin.ts): their address and this browser's sign-in. */
const asker = async (c: C, me: { account: Account }): Promise<Asker> => ({
  email: me.account.email,
  session: await sha256(getCookie(c, MEMBER_COOKIE) ?? ""),
});

/** For what is dangerous in 管理: their role is not enough, the 管理 PIN was given on this browser lately. */
async function confirmed<T extends { db: D1Database; account: Account }>(c: C, me: T): Promise<T> {
  await pinConfirmed(me.db, await asker(c, me));
  return me;
}

/** Sent after the answer; an email that fails changes nothing, as the pages show the same. */
const later = (c: C, work: Promise<unknown>) => c.executionCtx.waitUntil(work.catch((e) => console.error(e)));

/** To everyone who can decide it but the applicant. */
async function tellReviewers(env: Env, db: D1Database, a: Application, from: Account) {
  const all = new Set([superAdmin(env), ...(await reviewers(db))]);
  all.delete(from.email);
  const said = {
    name: from.name,
    email: from.email,
    group: a.group_name,
    slug: a.slug,
    place: a.place,
    size: a.size,
    intro: a.intro,
    link: site(env, `/groups/manage/applications/${a.id}`),
  };
  await toEach(db, all, applicationMail, said, (to, mail, i) =>
    sendEmail(env, { to, ...mail, key: `group-application/${a.id}/${i}` }),
  );
}

/** `group`: the group the approval made, where it made one (an application from before leaves that to its applicant). */
async function tellApplicant(env: Env, db: D1Database, a: Application, group?: Group) {
  const to = await db.prepare("SELECT email FROM accounts WHERE id = ?").bind(a.account_id).first<string>("email");
  if (!to) return;
  const mail = decisionMail[await langOf(db, to)]({
    group: a.group_name,
    approved: a.status === "approved",
    made: group ? { no: groupNo(group.number), slug: group.slug, link: site(env, `/g/${group.slug}`) } : null,
    note: a.decision_note,
    start: site(env, "/groups/create"),
    again: site(env, "/groups"),
  });
  await sendEmail(env, { to, ...mail, key: `group-decision/${a.id}` });
}

/** To the Owner of a group that was stopped or opened again. */
async function tellOwner(env: Env, db: D1Database, slug: string, stopped: boolean, reason: string | null) {
  const { group, facts } = await groupDetail(db, slug);
  if (!facts.owner_email) return;
  const mail = stoppedMail[await langOf(db, facts.owner_email)]({
    group: group.name,
    stopped,
    reason,
    contact: MAINTAINER_CONTACT,
    link: site(env, `/g/${group.slug}/me`),
    keptDays: KEPT_DAYS,
  });
  await sendEmail(env, {
    to: facts.owner_email,
    ...mail,
    key: `group-stop/${group.id}/${stopped ? "stop" : "resume"}/${Date.now()}`,
  });
}

async function tellSuper(env: Env, db: D1Database, by: Account, g: Group, stopped: boolean, reason: string | null) {
  const to = superAdmin(env);
  if (!to) return;
  const mail = stoppedByMail[await langOf(db, to)]({
    group: g.name,
    stopped,
    reason,
    name: by.name,
    email: by.email,
    link: site(env, `/groups/manage/groups/${g.slug}`),
  });
  await sendEmail(env, { to, ...mail, key: `group-stop-super/${g.id}/${stopped ? "stop" : "resume"}/${Date.now()}` });
}

const shown = (a: Application): GroupApplication => ({
  id: a.id,
  groupName: a.group_name,
  place: a.place,
  size: a.size,
  intro: a.intro,
  status: a.status,
  appliedAt: a.applied_at,
  used: !!a.used_at,
  // What the group will be, where the application says (those since 2026-12-24): never the password.
  ...(a.slug && { groupSlug: a.slug, theme: a.theme, approval: a.approval !== 0, username: a.username }),
  // Where they play; none said is Pacific time.
  timeZone: a.time_zone ?? DEFAULT_TZ,
});

/** Their own, to the applicant: with what whoever decided it wrote to them, as in the email. */
const own = (a: Application): OwnApplication => ({ ...shown(a), note: a.decision_note, decidedAt: a.decided_at });
/** And with the group the approval made, to welcome its Owner there (the 建群 page). */
async function ownWithGroup(db: D1Database, a: Application | null): Promise<OwnApplication | null> {
  if (!a) return null;
  const made =
    a.group_id && a.slug
      ? await db
          .prepare("SELECT slug, number, name FROM groups WHERE id = ?")
          .bind(a.group_id)
          .first<Pick<Group, "slug" | "number" | "name">>()
      : null;
  return { ...own(a), ...(made && { made }) };
}

export const groupRoutes = new Hono<{ Bindings: Env }>();
groupRoutes.use("*", async (c, next) => {
  directory(c.env); // 404 on a site without one, before anything else
  if (c.req.method !== "GET") requireSameOrigin(c);
  await next();
});

/**
 * The groups' own stylesheet at an address that stays (Vite names the file after its content): Rally's
 * pages (ops/src/home.ts) are drawn with it, so that Rally and a group look the same (Ke Li 2026-12-24).
 */
groupRoutes.get("/look.css", async (c) => {
  const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
  const href = /<link rel="stylesheet"[^>]*href="(\/assets\/[\w.-]+\.css)"/.exec(await page.text())?.[1];
  const css = href ? await c.env.ASSETS.fetch(new Request(new URL(href, c.req.url))) : null;
  if (!css?.ok) throw new HttpError(404, "not_found", "找不到这个地址");
  return new Response(css.body, {
    headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
});

/**
 * 邀请 (Ke Li 2026-12-26: 「所有在群里面的人他都能够分享」): the group's invite code of today, for anyone
 * in the group; the QR code is the join address with it. Its Owner and admins can have a new one now,
 * or end every code given so far (invites.ts).
 */
async function inviting(c: C, slug: unknown) {
  const me = await who(c);
  const group = (await groupsOf(me.db, me.account.id)).find((g) => g.slug === slug && !g.pending && !g.suspended_at);
  if (!group) throw new HttpError(403, "forbidden", "只有这个群的成员能邀请");
  return { ...me, group, days: await inviteDays(await groupEnv(c.env, group)) };
}
const invitation = (group: { role: string }, invite: { code: string; endsOn: string }, days: number) => ({
  ...invite,
  days,
  manages: group.role === "owner" || group.role === "admin",
});
/**
 * Where the whole website is shown at a group's old address (oldAddress.ts): the link to pass on names the
 * website's own address all the same (Ke Li 2026-12-27: 「分享出来的网址要是新的 badminton那个」).
 */
const linksAt = (env: Env) => (env.AT ? { at: new URL(env.SITE_ORIGIN).origin } : {});
groupRoutes.get("/invite", async (c) => {
  const { db, group, days } = await inviting(c, c.req.query("group"));
  return c.json<GroupInvitation>({ ...invitation(group, await inviteOf(db, group, days), days), ...linksAt(c.env) });
});
groupRoutes.post("/invite/:what{new|revoke}", async (c) => {
  const { db, group, days, account } = await inviting(c, (await readJson(c.req.raw)).group);
  if (group.role !== "owner" && group.role !== "admin")
    throw new HttpError(403, "forbidden", "只有群主和管理员能更换邀请码");
  const all = c.req.param("what") === "revoke";
  if (all) await revokeInvites(db, group.id);
  const invite = await inviteOf(db, group, days, true);
  console.log(`invite codes of ${group.slug}: ${all ? "all ended" : "a new one"} by account ${account.id}`);
  return c.json<GroupInvitation>({ ...invitation(group, invite, days), ...linksAt(c.env) });
});

/** The group an invite code leads to, as its join page shows it; one's own place in it, if any. */
async function invited(c: C) {
  const me = await who(c);
  const body = await readJson(c.req.raw);
  const code = typedInvite(str(body.code));
  if (!code) throw badRequest("邀请码是 8 位字母和数字");
  const group = await groupByInvite(me.db, me.account.id, code);
  return { ...me, body, group, env: await groupEnv(c.env, group) };
}
groupRoutes.post("/invite/open", async (c) => {
  const { db, account, group, env } = await invited(c);
  const mine = (await groupsOf(db, account.id)).find((g) => g.id === group.id);
  const members = await db
    .prepare("SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND pending = 0")
    .bind(group.id)
    .first<number>("n");
  return c.json<InvitedGroup>({
    name: group.name,
    color: groupColor(group),
    members: members ?? 0,
    // 入群不需要审核: the page says 加入, not 申请加入.
    review: !(await autoJoinEnabled(env)),
    mine: mine ? { slug: group.slug, pending: !!mine.pending } : null,
  });
});
groupRoutes.post("/invite/join", async (c) => {
  const session = await googleSession(c);
  if (!session) throw new HttpError(401, "login_required", "请先用 Google 登录");
  const { body, group, env } = await invited(c);
  const { pending } = await registerMember(env, session, body);
  // 群组 shows the group at once, waiting or joined.
  await noteGroup(c.env, env);
  return c.json<InviteJoined>({ slug: group.slug, name: group.name, pending });
});

/**
 * 分享活动 (eventShares.ts): what an event's share link shows to anyone who has it, signed in or not.
 * That one event: when, the venue's name and street address (Ke Li 2026-12-29: 「分享出来的链接要加上详细地址」),
 * how many are coming, whether fees are collected; never who is coming, the organizer's notes or
 * another event.
 */
groupRoutes.get("/shared/:token", async (c) => {
  const token = typedShare(c.req.param("token"));
  if (!token) throw new HttpError(404, "share_gone", "这个链接已经失效");
  const { group, env, e } = await sharedEvent(c.env, token);
  const [summary] = await summaries(env, [e]);
  const { session } = await googleSessionMember(c).catch(() => ({ session: null }));
  const mine = session ? await memberByGoogle(env, session.google_sub) : null;
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Cache-Control", "no-store");
  return c.json<SharedEventView>({
    group: group.name,
    color: groupColor(group),
    review: !(await autoJoinEnabled(env)),
    title: summary!.title,
    date: summary!.date,
    startTime: summary!.startTime,
    endTime: summary!.endTime,
    location: summary!.location,
    address: summary!.address,
    noFee: summary!.noFee && !summary!.kind,
    entryFeeCents: summary!.entryFeeCents,
    headcount: summary!.headcount,
    deadlineAt: summary!.noDeadline ? null : summary!.deadlineAt,
    signedIn: !!session,
    // In the group already: the event's own page is theirs to open.
    mine: mine ? { pending: mine.status === "pending", page: `/g/${group.slug}/e/${e.code}` } : null,
  });
});
/**
 * 报名 from a share link: the link is an invitation to the group while the event lasts. Signed in,
 * they apply with the same two names as ever and are signed up in the same step, or, where the
 * group looks at who joins, once they are approved.
 */
groupRoutes.post("/shared/:token/join", async (c) => {
  const session = await googleSession(c);
  if (!session) throw new HttpError(401, "login_required", "请先用 Google 登录");
  await who(c);
  const token = typedShare(c.req.param("token"));
  if (!token) throw new HttpError(404, "share_gone", "这个链接已经失效");
  const { group, env, e } = await sharedEvent(c.env, token, false);
  const page = `/g/${group.slug}/e/${e.code}`;
  const known = await memberByGoogle(env, session.google_sub);
  if (known?.status === "pending") {
    await wishSignup(env, known.id, e.id);
    return c.json<SharedJoined>({ state: "pending", name: group.name });
  }
  if (known) return c.json<SharedJoined>({ state: "member", name: group.name, page });
  const { id, pending } = await registerMember(env, session, await readJson(c.req.raw));
  if (pending) await wishSignup(env, id, e.id);
  // Closed in the moment between: they have joined, and its page says that sign-up is over.
  const signed = !pending && (await signUpIfOpen(env, e.id, id));
  await noteGroup(c.env, env);
  return c.json<SharedJoined>({ state: pending ? "pending" : signed ? "signed" : "member", name: group.name, page });
});

/**
 * 我的 › 推送通知 (Ke Li 2026-12-24: 「这个也应该是全局的，但可以控制每个群的推送是否接」): this
 * browser's or app's one subscription for the website, taken or dropped in every group the account is a
 * member of, or in one (`set`). Each group keeps its own row as before, so nothing else changes in how
 * pushes go out. Answers which groups have it now, with the member there, which the page keeps (Push.tsx).
 * `kind` ({ slug, kind, on }): one kind of push on or off for the account's member in that group, and each
 * group's answer lists the kinds of their role there (pushKinds.ts; Ke Li 2026-12-29: the choice belongs
 * on this page, not inside each group).
 */
groupRoutes.post("/push", async (c) => {
  const { db, account, known } = await who(c);
  const body = await readJson(c.req.raw);
  const set = body.set && typeof body.set === "object" ? (body.set as Record<string, unknown>) : null;
  const endpoint = endpointOf(body);
  const mine = (await groupsOf(db, account.id)).filter(within).slice(0, 30);
  const kind = body.kind && typeof body.kind === "object" ? (body.kind as Record<string, unknown>) : null;
  // Every group at the same time: each is a database of its own, and one after another an account in
  // thirty groups waited for thirty answers.
  // A group that doesn't answer is left out and the page told so (`partial`), as on 活动: the others'
  // switches still show, and every page of Rally asks this as it opens. Only what was asked of that very
  // group, or was refused for a reason to tell, fails.
  const silent: string[] = [];
  const named = (g: { slug: string }) => set?.slug === g.slug || kind?.slug === g.slug;
  const read = await Promise.all(
    mine.map(async (g) => {
      try {
        const env = await groupEnv(c.env, g);
        const m = await accountMember(env, known.email, known.sub, known.apple);
        if (!m || m.status === "pending") return null;
        let taken = false;
        if (set && (set.slug === undefined || set.slug === g.slug)) {
          if (set.on === true) {
            await subscribe(env, m.id, body);
            taken = true;
          } else if (endpoint) await unsubscribe(env, m.id, endpoint);
        }
        if (kind && kind.slug === g.slug) await setPushKind(env, m, kind.kind, kind.on === true);
        const on =
          !!endpoint &&
          !!(await env.DB.prepare("SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND member_id = ?")
            .bind(endpoint, m.id)
            .first());
        return {
          env,
          taken,
          group: { slug: g.slug, name: g.name, memberId: m.id, on, kinds: await pushKinds(env, m) },
        };
      } catch (e) {
        if (e instanceof HttpError || named(g)) throw e;
        console.error(`push settings: group ${g.slug} did not answer:`, e);
        silent.push(g.slug);
        return null;
      }
    }),
  );
  const there = read.filter((r) => !!r);
  // Turned on just now: one push, from the first group, so they see it works.
  const first = body.welcome === true ? there.find((r) => r.taken) : undefined;
  if (first) {
    await pushWelcome(first.env, first.group.memberId, endpoint, "/me");
    c.executionCtx.waitUntil(drainPushes(first.env, endpoint).catch((err) => console.error("push failed:", err)));
  }
  const groups = there.map((r) => r.group);
  return c.json<SitePush>({
    publicKey: (await pageKeys(c.env)).publicKey,
    groups,
    ...(silent.length > 0 && { partial: true }),
  });
});

/**
 * 发送测试通知 on that page: one push to this browser or app, from the first of the account's groups that
 * has it, and what became of it (push.ts pushTest).
 */
groupRoutes.post("/push/test", async (c) => {
  const { db, account, known } = await who(c);
  const endpoint = endpointOf(await readJson(c.req.raw));
  const mine = (await groupsOf(db, account.id)).filter(within).slice(0, 30);
  for (const g of mine) {
    const env = await groupEnv(c.env, g);
    const m = await accountMember(env, known.email, known.sub, known.apple);
    if (!m || m.status === "pending") continue;
    const told = await pushTest(env, m.id, endpoint, "/me");
    if (told.result !== "none") return c.json<PushTest>(told);
  }
  return c.json<PushTest>({ result: "none" });
});

/**
 * 头像 under Rally's 我的: the account's one picture, changed in every group at once (accountAvatar.ts).
 */
const mineThere = async (c: C) => {
  const { account, known } = await who(c);
  const all = await membersOf(c.env, account.id, known);
  // The Google picture of this sign-in: to the account, and to every group that lacks it
  // (avatars.ts keepGooglePicture).
  const session = await googleSession(c);
  if (!session?.picture || known.apple) return { account, all };
  return {
    account,
    all: await Promise.all(all.map(async (t) => ({ ...t, member: await keepGooglePicture(t.env, t.member, session) }))),
  };
};
const myAvatar = async (c: C) => {
  const { account, all } = await mineThere(c);
  return accountAvatar(c.env, account.id, all);
};
groupRoutes.get("/avatar", async (c) => c.json(await myAvatar(c), 200, { "Cache-Control": "no-store" }));
groupRoutes.post("/avatar", async (c) => {
  const { account, all } = await mineThere(c);
  if (!all.length) throw new HttpError(409, "no_group", "加入一个群以后才能设置头像");
  const { image } = await readJson(c.req.raw);
  // The account's alone: the groups let go of their copies of the photo before (accountAvatar.ts).
  await keepOnAccount(c.env, account.id, { image });
  await everywhere.clear(all, { image });
  return c.json(await myAvatar(c));
});
groupRoutes.post("/avatar/mode", async (c) => {
  const { account, all } = await mineThere(c);
  if (!all.length) throw new HttpError(409, "no_group", "加入一个群以后才能设置头像");
  const { mode } = await readJson(c.req.raw);
  await keepOnAccount(c.env, account.id, { mode });
  await everywhere.clear(all, { mode });
  return c.json(await myAvatar(c));
});

/**
 * 外观 goes with the account (Ke Li 2026-12-24: one look for Rally and every group): what was picked
 * last on any phone or computer, with when. The page keeps its own copy and the newer of the two holds
 * (site.ts), so a pick made offline is not lost to an older one from here.
 */
type Look = { theme: ThemeId | null; mode: "auto" | "light" | "dark"; today?: true; at: number };
const lookOf = async (db: D1Database, accountId: string): Promise<Look | null> => {
  const row = await db
    .prepare("SELECT look FROM accounts WHERE id = ?")
    .bind(accountId)
    .first<{ look: string | null }>();
  return row?.look ? (JSON.parse(row.look) as Look) : null;
};
groupRoutes.get("/look", async (c) => {
  const { db, account } = await who(c);
  return c.json({ look: await lookOf(db, account.id) });
});
groupRoutes.post("/look", async (c) => {
  const { db, account } = await who(c);
  const body = await readJson(c.req.raw);
  const mode = body.mode === "light" || body.mode === "dark" ? body.mode : "auto";
  // A page loaded before these schemes still sends a look of its day: kept as its nearest.
  const theme = typeof body.theme === "string" && body.theme in LEGACY_THEMES ? normalizeTheme(body.theme) : body.theme;
  if (theme !== null && !isTheme(theme)) throw badRequest("没有这个外观");
  const at = typeof body.at === "number" && Number.isFinite(body.at) ? Math.min(body.at, Date.now()) : Date.now();
  const kept = await lookOf(db, account.id);
  // An older pick, sent late by another phone, changes nothing.
  if (kept && kept.at > at) return c.json({ look: kept });
  // 显示今天 (Ke Li 2026-12-29) goes with the look too: on one phone, on the next.
  const look: Look = { theme, mode, ...(body.today === true && { today: true as const }), at };
  await db.prepare("UPDATE accounts SET look = ? WHERE id = ?").bind(JSON.stringify(look), account.id).run();
  return c.json({ look });
});

/**
 * The colour a group's mark has, with its name, for an event's own page (groupMark.tsx): the tag colour
 * its Owner picked in the group's 设置, else the one in turn (shared/groupTags.ts), the same for everyone
 * (Ke Li 2026-12-28: 「就让群主自己来设颜色」). Only for a group one is in.
 */
groupRoutes.get("/color", async (c) => {
  const { db, account } = await who(c);
  const slug = c.req.query("group");
  const group = (await groupsOf(db, account.id)).find((g) => g.slug === slug && within(g));
  if (!group) throw new HttpError(404, "not_found", "你不在这个群里");
  return c.json({ name: group.name, color: groupTagOf(group) });
});

/** A venue's street map (venueMap.ts), for an <img>: streets and nothing of anyone's, at an address nobody can guess. */
groupRoutes.get("/venue-map/:file", async (c) => {
  const svg = await venueMapSvg(directory(c.env), c.req.param("file").replace(/\.svg$/, ""));
  if (!svg) throw new HttpError(404, "not_found", "找不到这个地址");
  return c.body(svg, 200, { "Content-Type": "image/svg+xml" });
});

/**
 * 我的群 and 活动 (src/web/pages/RallyHome.tsx): each group of theirs on this website, as the group
 * itself knows them. Every group is on this website, so the page asks here, beside Rally too.
 */
groupRoutes.get("/home", async (c) => {
  const { known, account } = await who(c);
  const { groups, partial, more } = await hubGroupsWhole(c.env, known.email, known.sub, known.apple, account.id);
  return c.json<HomeGroups>({
    ...(more > 0 && { more }),
    groups: groups.flatMap((g) =>
      g.member
        ? [
            {
              name: g.site.name,
              color: g.color,
              home: `/g/${g.slug}`,
              member: g.member,
              events: g.events,
              ...(g.notices && { notices: g.notices }),
            },
          ]
        : [],
    ),
    // A group that didn't answer: the page says the list may not be whole.
    ...(partial && { partial: true }),
  });
});

/**
 * 登录方式 under 我的 › 账号 (logins.ts): the ways in to the account, the one it was made with first.
 * A way is linked with a token from the phone's own Apple or Google sheet, so only in the app; `can`
 * says which sheets this website takes.
 */
groupRoutes.get("/logins", async (c) => {
  const { db, account } = await who(c);
  return c.json<SignInWays>(
    {
      ways: await waysOf(db, account),
      can: { apple: appleSignInEnabled(c.env), google: nativeSignInEnabled(c.env) },
    },
    200,
    { "Cache-Control": "no-store" },
  );
});
groupRoutes.post("/logins/link", async (c) => {
  const { db, account } = await who(c);
  const body = await readJson(c.req.raw);
  let proven: { provider: "apple" | "google"; sub: string; email: string };
  if (body.provider === "apple") {
    if (!appleSignInEnabled(c.env)) throw new HttpError(404, "not_found", "这个网站还不支持 Apple 登录");
    const { sub, email } = await verifyApple(c.env, str(body.token));
    await keepAppleToken(c.env, sub, body.code);
    proven = { provider: "apple", sub, email: email ?? "" };
  } else if (body.provider === "google") {
    const { sub, email } = await verifyNativeGoogle(c.env, str(body.token));
    proven = { provider: "google", sub, email };
  } else throw badRequest("请选择登录方式");
  try {
    const { switched } = await link(c.env, db, account, proven);
    // The account signed in held nothing and became a way in to the other: this page goes on as that one.
    if (switched) await switchSession(c, sessionSub(switched), switched.email);
    return c.json({ ok: true, switched: !!switched });
  } catch (e) {
    if (!(e instanceof AccountsClash)) throw e;
    // The message is the other account's groups, which the page puts into its own words.
    return c.json({ error: { code: "accounts_clash", message: e.groups.join("、") } }, 409);
  }
});
groupRoutes.post("/logins/unlink", async (c) => {
  const { db, account } = await who(c);
  const { provider } = await readJson(c.req.raw);
  if (provider !== "apple" && provider !== "google") throw badRequest("请选择登录方式");
  await unlink(c.env, db, account, provider);
  return c.json({ ways: await waysOf(db, account) });
});

groupRoutes.get("/", async (c) => {
  const { db, account, role } = await who(c);
  const [groups, application, waiting, after, ways] = await Promise.all([
    groupsOf(db, account.id),
    lastApplication(db, account.id),
    waitingFor(db, role),
    applyAfter(db, account.id),
    waysOf(db, account),
  ]);
  return c.json<RallyMe>({
    email: account.email,
    // 登录方式: the account's own way first. An account made with Apple that has no other way is asked
    // once whether it used Google before (Ke Li 2026-12-25).
    ways: ways.map((w) => w.provider),
    role,
    rally: besideHub(c.env),
    // 管理 is theirs with a role above the groups, or with a group to run (Ke Li 2026-12-24).
    manages: groups.some(runs),
    // Not a group they left (退群): that one shows only by what is owed there (/home).
    groups: groups
      .filter((g) => !g.has_left)
      .map((g) => ({
        slug: g.slug,
        number: g.number,
        name: g.name,
        color: groupTagOf(g),
        next: inShort(g).next,
        role: g.role,
        pending: !!g.pending,
        stopped: !!g.suspended_at,
      })),
    application: await ownWithGroup(db, application),
    // Refused twice of late: from when they may apply again.
    applyAfter: after,
    waiting,
  });
});

groupRoutes.post("/apply", async (c) => {
  const { db, account } = await who(c);
  const body = await readJson(c.req.raw);
  if (body.agreed !== true) throw badRequest("请先同意《群主须知》");
  // `replace`: they changed the one that waits, which takes its place in 管理.
  const made = await applyForGroup(c.env, account, body, body.replace === true);
  // At most once an hour for one account: it shows in 管理 at once either way.
  if (await tellsReviewers(db, account.id)) later(c, tellReviewers(c.env, db, made, account));
  return c.json(own(made));
});
// Taking one's own application back while it waits: its 群号 is free again, and one may apply anew.
groupRoutes.post("/apply/withdraw", async (c) => {
  const { db, account } = await who(c);
  if (!(await withdraw(db, account.id))) throw badRequest("这个申请已经处理过了，请刷新页面");
  return c.json({ ok: true });
});

/**
 * 删除账号 under 我的 › 账号 (accountDelete.ts): asked twice on the page. Someone with a role over the
 * website gives that up first, as a group's staff do in their group.
 */
groupRoutes.post("/account/delete", async (c) => {
  const { db, account, role, known } = await who(c);
  if ((await readJson(c.req.raw)).confirm !== true) throw badRequest("请先确认要删除账号");
  if (role === "super") throw badRequest("超级管理员不能删除自己的账号");
  if (role) throw badRequest("你还有网站管理员或审核员身份，请先让超级管理员撤销，再删除账号");
  try {
    await deleteAccount(c.env, db, account, known);
  } catch (e) {
    if (!(e instanceof GroupRefuses)) throw e;
    const reason = errorText(requestLang(c.req.header("X-Lang")), e.reason);
    return c.json({ error: { code: "group_refuses", message: `${e.group}: ${reason}` } }, 409);
  }
  return c.json({ ok: true });
});

// 问题反馈 under 我的: by email to the site maintainer, kept nowhere (feedback.ts).
groupRoutes.post("/feedback", async (c) => {
  const { db, account } = await who(c);
  await feedback(c.env, db, account, await readJson(c.req.raw), c.req.header("User-Agent"));
  return c.json({ ok: true });
});

const ADDRESS_CHECKS_PER_HOUR = 60;
/** Whether an address can be had, as it is typed: what is wrong with it, or null. One's own that waits is theirs. */
groupRoutes.get("/address", async (c) => {
  const { db, account } = await who(c);
  const slug = (c.req.query("slug") ?? "").trim();
  const mine = await db
    .prepare("SELECT id FROM applications WHERE account_id = ? AND status = 'pending'")
    .bind(account.id)
    .first<number>("id");
  const wrong = slugProblem(slug);
  if (wrong) return c.json<AddressCheck>({ problem: wrong });
  // Whether a 群号 is taken says that a group is there: asked often enough for a form being filled in,
  // not for going through 群号 one after another.
  const at = new Date();
  const asked = await db
    .prepare("SELECT COUNT(*) AS n FROM address_checks WHERE account_id = ? AND at > ?")
    .bind(account.id, new Date(at.getTime() - 3600_000).toISOString())
    .first<number>("n");
  if ((asked ?? 0) >= ADDRESS_CHECKS_PER_HOUR)
    throw new HttpError(429, "address_checks", "试的次数太多了，请一小时后再试");
  await db
    .prepare("INSERT INTO address_checks (account_id, at) VALUES (?, ?)")
    .bind(account.id, at.toISOString())
    .run();
  return c.json<AddressCheck>({ problem: (await slugFree(db, slug, mine)) ? null : "这个群号已经有人用了，请换一个" });
});

groupRoutes.post("/create", async (c) => {
  const { account } = await who(c);
  const group = await makeGroup(c.env, account, await readJson(c.req.raw));
  return c.json<GroupMade>({ slug: group.slug, name: group.name, number: group.number });
});

/** 管理's first page. The figures of the whole site are for who runs it. */
groupRoutes.get("/manage", async (c) => {
  const { db, account, role } = await reviewer(c);
  const [seen, all, set] = await Promise.all([
    overview(db, account.email),
    runsSite(role) ? wholeSite(db) : null,
    runsSite(role) ? allSiteSettings(db) : null,
  ]);
  const spent = all && set && spentOn(all.months.find((m) => m.month === thisMonth())?.used ?? [], sitePrices(set));
  const budget = set && siteBudget(set);
  const { pending, oldest, renames, decided, groups, stopped, members, reviewers: n, admins, flags } = seen;
  return c.json<ManageHome>({
    role,
    // Rally's other tabs are at this address too; the test site has only its own pages.
    rally: besideHub(c.env),
    pending,
    oldest,
    renames,
    decided,
    groups,
    ...(all && {
      stopped,
      members,
      reviewers: n,
      admins,
      flags,
      active: all.active,
      events: all.events,
      ai: spent ?? undefined,
      rising: all.rising,
      // How many problems the last check of all groups found (管理 › 健康).
      trouble: await troubleCount(c.env),
      // Stopped for 90 days, their Owners reminded: they wait for the 超级管理员 to delete them.
      ...(role === "super" && { deletable: await readyToDelete(db) }),
      // Only a warning, at 80% and at all of it: nothing stops by itself (Ke Li 2026-12-24).
      budget: budget ? { limit: budget, level: budgetLevel(budget, spent?.cost ?? null) } : null,
    }),
  });
});

/** AI 用量 of the whole site. */
groupRoutes.get("/ai", async (c) => {
  const { db } = await runner(c);
  const { months, groups } = await wholeSite(db);
  return c.json<SiteAiUse>({ months, groups, prices: await pricesOf(db) });
});

/** 全站设置: what every group goes by (siteSettings.ts). */
groupRoutes.get("/settings", async (c) => {
  const { db } = await runner(c);
  const [set, groups, own] = await Promise.all([
    allSiteSettings(db),
    db.prepare("SELECT COUNT(*) AS n FROM groups WHERE suspended_at IS NULL").first<number>("n"),
    db.prepare("SELECT COUNT(*) AS n FROM groups WHERE ai_cap IS NOT NULL").first<number>("n"),
  ]);
  const answer: SiteSettingsAnswer = {
    ai: aiChoicesIn(set),
    cap: siteAiCap(set),
    budget: siteBudget(set),
    shortcut: shortcutIn(set),
    prices: priceList(set),
    newGroups: newGroupDefaults(set),
    groups: groups ?? 0,
    own: own ?? 0,
  };
  return c.json(answer);
});
groupRoutes.get("/settings/ai-models", async (c) => {
  await runner(c);
  return c.json<AiMenu>(await aiMenu(c.env));
});
/** 模型单价 › 自动填写: one model's public price from the web, for its row's boxes; nothing is saved here. */
groupRoutes.post("/settings/price-lookup", async (c) => {
  const { db } = await confirmed(c, await runner(c));
  const b = await readJson(c.req.raw);
  const provider = str(b.provider) as AiProvider;
  if (!AI_PROVIDERS.includes(provider)) throw badRequest("请选择平台");
  return c.json<PriceFound>(await lookUpPrice(c.env, provider, str(b.model), aiChoicesIn(await allSiteSettings(db))));
});
// 管理 PIN: whether they have one and gave it lately, giving it, and setting it with a code by email.
groupRoutes.get("/pin", async (c) => {
  const me = await runner(c);
  return c.json({ ...(await pinStatus(me.db, await asker(c, me))), minutes: CONFIRMED_MINUTES });
});
groupRoutes.post("/pin/:what{confirm|code|set}", async (c) => {
  const me = await runner(c);
  const by = await asker(c, me);
  const what = c.req.param("what");
  if (what === "code") return c.json<CodeSent>({ sentTo: await sendPinCode(c.env, me.db, by) });
  const body = await readJson(c.req.raw);
  if (what === "confirm") await givePin(c.env, me.db, by, str(body.pin));
  else {
    await setPin(c.env, me.db, by, str(body.code), str(body.pin));
    await log(me.db, me.account.email, "pin", "", null);
  }
  return c.json({ ok: true });
});

groupRoutes.post("/settings", async (c) => {
  const { db, account } = await confirmed(c, await runner(c));
  const b = await readJson(c.req.raw);
  const before = await allSiteSettings(db);
  const { values, said } = readAiPicks(b.ai);
  const did: [Did, string][] = said.length ? [["ai_models", said.join("；")]] : [];
  if (b.cap !== undefined) {
    const cap = readCap(b.cap, 1);
    if (cap !== siteAiCap(before)) did.push(["ai_cap", `每群每天 ${siteAiCap(before)} → ${cap} 张`]);
    values.ai_daily_cap = String(cap);
  }
  if (b.budget !== undefined) {
    const n = b.budget === null ? 0 : typeof b.budget === "number" ? b.budget : Number.NaN;
    if (!Number.isInteger(n) || n < 0 || n > BUDGET_MAX)
      throw badRequest(`每月预算请填 1–${BUDGET_MAX} 的整数，或者留空`);
    const was = siteBudget(before);
    if (n !== (was ?? 0)) did.push(["ai_budget", `每月 ${was ? `$${was}` : "不设"} → ${n ? `$${n}` : "不设"}`]);
    values.ai_budget = String(n);
  }
  if (b.prices !== undefined) {
    const { value, said: now } = readPrices(b.prices);
    if (value !== (before.ai_prices || "{}")) did.push(["ai_prices", now]);
    values.ai_prices = value;
  }
  if (b.newGroups !== undefined) {
    const { values: start, said: now } = readNewGroupDefaults(b.newGroups);
    if (Object.entries(start).some(([k, v]) => before[k] !== v)) did.push(["new_groups", now]);
    Object.assign(values, start);
  }
  if (b.shortcut !== undefined) {
    const { url, version } = readShortcut(b.shortcut);
    const was = shortcutIn(before);
    if (url !== was.url || version !== was.version) did.push(["shortcut", `v${was.version} → v${version}`]);
    values.calorie_shortcut_url = url;
    values.calorie_shortcut_version = String(version);
  }
  if (Object.keys(values).length) await setSiteSettings(db, values);
  for (const [what, detail] of did) await log(db, account.email, what, "", detail);
  forgetSiteSettings();
  return c.json({ ok: true });
});
/** One group's own AI limit: as the site's (null), its own number, or the AI off (0). */
groupRoutes.post("/all/:slug/ai-cap", async (c) => {
  const { db, account } = await confirmed(c, await runner(c));
  const g = await groupNamed(db, c.req.param("slug"));
  const { cap } = await readJson(c.req.raw);
  const own = cap === null ? null : readCap(cap, 0);
  if (own === g.ai_cap) return c.json({ ok: true });
  await db.prepare("UPDATE groups SET ai_cap = ? WHERE id = ?").bind(own, g.id).run();
  const say = (n: number | null) => (n === null ? "跟全站一样" : n === 0 ? "关掉 AI" : `每天 ${n} 张`);
  await log(db, account.email, "group_cap", g.name, `${say(g.ai_cap)} → ${say(own)}`);
  forgetSiteSettings();
  return c.json({ ok: true });
});

/** What the address a group had before shows: the whole website with Rally, that to the 超级管理员 alone, or the group as it was. */
groupRoutes.post("/all/:slug/old-address", async (c) => {
  const { db, account } = await confirmed(c, await boss(c));
  const g = await groupNamed(db, c.req.param("slug"));
  if (!g.old_host) throw badRequest("这个群没有老网址");
  const { mode } = await readJson(c.req.raw);
  const before = await oldAddressMode(c.env, g.old_host);
  if (mode === before) return c.json({ ok: true });
  await setOldAddressMode(c.env, g.old_host, mode);
  await log(db, account.email, "old_address", g.name, `${g.old_host}: ${before} → ${String(mode)}`);
  return c.json({ ok: true });
});

groupRoutes.get("/all", async (c) => {
  const { db, role } = await reviewer(c);
  const [list, prices] = await Promise.all([allGroups(db), pricesOf(db)]);
  return c.json<ListedGroup[]>(
    list.map((g) => ({
      slug: g.slug,
      number: g.number,
      name: g.name,
      color: groupColor(g),
      place: g.place,
      owner: g.owner,
      ...(runsSite(role) && { ownerEmail: g.owner_email }),
      members: g.members,
      createdAt: g.created_at,
      stopped: !!g.suspended_at,
      ...inShort(g, prices),
    })),
  );
});
groupRoutes.get("/all/:slug", async (c) => {
  const { db, account, role } = await reviewer(c);
  const { group: g, facts: f, notes, figures, short } = await groupDetail(db, c.req.param("slug"));
  return c.json<GroupDetail>({
    role,
    slug: g.slug,
    number: g.number,
    name: g.name,
    color: groupColor(g),
    createdAt: g.created_at,
    owner: f.owner,
    ...(runsSite(role) && { ownerEmail: f.owner_email }),
    members: figures?.members ?? f.members,
    helpers: f.helpers,
    activity: short.activity,
    figures,
    // Its AI cost shot up this month and nobody has said 知道了: for who runs the website.
    ...(runsSite(role) && { rising: (await risingGroups(db)).some((r) => r.slug === g.slug) }),
    // Its AI limit: its own (0 = off) or null as every group's, which is `siteCap`.
    timeZone: g.time_zone ?? DEFAULT_TZ,
    // The address it had as a website of its own, and what is shown there (oldAddress.ts).
    ...(role === "super" &&
      g.old_host && { oldAddress: { host: g.old_host, mode: await oldAddressMode(c.env, g.old_host) } }),
    aiCap: g.ai_cap,
    siteCap: siteAiCap(await allSiteSettings(db)),
    application: f.application && f.decided_at ? { id: f.application, at: f.decided_at, by: f.decided_by } : null,
    stopped: g.suspended_at
      ? {
          at: g.suspended_at,
          by: f.stopped_by,
          reason: f.suspended_reason,
          // The day it can be deleted from, and whether it can be now (its Owner reminded in time).
          end: endOf(g),
        }
      : null,
    // What is said about a group is not for its own Owner, a 审核员 or not.
    notes: (role === "super" || g.owner_id !== account.id ? notes : []).map((n) => ({
      id: n.id,
      by: n.by,
      text: n.text,
      at: n.at,
      flagged: !!n.flagged,
      handled: !!n.handled_at,
    })),
  });
});
// 管理 › 健康, for who runs the website: what the check of all groups last found (it runs every day and
// after each release), how the rehearsals of getting data back went, and the check itself, now.
groupRoutes.get("/health", async (c) => {
  await runner(c);
  return c.json(await healthOf(c.env));
});
groupRoutes.post("/health/check", async (c) => {
  await runner(c);
  await checkNow(c.env);
  return c.json(await healthOf(c.env));
});

// 管理 › 系统和浏览器: how many browsers of each kind opened the website lately (devices.ts). Numbers only.
groupRoutes.get("/devices", async (c) => {
  await runner(c);
  return c.json<DeviceCounts>(await deviceCounts(directory(c.env)));
});

// 知道了 on 「AI 花销突然变多」: it leaves what waits until another month's rise.
groupRoutes.post("/all/:slug/rising-seen", async (c) => {
  const { db } = await runner(c);
  await sawRising(db, (await groupNamed(db, c.req.param("slug"))).slug);
  return c.json({ ok: true });
});
groupRoutes.post("/all/:slug/:what{stop|resume}", async (c) => {
  const { db, account, role } = await confirmed(c, await runner(c));
  const g = await groupNamed(db, c.req.param("slug"));
  const stop = c.req.param("what") === "stop";
  if (stop === !!g.suspended_at) return c.json({ ok: true }); // in another tab already
  const reason = stop ? noteText((await readJson(c.req.raw)).reason) : null;
  if (stop && !reason) throw badRequest("请写一下原因");
  await suspendGroup(db, g.slug, stop, account.email, reason);
  await log(db, account.email, stop ? "stop" : "resume", g.name, reason);
  later(c, tellOwner(c.env, db, g.slug, stop, reason));
  // What a 网站管理员 stopped or opened again, the 超级管理员 hears of.
  if (role !== "super") later(c, tellSuper(c.env, db, account, g, stop, reason));
  return c.json({ ok: true });
});
// 永久删除: only the 超级管理员, with the 管理 PIN, a group that has been stopped for 90 days and whose Owner
// was reminded (groupEnd.ts). The 群号 typed again, as nothing brings it back.
groupRoutes.post("/all/:slug/delete", async (c) => {
  const { db, account } = await confirmed(c, await boss(c));
  const g = await groupNamed(db, c.req.param("slug"));
  if (str((await readJson(c.req.raw)).confirm).trim() !== g.slug) throw badRequest("请输入这个群的群号来确认");
  const gone = await deleteGroup(c.env, g.slug);
  await log(db, account.email, "delete", g.name, `群号 ${g.slug}`);
  later(c, tellDeleted(c.env, gone));
  return c.json({ ok: true });
});
// 指定新群主: only the 超级管理员, with the 管理 PIN, when a group's Owner cannot be reached. The new Owner
// is named by the email of their account and has to be one of the group's admins already, so nobody
// who does not run the group is put in charge of it, and 管理 still shows no list of members.
groupRoutes.post("/all/:slug/owner", async (c) => {
  const { db, account } = await confirmed(c, await boss(c));
  const g = await groupNamed(db, c.req.param("slug"));
  const email = str((await readJson(c.req.raw)).email)
    .trim()
    .toLowerCase();
  if (!email) throw badRequest("请填写新群主账号的邮箱");
  const env = await groupEnv(c.env, g);
  const to = (await candidates(env)).find((m) => (m.email ?? "").toLowerCase() === email);
  if (!to) throw badRequest("这个邮箱不是这个群现在的管理员");
  const { from } = await changeOwner(env, to.id, "site");
  await noteGroup(c.env, env);
  await log(db, account.email, "owner", g.name, `从 ${from.username} 换成 ${to.username}`);
  return c.json<OwnerChanged & { ok: true }>({ ok: true, owner: to.username });
});
groupRoutes.post("/all/:slug/note", async (c) => {
  const { db, account } = await reviewer(c);
  const body = await readJson(c.req.raw);
  const g = await groupNamed(db, c.req.param("slug"));
  const flagged = body.flagged === true;
  await addNote(db, g, account.email, body.text, flagged);
  // It waits in 管理 either way: those who can act on it hear of it now.
  if (flagged) later(c, tellFlagged(c.env, db, account, g, noteText(body.text) ?? ""));
  return c.json({ ok: true });
});
groupRoutes.post("/notes/:id/handled", async (c) => {
  const { db, account } = await runner(c);
  await handleNote(db, Number(c.req.param("id")), account.email);
  return c.json({ ok: true });
});
groupRoutes.get("/log", async (c) =>
  c.json<SiteLogEntry[]>(
    await logged((await boss(c)).db, { before: Number(c.req.query("before")) || undefined, find: c.req.query("find") }),
  ),
);

groupRoutes.get("/applications", async (c) => {
  const { db, account, role } = await reviewer(c);
  const list = await applications(db, "pending");
  return c.json<WaitingApplication[]>(
    list.map((a) => ({ ...shown(a), name: a.name, mine: role !== "super" && a.account_id === account.id })),
  );
});
/** Those decided already; ?by=me: by who asks. */
groupRoutes.get("/applications/decided", async (c) => {
  const { db, account } = await reviewer(c);
  const list = await decidedApplications(db, c.req.query("by") === "me" ? account.email : null);
  return c.json<DecidedApplication[]>(
    list.map((a) => ({
      id: a.id,
      groupName: a.group_name,
      status: a.status,
      name: a.name,
      decidedAt: a.decided_at,
      decidedBy: a.decider,
      note: a.decision_note,
      slug: a.slug,
    })),
  );
});

groupRoutes.get("/applications/:id{[0-9]+}", async (c) => {
  const { db, account, role } = await reviewer(c);
  const a = await applicationDetail(db, Number(c.req.param("id")));
  return c.json<ApplicationDetail>({
    ...shown(a),
    name: a.name,
    // Once decided it is an Owner's address, which is the 超级管理员's to see.
    ...((role === "super" || a.status === "pending") && { email: a.email }),
    decidedAt: a.decided_at,
    decidedBy: a.decider,
    note: a.decision_note,
    slug: a.made_slug,
    number: a.made_number,
    mine: role !== "super" && a.account_id === account.id,
    nearby: a.status === "pending" ? await groupsNear(db, a.place) : [],
    applicant: { since: a.since, joined: a.joined, owns: a.owns, before: a.before, refused: a.refused },
  });
});

groupRoutes.post("/applications/:id/:decision{approve|reject}", async (c) => {
  const { db, account, role } = await reviewer(c);
  const id = Number(c.req.param("id"));
  if (role !== "super") {
    const own = await db
      .prepare("SELECT 1 FROM applications WHERE id = ? AND account_id = ?")
      .bind(id, account.id)
      .first();
    if (own) throw new HttpError(403, "own_application", "不能审核自己的申请，请等其他人处理");
  }
  const yes = c.req.param("decision") === "approve";
  const note = noteText((await readJson(c.req.raw)).note);
  // One that says all the group needs has its group made by the approval itself.
  const whole = yes && !!(await db.prepare("SELECT slug FROM applications WHERE id = ?").bind(id).first("slug"));
  const made = whole ? await approveGroup(c.env, id, account.email, note) : null;
  const done = made?.application ?? (await decide(db, id, yes, account.email, note));
  await log(db, account.email, yes ? "approve" : "reject", done.group_name, note);
  later(c, tellApplicant(c.env, db, done, made?.group));
  return c.json({ ...shown(done), ...(made && { slug: made.group.slug, number: made.group.number }) });
});

/**
 * 改群名 (renames.ts): the new names that wait. As with an application, nobody but the 超级管理员 decides
 * for a group they run themselves.
 */
const runsIt = async (db: D1Database, accountId: string, groupId: string) =>
  !!(await db
    .prepare("SELECT 1 FROM memberships WHERE account_id = ? AND group_id = ? AND role IN ('owner', 'admin')")
    .bind(accountId, groupId)
    .first());
groupRoutes.get("/renames", async (c) => {
  const { db, account, role } = await reviewer(c);
  const list = await waitingRenames(db);
  return c.json<WaitingRename[]>(
    await Promise.all(
      list.map(async (r) => ({
        id: r.id,
        slug: r.slug,
        number: r.number,
        oldName: r.old_name,
        newName: r.new_name,
        askedBy: r.asked_by,
        askedAt: r.asked_at,
        mine: role !== "super" && (await runsIt(db, account.id, r.group_id)),
      })),
    ),
  );
});
groupRoutes.post("/renames/:id{[0-9]+}/:decision{approve|reject}", async (c) => {
  const { db, account, role } = await reviewer(c);
  const id = Number(c.req.param("id"));
  if (role !== "super") {
    const of = await db.prepare("SELECT group_id FROM renames WHERE id = ?").bind(id).first<string>("group_id");
    if (of && (await runsIt(db, account.id, of)))
      throw new HttpError(403, "own_group", "不能审核自己群的改名申请，请等其他人处理");
  }
  const yes = c.req.param("decision") === "approve";
  const note = noteText((await readJson(c.req.raw)).note);
  const done = await decideRename(c.env, id, yes, account.email, note);
  await log(db, account.email, yes ? "rename" : "keep_name", `${done.old_name} → ${done.new_name}`, note);
  later(c, tellAsker(c.env, done));
  return c.json({ ok: true });
});

/** An announcement to every group's Owner (announce.ts): how many it would reach, and those sent before. */
groupRoutes.get("/announce", async (c) => {
  const { db } = await boss(c);
  const all = await owners(db);
  return c.json<Announcements>({
    owners: all.filter((o) => o.email).length,
    none: all.filter((o) => !o.email).map((o) => o.groups),
    past: await announced(db),
  });
});
/** Who one of them went to: every address, the Owner's groups, and whether the email went out. */
groupRoutes.get("/announce/:id{[0-9]+}", async (c) => {
  const { db } = await boss(c);
  return c.json<AnnouncedTo[]>(await announcedTo(db, Number(c.req.param("id"))));
});
groupRoutes.post("/announce", async (c) => {
  const { db, account } = await confirmed(c, await boss(c));
  const body = await readJson(c.req.raw);
  const subject = str(body.subject).replace(/\s+/g, " ").trim();
  const text = str(body.text).trim();
  if (!subject || !text) throw badRequest("请填写标题和内容");
  if (subject.length > SUBJECT_MAX || text.length > TEXT_MAX) throw badRequest("公告太长了");
  if (await sentOfLate(db, subject, Date.now())) throw badRequest("刚发过同样标题的公告，请过几分钟再发");
  // Noted first: a second press while the emails go out finds it, and what was said is on record.
  const noted = await log(db, account.email, "announce", subject, text);
  return c.json<AnnounceSent>(await announce(c.env, db, noted.meta.last_row_id, subject, text));
});

groupRoutes.get("/reviewers", async (c) => c.json<Reviewer[]>(await reviewerList((await boss(c)).db)));
groupRoutes.post("/reviewers/:what{add|remove}", async (c) => {
  const { db, account } = await confirmed(c, await boss(c));
  const body = await readJson(c.req.raw);
  const email = str(body.email).trim().toLowerCase();
  const add = c.req.param("what") === "add";
  const role: Named = body.role === "admin" ? "admin" : "reviewer";
  const was = await namedAs(db, email);
  if (add ? was === role : !was) return c.json<Reviewer[]>(await reviewerList(db)); // so already
  // The 超级管理员 is that by the configuration, and nothing less.
  if (add && email === superAdmin(c.env)) throw badRequest("超级管理员不用再任命");
  await (add ? addReviewer(db, email, role) : removeReviewer(db, email));
  // Whoever no longer runs the website keeps no 管理 PIN: named again, they set a new one.
  if (was === "admin" && (!add || role !== "admin")) await forgetPin(db, email);
  const what = (add ? role : was) === "admin" ? "admin" : "reviewer";
  await log(db, account.email, `${add ? "add" : "remove"}_${what}`, email);
  return c.json<Reviewer[]>(await reviewerList(db));
});
