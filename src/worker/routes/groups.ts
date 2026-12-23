import { type Context, Hono } from "hono";
import { sendEmail, site } from "../approvalEmail";
import { APPLE_PREFIX } from "../appleTokens";
import {
  type Account,
  accountFor,
  addReviewer,
  allGroups,
  type Application,
  applications,
  apply,
  decide,
  directory,
  groupsOf,
  lastApplication,
  removeReviewer,
  reviewers,
  slugFree,
  slugProblem,
  suspendGroup,
} from "../directory";
import type { Env } from "../env";
import { googleSessionMember, requireSameOrigin } from "../googleAuth";
import { badRequest, HttpError, readJson, str } from "../http";
import { makeGroup } from "../newGroup";

/*
 * 我的群, 申请创建群 and its 审批 (Ke Li 2026-12-23), on the website that will hold every group: the
 * test site and badminton.llmat.dev, as nothing else has the directory (404 there). Signed in as on the rest of the site.
 * Two roles above the groups, both by Google email: the 超级管理员 decides applications and names the
 * 审核员, who only decide applications (not their own) and see nothing inside any group.
 */

type C = Context<{ Bindings: Env }>;
type Reviewing = "super" | "reviewer" | null;

const superAdmin = (env: Env) => env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;

/** Who is signed in, and what they may do. An Apple account's email names nobody: roles go by Google's. */
async function who(c: C) {
  const db = directory(c.env);
  const { session, member } = await googleSessionMember(c);
  if (!session) throw new HttpError(401, "login_required", "请先用 Google 登录");
  const apple = session.google_sub.startsWith(APPLE_PREFIX);
  const account = await accountFor(db, {
    provider: apple ? "apple" : "google",
    sub: apple ? session.google_sub.slice(APPLE_PREFIX.length) : session.google_sub,
    email: session.email,
    name: member?.username ?? session.email.split("@")[0]!,
  });
  let role: Reviewing = null;
  if (!apple) {
    if (account.email === superAdmin(c.env)) role = "super";
    else if ((await reviewers(db)).includes(account.email)) role = "reviewer";
  }
  return { db, account, role };
}

async function reviewer(c: C) {
  const me = await who(c);
  if (!me.role) throw new HttpError(403, "forbidden", "你没有审核的权限");
  return me;
}

async function boss(c: C) {
  const me = await who(c);
  if (me.role !== "super") throw new HttpError(403, "forbidden", "只有超级管理员能做这个操作");
  return me;
}

/** Sent after the answer; an email that fails changes nothing, as the pages show the same. */
const later = (c: C, work: Promise<unknown>) => c.executionCtx.waitUntil(work.catch((e) => console.error(e)));

/** To everyone who can decide it but the applicant. */
async function tellReviewers(env: Env, db: D1Database, a: Application, from: Account) {
  const all = new Set([superAdmin(env), ...(await reviewers(db))]);
  all.delete(from.email);
  const text = `${from.name}（${from.email}）申请创建群：\n\n群名称：${a.group_name}\n在哪里打球：${a.place}\n大概人数：${a.size}\n介绍：${a.intro}\n\n去审核：\n${site(env, "/groups/review")}`;
  await Promise.all(
    [...all].map(
      (to, i) =>
        to && sendEmail(env, { to, subject: `建群申请：${a.group_name}`, text, key: `group-application/${a.id}/${i}` }),
    ),
  );
}

async function tellApplicant(env: Env, db: D1Database, a: Application) {
  const to = await db.prepare("SELECT email FROM accounts WHERE id = ?").bind(a.account_id).first<string>("email");
  if (!to) return;
  const yes = a.status === "approved";
  await sendEmail(env, {
    to,
    subject: yes ? "你的建群申请通过了" : "你的建群申请没有通过",
    text: yes
      ? `你申请创建的「${a.group_name}」通过了，现在可以去建群：\n${site(env, "/groups/create")}`
      : `你申请创建的「${a.group_name}」没有通过。可以修改以后再申请一次。\n${site(env, "/groups")}`,
    key: `group-decision/${a.id}`,
  });
}

const shown = (a: Application) => ({
  id: a.id,
  groupName: a.group_name,
  place: a.place,
  size: a.size,
  intro: a.intro,
  status: a.status,
  appliedAt: a.applied_at,
  used: !!a.used_at,
});

export const groupRoutes = new Hono<{ Bindings: Env }>();
groupRoutes.use("*", async (c, next) => {
  directory(c.env); // 404 on a site without one, before anything else
  if (c.req.method !== "GET") requireSameOrigin(c);
  await next();
});

groupRoutes.get("/", async (c) => {
  const { db, account, role } = await who(c);
  const [groups, application, waiting] = await Promise.all([
    groupsOf(db, account.id),
    lastApplication(db, account.id),
    role ? applications(db, "pending") : [],
  ]);
  return c.json({
    email: account.email,
    role,
    groups: groups.map((g) => ({
      slug: g.slug,
      name: g.name,
      theme: g.theme,
      role: g.role,
      pending: !!g.pending,
      stopped: !!g.suspended_at,
    })),
    application: application && shown(application),
    waiting: waiting.length,
  });
});

groupRoutes.post("/apply", async (c) => {
  const { db, account } = await who(c);
  const body = await readJson(c.req.raw);
  if (body.agreed !== true) throw badRequest("请先同意《群主须知》");
  const made = await apply(db, account.id, body);
  later(c, tellReviewers(c.env, db, made, account));
  return c.json(shown(made));
});

/** Whether an address can be had, as it is typed: what is wrong with it, or null. */
groupRoutes.get("/address", async (c) => {
  const { db } = await who(c);
  const slug = (c.req.query("slug") ?? "").trim();
  const problem = slugProblem(slug) ?? ((await slugFree(db, slug)) ? null : "这个网址已经有人用了，请换一个");
  return c.json({ problem });
});

groupRoutes.post("/create", async (c) => {
  const { account } = await who(c);
  const group = await makeGroup(c.env, account, await readJson(c.req.raw));
  return c.json({ slug: group.slug, name: group.name });
});

groupRoutes.get("/all", async (c) => {
  const list = await allGroups((await boss(c)).db);
  return c.json(
    list.map((g) => ({
      slug: g.slug,
      name: g.name,
      owner: g.owner,
      ownerEmail: g.owner_email,
      members: g.members,
      createdAt: g.created_at,
      stopped: !!g.suspended_at,
    })),
  );
});
groupRoutes.post("/all/:slug/:what{stop|resume}", async (c) => {
  const { db } = await boss(c);
  await suspendGroup(db, c.req.param("slug"), c.req.param("what") === "stop");
  return c.json({ ok: true });
});

groupRoutes.get("/applications", async (c) => {
  const { db, account, role } = await reviewer(c);
  const asked = c.req.query("status");
  const status = asked === "approved" || asked === "rejected" ? asked : "pending";
  const list = await applications(db, status);
  return c.json(
    list.map((a) => ({
      ...shown(a),
      name: a.name,
      email: a.email,
      decidedAt: a.decided_at,
      decidedBy: a.decided_by,
      mine: role !== "super" && a.account_id === account.id,
    })),
  );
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
  const done = await decide(db, id, c.req.param("decision") === "approve", account.email);
  later(c, tellApplicant(c.env, db, done));
  return c.json(shown(done));
});

groupRoutes.get("/reviewers", async (c) => c.json(await reviewers((await boss(c)).db)));
groupRoutes.post("/reviewers/add", async (c) => {
  const { db } = await boss(c);
  await addReviewer(db, (await readJson(c.req.raw)).email);
  return c.json(await reviewers(db));
});
groupRoutes.post("/reviewers/remove", async (c) => {
  const { db } = await boss(c);
  await removeReviewer(db, str((await readJson(c.req.raw)).email));
  return c.json(await reviewers(db));
});
