import { offerTo } from "../ownerChange";
import { aiEnabled } from "../ai";
import {
  courtMapHistory,
  courtMapPastVenues,
  courtMapVenues,
  dropCourtMapRead,
  sendCourtMapPhoto,
  removeCourtMap,
  saveCourtMap,
  venueOf,
} from "../courtMap";
import { Hono } from "hono";
import {
  adminLottery,
  cancelLottery,
  excludeLottery,
  createLottery,
  editLottery,
  hideLottery,
  lockLottery,
  announceRehearsal,
  lotteryHistory,
  rehearseLottery,
} from "../lottery";
import { dollars, parseDollars, settle, type SettleInput } from "../../shared/settle";
import {
  type AdminEventSummary,
  BOARD_KEYS,
  BOARD_NAME,
  type BoardKey,
  type EventDefaults,
  type InboundResponse,
  type LeaderboardAdmin,
  type SettlementView,
} from "../../shared/types";
import { boardSettings, leaderboard } from "../stats";
import {
  addReceipt,
  assertCostsShared,
  checkCollected,
  finalize,
  markPaid,
  paymentRows,
  recomputeIfFinalized,
  savedInput,
  settleRows,
  syncPayments,
} from "../billing";
import { formatInstantZh, isDate, isTime, localToUtc, toLocal } from "../../shared/time";
import { getSettings, now, setSetting } from "../db";
import { calorieReadDays, readShortcut, shortcutSetting } from "../calories";
import { likeSettings } from "../likes";
import { scoresEnabled } from "../scores";
import { SHORTCUT_URL_RE } from "../../shared/calories";
import { QUEUE_ACCOUNTS_VIEWS, type QueueAccountsView } from "../../shared/courtQueue";
import { clearDeadline, syncAllDeadlines, syncDeadline } from "../deadlines";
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
import { endNoFeeEvent } from "../noFee";
import { listReleases } from "../releases";
import { SETTLE_DEADLINE_MAX_HOURS, restorable, settleDeadline } from "../settleDeadline";
import { HttpError, badRequest, readJson, str } from "../http";
import { ownerConfirms } from "../passwordReset";
import { cleanRoundMin, idleAlertPct, queueAccountsView, queueAlways } from "../courtQueue";
import type { Actor, AdminEnv } from "../access";
import {
  can,
  eventManager,
  eventPayee,
  forgetLastValue,
  ROLE_TITLE,
  inboundPayee,
  isStaff,
  lastValues,
  organizersEnabled,
  ownerId,
  payeeProfile,
} from "../organizers";
import { assertOrganizersOn, handBackIfRevoked, remindIfExpired, transferEvent } from "../appointments";
import {
  assertAccountFree,
  assertPayeeReady,
  outstandingBills,
  payeeName,
  payeeSql,
  readPaymentInput,
  savePaymentProfile,
} from "../payees";
import { quietBills } from "../health";
import { siteTitle, SITE_TITLE_MAX, appNameKey, appNames, siteGlass, siteGreeting, siteTheme } from "../site";
import { isTheme } from "../../shared/themes";
import { requireMember } from "../members";
import {
  LINKABLE,
  LINK_ARCHIVED_DAYS,
  emailStatus,
  GMAIL_CONFIRM_HOURS,
  inboundRows,
  noteTarget,
  linkCutoff,
  openPayments,
  refundRows,
} from "../inbound";
import { message, notifyCreated, notifySettings } from "../notify";
import { type BotLang, bt } from "../botLang";
import { resolveAddress, suggestAddresses } from "../places";
import { TABLES, isTable, toCsv } from "../export";
import { currentScript, disableExport, rotateExportKey, sheetsStatus } from "../sheets";
import { type ChatOwner, disconnect, sendToMember, sendToOwner, startBinding, telegramStatus } from "../telegram";
import {
  pushBills,
  pushBrought,
  pushCancelled,
  pushRestored,
  pushGuestLeft,
  pushNewEvent,
  pushRosterChange,
  sendSoon,
} from "../push";
import { actorId, audit, auditRows, billOwner, friendName, groupAudit, money, record, rosterLabel } from "../audit";
import { DIAGNOSTIC_SETTING, paymentDiagnostics } from "../paymentDiagnostics";
import { aiChoices, aiDaily, aiMenu } from "../ai";
import { readAiPicks } from "../siteSettings";
import {
  AI_DAILY_CAP_MAX,
  AI_EFFORTS,
  AI_PROVIDER_NAME,
  AI_PROVIDERS,
  AI_SLOT_NAME,
  AI_SLOTS,
  AI_USE_NAME,
  AI_USES,
  type AiEffort,
  type AiProvider,
} from "../../shared/ai";
import { autoJoinCap, autoJoinEnabled } from "../joining";
import { zoneNow, zoneOf } from "../zone";
import {
  APP_NAME_MAX,
  GLASSES,
  GLASS_NAME,
  GREETINGS,
  GREETING_NAME,
  LIKE_HOURS_MAX,
  SITE_LANGS,
  checkAutoJoinCap,
  type Glass,
  type Greeting,
} from "../../shared/rules";

/** Mounted under /api/admin/:token after the admin auth middleware, which has checked access.ts. */
export const adminEventRoutes = new Hono<AdminEnv>();

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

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
  return c.json({ current: cur, past: old, morePast: past.results.length > limit, managers });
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

// 设置 → 球场图 (Ke Li 2026-11-15: 在设置里管理): each venue's one plan, read from a photo, put right
// by hand, replaced or removed; what was replaced is kept 30 days. Event cards only show it.
adminEventRoutes.get("/court-maps", async (c) => {
  const venues = await courtMapVenues(c.env);
  return c.json({
    venues,
    // 添加球馆 offers the venues of earlier events that are not on the list.
    past: await courtMapPastVenues(c.env, venues),
    // 拍照 is for the Owner and admins; organizers draw and change plans by hand.
    photo: aiEnabled(c.env) && can(c.get("actor").role, "group"),
  });
});

// The photo is read in the background; GET /court-maps says what came of it.
adminEventRoutes.post("/court-maps/photo", async (c) => {
  await sendCourtMapPhoto(c.env, c.get("actor"), await readJson(c.req.raw));
  return c.json({ ok: true });
});

adminEventRoutes.post("/court-maps/photo/drop", async (c) => {
  await dropCourtMapRead(c.env, venueOf(await readJson(c.req.raw)));
  return c.json({ ok: true });
});

adminEventRoutes.post("/court-maps/save", async (c) => {
  const b = await readJson(c.req.raw);
  const venue = venueOf(b);
  // The Owner's member id is always there once the site is set up; the plan only records it.
  await saveCourtMap(c.env, venue, c.get("actor").memberId ?? "", b);
  await groupAudit(c.env, c.get("actor"), "settings", null, `保存「${venue.location}」的球场图`);
  return c.json({ ok: true });
});

adminEventRoutes.post("/court-maps/remove", async (c) => {
  const venue = venueOf(await readJson(c.req.raw));
  await removeCourtMap(c.env, venue);
  await groupAudit(c.env, c.get("actor"), "settings", null, `删除「${venue.location}」的球场图`);
  return c.json({ ok: true });
});

// 设置 → 抽奖 (Ke Li 2026-11-16): the Owner and admins set one up, 预演 it and publish it; it draws itself.
adminEventRoutes.get("/lottery", async (c) =>
  c.json(await adminLottery(c.env, Number(c.req.query("size") ?? 100), can(c.get("actor").role, "owner"))),
);

adminEventRoutes.get("/lottery/history", async (c) => c.json({ history: await lotteryHistory(c.env) }));

adminEventRoutes.post("/lottery", async (c) => {
  const l = await createLottery(c.env, c.get("actor"), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `公布抽奖「${l.title}」（前 ${l.pool_size} 名）`);
  sendSoon(c);
  return c.json({ ok: true });
});

adminEventRoutes.post("/lottery/rehearse", async (c) => {
  const r = await rehearseLottery(c.env, c.get("actor"), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `预演抽奖「${r.view.title}」`);
  return c.json(r);
});

// The 预演's own push and Telegram message, asked for by the page once its last draw has landed.
adminEventRoutes.post("/lottery/rehearse/announce", async (c) => {
  const r = await announceRehearsal(c.env, c.get("actor"), await readJson(c.req.raw));
  sendSoon(c);
  return c.json(r);
});

adminEventRoutes.post("/lottery/:id/edit", async (c) => {
  await editLottery(c.env, num(c.req.param("id")), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, "修改抽奖");
  return c.json({ ok: true });
});

adminEventRoutes.post("/lottery/:id/exclude", async (c) => {
  const l = await excludeLottery(c.env, num(c.req.param("id")), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `修改抽奖「${l.title}」不参加的人`);
  return c.json({ ok: true });
});

adminEventRoutes.post("/lottery/:id/cancel", async (c) => {
  const l = await cancelLottery(c.env, num(c.req.param("id")));
  await groupAudit(c.env, c.get("actor"), "settings", null, `取消抽奖「${l.title}」`);
  return c.json({ ok: true });
});

for (const locked of [true, false])
  adminEventRoutes.post(`/lottery/:id/${locked ? "lock" : "unlock"}`, async (c) => {
    const l = await lockLottery(c.env, num(c.req.param("id")), locked);
    await groupAudit(c.env, c.get("actor"), "settings", null, `${locked ? "锁定" : "解锁"}抽奖「${l.title}」`);
    return c.json({ ok: true });
  });

adminEventRoutes.post("/lottery/:id/hide", async (c) => {
  const l = await hideLottery(c.env, num(c.req.param("id")));
  await groupAudit(c.env, c.get("actor"), "settings", null, `从我的活动收起抽奖「${l.title}」`);
  return c.json({ ok: true });
});

adminEventRoutes.post("/court-maps/history", async (c) =>
  c.json({ history: await courtMapHistory(c.env, venueOf(await readJson(c.req.raw))) }),
);

adminEventRoutes.post("/events", async (c) => {
  const b = await readJson(c.req.raw);
  const actor = c.get("actor");
  // Whoever creates it runs it and is paid for it (the Owner's own events, as before, are theirs).
  const { event: e, started } = await createEvent(c.env, {
    managerId: actor.memberId,
    date: str(b.date),
    startTime: str(b.startTime),
    endTime: str(b.endTime),
    location: str(b.location),
    address: str(b.address),
    title: str(b.title),
    notes: str(b.notes),
    queueRoundMin: cleanRoundMin(b.queueRoundMin),
    noFee: b.noFee === true,
    deadlineDays: num(b.deadlineDays),
    deadlineHours: num(b.deadlineHours),
    noDeadline: b.noDeadline === true,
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
adminEventRoutes.get("/events/:id/audit", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json({ entries: await auditRows(c.env, e.id) });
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
  const noDeadline = b.noDeadline === undefined || !live ? e.no_deadline === 1 : b.noDeadline === true;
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
  const queueRoundMin = b.queueRoundMin === undefined ? e.queue_round_min : cleanRoundMin(b.queueRoundMin);
  // 无需收款 can change only before Finalize: after it there are bills.
  const noFee = b.noFee === undefined ? e.no_fee === 1 : b.noFee === true;
  if (noFee !== (e.no_fee === 1) && e.status !== "open" && e.status !== "closed")
    throw badRequest("已经结算的活动不能改成无需收款");
  const ts = now();
  // Only over what was read: a close, Finalize or archive landing in between is never undone.
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE events SET date = ?, start_at = ?, end_at = ?, location = ?, address = ?, title = ?, notes = ?, queue_round_min = ?, no_fee = ?, deadline_at = ?, no_deadline = ?, deadline_offset_min = ?, status = ?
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
      e.id,
      e.status,
      e.deadline_at,
    ),
    saveVenue(c.env, location, address, queueRoundMin, noFee, ts),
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
adminEventRoutes.get("/figures", async (c) => c.json(await ownFigures(c.env)));

adminEventRoutes.get("/settings", async (c) => {
  // The Owner's own payment settings are theirs (owner): left out for an admin, not shown as empty.
  const s = await getSettings(c.env.DB, ["venmo_username", "venmo_email", "zelle_account"]);
  const payment = can(c.get("actor").role, "owner")
    ? { venmoUsername: s.venmo_username ?? "", venmoEmail: s.venmo_email ?? "", zelleAccount: s.zelle_account ?? "" }
    : {};
  const site = await appNames(c.env);
  return c.json({
    friendCap: await friendCap(c.env),
    pastEventDays: await pastEventDays(c.env),
    calorieReadDays: await calorieReadDays(c.env),
    likes: await likeSettings(c.env),
    idleAlertPct: await idleAlertPct(c.env),
    queueAccountsView: await queueAccountsView(c.env),
    queueAlways: await queueAlways(c.env),
    scoresOn: await scoresEnabled(c.env),
    calorieShortcut: await shortcutSetting(c.env),
    ...payment,
    siteTitle: site.title,
    // The zone its dates and clock times are in; its Owner can give it another on the website of all groups.
    timeZone: zoneOf(c.env),
    timeZoneChanges: !!c.env.ZONE,
    timeZoneMine: can(c.get("actor").role, "owner"),
    // The Owner has asked this admin to take the group over (ownerChange.ts).
    ownerOffer: await offerTo(c.env, c.get("actor").memberId),
    // The new name that waits for review, in a group on the website of all groups.
    titleReviewed: !!c.env.RENAMES,
    // What never changes about it there: its 群号 and its number.
    group: c.env.GROUP ? { slug: c.env.GROUP.slug, number: c.env.GROUP.number ?? null } : null,
    titleWaiting: (await c.env.RENAMES?.waiting()) ?? null,
    // Empty until set: the icon then carries Simplified's name, or the site title.
    appNames: site.names,
    theme: await siteTheme(c.env),
    glass: await siteGlass(c.env),
    greeting: await siteGreeting(c.env),
    publicBoards: (await boardSettings(c.env)).public.length,
    autoJoin: await autoJoinEnabled(c.env),
    autoJoinCap: await autoJoinCap(c.env),
    ...(await notifySettings(c.env)),
    settleDeadlineHours: (await settleDeadline(c.env)).hours,
    ai: await aiChoices(c.env),
    aiDaily: await aiDaily(c.env),
    // The AI and the Shortcut are set for every group at once, in 管理: not changed here.
    aiCentral: !!c.env.SITE_SETTINGS,
  });
});

/**
 * AI 模型's menu: what is deployed on Azure and what Claude Platform offers right now (asked each
 * time the card opens). `ready` says the provider's key is set; a provider that doesn't answer is
 * named in `failed` and the other still shows.
 */
adminEventRoutes.get("/settings/ai-models", async (c) => c.json(await aiMenu(c.env)));

/** 补建 and 读取卡路里 in days: up to ten years, so a stray extra digit is still caught. */
const DAYS_SETTING_MAX = 3650;

adminEventRoutes.post("/settings", async (c) => {
  const b = await readJson(c.req.raw);
  const writes = [];
  // 群操作记录: what was set, in words.
  const said: string[] = [];
  // Set where the group's new name went to review instead of being saved.
  let titleWaiting: string | undefined;
  const onOff = (v: unknown) => (v === false ? "关" : "开");
  if (b.friendCap !== undefined) {
    const cap = num(b.friendCap);
    if (!Number.isInteger(cap) || cap < 0 || cap > 10) throw badRequest("带朋友上限请填 0–10");
    writes.push(setSetting(c.env.DB, "friend_cap", String(cap)));
    said.push(`带朋友上限 ${cap}`);
  }
  if (b.pastEventDays !== undefined) {
    const n = num(b.pastEventDays);
    if (!Number.isInteger(n) || n < 1 || n > DAYS_SETTING_MAX) throw badRequest(`补建天数请填 1–${DAYS_SETTING_MAX}`);
    writes.push(setSetting(c.env.DB, "past_event_days", String(n)));
    said.push(`补建已开始的活动 ${n} 天内`);
  }
  if (b.calorieReadDays !== undefined) {
    const n = num(b.calorieReadDays);
    if (!Number.isInteger(n) || n < 1 || n > DAYS_SETTING_MAX)
      throw badRequest(`读取卡路里天数请填 1–${DAYS_SETTING_MAX}`);
    writes.push(setSetting(c.env.DB, "calorie_read_days", String(n)));
    said.push(`活动开始后 ${n} 天内可以读取卡路里`);
  }
  if (b.likeHours !== undefined) {
    const n = num(b.likeHours);
    if (!Number.isInteger(n) || n < 1 || n > LIKE_HOURS_MAX) throw badRequest(`点赞时间请填 1–${LIKE_HOURS_MAX} 小时`);
    writes.push(setSetting(c.env.DB, "like_hours", String(n)));
    said.push(`活动结束后 ${n} 小时内可以点赞`);
  }
  if (b.likePct !== undefined) {
    const n = num(b.likePct);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw badRequest("点赞比例请填 1–100");
    writes.push(setSetting(c.env.DB, "like_pct", String(n)));
    said.push(`每人最多给 ${n}% 的人点赞`);
  }
  if (b.idleAlertPct !== undefined) {
    const n = num(b.idleAlertPct);
    if (!Number.isInteger(n) || n < 0 || n > 100) throw badRequest("空闲账号比例请填 0–100（0 是关闭）");
    writes.push(setSetting(c.env.DB, "idle_alert_pct", String(n)));
    said.push(n ? `空闲账号提醒 ${n}%` : "空闲账号提醒 关");
  }
  if (b.queueAccountsView !== undefined) {
    const v = str(b.queueAccountsView);
    if (!QUEUE_ACCOUNTS_VIEWS.includes(v as QueueAccountsView)) throw badRequest("球馆账号显示方式不对");
    writes.push(setSetting(c.env.DB, "queue_accounts_view", v));
    said.push(v === "tabs" ? "球馆账号 分成两个标签" : "球馆账号 列在登记球场里");
  }
  if (b.scoresOn !== undefined) {
    const on = b.scoresOn === true;
    writes.push(setSetting(c.env.DB, "scores_on", on ? "1" : "0"));
    said.push(on ? "比分记录 开" : "比分记录 关");
  }
  if (b.queueAlways !== undefined) {
    const on = b.queueAlways === true;
    writes.push(setSetting(c.env.DB, "queue_always", on ? "1" : "0"));
    said.push(on ? "球场按钮 一直显示" : "球场按钮 只在活动当天显示");
  }
  // 卡路里快捷指令: a new version is a new iCloud link, so both come together (Ke Li: no deploy for it).
  if (b.calorieShortcut !== undefined) {
    if (c.env.SITE_SETTINGS) throw badRequest("卡路里快捷指令由网站统一设置");
    const { url, version: v } = readShortcut(b.calorieShortcut);
    writes.push(setSetting(c.env.DB, "calorie_shortcut_url", url));
    writes.push(setSetting(c.env.DB, "calorie_shortcut_version", String(v)));
    said.push(`卡路里快捷指令 v${v}`);
  }
  // AI 模型: 首选 and 备选 per use, each any name Azure could have deployed or a Claude model on
  // Claude Platform; the menu only offers what is there.
  // On the website of all groups both are the 超级管理员's, in 管理 › 全站设置 (siteSettings.ts).
  if (c.env.SITE_SETTINGS && (b.ai !== undefined || b.aiDailyCap !== undefined))
    throw badRequest("AI 模型和上限由网站统一设置");
  const picked = readAiPicks(b.ai);
  for (const [k, v] of Object.entries(picked.values)) writes.push(setSetting(c.env.DB, k, v));
  said.push(...picked.said);
  // AI 每天上限: photos the whole site may send to a model in a day.
  if (b.aiDailyCap !== undefined) {
    const n = num(b.aiDailyCap);
    if (!Number.isInteger(n) || n < 1 || n > AI_DAILY_CAP_MAX)
      throw badRequest(`AI 每天上限请填 1–${AI_DAILY_CAP_MAX}`);
    writes.push(setSetting(c.env.DB, "ai_daily_cap", String(n)));
    said.push(`AI 识别每天最多 ${n} 次`);
  }
  if (b.siteTitle !== undefined) {
    const t = str(b.siteTitle).trim();
    if (!t) throw badRequest("请填写网站标题");
    if ([...t].length > SITE_TITLE_MAX) throw badRequest(`网站标题最多 ${SITE_TITLE_MAX} 个字`);
    if (c.env.RENAMES) {
      // On the website of all groups a new name is reviewed first (Ke Li 2026-12-24, renames.ts).
      const has = await siteTitle(c.env);
      const me = c.get("actor").memberId;
      const by = me
        ? await c.env.DB.prepare("SELECT username AS name, google_email AS email FROM members WHERE id = ?")
            .bind(me)
            .first<{ name: string; email: string | null }>()
        : null;
      const tell = await c.env.RENAMES.ask(has, t, by ?? { name: "群主", email: null });
      if (tell) {
        titleWaiting = t;
        c.executionCtx.waitUntil(tell().catch((e) => console.error(e)));
        await groupAudit(c.env, c.get("actor"), "settings", null, `申请把群名改成「${t}」，等审核`);
      }
    } else {
      writes.push(setSetting(c.env.DB, "site_title", t));
      said.push(`网站标题「${t}」`);
    }
  }
  if (b.greeting !== undefined) {
    const v = str(b.greeting) as Greeting;
    if (!GREETINGS.includes(v)) throw badRequest("问候语的显示方式不对");
    writes.push(setSetting(c.env.DB, "greeting", v));
    said.push(`我的活动页问候语 ${GREETING_NAME[v]}`);
  }
  if (b.appNames !== undefined) {
    if (typeof b.appNames !== "object" || b.appNames === null) throw badRequest("桌面图标名称格式不对");
    const o = b.appNames as Record<string, unknown>;
    // Only the languages sent: the others keep their names.
    const names = SITE_LANGS.filter((l) => l in o).map((l) => [l, str(o[l]).trim()] as const);
    if (names.some(([, t]) => [...t].length > APP_NAME_MAX)) throw badRequest(`桌面图标名称最多 ${APP_NAME_MAX} 个字`);
    for (const [l, t] of names) writes.push(setSetting(c.env.DB, appNameKey(l), t));
    if (names.length) said.push(`桌面图标名称 ${names.map(([l, t]) => `${l}「${t}」`).join(" ")}`);
  }
  if (b.leaderboardOrder !== undefined) {
    const order = b.leaderboardOrder;
    if (
      !Array.isArray(order) ||
      order.length !== BOARD_KEYS.length ||
      new Set(order).size !== BOARD_KEYS.length ||
      order.some((k) => !BOARD_KEYS.includes(k as BoardKey))
    )
      throw badRequest("排行榜顺序格式不对");
    writes.push(setSetting(c.env.DB, "leaderboard_order", order.join(",")));
    said.push(`排行榜顺序 ${(order as BoardKey[]).map((k) => BOARD_NAME[k]).join("、")}`);
  }
  if (b.leaderboardBoards !== undefined) {
    if (!Array.isArray(b.leaderboardBoards)) throw badRequest("排行榜格式不对");
    const keys = BOARD_KEYS.filter((k) => (b.leaderboardBoards as unknown[]).includes(k));
    writes.push(setSetting(c.env.DB, "leaderboard_boards", keys.join(",")));
    said.push(`首页排行榜 ${keys.length ? keys.map((k) => BOARD_NAME[k]).join("、") : "全关"}`);
  }
  if (b.leaderboardAnon !== undefined) {
    writes.push(setSetting(c.env.DB, "leaderboard_anon", b.leaderboardAnon === true ? "1" : "0"));
    said.push(`排行榜没登录也能看 ${b.leaderboardAnon === true ? "开" : "关"}`);
  }
  if (b.autoJoin !== undefined) {
    writes.push(setSetting(c.env.DB, "auto_join", b.autoJoin === true ? "1" : "0"));
    said.push(`入群不需要审核 ${b.autoJoin === true ? "开" : "关"}`);
  }
  if (b.autoJoinCap !== undefined) {
    const n = num(b.autoJoinCap);
    const err = checkAutoJoinCap(n);
    if (err) throw badRequest(err);
    writes.push(setSetting(c.env.DB, "auto_join_cap", String(n)));
    said.push(`每天最多自动通过 ${n} 人`);
  }
  if (b.theme !== undefined) {
    if (!isTheme(b.theme)) throw badRequest("没有这个配色");
    writes.push(setSetting(c.env.DB, "theme", b.theme));
    said.push(`默认外观 ${b.theme}`);
  }
  if (b.glass !== undefined) {
    if (!GLASSES.includes(b.glass as Glass)) throw badRequest("没有这个透明度");
    writes.push(setSetting(c.env.DB, "tab_glass", String(b.glass)));
    said.push(`导航栏透明度 ${GLASS_NAME[b.glass as Glass]}`);
  }
  if (b.reminderEnabled !== undefined) {
    writes.push(setSetting(c.env.DB, "reminder_enabled", b.reminderEnabled === false ? "0" : "1"));
    said.push(`截止前提醒 ${onOff(b.reminderEnabled)}`);
  }
  if (b.reminderHours !== undefined) {
    const h = num(b.reminderHours);
    if (!Number.isInteger(h) || h < 1 || h > 72) throw badRequest("截止前提醒请填 1–72 小时");
    writes.push(setSetting(c.env.DB, "reminder_hours", String(h)));
    said.push(`截止前 ${h} 小时提醒`);
  }
  if (b.dunningHour !== undefined) {
    const h = num(b.dunningHour);
    if (!Number.isInteger(h) || h < 0 || h > 23) throw badRequest("账单提醒时间请选 0–23 点");
    writes.push(setSetting(c.env.DB, "dunning_hour", String(h)));
    said.push(`账单提醒 ${h} 点`);
  }
  if (b.settleDeadlineHours !== undefined) {
    const h = num(b.settleDeadlineHours);
    if (!Number.isInteger(h) || h < 0 || h > SETTLE_DEADLINE_MAX_HOURS)
      throw badRequest(`结算期限请填 1–${SETTLE_DEADLINE_MAX_HOURS} 小时`);
    writes.push(setSetting(c.env.DB, "settle_deadline_hours", String(h)));
    // Turned back on: events that ended while it was off get their hours from now, not at once.
    if (h > 0 && (await settleDeadline(c.env)).hours === 0)
      writes.push(setSetting(c.env.DB, "settle_deadline_since", now()));
    said.push(h ? `结算期限 ${h} 小时` : "结算期限 关（不自动归档）");
  }
  if (b.weeklyDigest !== undefined) {
    writes.push(setSetting(c.env.DB, "weekly_digest", b.weeklyDigest === false ? "0" : "1"));
    said.push(`每周简报 ${onOff(b.weeklyDigest)}`);
  }
  if (writes.length) {
    await c.env.DB.batch(writes);
    await groupAudit(c.env, c.get("actor"), "settings", null, `修改设置：${said.join("，")}`);
  }
  if (b.reminderEnabled !== undefined || b.reminderHours !== undefined) await syncAllDeadlines(c.env);
  return c.json({ ok: true, titleWaiting });
});

/** 收款设置已修改's lines: 「Venmo 通知邮箱：old → new」, in the chat's language. */
const changeLines = (l: BotLang, changes: string[][]) =>
  changes
    .map(([k, a, z]) => `${bt(l, k!)}：${a || bt(l, "（空）")} → ${z || bt(l, "（空）")}`)
    .map((line) => (l === "en" ? line.replace("：", ": ") : line))
    .join("\n");

/**
 * 收款设置: where members' money goes. Changed rarely, so it needs the admin password, and every
 * change is reported to the Owner's Telegram in case it was not them.
 */
adminEventRoutes.post("/settings/payment", async (c) => {
  const b = await readJson(c.req.raw);
  await ownerConfirms(c.env, str(b.password));
  const { venmo, mail, zelle } = readPaymentInput(b);
  // Never an organizer's account, current or recent: payments into it would be taken as the Owner's.
  // The Owner's own change takes effect at once, as before (no 60-day alias).
  await assertAccountFree(c.env.DB, null, { venmo, mail, zelle });

  const before = await getSettings(c.env.DB, ["venmo_username", "venmo_email", "zelle_account"]);
  await c.env.DB.batch([
    setSetting(c.env.DB, "venmo_username", venmo),
    setSetting(c.env.DB, "venmo_email", mail),
    setSetting(c.env.DB, "zelle_account", zelle),
  ]);
  const changes = [
    ["Venmo", before.venmo_username ? `@${before.venmo_username}` : "", venmo ? `@${venmo}` : ""],
    ["Venmo 通知邮箱", before.venmo_email ?? "", mail],
    ["Zelle", before.zelle_account ?? "", zelle],
  ].filter(([, a, z]) => a !== z);
  if (changes.length) {
    await sendToOwner(c.env, (l) =>
      message(
        l,
        bt(l, "🔐 收款设置已修改\n{lines}\n\n如果不是你本人操作，请立刻修改群主密码。", {
          lines: changeLines(l, changes),
        }),
      ),
    );
    await groupAudit(
      c.env,
      c.get("actor"),
      "settings",
      null,
      `修改群主的收款设置：${changes.map(([k]) => k).join("、")}`,
    );
  }
  return c.json({ ok: true });
});

/**
 * 我的收款设置 (`self`): where the money of the events someone runs goes. The Owner's stay in
 * settings, behind the password (/settings/payment above); this is an organizer's own.
 */
adminEventRoutes.get("/payment-profile", async (c) => {
  const actor = c.get("actor");
  const me = actor.memberId;
  if (actor.role === "owner") {
    const p = await payeeProfile(c.env.DB, me);
    return c.json({
      venmoUsername: p?.venmoUsername ?? "",
      venmoEmail: p?.venmoEmail ?? "",
      zelleAccount: p?.zelleAccount ?? "",
      outstandingBills: me ? await outstandingBills(c.env.DB, me) : 0,
      lastVenmoEmailAt: null,
      quietBills: 0,
      gmailConfirm: null,
      gmailConfirmAt: null,
    });
  }
  // The saved row as is (payeeProfile drops one with only an email, which still counts as taken).
  const p = await c.env.DB.prepare(
    `SELECT venmo_username, venmo_email, zelle_account, email_last_at,
       CASE WHEN gmail_confirm_at > ?2 THEN gmail_confirm END AS gmail_confirm,
       CASE WHEN gmail_confirm_at > ?2 THEN gmail_confirm_at END AS gmail_confirm_at
     FROM payment_profiles WHERE member_id = ?1`,
  )
    .bind(me, new Date(Date.now() - GMAIL_CONFIRM_HOURS * 3600_000).toISOString())
    .first<Record<string, string | null>>();
  return c.json({
    venmoUsername: p?.venmo_username ?? "",
    venmoEmail: p?.venmo_email ?? "",
    zelleAccount: p?.zelle_account ?? "",
    // Changing the Venmo account now keeps the old one recognized for a while (the page warns).
    outstandingBills: me ? await outstandingBills(c.env.DB, me) : 0,
    // Their own forwarding: 转发已生效 once a Venmo email for their account arrived, and Gmail's
    // confirmation code for 24 hours (design §6.3).
    lastVenmoEmailAt: p?.email_last_at ?? null,
    quietBills: me && p?.venmo_username ? await quietBills(c.env, me, p.email_last_at ?? null) : 0,
    gmailConfirm: p?.gmail_confirm ?? null,
    gmailConfirmAt: p?.gmail_confirm_at ?? null,
  });
});

adminEventRoutes.post("/payment-profile", async (c) => {
  const actor = c.get("actor");
  if (actor.role === "owner" || !actor.memberId)
    throw badRequest("群主的收款设置请在「设置 › 收款设置」里修改（需要群主密码）");
  const { changes } = await savePaymentProfile(c.env, actor.memberId, readPaymentInput(await readJson(c.req.raw)));
  if (changes.length) {
    // The Owner hears of it, as of their own, and so does the organizer or admin, in case it wasn't them.
    const name = await payeeName(c.env.DB, actor.memberId);
    await sendToOwner(c.env, (l) =>
      message(
        l,
        bt(l, "🔐 {title} {name} 的收款设置已修改\n{lines}", {
          title: bt(l, ROLE_TITLE[actor.role]),
          name,
          lines: changeLines(l, changes),
        }),
      ),
    );
    await sendToMember(c.env, actor.memberId, (l) =>
      message(
        l,
        bt(l, "🔐 你的收款设置已修改\n{lines}\n\n如果不是你本人操作，请马上告诉群主。", {
          lines: changeLines(l, changes),
        }),
      ),
    );
  }
  return c.json({ ok: true });
});

// ---- Attendance, settlement and payments ----

adminEventRoutes.post("/events/:id/attendance", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertRosterEditable(e);
  const b = await readJson(c.req.raw);
  const rid = num(b.registrationId);
  const attended = b.attended !== false;
  await assertCostsShared(c.env, e, (list) => list.map((r) => (r.id === rid ? { ...r, attended } : r)));
  const res = await c.env.DB.prepare(
    "UPDATE registrations SET attended = ?, updated_at = ? WHERE id = ? AND event_id = ? AND attended != ?",
  )
    .bind(attended ? 1 : 0, now(), rid, e.id, attended ? 1 : 0)
    .run();
  if (res.meta.changes)
    await audit(
      c.env,
      e.id,
      actorId(c.get("actor")),
      "attendance",
      async () => `把 ${await rosterLabel(c.env, rid)} 标为${attended ? "到场" : "未出席"}`,
    );
  await recomputeIfFinalized(c.env, e);
  return c.json(await detail(c.env, e, c.get("actor").memberId));
});

const MAX_COURT_CENTS = 500_000;
const MAX_SHUTTLE_CENTS = 2_000;

function readInput(b: Record<string, unknown>): SettleInput {
  const court = parseDollars(str(b.courtTotal) || String(b.courtTotal ?? ""));
  const price = parseDollars(str(b.shuttlePrice) || String(b.shuttlePrice ?? ""));
  const count = num(b.shuttleCount);
  if (court === null) throw badRequest("请填写场地总费用（美元）");
  if (!Number.isInteger(count) || count < 0 || count > 500) throw badRequest("请填写用球个数");
  if (price === null) throw badRequest("请填写羽毛球单价（美元）");
  // Sanity limits against a typo (an extra zero, cents typed as dollars) going out on everyone's bill.
  if (court > MAX_COURT_CENTS) throw badRequest(`场地总费用超过 $${dollars(MAX_COURT_CENTS)}，请检查是否多打了一个 0`);
  if (price > MAX_SHUTTLE_CENTS) throw badRequest(`羽毛球单价超过 $${dollars(MAX_SHUTTLE_CENTS)}，请检查是否填错`);
  return { courtTotalCents: court, shuttleCount: count, shuttlePriceCents: price };
}

function assertSettleable(e: EventRow) {
  if (e.no_fee) throw badRequest("这个活动无需收款，不用结算");
  if (e.status === "open") throw badRequest("报名还没截止，不能结算");
  if (e.status === "settled") throw badRequest("这个活动已收齐归档，不能再修改");
  if (e.status === "cancelled") throw badRequest("这个活动已取消");
}

adminEventRoutes.get("/events/:id/settlement", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const input = await savedInput(c.env, e.id);
  const s = await lastValues(c.env.DB, await eventManager(c.env.DB, e), ["last_shuttle_price_cents"]);
  const payments = await paymentRows(c.env, e);
  return c.json<SettlementView>({
    inputs: input && {
      courtTotal: dollars(input.courtTotalCents),
      shuttleCount: input.shuttleCount,
      shuttlePrice: dollars(input.shuttlePriceCents),
    },
    defaultShuttlePrice: s.last_shuttle_price_cents ? dollars(Number(s.last_shuttle_price_cents)) : "",
    payments,
    totals: {
      dueCents: payments.reduce((t, p) => t + p.amountDueCents, 0),
      paidCents: payments.reduce((t, p) => t + p.amountPaidCents, 0),
      unpaidCount: payments.filter((p) => p.status !== "paid").length,
    },
    payeeIsMe: (await eventPayee(c.env.DB, e)) === c.get("actor").memberId,
  });
});

adminEventRoutes.post("/events/:id/preview", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertSettleable(e);
  const input = readInput(await readJson(c.req.raw));
  return c.json(settle(await settleRows(c.env, e.id), input));
});

adminEventRoutes.post("/events/:id/finalize", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertSettleable(e);
  const input = readInput(await readJson(c.req.raw));
  if ((await settleRows(c.env, e.id)).length === 0) throw badRequest("名单是空的，不能结算");
  await assertPayeeReady(c.env, e, c.get("actor").memberId);
  const was = await savedInput(c.env, e.id);
  const fees = (i: SettleInput) =>
    `场地 ${money(i.courtTotalCents)}，用球 ${i.shuttleCount} 个 × ${money(i.shuttlePriceCents)}`;
  const first = await finalize(c.env, e, input);
  if (first) await audit(c.env, e.id, actorId(c.get("actor")), "finalize", `结算发出账单：${fees(input)}`);
  // Saved again with the same fees, or a second click on the first Finalize (no fees saved yet when
  // it read them): nothing changed.
  else if (was && fees(was) !== fees(input))
    await audit(c.env, e.id, actorId(c.get("actor")), "fee_edit", `修改费用：${fees(input)}（原来：${fees(was)}）`);
  // After the entry, so the archive it may cause (every bill already paid) comes after it in the log.
  await checkCollected(c.env, e.id);
  // Each member's bill, after the response (only the first Finalize sends them).
  if (first && (await pushBills(c.env, e))) sendSoon(c);
  return c.json({ ok: true });
});

/** 无需收款: 现在结束活动, straight to history with nothing to collect. */
adminEventRoutes.post("/events/:id/end", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  await endNoFeeEvent(c.env, e, actorId(c.get("actor")));
  return c.json({ ok: true });
});

async function paymentEvent(env: Env, paymentId: number, allowSettled = false) {
  const p = await env.DB.prepare("SELECT * FROM payments WHERE id = ?").bind(paymentId).first<{
    id: number;
    event_id: number;
    member_id: string;
    status: string;
    amount_due_cents: number;
    amount_paid_cents: number;
    refunded_cents: number;
  }>();
  if (!p) throw badRequest("找不到这笔应付款");
  const e = await getEvent(env, p.event_id);
  if (e.status !== "finalized" && !(allowSettled && e.status === "settled"))
    throw badRequest("这个活动已收齐归档，不能再修改");
  return { p, e };
}

/** Cash, Zelle or anything else: a manual receipt for whatever is still owed. */
adminEventRoutes.post("/payments/:pid/mark-paid", async (c) => {
  const id = Number(c.req.param("pid"));
  const { p, e } = await paymentEvent(c.env, id);
  const amount = await markPaid(c.env, id);
  if (amount === null) throw badRequest("这笔已经付清了");
  await audit(
    c.env,
    e.id,
    actorId(c.get("actor")),
    "mark_paid",
    async () => `把 ${await billOwner(c.env, p.member_id)} 的账单标记为已付（记一笔 ${money(amount)}）`,
  );
  const settled = await checkCollected(c.env, e.id);
  return c.json({ ok: true, settled });
});

/**
 * Takes back one payment (a mistaken manual mark, or a Venmo payment on the wrong bill). A Venmo
 * payment goes to 待确认 rather than vanishing, so the Owner can put it on the right bill: the
 * 待确认 row it was linked from is reopened, and an auto-matched one gets a new row with its note.
 */
adminEventRoutes.post("/receipts/:rid/remove", async (c) => {
  const r = await c.env.DB.prepare("SELECT * FROM payment_receipts WHERE id = ?")
    .bind(Number(c.req.param("rid")))
    .first<{
      id: number;
      payment_id: number;
      amount_cents: number;
      method: string;
      venmo_txn_id: string | null;
      payer_name: string | null;
      received_at: string;
      note: string | null;
      inbound_id: number | null;
    }>();
  if (!r) throw badRequest("找不到这笔付款记录");
  const { p, e } = await paymentEvent(c.env, r.payment_id, true);
  // Archived: only an extra Venmo payment may come off (a wrong link, say), so the bill stays paid.
  if (
    e.status === "settled" &&
    !((r.method === "venmo" || r.venmo_txn_id) && p.amount_paid_cents - r.amount_cents >= p.amount_due_cents)
  )
    throw badRequest("这个活动已收齐归档，只能撤销多付的 Venmo 付款");
  // Only while it could be linked back again, so an undo can always be put right.
  if (e.status === "settled" && (e.settled_at ?? "") < linkCutoff())
    throw badRequest(`这个活动归档已超过 ${LINK_ARCHIVED_DAYS} 天，不能再撤销`);
  // The payee's own bill is paid by itself, and every recompute redoes that receipt anyway.
  const payee = await eventPayee(c.env.DB, e);
  if (r.method === "manual" && !r.venmo_txn_id && p.member_id === payee)
    throw badRequest(`${await payeeName(c.env.DB, payee)}本人的账单自动记为已付，不用撤销`);
  // On an archived bill every statement also checks, inside the transaction, that the bill stays
  // paid without this receipt, so two removals at once can't both pass and leave it unpaid.
  const keepsPaid =
    e.status === "settled"
      ? `AND (SELECT amount_paid_cents - amount_due_cents FROM payments WHERE id = ${Number(p.id)}) >= ${Number(r.amount_cents)}`
      : "";
  const back: D1PreparedStatement[] = [];
  // Venmo receipts, and older linked ones saved as 'manual' that still carry their transaction.
  if (r.method === "venmo" || r.venmo_txn_id) {
    back.push(
      // The 待确认 row it came from (older receipts find it by transaction) reopens from any state,
      // unless another receipt still counts it. Each statement checks the receipt still exists, so a
      // second click changes nothing.
      c.env.DB.prepare(
        `UPDATE inbound_payments SET state = 'open', linked_payment_id = NULL, deleted_from = NULL, deleted_at = NULL,
           reason = CASE WHEN COALESCE(reason, '') = '' OR reason LIKE '从账单撤销的 Venmo 付款%' THEN COALESCE(NULLIF(reason, ''), '从账单撤销的 Venmo 付款')
                         ELSE '从账单撤销的 Venmo 付款（原先：' || reason || '）' END
         WHERE id = COALESCE((SELECT id FROM inbound_payments WHERE id = ?1),
                             (SELECT id FROM inbound_payments WHERE venmo_txn_id = ?3))
           AND NOT EXISTS (SELECT 1 FROM payment_receipts o WHERE o.id != ?2
             AND (o.inbound_id = inbound_payments.id OR o.venmo_txn_id = inbound_payments.venmo_txn_id))
           AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?2) ${keepsPaid}`,
      ).bind(r.inbound_id, r.id, r.venmo_txn_id),
      // Auto-matched, or its 待确认 row is gone: it gets a row now, so the payment is never lost.
      // Auto-matching only takes money that went into the event's payee's account, so that's whose it is.
      c.env.DB.prepare(
        `INSERT INTO inbound_payments (venmo_txn_id, payer_name, amount_cents, note, received_at, kind, reason, payee_id)
         SELECT ?3, ?4, ?5, ?6, ?7, 'unmatched', '从账单撤销的 Venmo 付款', ?8
         WHERE EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?2)
           AND NOT EXISTS (SELECT 1 FROM inbound_payments WHERE id = ?1 OR venmo_txn_id = ?3) ${keepsPaid}`,
      ).bind(r.inbound_id, r.id, r.venmo_txn_id, r.payer_name, r.amount_cents, r.note, r.received_at, payee),
    );
  }
  const res = await c.env.DB.batch([
    ...back,
    c.env.DB.prepare(`DELETE FROM payment_receipts WHERE id = ? ${keepsPaid}`).bind(r.id),
    ...syncPayments(c.env.DB, "id = ?", r.payment_id),
  ]);
  if (keepsPaid && !res[back.length]?.meta.changes) throw badRequest("这个活动已收齐归档，只能撤销多付的 Venmo 付款");
  if (res[back.length]?.meta.changes) {
    const how =
      r.method === "venmo" || r.venmo_txn_id
        ? `Venmo 付款${r.payer_name ? `（${r.payer_name}）` : ""}`
        : r.method === "refund"
          ? "退款记录"
          : "手动记的付款";
    // Only when its 待确认 row really reopened (or was made); another receipt may still count it.
    const where = res.slice(0, back.length).some((x) => x.meta.changes) ? "，钱移回待确认" : "";
    await audit(
      c.env,
      e.id,
      actorId(c.get("actor")),
      "receipt_remove",
      async () =>
        `撤销 ${await billOwner(c.env, p.member_id)} 账单上的一笔${how} ${money(Math.abs(r.amount_cents))}${where}`,
    );
  }
  return c.json({ ok: true });
});

/** The Owner sent the over-payment back. Allowed on archived events too: it changes no bill. */
adminEventRoutes.post("/payments/:pid/refunded", async (c) => {
  const id = Number(c.req.param("pid"));
  const { p, e } = await paymentEvent(c.env, id, true);
  // One refund record for the whole excess, worked out in the same transaction so a second click adds nothing.
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO payment_receipts (payment_id, amount_cents, method, received_at)
       SELECT id, amount_due_cents - amount_paid_cents, 'refund', ? FROM payments WHERE id = ? AND amount_paid_cents > amount_due_cents
       RETURNING amount_cents`,
    ).bind(now(), id),
    ...syncPayments(c.env.DB, "id = ?", id),
  ]);
  if ((res?.meta.changes ?? 0) === 0) throw badRequest("这笔没有需要退的钱");
  const refunded = -((res?.results[0] as { amount_cents: number } | undefined)?.amount_cents ?? 0);
  await audit(
    c.env,
    e.id,
    actorId(c.get("actor")),
    "refund",
    async () => `${await billOwner(c.env, p.member_id)} 多付的 ${money(refunded)} 已退款`,
  );
  return c.json({ ok: true });
});

adminEventRoutes.get("/inbound", async (c) => {
  // Without `group`: payments into one's own account, and bills of the events one runs.
  const actor = c.get("actor");
  const only = can(actor.role, "group") ? null : actor.memberId;
  const [open, done, ignored, deleted, payments, refunds] = await Promise.all([
    inboundRows(c.env, "open", only),
    inboundRows(c.env, "done", only),
    inboundRows(c.env, "ignored", only),
    inboundRows(c.env, "deleted", only),
    openPayments(c.env, only),
    refundRows(c.env, only),
  ]);
  return c.json<InboundResponse>({ open, done, ignored, deleted, payments, refunds });
});

/**
 * A 待确认 payment's log entry goes on the event its note's code names, when there is one (a
 * payment with no code has no event, and nothing is recorded).
 */
async function inboundEntry(
  env: Env,
  i: { note: string | null; payer_name: string | null; amount_cents: number | null; payee_id: string | null },
  text: (into: string, what: string) => string,
) {
  const e = (await noteTarget(env, i.note))?.e;
  if (!e) return null;
  const into = await payeeName(env.DB, await inboundPayee(env.DB, i));
  const what = `${i.payer_name ?? "付款人不明"}${i.amount_cents === null ? "" : ` ${money(i.amount_cents)}`}`;
  return { eventId: e.id, detail: text(into, what) };
}

async function openInbound(env: Env, id: number) {
  const i = await env.DB.prepare("SELECT * FROM inbound_payments WHERE id = ?").bind(id).first<{
    id: number;
    state: string;
    amount_cents: number | null;
    venmo_txn_id: string | null;
    payer_name: string | null;
    note: string | null;
    payee_id: string | null;
  }>();
  if (!i) throw badRequest("找不到这笔收款");
  if (i.state !== "open") throw badRequest("这笔收款已经处理过了");
  return i;
}

/** The Owner says this Venmo payment belongs to someone's bill: add it there like any payment. */
adminEventRoutes.post("/inbound/:iid/link", async (c) => {
  const i = await openInbound(c.env, Number(c.req.param("iid")));
  const paymentId = num((await readJson(c.req.raw)).paymentId);
  // Only what the list offers; a paid bill then gets an over-payment, listed for refund.
  const bill = await c.env.DB.prepare(
    `SELECT e.id AS event_id, e.status, e.settled_at, ${payeeSql("e")} AS payee, p.member_id, m.deleted_at,
       ${LINKABLE} AS linkable
     FROM payments p JOIN members m ON m.id = p.member_id JOIN events e ON e.id = p.event_id WHERE p.id = ?2`,
  )
    .bind(linkCutoff(), paymentId)
    .first<{
      event_id: number;
      status: string;
      settled_at: string | null;
      payee: string | null;
      member_id: string;
      deleted_at: string | null;
      linkable: number;
    }>();
  if (!bill) throw badRequest("找不到这笔应付款");
  if (!bill.linkable)
    throw badRequest(
      bill.member_id === bill.payee
        ? `${await payeeName(c.env.DB, bill.payee)}本人的账单不用关联`
        : bill.deleted_at
          ? "这个成员已删除，他付清的账单不能再关联"
          : bill.status === "settled" && (bill.settled_at ?? "") < linkCutoff()
            ? `这个活动归档已超过 ${LINK_ARCHIVED_DAYS} 天，不能再关联`
            : bill.status === "cancelled"
              ? "这个活动已取消"
              : bill.status !== "finalized" && bill.status !== "settled"
                ? "这个活动还没结算"
                : "这笔应付款不能关联",
    );
  if (i.amount_cents === null) throw badRequest("这笔收款没有金额，请改用「标记已付」");
  // Only one request can move it out of 待确认, so a double click never adds the money twice; the
  // bill is checked again in the same statement.
  const claimed = await c.env.DB.prepare(
    `UPDATE inbound_payments SET state = 'linked', linked_payment_id = ?2 WHERE id = ?3 AND state = 'open'
       AND EXISTS (SELECT 1 FROM payments p JOIN members m ON m.id = p.member_id JOIN events e ON e.id = p.event_id
                   WHERE p.id = ?2 AND ${LINKABLE})`,
  )
    .bind(linkCutoff(), paymentId, i.id)
    .run();
  if (!claimed.meta.changes) throw badRequest("这笔收款已经处理过了");
  await addReceipt(c.env, paymentId, {
    amountCents: i.amount_cents,
    method: "venmo",
    txnId: i.venmo_txn_id,
    payerName: i.payer_name,
    note: i.note,
    inboundId: i.id,
  });
  // Money paid into someone else's account than the event's payee: the two settle it between them.
  const amount = i.amount_cents;
  const elsewhere = async () => {
    const into = await inboundPayee(c.env.DB, i);
    return into !== bill.payee ? `；钱在 ${await payeeName(c.env.DB, into)} 的账户` : "";
  };
  await audit(
    c.env,
    bill.event_id,
    actorId(c.get("actor")),
    "inbound_link",
    async () =>
      `把待确认的 Venmo 收款（${i.payer_name ?? "付款人不明"} ${money(amount)}）关联到 ${await billOwner(c.env, bill.member_id)} 的账单${await elsewhere()}`,
  );
  const settled = await checkCollected(c.env, bill.event_id);
  return c.json({ ok: true, settled });
});

adminEventRoutes.post("/inbound/:iid/ignore", async (c) => {
  const i = await openInbound(c.env, Number(c.req.param("iid")));
  // Only from 待确认, so a 关联 that won the race is never overwritten.
  const res = await c.env.DB.prepare("UPDATE inbound_payments SET state = 'ignored' WHERE id = ? AND state = 'open'")
    .bind(i.id)
    .run();
  if (!res.meta.changes) throw badRequest("这笔收款已经处理过了");
  await record(c.env, actorId(c.get("actor")), "inbound_ignore", () =>
    inboundEntry(c.env, i, (into, what) => `忽略付到 ${into} 账户的 Venmo 收款（${what}）`),
  );
  return c.json({ ok: true });
});

/** 移回待确认: undoes a mistaken 忽略, so the payment can still be linked to a bill. */
adminEventRoutes.post("/inbound/:iid/unignore", async (c) => {
  // Read first, for the log; the update below decides.
  const i = await c.env.DB.prepare("SELECT note, payer_name, amount_cents, payee_id FROM inbound_payments WHERE id = ?")
    .bind(Number(c.req.param("iid")))
    .first<{ note: string | null; payer_name: string | null; amount_cents: number | null; payee_id: string | null }>();
  const res = await c.env.DB.prepare(
    `UPDATE inbound_payments SET state = 'open', linked_payment_id = NULL,
       reason = CASE WHEN COALESCE(reason, '') = '' THEN '忽略后移回'
                     WHEN reason LIKE '%忽略后移回%' THEN reason ELSE reason || '（忽略后移回）' END
     WHERE id = ?1 AND state = 'ignored'
       -- Never one whose money is already on a bill, so it can't be counted twice.
       AND NOT EXISTS (SELECT 1 FROM payment_receipts o
         WHERE o.inbound_id = ?1 OR o.venmo_txn_id = inbound_payments.venmo_txn_id)`,
  )
    .bind(Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) {
    const row = await c.env.DB.prepare("SELECT state FROM inbound_payments WHERE id = ?")
      .bind(Number(c.req.param("iid")))
      .first<{ state: string }>();
    throw badRequest(
      row?.state === "ignored"
        ? "这笔付款已经记在一张账单上了，不能再移回待确认；需要改的话请在那张账单里撤销"
        : "只能把已忽略的收款移回待确认",
    );
  }
  // Undoes a recorded 忽略, so it is recorded too.
  if (i)
    await record(c.env, actorId(c.get("actor")), "inbound_unignore", () =>
      inboundEntry(c.env, i, (into, what) => `把付到 ${into} 账户的 Venmo 收款（${what}）从已忽略移回待确认`),
    );
  return c.json({ ok: true });
});

// ---- 已删除: Venmo payments in the trash, kept 30 days ----

/** Moves a 待确认 or ignored payment to 已删除. A linked one belongs to a bill: undo it there instead. */
adminEventRoutes.post("/inbound/:iid/delete", async (c) => {
  const res = await c.env.DB.prepare(
    `UPDATE inbound_payments SET deleted_from = state, state = 'deleted', deleted_at = ?
     WHERE id = ? AND state IN ('open', 'ignored')`,
  )
    .bind(now(), Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) throw badRequest("只能删除待确认或已忽略的收款；已关联的请在账单里撤销");
  return c.json({ ok: true });
});

adminEventRoutes.post("/inbound/:iid/restore", async (c) => {
  const res = await c.env.DB.prepare(
    `UPDATE inbound_payments SET state = COALESCE(deleted_from, 'open'), deleted_from = NULL, deleted_at = NULL
     WHERE id = ? AND state = 'deleted'`,
  )
    .bind(Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) throw badRequest("这笔收款不在「已删除」里");
  return c.json({ ok: true });
});

/** 永久删除 one payment from 已删除; the page asks for confirmation. */
adminEventRoutes.post("/inbound/:iid/purge", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM inbound_payments WHERE id = ? AND state = 'deleted'")
    .bind(Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) throw badRequest("这笔收款不在「已删除」里");
  return c.json({ ok: true });
});

/** 清空 已删除: needs the admin password as well as the page's confirmation. */
adminEventRoutes.post("/inbound/trash/clear", async (c) => {
  await ownerConfirms(c.env, str((await readJson(c.req.raw)).password));
  const res = await c.env.DB.prepare("DELETE FROM inbound_payments WHERE state = 'deleted'").run();
  return c.json({ ok: true, removed: res.meta.changes });
});

// ---- Telegram: each person's own chat (the Owner's in settings, an organizer's in telegram_bindings) ----

/** Whose chat the caller manages: null for the Owner. */
function chatOwner(actor: Actor): ChatOwner {
  if (actor.role === "owner") return null;
  if (!actor.memberId) throw new HttpError(403, "forbidden", "没有权限做这个操作");
  return actor.memberId;
}

/** 设置 → 版本和更新记录: this site's version and releases, for everyone in the 管理页. */
adminEventRoutes.get("/releases", async (c) => c.json(await listReleases(c.env)));

adminEventRoutes.get("/telegram", async (c) => c.json(await telegramStatus(c.env, chatOwner(c.get("actor")))));

/** Returns the t.me link that binds the caller's chat; tapping Start there completes it. */
adminEventRoutes.post("/telegram/connect", async (c) =>
  c.json({ link: await startBinding(c.env, chatOwner(c.get("actor"))) }),
);

adminEventRoutes.post("/telegram/test", async (c) => {
  const who = chatOwner(c.get("actor"));
  const text = (l: BotLang) => message(l, bt(l, "🏸 测试消息：通知工作正常。"), "这一段是可以复制到微信的文字。");
  const ok = who === null ? await sendToOwner(c.env, text) : await sendToMember(c.env, who, text);
  if (!ok) throw badRequest("发送失败：请先连接 Telegram，或检查机器人是否被停用");
  return c.json({ ok: true });
});

adminEventRoutes.post("/telegram/disconnect", async (c) => {
  await disconnect(c.env, chatOwner(c.get("actor")));
  return c.json({ ok: true });
});

/** 停止 / 恢复账单提醒: the event stays unarchived and its unpaid bills stay. */
adminEventRoutes.post("/events/:id/dunning", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (e.status !== "finalized") throw badRequest("只有已结算、还没收齐的活动才能停止账单提醒");
  const stop = (await readJson(c.req.raw)).stop === true;
  const res = await c.env.DB.prepare("UPDATE events SET dunning_stopped = ? WHERE id = ? AND dunning_stopped != ?")
    .bind(stop ? 1 : 0, e.id, stop ? 1 : 0)
    .run();
  if (res.meta.changes)
    await audit(
      c.env,
      e.id,
      actorId(c.get("actor")),
      stop ? "dunning_stop" : "dunning_resume",
      stop ? "停止账单提醒" : "恢复账单提醒",
    );
  return c.json({ ok: true, dunningStopped: stop });
});

// ---- Export ----

adminEventRoutes.get("/export/:file", async (c) => {
  const m = /^([a-z]+)\.csv$/.exec(c.req.param("file"));
  if (!m || !isTable(m[1]!)) throw badRequest("没有这个表");
  // From a stopped group only its Owner takes the data along.
  if (c.env.GROUP?.suspended && !can(c.get("actor").role, "owner"))
    throw new HttpError(403, "group_stopped", "这个群已经停用，有问题请联系网站维护者");
  const t = await TABLES[m[1]!].build(c.env);
  const name = `${t.title}-${new Date().toISOString().slice(0, 10)}.csv`;
  const csv = toCsv(t);
  await groupAudit(c.env, c.get("actor"), "export", null, `导出「${t.title}」`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${m[1]}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
});

/** Only the Owner gets the script: it carries the export key, which reads out the whole group. */
adminEventRoutes.get("/sheets", async (c) =>
  c.json({
    ...(await sheetsStatus(c.env)),
    ...(can(c.get("actor").role, "owner")
      ? await currentScript(c.env)
      : { script: null, keyLost: (await currentScript(c.env)).keyLost }),
  }),
);

/** 开启同步 / 重新生成密钥: either way a fresh key, so a leaked script stops working. */
adminEventRoutes.post("/sheets/enable", async (c) => {
  const script = await rotateExportKey(c.env);
  await groupAudit(c.env, c.get("actor"), "settings", null, "开启 Google 表格同步（生成新的同步密钥）");
  return c.json({ script });
});

adminEventRoutes.post("/sheets/disable", async (c) => {
  await disableExport(c.env);
  await groupAudit(c.env, c.get("actor"), "settings", null, "关闭 Google 表格同步");
  return c.json({ ok: true });
});

// ---- Address suggestions for the venue form ----

adminEventRoutes.get("/places", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return c.json({ suggestions: [] });
  return c.json({ suggestions: await suggestAddresses(c.env, q, (c.req.query("s") ?? "").slice(0, 64)) });
});

adminEventRoutes.get("/places/:id", async (c) =>
  c.json({ address: await resolveAddress(c.env, c.req.param("id"), (c.req.query("s") ?? "").slice(0, 64)) }),
);

/** 转发状态: when the last Venmo/Gmail email arrived and what happened to it. */
adminEventRoutes.get("/email-status", async (c) => c.json(await emailStatus(c.env)));

adminEventRoutes.get("/payment-diagnostics", async (c) => {
  const raw = c.req.query("before");
  const before = raw === undefined ? undefined : Number(raw);
  if (before !== undefined && (!Number.isSafeInteger(before) || before <= 0)) throw badRequest("诊断分页编号无效");
  return c.json(await paymentDiagnostics(c.env, before));
});

adminEventRoutes.post("/payment-diagnostics", async (c) => {
  const body = await readJson(c.req.raw);
  if (typeof body.enabled !== "boolean") throw badRequest("请选择开启或关闭诊断");
  await setSetting(c.env.DB, DIAGNOSTIC_SETTING, body.enabled ? "1" : "0").run();
  return c.json({ enabled: body.enabled });
});
