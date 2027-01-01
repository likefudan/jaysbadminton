import type {
  CodeSent,
  Deactivated,
  EmailSent,
  GroupAuditPage,
  RevokeImpacts,
  TimeZoneChanged,
} from "../../shared/types";
import type { OwnerChangeView } from "../../shared/types";
import { eraseMember, erasedName } from "../erase";
import { endDeveloperSession } from "../developer";
import { sendApprovalEmail } from "../approvalEmail";
import { grantWishes } from "../eventShares";
import { venue, when } from "../eventText";
import { zoneOf } from "../zone";
import { type Context, Hono } from "hono";
import { checkPassword as checkPasswordRule, checkPin } from "../../shared/rules";
import type { ApproveResponse, MemberProfile, MembersResponse } from "../../shared/types";
import { type AdminEnv, adminAccess, assertMayActOn } from "../access";
import { ROLE_CAPABILITIES, ROLE_TITLE, STAFF_SQL, can, isStaff, memberRole, ownerId } from "../organizers";
import {
  appointAdmin,
  appointOrganizer,
  assertNotRunning,
  assertOrganizersOn,
  demoteAdmin,
  organizersBlock,
  revokeImpact,
  revokeOrganizer,
} from "../appointments";
import { checkPassword, OWNER_PIN, pinState, setPassword } from "../auth";
import { now } from "../db";
import { closeExpired } from "../events";
import { actorId, audit, groupAudit, groupAuditRows } from "../audit";
import { leaveDays } from "../leaving";
import type { Env } from "../env";
import { HttpError, badRequest, readJson, str } from "../http";
import { isZone } from "../../shared/time";
import { zoneNow } from "../zone";
import { changeZone } from "../zoneChange";
import { adminEventRoutes } from "./adminEvents";
import { adminMoneyRoutes } from "./adminMoney";
import { adminSettingsRoutes } from "./adminSettings";
import { adminToolRoutes } from "./adminTools";
import { type MemberRow, requireMember, toSummary } from "../members";
import { memberProfile, setAdminNote } from "../profile";
import { memberAttendance, membersAttendance, parseWindow } from "../attendance";
import { askQuery, rerunQuery } from "../dataQuery";
import type { QueryReply } from "../../shared/dataQuery";
import { aiEnabled } from "../ai";
import { ownerConfirms, resetPassword, sendResetCode } from "../passwordReset";
import { acceptOwner, dropOffer, offerOwner, ownerChangeView } from "../ownerChange";
import { saveBotToken } from "../telegram";

export const adminRoutes = new Hono<AdminEnv>();

// Who is calling and whether they may: one table for every endpoint (access.ts).
adminRoutes.use("/:token/*", adminAccess);

adminRoutes.post("/:token/logout", async (c) => {
  if (c.req.param("token") === "developer") await endDeveloperSession(c);
  return c.json({ ok: true });
});

adminRoutes.get("/:token/members", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM members ORDER BY id").all<MemberRow>();
  // 未付 counts only the events one runs, without `group`: other people's fees stay theirs.
  const actor = c.get("actor");
  const [owing, organizers] = await Promise.all([
    owingByMember(c.env, can(actor.role, "group") ? null : actor.memberId),
    organizersBlock(c.env, can(actor.role, "group")),
  ]);
  const all = results.map((m) => {
    const role = memberRole(c.env, m);
    return {
      ...toSummary(m),
      owingCents: owing.get(m.id) ?? 0,
      isOrganizer: role === "organizer",
      isAdmin: role === "admin",
    };
  });
  return c.json<MembersResponse>({
    pending: all.filter((m) => m.status === "pending"),
    active: all.filter((m) => m.status === "active"),
    inactive: all.filter((m) => m.status === "inactive" && !m.deletedAt),
    deleted: all.filter((m) => !!m.deletedAt),
    leaveDays: await leaveDays(c.env),
    ask: aiEnabled(c.env) && ROLE_CAPABILITIES[actor.role].includes("group"),
    organizers,
    viewer: { id: actor.memberId, role: actor.role, caps: [...ROLE_CAPABILITIES[actor.role]] },
  });
});

/** 查数据: a question turned into a sheet by the model, and the sheet's answer from this group's database (dataQuery.ts). */
adminRoutes.post("/:token/query/ask", async (c) =>
  c.json<QueryReply>(await askQuery(c.env, await readJson(c.req.raw))),
);
adminRoutes.post("/:token/query/run", async (c) =>
  c.json<QueryReply>(await rerunQuery(c.env, await readJson(c.req.raw))),
);

/** 出勤统计: every active member's numbers for the window (?window=30|90|year|all). */
adminRoutes.get("/:token/members/attendance", async (c) =>
  c.json(await membersAttendance(c.env, parseWindow(c.req.query("window")))),
);

adminRoutes.get("/:token/members/:id/attendance", async (c) => {
  const a = await memberAttendance(c.env, c.req.param("id"), parseWindow(c.req.query("window")));
  if (!a) throw new HttpError(404, "not_found", "找不到这个成员");
  return c.json(a);
});

/** 群操作记录, a page at a time (the Owner and admins). */
adminRoutes.get("/:token/group-audit", async (c) => {
  const before = Number(c.req.query("before"));
  return c.json<GroupAuditPage>(await groupAuditRows(c.env, Number.isInteger(before) && before > 0 ? before : null));
});

/** 设为组织者 (design §8). */
adminRoutes.post("/:token/members/:id/appoint", async (c) => {
  assertOrganizersOn(c.env);
  const res = await appointOrganizer(c.env, c.req.param("id"), c.get("actor").memberId);
  const m = await requireMember(c.env, c.req.param("id"));
  await groupAudit(c.env, c.get("actor"), "appoint", m.id, `任命 ${m.username} 为组织者`);
  return c.json<EmailSent>(res);
});

/** 设为管理员 / 升为管理员 (admin-role.zh.md §8; Owner only). */
adminRoutes.post("/:token/members/:id/appoint-admin", async (c) => {
  assertOrganizersOn(c.env);
  const before = await requireMember(c.env, c.req.param("id"));
  const res = await appointAdmin(c.env, before.id);
  const how =
    before.role === "organizer" ? `把 ${before.username} 从组织者升为管理员` : `任命 ${before.username} 为管理员`;
  await groupAudit(c.env, c.get("actor"), "appoint_admin", before.id, how);
  return c.json<EmailSent>(res);
});

/** 降为组织者 (Owner only): keeps their events. */
adminRoutes.post("/:token/members/:id/demote-admin", async (c) => {
  assertOrganizersOn(c.env);
  const res = await demoteAdmin(c.env, c.req.param("id"));
  const m = await requireMember(c.env, c.req.param("id"));
  await groupAudit(c.env, c.get("actor"), "demote_admin", m.id, `把 ${m.username} 从管理员降为组织者`);
  return c.json<EmailSent>(res);
});

/** What 撤销组织者 / 撤销管理员 would do, for the confirmation. */
adminRoutes.get("/:token/members/:id/revoke", async (c) => {
  assertOrganizersOn(c.env);
  const m = await target(c);
  if (!isStaff(m.role)) throw badRequest(`${m.username} 不是组织者或管理员`);
  return c.json<RevokeImpacts>({ events: await revokeImpact(c.env, m.id) });
});

adminRoutes.post("/:token/members/:id/revoke", async (c) => {
  assertOrganizersOn(c.env);
  const m = await target(c);
  // Disabled ones (by older code) are revoked by 恢复, with the right email.
  if (m.status !== "active") throw badRequest("请先「恢复」这个成员（会撤销组织者身份）");
  const res = await revokeOrganizer(c.env, m, "owner", { actor: c.get("actor").memberId });
  await groupAudit(
    c.env,
    c.get("actor"),
    "revoke",
    m.id,
    `撤销 ${m.username} 的${ROLE_TITLE[m.role as "admin"] ?? "组织者"}身份`,
  );
  return c.json<EmailSent | null>(res);
});

/** 不再当组织者 / 不再当管理员: one steps down; the same rules as being revoked. */
adminRoutes.get("/:token/organizer/retire", async (c) => {
  const actor = c.get("actor");
  if (!isStaff(actor.role) || !actor.memberId) throw badRequest("只有组织者或管理员可以这样做");
  return c.json<RevokeImpacts>({ events: await revokeImpact(c.env, actor.memberId) });
});

adminRoutes.post("/:token/organizer/retire", async (c) => {
  const actor = c.get("actor");
  if (!isStaff(actor.role) || !actor.memberId) throw badRequest("只有组织者或管理员可以这样做");
  const m = await requireMember(c.env, actor.memberId);
  const res = await revokeOrganizer(c.env, m, "self");
  await groupAudit(c.env, actor, "retire", m.id, `${m.username} 不再当${ROLE_TITLE[actor.role]}`);
  return c.json<EmailSent | null>(res);
});

/**
 * The member in the path, read again in the handler: someone made an admin after access.ts let the
 * request through (memberTarget) is still the Owner's alone.
 */
async function target(c: Context<AdminEnv>): Promise<MemberRow> {
  const m = await requireMember(c.env, c.req.param("id") ?? "");
  assertMayActOn(c.get("actor"), m);
  return m;
}

adminRoutes.post("/:token/members/:id/approve", async (c) => {
  const m = await requireMember(c.env, c.req.param("id"));
  if (m.status !== "pending") throw badRequest("这个申请已经处理过了");
  const updated = await c.env.DB.prepare(
    "UPDATE members SET status = 'active', approved_at = ?, application_message = NULL WHERE id = ? AND status = 'pending'",
  )
    .bind(now(), m.id)
    .run();
  if (!updated.meta.changes) throw badRequest("这个申请已经处理过了");
  await groupAudit(c.env, c.get("actor"), "approve", m.id, `通过 ${m.username} 的入群申请`);
  // Came by an event's share link (eventShares.ts): signed up now for what they asked, if still open.
  const wished = await grantWishes(c.env, m.id).catch((err) => {
    console.error("signing up for wished events failed:", err);
    return { signed: [], missed: [] };
  });
  const also = [
    ...wished.signed.map((e) => `已为你报名：${when(e, zoneOf(c.env))} ${venue(e)}`),
    ...wished.missed.map((e) => `没能为你报名（报名已截止）：${when(e, zoneOf(c.env))} ${venue(e)}`),
  ].join("\n");
  return c.json<ApproveResponse>({ emailStatus: await sendApprovalEmail(c.env, m.id, also) });
});

adminRoutes.post("/:token/members/:id/approval-email", async (c) => {
  const m = await target(c);
  if (!(m.google_sub || m.email) || m.status !== "active" || m.deleted_at || !m.approved_at)
    throw badRequest("只能向已通过审核、留了邮箱的成员发送通知");
  return c.json<ApproveResponse>({ emailStatus: await sendApprovalEmail(c.env, m.id) });
});

adminRoutes.post("/:token/members/:id/reject", async (c) => {
  const m = await requireMember(c.env, c.req.param("id"));
  if (m.status !== "pending") throw badRequest("只能拒绝待审核的申请");
  const gone = await c.env.DB.prepare("DELETE FROM members WHERE id = ? AND status = 'pending'").bind(m.id).run();
  if (gone.meta.changes) await groupAudit(c.env, c.get("actor"), "reject", m.id, `拒绝 ${m.username} 的入群申请`);
  return c.json({ ok: true });
});

adminRoutes.get("/:token/members/:id/profile", async (c) => {
  const m = await requireMember(c.env, c.req.param("id"));
  return c.json<MemberProfile>({ ...(await memberProfile(c.env, m)), adminNote: m.admin_note ?? "" });
});

adminRoutes.post("/:token/members/:id/note", async (c) => {
  const m = await requireMember(c.env, c.req.param("id"));
  const note = str((await readJson(c.req.raw)).note).trim();
  await setAdminNote(c.env, m, note);
  if (note !== (m.admin_note ?? ""))
    await groupAudit(
      c.env,
      c.get("actor"),
      "note",
      m.id,
      note ? `把 ${m.username} 的备注名改为「${note}」` : `清空 ${m.username} 的备注名`,
    );
  return c.json({ ok: true });
});

adminRoutes.post("/:token/members/:id/deactivate", async (c) => {
  const m = await target(c);
  if (m.is_owner) throw badRequest("不能停用群主本人");
  if (m.status !== "active") throw badRequest("这个成员不是正常状态");
  await closeExpired(c.env); // an event past its deadline keeps its sign-ups
  // 操作记录 on each open event this request took them off (RETURNING, so a second click records nothing).
  const recordLeft = async (removed: D1Result | undefined) => {
    const events = new Set((removed?.results ?? []).map((r) => (r as { event_id: number }).event_id));
    for (const id of events)
      await audit(
        c.env,
        id,
        actorId(c.get("actor")),
        "deactivate",
        `停用 ${m.username}，${m.username} 和带的朋友一起移出名单`,
      );
  };
  // `role` is the role this request read (revokeOrganizer has made it 'member' first in the same
  // batch): an appointment landing in between is never undone by a request let through for the old
  // role, e.g. an admin's 停用 of someone the Owner has just made an admin.
  const deactivate = (role: string | null) => [
    // The link keeps working so they can still pay what they owe; sign-up is refused.
    c.env.DB.prepare(
      `UPDATE members SET status = 'inactive' WHERE id = ?1 AND status = 'active'
         AND ${role ? "role IN (?2, 'member')" : `role NOT IN ${STAFF_SQL}`}`,
    ).bind(m.id, ...(role ? [role] : [])),
    // Requirements: deactivating cancels sign-ups for events still open; closed events keep theirs.
    c.env.DB.prepare(
      `DELETE FROM registrations WHERE (member_id = ?1 OR paid_by = ?1) AND event_id IN (SELECT id FROM events WHERE status = 'open')
         AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND status = 'inactive')
       RETURNING event_id`,
    ).bind(m.id),
  ];
  // An organizer or admin stops being one in the same transaction (design §8), whatever the flag says:
  // their events go back to the Owner and they are told what still pays into their account.
  const revoke = async (who: MemberRow) => {
    let removed: D1Result | undefined;
    let disabled = false;
    const revoked = await revokeOrganizer(c.env, who, "deactivate", {
      with: deactivate(who.role),
      withResults: (r) => {
        disabled = !!r[0]?.meta.changes;
        removed = r[1];
      },
      actor: c.get("actor").memberId,
    });
    if (!disabled) {
      // A second click (or another 停用 meanwhile) finds them disabled already, as before; anything
      // else means their role changed in between and nothing was done.
      const now_ = await requireMember(c.env, who.id);
      if (now_.status !== "inactive") throw badRequest("刚才有别的操作改了他的身份或状态，请刷新页面后再试");
      return c.json<Deactivated & { ok: true }>({ ok: true, revoked });
    }
    await recordLeft(removed);
    // Revoked meanwhile by someone else (who recorded that): only the 停用 is this request's.
    const also = revoked ? `（同时撤销${ROLE_TITLE[who.role as "admin"] ?? "组织者"}身份）` : "";
    await groupAudit(c.env, c.get("actor"), "deactivate", who.id, `停用 ${who.username}${also}`);
    return c.json<Deactivated & { ok: true }>({ ok: true, revoked });
  };
  if (isStaff(m.role)) return revoke(m);
  // Not an organizer or admin when read, and still not one when written (an appointment may land in between).
  const [plain, removed] = await c.env.DB.batch(deactivate(null));
  if (plain!.meta.changes) {
    await recordLeft(removed);
    await groupAudit(c.env, c.get("actor"), "deactivate", m.id, `停用 ${m.username}`);
    return c.json<Deactivated & { ok: true }>({ ok: true, revoked: null });
  }
  const fresh = await requireMember(c.env, m.id);
  if (fresh.status === "active" && isStaff(fresh.role)) {
    // Made an admin while this request was on its way: that is the Owner's alone (access.ts memberTarget).
    assertMayActOn(c.get("actor"), fresh);
    return revoke(fresh);
  }
  throw badRequest("这个成员不是正常状态");
});

/** What a new one must be: a group under /g/ has a 安全 PIN, a website of its own a password. */
const secretRule = (env: Env, next: string) => (env.GROUP ? checkPin(next) : checkPasswordRule(next));

adminRoutes.post("/:token/settings/password", async (c) => {
  const body = await readJson(c.req.raw);
  const pin = await pinState(c.env);
  if (pin === "none") throw new HttpError(400, "pin_needed", "还没有设置安全 PIN，请先设置");
  if (!(await checkPassword(c.env, str(body.current))))
    throw new HttpError(401, "wrong_password", pin ? "当前的安全 PIN 不对" : "当前密码不正确");
  const next = str(body.next);
  const err = secretRule(c.env, next);
  if (err) throw badRequest(err);
  await setPassword(c.env, next, !!c.env.GROUP);
  return c.json({ ok: true });
});

/**
 * Another time zone for a group on the website of all groups (Ke Li 2026-12-24: 群主可改), confirmed with
 * the 安全 PIN. Every event keeps its date and clock times (zoneChange.ts).
 */
adminRoutes.post("/:token/settings/time-zone", async (c) => {
  const body = await readJson(c.req.raw);
  const to = str(body.timeZone);
  if (!c.env.ZONE) throw badRequest("这个网站的时区不能改");
  if (!isZone(to)) throw badRequest("请选择时区");
  await ownerConfirms(c.env, str(body.password));
  const from = await zoneNow(c.env);
  const events = await changeZone(c.env, from, to);
  if (to !== from)
    await groupAudit(
      c.env,
      c.get("actor"),
      "settings",
      null,
      `时区从 ${from} 改成 ${to}，${events} 场活动的日期和钟点不变`,
    );
  return c.json<TimeZoneChanged>({ timeZone: to, events });
});

/**
 * 更换群主 (ownerChange.ts): the Owner asks an admin with the 安全 PIN, and the admin accepts or not on
 * their own pages. Nothing changes until they accept.
 */
adminRoutes.get("/:token/owner-change", async (c) => c.json<OwnerChangeView>(await ownerChangeView(c.env)));
adminRoutes.post("/:token/owner-change/offer", async (c) => {
  const body = await readJson(c.req.raw);
  await ownerConfirms(c.env, str(body.password));
  const view = await offerOwner(c.env, str(body.to));
  await groupAudit(
    c.env,
    c.get("actor"),
    "owner_change",
    view.offer?.to.id ?? null,
    `请 ${view.offer?.to.name} 来当群主`,
  );
  return c.json<OwnerChangeView>(view);
});
adminRoutes.post("/:token/owner-change/withdraw", async (c) => {
  await dropOffer(c.env);
  await groupAudit(c.env, c.get("actor"), "owner_change", null, "撤回了请别人当群主的邀请");
  return c.json<OwnerChangeView>(await ownerChangeView(c.env));
});
adminRoutes.post("/:token/owner-change/accept", async (c) => {
  const { to } = await acceptOwner(c.env, c.get("actor").memberId);
  return c.json({ ok: true, owner: to.username });
});
adminRoutes.post("/:token/owner-change/decline", async (c) => {
  const actor = c.get("actor");
  await dropOffer(c.env, { declinedBy: actor.memberId ?? "" });
  await groupAudit(c.env, actor, "owner_change", actor.memberId, "没有接受当群主");
  return c.json({ ok: true });
});

/** The 安全 PIN of a group under /g/, set the first time or anew (passwordReset.ts): a code by email, then the PIN with it. */
adminRoutes.post("/:token/settings/password/code", async (c) =>
  c.json<CodeSent>({ sentTo: await sendResetCode(c.env) }),
);
adminRoutes.post("/:token/settings/password/reset", async (c) => {
  const body = await readJson(c.req.raw);
  const next = str(body.next);
  const err = secretRule(c.env, next);
  if (err) throw badRequest(err);
  await resetPassword(c.env, str(body.code), next);
  return c.json({ ok: true });
});

/** 设置 → Telegram 机器人: a site without the GitHub secret keeps its own bot's token. */
adminRoutes.post("/:token/settings/telegram-bot", async (c) =>
  c.json({ ok: true, botUsername: await saveBotToken(c.env, str((await readJson(c.req.raw)).token).trim()) }),
);

/** 恢复: back to a normal member. Members disabled before links were kept get a fresh link. */
adminRoutes.post("/:token/members/:id/reactivate", async (c) => {
  const m = await target(c);
  if (m.status !== "inactive" || m.deleted_at) throw badRequest("只能恢复已停用的成员");
  // Someone who left (退群) is back as they were: no longer due to be deleted.
  const back = c.env.DB.prepare(
    "UPDATE members SET status = 'active', left_at = NULL, rejoin_asked_at = NULL, left_reminded_at = NULL WHERE id = ? AND status = 'inactive'",
  ).bind(m.id);
  let restored = false;
  // Back as a plain member: an organizer disabled without being revoked (before 停用 did that) is
  // revoked now, so being one again takes a new appointment.
  if (isStaff(m.role))
    await revokeOrganizer(c.env, m, "owner", {
      with: [back],
      withResults: (r) => {
        restored = !!r[0]?.meta.changes;
      },
      actor: c.get("actor").memberId,
    });
  else restored = !!(await back.run()).meta.changes;
  if (restored)
    await groupAudit(
      c.env,
      c.get("actor"),
      "reactivate",
      m.id,
      `恢复 ${m.username}${isStaff(m.role) ? `（同时撤销${ROLE_TITLE[m.role as "admin"] ?? "组织者"}身份）` : ""}`,
    );
  return c.json({ ok: true });
});

/** 删除: only disabled members with nothing left to pay; their history stays in the records. */
adminRoutes.post("/:token/members/:id/delete", async (c) => {
  const m = await requireMember(c.env, c.req.param("id"));
  if (m.status !== "inactive" || m.deleted_at) throw badRequest("只能删除已停用的成员");
  // Disabled before 停用 revoked organizers: 恢复 revokes them, so that comes first.
  if (isStaff(m.role))
    throw badRequest(
      m.role === "admin"
        ? `${m.username} 还有管理员身份。请先「恢复」（会撤销管理员身份），再停用、删除`
        : `${m.username} 还有组织者身份。请先「恢复」（会撤销组织者身份），再停用、删除`,
    );
  const owing = (await owingByMember(c.env)).get(m.id) ?? 0;
  if (owing > 0) throw badRequest(`${m.username} 还有 $${(owing / 100).toFixed(2)} 没付清，付清或标记已付后才能删除`);
  // Still on a list that can change their bill: Finalize, or a fee or roster change after it, would
  // bill someone who can no longer sign in. Archived events are fixed, so those don't count.
  const pending = await c.env.DB.prepare(
    `SELECT e.date, e.status FROM registrations r JOIN events e ON e.id = r.event_id
     WHERE (r.member_id = ?1 OR r.paid_by = ?1) AND e.status IN ('open', 'closed', 'finalized') ORDER BY e.start_at LIMIT 1`,
  )
    .bind(m.id)
    .first<{ date: string; status: string }>();
  if (pending)
    throw badRequest(
      pending.status === "finalized"
        ? `${m.username} 还在 ${pending.date} 活动的名单上，这场还没收齐，费用还可能变。请等这场收齐归档，或者把这个人从名单上删掉，再删除成员`
        : `${m.username} 还在 ${pending.date} 活动的名单上，这场还没结算。请先结算这场，或者把这个人从名单上删掉，再删除成员`,
    );
  await assertNotRunning(c.env, m);
  // Everything about the person goes (erase.ts); their rows on old rosters and bills stay under
  // 「已删除成员（M004）」, so the accounts still add up.
  // A second click finds them deleted already: nothing more to record.
  if (await eraseMember(c.env, m)) await groupAudit(c.env, c.get("actor"), "delete", m.id, `删除成员 ${erasedName(m)}`);
  return c.json({ ok: true });
});

async function owingByMember(env: Env, manager: string | null = null): Promise<Map<string, number>> {
  const { results } = await env.DB.prepare(
    `SELECT member_id, SUM(amount_due_cents - amount_paid_cents) AS owing FROM payments
     WHERE status != 'paid' ${manager ? "AND event_id IN (SELECT id FROM events WHERE manager_id = ?)" : ""}
     GROUP BY member_id`,
  )
    .bind(...(manager ? [manager] : []))
    .all<{ member_id: string; owing: number }>();
  return new Map(results.map((r) => [r.member_id, r.owing]));
}

for (const routes of [adminEventRoutes, adminToolRoutes, adminSettingsRoutes, adminMoneyRoutes])
  adminRoutes.route("/:token", routes);

/**
 * 清空所有数据: as empty as on the day the group was made. It keeps its Owner, with the account they sign
 * in with, and what makes it this group: its name, which was reviewed, its colour, and the PIN or password.
 * Needs that and the typed confirmation; D1 Time Travel can still restore the last 7 days if it was a mistake.
 */
adminRoutes.post("/:token/settings/reset", async (c) => {
  const body = await readJson(c.req.raw);
  if (str(body.confirm) !== RESET_PHRASE) throw badRequest(`请输入「${RESET_PHRASE}」确认`);
  await ownerConfirms(c.env, str(body.password));
  const owner = await ownerId(c.env.DB);
  const kept = [
    "admin_password_hash",
    "admin_password_key_enc",
    "admin_password_env_fp",
    OWNER_PIN,
    "site_title",
    "theme",
  ];
  await c.env.DB.batch([
    ...RESET_TABLES.map((t) =>
      c.env.DB.prepare(t === "members" ? "DELETE FROM members WHERE is_owner = 0" : `DELETE FROM ${t}`),
    ),
    c.env.DB.prepare(`DELETE FROM settings WHERE key NOT IN (${kept.map(() => "?").join(", ")})`).bind(...kept),
    // The Owner who stays keeps their number (M001), and the next member gets the one after.
    c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('next_member_seq', ?)").bind(
      String(Number(owner?.replace(/\D/g, "")) || 0),
    ),
  ]);
  return c.json({ ok: true });
});

const RESET_PHRASE = "清空所有数据";
// Children first, so no foreign key is ever left dangling.
const RESET_TABLES = [
  "group_audit",
  "payment_diagnostics",
  "push_outbox",
  "push_subscriptions",
  "push_old_address",
  "push_address",
  "push_off",
  "put_away",
  "event_devices",
  "event_audit",
  "payment_aliases",
  "payment_profiles",
  "telegram_bindings",
  "telegram_moves",
  "member_sessions",
  "oauth_states",
  "notification_log",
  "email_log",
  "inbound_payments",
  "payment_receipts",
  "payments",
  "settlements",
  "registrations",
  "ai_usage",
  "court_map_history",
  "court_map_photos",
  "court_maps",
  "queue_photos",
  "queue_courts",
  "queue_accounts",
  "queue_credits",
  "like_titles",
  "likes",
  "extra_spend",
  "lottery_watchers",
  "lottery_winners",
  "lottery_entries",
  "lottery_excluded",
  "lottery_optouts",
  "match_players",
  "matches",
  "lotteries",
  "calorie_uploads",
  "calories",
  "events",
  "deleted_events",
  "locations",
  "admin_sessions",
  "telegram_langs",
  "member_avatars",
  "members",
];
