import type { AddressResolved, AddressSuggestions } from "../../shared/types";
import type { AdminEventList, EventAudit, EventShareState, OwnFigures } from "../../shared/types";
import { setShareEnded, shareEnded, shareOut } from "../eventShares";
import { Hono } from "hono";
import type { AdminEventSummary, EventDefaults, LeaderboardAdmin } from "../../shared/types";
import { boardSettings, leaderboard } from "../stats";
import { assertCostsShared, recomputeIfFinalized } from "../billing";
import { formatInstantZh, isDate, isTime, localToUtc, toLocal } from "../../shared/time";
import { now } from "../db";
import { clearDeadline, syncDeadline } from "../deadlines";
import type { Env } from "../env";
import {
  assertRosterEditable,
  bookedCourts,
  cleanBookedCourts,
  closeExpired,
  createEvent,
  deleteEvent,
  detail,
  friendCap,
  pastEventDays,
  friendCount,
  checkVenue,
  cleanTitle,
  cleanNotes,
  getEvent,
  isDeletable,
  saveVenue,
  removeSignup,
  setSignup,
  summaries,
  checkFriendNames,
  validateFriends,
  validateGuests,
  broughtBy,
  guestsMissed,
  insertGuest,
  memberNames,
  type EventRow,
  deadlineFor,
  deadlineOffset,
} from "../events";
import { ownFigures } from "../figures";
import { restorable } from "../settleDeadline";
import { badRequest, num, readJson, str } from "../http";
import { ownerConfirms } from "../passwordReset";
import { cleanRoundMin } from "../courtQueue";
import { dollars } from "../../shared/settle";
import { KIND_ZH, SCORING_ZH } from "../../shared/tournament";
import { DEFAULT_SCORING, isKind, isScoring, readEntryFee } from "../tournament";
import type { AdminEnv } from "../access";
import { can, eventManager, forgetLastValue, isStaff, lastValues, organizersEnabled, ownerId } from "../organizers";
import { assertOrganizersOn, handBackIfRevoked, remindIfExpired, transferEvent } from "../appointments";
import { payeeName } from "../payees";
import { requireMember } from "../members";
import { message, notifyCreated } from "../notify";
import { bt } from "../botLang";
import { resolveAddress, suggestAddresses } from "../places";
import { sendToMember, sendToOwner } from "../telegram";
import {
  pushBrought,
  pushCancelled,
  pushRestored,
  pushGuestLeft,
  pushNewEvent,
  pushRosterChange,
  sendSoon,
} from "../push";
import { actorId, audit, auditRows, billOwner, friendName, groupAudit, rosterLabel } from "../audit";
import { zoneNow } from "../zone";

/**
 * 管理 › 活动: the events, their rosters, and what the event form asks for. Mounted under
 * /api/admin/:token after the admin auth middleware, which has checked access.ts.
 */
export const adminEventRoutes = new Hono<AdminEnv>();

/** 已结束 shows this many at first; 显示更早的活动 asks for more (?past=60, 90, …). */
const PAST_PAGE = 30;

adminEventRoutes.get("/events", async (c) => {
  const want = Math.floor(Number(c.req.query("past") ?? PAST_PAGE));
  const limit = Number.isFinite(want) ? Math.min(Math.max(want, PAST_PAGE), 2000) : PAST_PAGE;
  // Without `group`, only the events one manages (NULL is the Owner's, so never an organizer's).
  // With it, ?manager= narrows the list to one person's (the Owner's own include NULL).
  const actor = c.get("actor");
  const group = can(actor.role, "group");
  const wanted = group ? c.req.query("manager") || null : actor.memberId;
  // Plain manager_id = ? keeps the events_manager index; NULL counts only when the Owner is wanted.
  // Without `group` the filter always applies (a null id matches nothing).
  const owner = group && wanted ? await ownerId(c.env.DB) : null;
  const filtered = !group || !!wanted;
  const mine = filtered ? [wanted] : [];
  const only = !filtered
    ? ""
    : group && wanted === owner
      ? "AND (manager_id = ? OR manager_id IS NULL)"
      : "AND manager_id = ?";
  const current = await c.env.DB.prepare(
    `SELECT * FROM events WHERE status IN ('open', 'closed', 'finalized') ${only} ORDER BY start_at`,
  )
    .bind(...mine)
    .all<EventRow>();
  // One more than shown, to know whether there are older ones.
  const past = await c.env.DB.prepare(
    `SELECT * FROM events WHERE status IN ('settled', 'cancelled') ${only} ORDER BY start_at DESC LIMIT ?`,
  )
    .bind(...mine, limit + 1)
    .all<EventRow>();
  const shown = past.results.slice(0, limit);
  // Who runs each one, named once per person.
  const names = new Map<string | null, Promise<string>>();
  const withManager = async (list: EventRow[]): Promise<AdminEventSummary[]> => {
    const rows = await summaries(c.env, list);
    return Promise.all(
      rows.map(async (e, i) => {
        const id = await eventManager(c.env.DB, list[i]!);
        if (!names.has(id)) names.set(id, payeeName(c.env.DB, id));
        return { ...e, manager: { id, name: await names.get(id)! } };
      }),
    );
  };
  // For the Owner's 负责人 filter: everyone who has run an event, organizers since revoked too.
  const everyone = async () => {
    const { results } = await c.env.DB.prepare(
      "SELECT DISTINCT manager_id AS id FROM events WHERE manager_id IS NOT NULL",
    ).all<{ id: string }>();
    return Promise.all(results.map(async (m) => ({ id: m.id, name: await payeeName(c.env.DB, m.id) })));
  };
  const [cur, old, managers] = await Promise.all([
    withManager(current.results),
    withManager(shown),
    group && organizersEnabled(c.env) ? everyone() : [],
  ]);
  return c.json<AdminEventList>({ current: cur, past: old, morePast: past.results.length > limit, managers });
});

adminEventRoutes.get("/events/defaults", async (c) => {
  const s = await lastValues(c.env.DB, c.get("actor").memberId, [
    "last_start_time",
    "last_end_time",
    "last_location",
    "last_deadline_offset_min",
    "last_no_deadline",
  ]);
  const offset = Number(s.last_deadline_offset_min ?? 1440);
  const { results } = await c.env.DB.prepare(
    "SELECT name, address, queue_round_min AS queueRoundMin, no_fee FROM locations ORDER BY last_used_at DESC LIMIT 10",
  ).all<{
    name: string;
    address: string;
    queueRoundMin: number | null;
    no_fee: number;
  }>();
  return c.json<EventDefaults>({
    startTime: s.last_start_time ?? "19:00",
    endTime: s.last_end_time ?? "21:00",
    location: s.last_location ?? "",
    address: results.find((r) => r.name === s.last_location)?.address ?? "",
    deadlineDays: Math.floor(offset / 1440),
    deadlineHours: Math.floor((offset % 1440) / 60),
    deadlineOn: s.last_no_deadline !== "1",
    locations: results.map(({ no_fee, ...v }) => ({ ...v, noFee: no_fee === 1 })),
    friendCap: await friendCap(c.env),
  });
});

/** 最近的场馆 ✕: forgets a venue. Events keep their own copy of the venue and address. */
adminEventRoutes.post("/locations/remove", async (c) => {
  const name = str((await readJson(c.req.raw)).name);
  const [gone] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM locations WHERE name = ?").bind(name),
    // Otherwise the next new event would still start with it filled in.
    ...forgetLastValue(c.env.DB, "last_location", name),
  ]);
  if (gone?.meta.changes) await groupAudit(c.env, c.get("actor"), "settings", null, `从最近的场馆里删掉「${name}」`);
  return c.json({ ok: true });
});

adminEventRoutes.post("/events", async (c) => {
  const b = await readJson(c.req.raw);
  const actor = c.get("actor");
  // 比赛: its fee is a price for each player, known beforehand; free is the same as 无需收款.
  const entryFee = isKind(b.kind) ? readEntryFee(b.entryFee) : null;
  // Whoever creates it runs it and is paid for it (the Owner's own events, as before, are theirs).
  const { event: e, started } = await createEvent(c.env, {
    managerId: actor.memberId,
    date: str(b.date),
    startTime: str(b.startTime),
    endTime: str(b.endTime),
    location: str(b.location),
    address: str(b.address),
    // A 比赛 without a title is called by its kind, so that every list and notice says what it is.
    title: str(b.title).trim() || (isKind(b.kind) ? `${KIND_ZH[b.kind]}比赛` : ""),
    notes: str(b.notes),
    // A 比赛 has no court queue, and always closes sign-up before it starts: its list has to be
    // confirmed and drawn first.
    queueRoundMin: isKind(b.kind) ? null : cleanRoundMin(b.queueRoundMin),
    noFee: entryFee === null ? b.noFee === true : entryFee === 0,
    entryFeeCents: entryFee,
    kind: isKind(b.kind) ? b.kind : null,
    scoring: isScoring(b.scoring) ? b.scoring : DEFAULT_SCORING,
    deadlineDays: num(b.deadlineDays),
    deadlineHours: num(b.deadlineHours),
    noDeadline: b.noDeadline === true && !isKind(b.kind),
    pastDays: can(actor.role, "group") ? await pastEventDays(c.env) : undefined,
  });
  await audit(c.env, e.id, actorId(actor), "create", `创建活动（${e.date} ${e.location}）`);
  // Revoked while this request was on its way: the event goes to the Owner like their others did.
  if (isStaff(actor.role)) await handBackIfRevoked(c.env, e.id, actor.memberId);
  const created = await getEvent(c.env, e.id);
  // One that has already started (群主 or 管理员 only) is made quietly: no 新活动 notice or push.
  if (!started) await notifyCreated(c.env, created);
  // "我自己也报名": the creator signs up as a normal player (ticked by default in the form).
  if (b.joinSelf === true) {
    const self = await activeSelf(c.env, actor.memberId);
    if (self) {
      await setSignup(c.env, e.id, self, [], false);
      await audit(c.env, e.id, actorId(actor), "self_signup", "创建时自己报名");
    }
  }
  const queued = !started && (await pushNewEvent(c.env, created, actor.memberId));
  const res = c.json(await detail(c.env, await getEvent(c.env, e.id), c.get("actor").memberId));
  // Last, in the background, so it never slows down creating the event.
  if (queued) sendSoon(c);
  return res;
});

/** The signed-in person's member id while they are an active member (they can play), else null. */
async function activeSelf(env: Env, memberId: string | null): Promise<string | null> {
  if (!memberId) return null;
  const m = await env.DB.prepare("SELECT id FROM members WHERE id = ? AND status = 'active' AND deleted_at IS NULL")
    .bind(memberId)
    .first<{ id: string }>();
  return m?.id ?? null;
}

/**
 * 我的报名: whoever runs the event signs themselves up (with friends) from the admin page.
 * Allowed until Finalize, like any roster edit before the bills exist; no friend cap.
 */
async function selfSignupEvent(env: Env, id: string, memberId: string | null) {
  await closeExpired(env);
  const e = await getEvent(env, Number(id));
  if (e.status !== "open" && e.status !== "closed")
    throw badRequest("已经结算，不能再改自己的报名；需要调整请直接改名单");
  const self = await activeSelf(env, memberId);
  if (!self) throw badRequest("找不到你本人的成员记录");
  return { e, self };
}

/**
 * One's own rows on the roster (themselves and friends, with names, and the group members they
 * bring), for telling whether a save changed them.
 */
async function ownSignup(env: Env, eventId: number, memberId: string) {
  const [{ results }, { results: guests }] = await Promise.all([
    env.DB.prepare(
      "SELECT friend_index, friend_name FROM registrations WHERE event_id = ? AND member_id = ? ORDER BY friend_index",
    )
      .bind(eventId, memberId)
      .all<{ friend_index: number; friend_name: string | null }>(),
    env.DB.prepare(
      `SELECT m.username FROM registrations r JOIN members m ON m.id = r.member_id
       WHERE r.event_id = ? AND r.paid_by = ? ORDER BY r.id`,
    )
      .bind(eventId, memberId)
      .all<{ username: string }>(),
  ]);
  const guestNames = guests.map((g) => g.username);
  return {
    rows: results,
    guests: guestNames,
    key: results.length || guestNames.length ? JSON.stringify([results, guestNames]) : "",
  };
}

adminEventRoutes.post("/events/:id/self-signup", async (c) => {
  const { e, self } = await selfSignupEvent(c.env, c.req.param("id"), c.get("actor").memberId);
  const body = await readJson(c.req.raw);
  // No cap here, but friends already on the list (some may be added from 添加人员) may stay.
  const by = await broughtBy(c.env, e.id, self);
  if (by) throw badRequest(`${await payeeName(c.env.DB, by)} 已经带你报名了。要自己报名，请先在名单里把你删掉`);
  const keep = await friendCount(c.env, e.id, self);
  // Left out (an older page): the group members they bring stay as they are.
  const guests = body.guests === undefined ? undefined : await validateGuests(c.env, e.id, self, body.guests);
  const friends = validateFriends(body.friends ?? [], null, keep, guests?.length ?? 0);
  const before = await ownSignup(c.env, e.id, self);
  const { added, removed, missed } = await setSignup(c.env, e.id, self, friends, false, guests);
  await audit(c.env, e.id, actorId(c.get("actor")), "self_signup", async () => {
    // Saved again without a change: nothing to record.
    const after = await ownSignup(c.env, e.id, self);
    if (before.key === after.key) return null;
    const what = before.key ? "修改自己的报名" : "自己报名";
    // Named as the roster now shows them (friend numbers are kept across saves).
    const me = await billOwner(c.env, self);
    const names = [
      ...after.guests.map((g) => `${g}（群友）`),
      ...after.rows.filter((r) => r.friend_index > 0).map((r) => friendName(me, r.friend_index, r.friend_name)),
    ];
    return names.length ? `${what}，带 ${names.length} 个朋友：${names.join("、")}` : `${what}，不带朋友`;
  });
  const pushed = await Promise.all([
    ...added.map((g) => pushBrought(c.env, e, g, self, self, true)),
    ...removed.map((g) => pushBrought(c.env, e, g, self, self, false)),
  ]);
  if (pushed.some(Boolean)) sendSoon(c);
  if (missed.length > 0) throw guestsMissed(missed);
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

adminEventRoutes.post("/events/:id/self-cancel", async (c) => {
  const { e, self } = await selfSignupEvent(c.env, c.req.param("id"), c.get("actor").memberId);
  const { removed, guests, paidBy } = await removeSignup(c.env, e.id, self);
  if (removed) await audit(c.env, e.id, actorId(c.get("actor")), "self_cancel", "取消自己的报名（连同带的朋友）");
  const pushed = await Promise.all([
    ...guests.map((g) => pushBrought(c.env, e, g, self, self, false)),
    ...(paidBy ? [pushGuestLeft(c.env, e, paidBy, self)] : []),
  ]);
  if (pushed.some(Boolean)) sendSoon(c);
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

adminEventRoutes.get("/events/:id", async (c) => {
  return c.json(await detail(c.env, await getEvent(c.env, Number(c.req.param("id"))), c.get("actor").memberId));
});

/** 操作记录: the Owner sees every event's, an organizer only those of the events they run (access.ts). */
/**
 * 分享链接 of one event (eventShares.ts): whether people in the group can pass it on outside, and
 * 让分享链接失效 for whoever runs it, which ends the link given out so far; turned back on, the event
 * gets a new link.
 */
adminEventRoutes.get("/events/:id/share", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json<EventShareState>({
    available: !!c.env.SHARE_LINKS,
    off: !(await shareOut(c.env)),
    ended: await shareEnded(c.env, e.id),
  });
});
adminEventRoutes.post("/events/:id/share", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const ended = (await readJson(c.req.raw)).ended === true;
  await setShareEnded(c.env, e, ended);
  await audit(
    c.env,
    e.id,
    actorId(c.get("actor")),
    ended ? "share_end" : "share_on",
    ended ? "让分享链接失效" : "重新允许分享到群外",
  );
  return c.json({ ok: true });
});

adminEventRoutes.get("/events/:id/audit", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json<EventAudit>({ entries: await auditRows(c.env, e.id) });
});

/**
 * 转交 (Owner, admins): another organizer or admin, or the Owner, runs the event; before Finalize
 * the money goes too, and whoever was paid hears of it unless they did it themselves.
 */
adminEventRoutes.post("/events/:id/transfer", async (c) => {
  assertOrganizersOn(c.env);
  const id = Number(c.req.param("id"));
  const before = await getEvent(c.env, id);
  await transferEvent(c.env, before.id, str((await readJson(c.req.raw)).to));
  const after = await getEvent(c.env, id);
  const actor = c.get("actor");
  // Compared as people (NULL is the Owner, as in eventManager / eventPayee), so handing an event to
  // whoever already runs it records nothing.
  const owner = await ownerId(c.env.DB);
  const [from, to] = [before.manager_id ?? owner, after.manager_id ?? owner];
  const [paidBefore, paidAfter] = [before.payee_id ?? owner, after.payee_id ?? owner];
  const label = `${after.date}${after.title ? ` ${after.title}` : ""}（${after.code}）`;
  if (from !== to) {
    // Names for the logs only: a failed lookup must not fail a transfer that has happened.
    const [fromName, toName, paidName] = await Promise.all([
      payeeName(c.env.DB, from),
      payeeName(c.env.DB, to),
      payeeName(c.env.DB, paidAfter),
    ]).catch(() => [from ?? "", to ?? "", paidAfter ?? ""]);
    const moved = `从 ${fromName} 转交给 ${toName}`;
    await audit(
      c.env,
      id,
      actorId(actor),
      "transfer",
      `把活动${moved}${paidBefore === paidAfter ? `，收款人仍是 ${paidName}` : "，收款人一起换"}`,
    );
    await groupAudit(
      c.env,
      actor,
      "transfer",
      null,
      `把活动 ${label} ${moved}${paidBefore === paidAfter ? "" : "，收款人一起换"}`,
    );
  }
  if (paidBefore && paidAfter && paidBefore !== paidAfter && paidBefore !== actor.memberId) {
    const [by, toName] = await Promise.all([payeeName(c.env.DB, actor.memberId), payeeName(c.env.DB, paidAfter)]);
    await sendToMember(c.env, paidBefore, (l) =>
      message(
        l,
        bt(l, "🔁 {by} 把活动 {label} 转交给了 {to}。\n成员的钱以后付给 {to}，不再付给你。", { by, label, to: toName }),
      ),
    );
  }
  return c.json(await detail(c.env, after, c.get("actor").memberId));
});

adminEventRoutes.post("/events/:id/cancel", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "open" && e.status !== "closed") throw badRequest("只能在结算之前取消活动");
  // Guarded, so of two clicks at once only the one that cancelled it records it.
  const res = await c.env.DB.prepare(
    "UPDATE events SET status = 'cancelled' WHERE id = ? AND status IN ('open', 'closed')",
  )
    .bind(e.id)
    .run();
  if (!res.meta.changes) throw badRequest("只能在结算之前取消活动");
  await audit(c.env, e.id, actorId(c.get("actor")), "cancel", "取消活动");
  await syncDeadline(c.env, e.id);
  await remindIfExpired(c.env, e.payee_id);
  if (await pushCancelled(c.env, e, c.get("actor").memberId)) sendSoon(c);
  return c.json({ ok: true });
});

/**
 * 恢复活动 (Ke Li 2026-11-17): brings a cancelled event back as it was. The roster was kept, so
 * everyone on it is still signed up and is told so. Sign-up is open again only if its deadline is
 * still ahead; otherwise it is closed, ready to settle (重新开放报名 can open it again).
 */
adminEventRoutes.post("/events/:id/restore", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "cancelled") throw badRequest("只能恢复已取消的活动");
  if (!(await restorable(c.env, e))) throw badRequest("活动结束已超过结算期限，不能再恢复");
  // Guarded, so of two clicks at once only one restores it.
  const res = await c.env.DB.prepare(
    "UPDATE events SET status = CASE WHEN deadline_at > ?2 THEN 'open' ELSE 'closed' END WHERE id = ?1 AND status = 'cancelled'",
  )
    .bind(e.id, now())
    .run();
  if (!res.meta.changes) throw badRequest("只能恢复已取消的活动");
  // Its organizer may have been revoked while it was cancelled: then it goes to the Owner, as
  // revoking does with live events.
  await handBackIfRevoked(c.env, e.id, e.manager_id);
  const after = await getEvent(c.env, e.id);
  const actor = c.get("actor");
  await audit(
    c.env,
    e.id,
    actorId(actor),
    "restore",
    after.status === "open" ? "恢复活动，继续报名" : "恢复活动，报名已截止",
  );
  await syncDeadline(c.env, e.id);
  if (await pushRestored(c.env, after, actor.memberId)) sendSoon(c);
  return c.json(await detail(c.env, after, actor.memberId));
});

/**
 * 从数据库永久删除, for test events and other history the Owner wants gone. Needs the admin
 * password; the page also asks for confirmation. Reported to the Owner's Telegram like other
 * password-gated changes. D1 Time Travel can still restore the last 7 days if it was a mistake.
 */
adminEventRoutes.post("/events/:id/delete", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  await ownerConfirms(c.env, str((await readJson(c.req.raw)).password));
  if (!isDeletable(e)) throw badRequest("只能删除已收齐归档或已取消的活动");
  await deleteEvent(c.env, e);
  await clearDeadline(c.env, e.id);
  const label = `${e.date} ${e.code}${e.title ? ` ${e.title}` : ""}`;
  await sendToOwner(c.env, (l) =>
    message(
      l,
      bt(
        l,
        "🗑 活动 {label} 已从数据库永久删除（报名、账单和付款记录一并删除）。\n\n如果不是你本人操作，请立刻修改群主密码。",
        { label },
      ),
    ),
  );
  return c.json({ ok: true });
});

/** Closes sign-up right away, e.g. when there are already enough people. */
adminEventRoutes.post("/events/:id/close-now", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "open") throw badRequest("只有报名中的活动可以提前截止");
  const closed = await c.env.DB.prepare(
    "UPDATE events SET status = 'closed', deadline_at = ? WHERE id = ? AND status = 'open'",
  )
    .bind(now(), e.id)
    .run();
  if (closed.meta.changes) await audit(c.env, e.id, actorId(c.get("actor")), "close_now", "提前截止报名");
  await syncDeadline(c.env, e.id); // 报名截止 goes out right away
  return c.json({ ok: true });
});

/**
 * Emergency edit of date, times and location. The event code stays the same so links and
 * payment codes already sent out keep working. An open event's deadline moves with the start
 * (never past the end); if it has already passed, sign-up closes. Closed events stay closed, unless
 * 报名截止时间 is switched or changed to a time still ahead, which opens sign-up again until then.
 */
adminEventRoutes.post("/events/:id/edit", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status === "settled") throw badRequest("这个活动已收齐归档，不能再修改");
  if (e.status === "cancelled") throw badRequest("这个活动已取消");
  const b = await readJson(c.req.raw);
  const date = str(b.date);
  const startTime = str(b.startTime);
  const endTime = str(b.endTime);
  const location = str(b.location).trim();
  const address = (b.address === undefined ? e.address : str(b.address)).trim();
  if (!isDate(date)) throw badRequest("请选择日期");
  if (!isTime(startTime) || !isTime(endTime)) throw badRequest("请填写开始和结束时间");
  checkVenue(location, address);
  const tz = await zoneNow(c.env);
  const startAt = localToUtc(date, startTime, tz);
  let endAt = localToUtc(date, endTime, tz);
  if (endAt <= startAt) endAt = new Date(Date.parse(endAt) + 86400_000).toISOString();
  let deadline = e.deadline_at;
  let status = e.status;
  // 报名截止时间, before Finalize (Ke Li 2026-11-10): switched off, sign-up runs to the end (and a
  // closed event opens again if the end is still ahead); switched on or changed, the deadline is
  // that long before the (new) start. Left as it was, it moves with the start as below.
  const live = e.status === "open" || e.status === "closed";
  const noDeadline = b.noDeadline === undefined || !live ? e.no_deadline === 1 : b.noDeadline === true && !e.kind;
  let offsetMin = e.deadline_offset_min;
  if (live && !noDeadline && b.deadlineDays !== undefined)
    offsetMin = deadlineOffset(num(b.deadlineDays), num(b.deadlineHours));
  const deadlineSet = noDeadline !== (e.no_deadline === 1) || (!noDeadline && offsetMin !== e.deadline_offset_min);
  if (deadlineSet) {
    deadline = deadlineFor(startAt, endAt, noDeadline, offsetMin);
    if (deadline > endAt) deadline = endAt;
    // A deadline already gone is refused rather than closing sign-up by surprise (or, on a closed
    // event, being saved without taking effect).
    if (deadline <= now())
      throw badRequest(noDeadline ? "这个活动已经结束了" : "按这个提前量算出的截止时间已经过了，请调整");
    status = "open";
  } else if (e.status === "open") {
    // The deadline moves with the start, keeping its lead time: the usual offset, or whatever
    // 重新开放报名 set (which may run past the start), so a title or venue fix changes nothing.
    // Like reopen, never past the end, or the event would stay open (and unsettleable) after it.
    // Without a deadline of its own (报名截止时间 off), it stays open until the (new) end.
    deadline = e.no_deadline
      ? endAt
      : new Date(Date.parse(e.deadline_at) + Date.parse(startAt) - Date.parse(e.start_at)).toISOString();
    if (deadline > endAt) deadline = endAt;
    if (deadline <= now()) status = "closed";
  }
  const queueRoundMin = e.kind
    ? null
    : b.queueRoundMin === undefined
      ? e.queue_round_min
      : cleanRoundMin(b.queueRoundMin);
  // 无需收款 can change only before Finalize: after it there are bills.
  const entryFee = e.kind && b.entryFee !== undefined ? readEntryFee(b.entryFee) : e.entry_fee_cents;
  const feeChanged = entryFee !== e.entry_fee_cents;
  if (feeChanged && e.status !== "open" && e.status !== "closed") throw badRequest("已经结算，不能再改报名费");
  const noFee = feeChanged ? entryFee === 0 : b.noFee === undefined || e.kind ? e.no_fee === 1 : b.noFee === true;
  if (noFee !== (e.no_fee === 1) && e.status !== "open" && e.status !== "closed")
    throw badRequest("已经结算的活动不能改成无需收款");
  const scoring = e.kind && isScoring(b.scoring) ? b.scoring : e.scoring;
  if (scoring !== e.scoring && e.drawn_at) throw badRequest("已经抽签，不能再改计分");
  const ts = now();
  // Only over what was read: a close, Finalize or archive landing in between is never undone.
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE events SET date = ?, start_at = ?, end_at = ?, location = ?, address = ?, title = ?, notes = ?, queue_round_min = ?, no_fee = ?, deadline_at = ?, no_deadline = ?, deadline_offset_min = ?, status = ?, scoring = ?, entry_fee_cents = ?
       WHERE id = ? AND status = ? AND deadline_at = ?`,
    ).bind(
      date,
      startAt,
      endAt,
      location,
      address,
      b.title === undefined ? e.title : cleanTitle(str(b.title)),
      b.notes === undefined ? e.notes : cleanNotes(str(b.notes)),
      queueRoundMin,
      noFee ? 1 : 0,
      deadline,
      noDeadline ? 1 : 0,
      offsetMin,
      status,
      scoring,
      entryFee,
      e.id,
      e.status,
      e.deadline_at,
    ),
    saveVenue(c.env, location, address, e.kind ? null : { queueRoundMin, noFee }, ts),
  ]);
  if (!res?.meta.changes) throw badRequest("这个活动刚刚有了变化，请刷新后再改");
  const after = await getEvent(c.env, e.id);
  const changes = editChanges(e, after, tz);
  if (changes.length) await audit(c.env, e.id, actorId(c.get("actor")), "edit", `修改活动：${changes.join("；")}`);
  await syncDeadline(c.env, e.id);
  return c.json(await detail(c.env, after, c.get("actor").memberId));
});

/**
 * 预定场地: the hall's court numbers booked for the event, set or changed any time before Finalize.
 * Players see them on the event card and in the push 10 minutes before the start.
 */
adminEventRoutes.post("/events/:id/courts", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "open" && e.status !== "closed") throw badRequest("活动已经结算，不能再改场地");
  const courts = cleanBookedCourts((await readJson(c.req.raw)).courts);
  const before = bookedCourts(e);
  // Only while it is still before Finalize: one landing in between is never written over.
  const res = await c.env.DB.prepare(
    "UPDATE events SET booked_courts = ? WHERE id = ? AND status IN ('open', 'closed')",
  )
    .bind(JSON.stringify(courts), e.id)
    .run();
  if (!res.meta.changes) throw badRequest("活动已经结算，不能再改场地");
  if (before.join() !== courts.join())
    await audit(
      c.env,
      e.id,
      actorId(c.get("actor")),
      "courts",
      `预定场地 ${courtsLabel(before)} → ${courtsLabel(courts)}`,
    );
  return c.json(await detail(c.env, await getEvent(c.env, e.id), c.get("actor").memberId));
});

const courtsLabel = (list: number[]) => (list.length ? `${list.join("、")} 号` : "（无）");

const queueLabel = (e: EventRow) => (e.queue_round_min === null ? "关" : `开，每轮 ${e.queue_round_min} 分钟`);

const feeLabel = (e: EventRow) => (e.entry_fee_cents === null ? "（无）" : `$${dollars(e.entry_fee_cents)}`);

/** What 修改活动 changed, for the log: each field as 原来 → 现在. */
function editChanges(a: EventRow, b: EventRow, tz: string): string[] {
  const time = (e: EventRow) => `${toLocal(e.start_at, tz).time}–${toLocal(e.end_at, tz).time}`;
  const fields: [string, string, string][] = [
    ["日期", a.date, b.date],
    ["时间", time(a), time(b)],
    ["场馆", a.location, b.location],
    ["地址", a.address, b.address],
    ["备注", a.notes || "（无）", b.notes || "（无）"],
    ["标题", a.title || "（无）", b.title || "（无）"],
    ["排队系统", queueLabel(a), queueLabel(b)],
    ["计分", isScoring(a.scoring) ? SCORING_ZH[a.scoring] : "", isScoring(b.scoring) ? SCORING_ZH[b.scoring] : ""],
    ["每人报名费", feeLabel(a), feeLabel(b)],
    ["无需收款", a.no_fee ? "开" : "关", b.no_fee ? "开" : "关"],
  ];
  const out = fields.filter(([, x, y]) => x !== y).map(([k, x, y]) => `${k} ${x} → ${y}`);
  // An open event's deadline moves with the start (one without a deadline just follows the end).
  if (a.no_deadline !== b.no_deadline)
    out.push(`报名截止时间 ${a.no_deadline ? "关" : "开"} → ${b.no_deadline ? "关" : "开"}`);
  if (a.deadline_at !== b.deadline_at && !b.no_deadline)
    out.push(`报名截止 ${formatInstantZh(a.deadline_at, tz)} → ${formatInstantZh(b.deadline_at, tz)}`);
  if (a.status === "closed" && b.status === "open") out.push("重新开放报名");
  if (a.status !== b.status && b.status === "closed") out.push("新的截止时间已过，报名截止");
  return out;
}

/** Reopens sign-up with a new deadline, which may be as late as the event's end. */
adminEventRoutes.post("/events/:id/reopen", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "closed") throw badRequest("只能重新开放已截止、还没结算的活动");
  const b = await readJson(c.req.raw);
  const date = str(b.date);
  const time = str(b.time);
  if (!isDate(date) || !isTime(time)) throw badRequest("请填写新的截止时间");
  const deadline = localToUtc(date, time, await zoneNow(c.env));
  if (deadline <= now()) throw badRequest("新的截止时间必须晚于现在");
  if (deadline > e.end_at) throw badRequest("截止时间最晚只能到活动结束");
  const res = await c.env.DB.prepare(
    // Reopened with a deadline of its own, so it shows and is reminded like any other.
    "UPDATE events SET status = 'open', deadline_at = ?, no_deadline = 0 WHERE id = ? AND status = 'closed'",
  )
    .bind(deadline, e.id)
    .run();
  if (!res.meta.changes) throw badRequest("只能重新开放已截止、还没结算的活动");
  await audit(c.env, e.id, actorId(c.get("actor")), "reopen", `重新开放报名，截止到 ${date} ${time}`);
  await syncDeadline(c.env, e.id);
  return c.json({ ok: true });
});

/**
 * Adds people to the roster: the member themselves (optional) and any number of friends hung
 * under them. Walk-ins who are not members are added as friends of the Owner or another member.
 */
adminEventRoutes.post("/events/:id/roster/add", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertRosterEditable(e);
  const b = await readJson(c.req.raw);
  const m = await requireMember(c.env, str(b.memberId));
  if (m.status !== "active") throw badRequest("只能添加正常状态的成员");
  const includeSelf = b.includeSelf === true;
  const friends = validateFriends(b.friends ?? [], null);
  checkFriendNames(friends);
  // 带群友: group members brought by this member, on their bill.
  const guests = await validateGuests(c.env, e.id, m.id, b.guests);
  if (!includeSelf && friends.length === 0 && guests.length === 0) throw badRequest("请选择要添加的人");
  // Someone brought by another member can't bring anyone (Ke Li): they'd have to sign up themselves.
  if ((guests.length > 0 || friends.length > 0) && (await broughtBy(c.env, e.id, m.id)))
    throw badRequest(`${m.username} 是别人带来的，不能再带朋友`);

  const rows = await c.env.DB.prepare("SELECT friend_index FROM registrations WHERE event_id = ? AND member_id = ?")
    .bind(e.id, m.id)
    .all<{ friend_index: number }>();
  const indexes = rows.results.map((r) => r.friend_index);
  if (includeSelf && indexes.includes(0)) throw badRequest(`${m.username} 已经在名单上了`);
  let next = Math.max(0, ...indexes) + 1;
  const ts = now();
  const insert = (index: number, name: string | null) =>
    c.env.DB.prepare(
      `INSERT INTO registrations (event_id, member_id, friend_index, friend_name, attended, added_by_owner, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
    ).bind(e.id, m.id, index, name, ts, ts);
  const res = await c.env.DB.batch([
    ...(includeSelf ? [insert(0, null)] : []),
    ...friends.map((f) => insert(next++, f.trim().slice(0, 20) || null)),
    ...guests.map((g) => insertGuest(c.env, e.id, g, m.id, true, ts)),
  ]);
  const brought = res
    .slice(res.length - guests.length)
    .flatMap((r) => ((r.results ?? []) as { member_id: string }[]).map((x) => x.member_id));
  const broughtNames = await memberNames(c.env, brought);
  const first = next - friends.length;
  const added = [
    ...(includeSelf ? [m.username] : []),
    ...broughtNames.map((n) => `${n}（${m.username} 带的群友）`),
    ...friends.map((f, i) => friendName(m.username, first + i, f.trim().slice(0, 20) || null)),
  ];
  await audit(c.env, e.id, actorId(c.get("actor")), "roster_add", `添加 ${added.join("、")}`);
  await recomputeIfFinalized(c.env, e);
  const pushed = await Promise.all([
    includeSelf || friends.length > 0 || brought.length > 0
      ? pushRosterChange(c.env, e, m.id, c.get("actor").memberId, {
          added: true,
          self: includeSelf,
          friends: [...broughtNames, ...friends.map((f, i) => f.trim().slice(0, 20) || `朋友${first + i}`)],
          left: 0,
        })
      : false,
    ...brought.map((g) => pushBrought(c.env, e, g, m.id, c.get("actor").memberId, true)),
  ]);
  if (pushed.some(Boolean)) sendSoon(c);
  const missed = guests.filter((g) => !brought.includes(g));
  if (missed.length > 0) throw guestsMissed(await memberNames(c.env, missed));
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

adminEventRoutes.post("/events/:id/roster/:rid/rename", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertRosterEditable(e);
  const b = await readJson(c.req.raw);
  const rid = Number(c.req.param("rid"));
  const was = await rosterLabel(c.env, rid);
  const before = await c.env.DB.prepare("SELECT friend_name FROM registrations WHERE id = ? AND event_id = ?")
    .bind(rid, e.id)
    .first<{ friend_name: string | null }>();
  checkFriendNames([str(b.name)], [before?.friend_name ?? null]);
  const res = await c.env.DB.prepare(
    "UPDATE registrations SET friend_name = ?, updated_at = ? WHERE id = ? AND event_id = ? AND friend_index > 0",
  )
    .bind(str(b.name).trim().slice(0, 20) || null, now(), rid, e.id)
    .run();
  if (!res.meta.changes) throw badRequest("只能修改朋友的名字");
  const is = await rosterLabel(c.env, rid);
  if (was !== is) await audit(c.env, e.id, actorId(c.get("actor")), "roster_rename", `把 ${was} 改名为 ${is}`);
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

adminEventRoutes.post("/events/:id/roster/:rid/remove", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertRosterEditable(e);
  const rid = Number(c.req.param("rid"));
  await assertCostsShared(c.env, e, (list) => list.filter((r) => r.id !== rid));
  const who = await rosterLabel(c.env, rid);
  const row = await c.env.DB.prepare(
    `SELECT r.member_id, r.friend_index, r.friend_name, r.paid_by, m.username FROM registrations r
     JOIN members m ON m.id = r.member_id WHERE r.id = ? AND r.event_id = ?`,
  )
    .bind(rid, e.id)
    .first<{
      member_id: string;
      friend_index: number;
      friend_name: string | null;
      paid_by: string | null;
      username: string;
    }>();
  const res = await c.env.DB.prepare("DELETE FROM registrations WHERE id = ? AND event_id = ?").bind(rid, e.id).run();
  if (res.meta.changes) await audit(c.env, e.id, actorId(c.get("actor")), "roster_remove", `把 ${who} 移出名单`);
  await recomputeIfFinalized(c.env, e);
  if (row && res.meta.changes) {
    const actor = c.get("actor").memberId;
    // Whose list it was: a group member someone brought (带群友) is on that person's, and bill.
    const owner = row.paid_by ?? row.member_id;
    const left = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?1 AND (member_id = ?2 OR paid_by = ?2)",
    )
      .bind(e.id, owner)
      .first<{ n: number }>();
    const self = row.friend_index === 0 && !row.paid_by;
    const pushed = await Promise.all([
      pushRosterChange(c.env, e, owner, actor, {
        added: false,
        self,
        friends: self ? [] : [row.paid_by ? row.username : row.friend_name?.trim() || `朋友${row.friend_index}`],
        left: left?.n ?? 0,
      }),
      ...(row.paid_by ? [pushBrought(c.env, e, row.member_id, row.paid_by, actor, false)] : []),
    ]);
    if (pushed.some(Boolean)) sendSoon(c);
  }
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

/** 管理页「排行榜」: every board whether public or not, and the switches. */
adminEventRoutes.get("/leaderboard", async (c) => {
  const s = await boardSettings(c.env);
  const board = await leaderboard(c.env);
  board.boards = s.order;
  return c.json<LeaderboardAdmin>({ board, public: s.public, anon: s.anon });
});

/** 设置 › 群概况: this group's own figures, as 管理 sees them, counted now. */
adminEventRoutes.get("/figures", async (c) => c.json<OwnFigures>(await ownFigures(c.env)));

// ---- Address suggestions for the venue form ----

adminEventRoutes.get("/places", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return c.json<AddressSuggestions>({ suggestions: [] });
  return c.json<AddressSuggestions>({
    suggestions: await suggestAddresses(c.env, q, (c.req.query("s") ?? "").slice(0, 64)),
  });
});

adminEventRoutes.get("/places/:id", async (c) =>
  c.json<AddressResolved>({
    address: await resolveAddress(c.env, c.req.param("id"), (c.req.query("s") ?? "").slice(0, 64)),
  }),
);
