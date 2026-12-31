import { deleteEventMatches } from "./scores";
import {
  BOOKED_COURTS_MAX,
  BOOKED_COURT_MAX,
  type EventDetail,
  type EventStatus,
  type EventSummary,
  type GuestChoice,
  type RosterEntry,
} from "../shared/types";
import { checkFriendName } from "../shared/rules";
import { checkStay } from "../shared/stay";
import type { Kind, Scoring } from "../shared/tournament";
import { isDate, isTime, localToUtc, toLocal } from "../shared/time";
import { getSettings, now, setSetting } from "./db";
import { photoUsage } from "./ai";
import { eventDevices } from "./eventDevices";
import { syncDeadline } from "./deadlines";
import { eventNumberBase, yearCodeOf, nextEventNumber, parsePaymentCode } from "./paymentCode";
import type { Env } from "./env";
import { HttpError, badRequest } from "./http";
import { eventManager, eventPayee, lastKey, ownerId } from "./organizers";
import { payeeName } from "./payees";
import { deleteQueue } from "./courtQueue";
import { restorable } from "./settleDeadline";
import { unpair, deleteTournament, isKind, isScoring } from "./tournament";
import { zoneNow, zoneOf } from "./zone";

export interface EventRow {
  id: number;
  /** 活动编号, e.g. jbm20261006b: fixed at creation, never changed or reused; payment codes carry it. */
  number: string;
  code: string;
  date: string;
  start_at: string;
  end_at: string;
  location: string;
  address: string;
  title: string;
  notes: string;
  deadline_at: string;
  deadline_offset_min: number;
  /** 报名截止时间 off: no deadline of its own, deadline_at follows the end time. */
  no_deadline: number;
  status: EventStatus;
  finalized_at: string | null;
  settled_at: string | null;
  dunning_stopped: number;
  created_at: string;
  /** 负责人 and 收款人; NULL means the Owner. Read them through eventManager / eventPayee. */
  manager_id: string | null;
  payee_id: string | null;
  /** 球场排队: minutes per round on the hall's courts; null when the event doesn't use it. */
  queue_round_min: number | null;
  /** 无需收款: 1 when everyone pays the venue themselves; no fees, bills or payments. */
  no_fee: number;
  /** 结算期限 passed without a Finalize: archived ('settled') with nothing billed (settleDeadline.ts). */
  unsettled: number;
  /** 预定场地: JSON array of the hall's court numbers booked for it; read through bookedCourts. */
  booked_courts: string;
  /** 比赛 (tournament.ts): what it plays and how it is scored; NULL for an ordinary event. */
  kind: string | null;
  scoring: string | null;
  /** 比赛报名费 for each player; NULL for an ordinary event. */
  entry_fee_cents: number | null;
  /** Set by 随机抽签. */
  format: string | null;
  drawn_at: string | null;
}

interface RosterRow {
  id: number;
  member_id: string;
  username: string;
  friend_index: number;
  friend_name: string | null;
  attended: number;
  added_by_owner: number;
  paid_by: string | null;
  paid_by_name: string | null;
  arrive_at: string | null;
  leave_at: string | null;
}

export const DEFAULT_FRIEND_CAP = 3;

/** 无需收款: such an event ends by itself this long after its end time (Ke Li: one hour). */
export const NO_FEE_END_AFTER_MS = 3600_000;

export const friendLabel = (memberName: string, index: number, name: string | null) =>
  name?.trim() || `${memberName}的朋友${index}`;

/**
 * An open event past its deadline reads as closed straight away; its deadline alarm (or the cron) or the
 * next write stores it. Read paths use this instead of writing to the database themselves.
 */
export const liveStatus = (e: EventRow): EventStatus =>
  e.status === "open" && e.deadline_at <= now() ? "closed" : e.status;

export function toSummary(e: EventRow, headcount: number, tz: string): EventSummary {
  return {
    id: e.id,
    code: e.code,
    date: e.date,
    startTime: toLocal(e.start_at, tz).time,
    endTime: toLocal(e.end_at, tz).time,
    location: e.location,
    address: e.address,
    title: e.title,
    notes: e.notes,
    queueRoundMin: e.queue_round_min,
    noFee: e.no_fee === 1,
    unsettled: e.unsettled === 1,
    deadlineAt: e.deadline_at,
    noDeadline: !!e.no_deadline,
    kind: isKind(e.kind) ? e.kind : null,
    scoring: isScoring(e.scoring) ? e.scoring : null,
    entryFeeCents: e.entry_fee_cents,
    status: liveStatus(e),
    headcount,
  };
}

/** Moves open events past their deadline to closed: from the cron, and before any write that depends on it. */
export async function closeExpired(env: Env): Promise<void> {
  await env.DB.prepare("UPDATE events SET status = 'closed' WHERE status = 'open' AND deadline_at <= ?")
    .bind(now())
    .run();
}

export async function getEvent(env: Env, id: number): Promise<EventRow> {
  const e = await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first<EventRow>();
  if (!e) throw new HttpError(404, "event_not_found", "找不到这个活动");
  return e;
}

export async function headcounts(env: Env, ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const { results } = await env.DB.prepare(
    `SELECT event_id, COUNT(*) AS n FROM registrations WHERE event_id IN (${ids.map(() => "?").join(",")}) GROUP BY event_id`,
  )
    .bind(...ids)
    .all<{ event_id: number; n: number }>();
  return new Map(results.map((r) => [r.event_id, r.n]));
}

export async function summaries(env: Env, rows: EventRow[]): Promise<EventSummary[]> {
  const counts = await headcounts(
    env,
    rows.map((r) => r.id),
  );
  return rows.map((r) => toSummary(r, counts.get(r.id) ?? 0, zoneOf(env)));
}

export async function roster(env: Env, eventId: number): Promise<RosterEntry[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.member_id, m.username, r.friend_index, r.friend_name, r.attended, r.added_by_owner,
       r.paid_by, p.username AS paid_by_name, r.arrive_at, r.leave_at
     FROM registrations r JOIN members m ON m.id = r.member_id LEFT JOIN members p ON p.id = r.paid_by
     WHERE r.event_id = ? ORDER BY r.id`,
  )
    .bind(eventId)
    .all<RosterRow>();
  // Keep each member's friends right after them, in sign-up order of the member: first the group
  // members they brought (带群友), then the friends known only by name.
  const group = (r: RosterRow) => r.paid_by ?? r.member_id;
  const rank = (r: RosterRow) => (r.paid_by ? 0.5 : r.friend_index);
  const order = new Map<string, number>();
  for (const r of results) if (!order.has(group(r))) order.set(group(r), r.id);
  results.sort((a, b) => order.get(group(a))! - order.get(group(b))! || rank(a) - rank(b) || a.id - b.id);
  // 在场时间: friends come and go with the member who brings them.
  const stay = new Map(results.filter((r) => r.friend_index === 0).map((r) => [r.member_id, r]));
  return results.map((r) => ({
    id: r.id,
    memberId: r.member_id,
    memberName: r.username,
    friendIndex: r.friend_index,
    name: r.friend_index === 0 ? r.username : friendLabel(r.username, r.friend_index, r.friend_name),
    attended: r.attended === 1,
    addedByOwner: r.added_by_owner === 1,
    paidBy: r.paid_by,
    paidByName: r.paid_by_name,
    arrive: stay.get(r.member_id)?.arrive_at ?? null,
    leave: stay.get(r.member_id)?.leave_at ?? null,
  }));
}

/**
 * 欢迎新人 (Ke Li 2026-12-30): the members on this event who were on no earlier one of the group, for
 * 第一次来 beside their name until it is over. Nobody at the group's own first event, where it says nothing.
 */
export async function newcomers(env: Env, e: EventRow): Promise<Set<string>> {
  if (e.status === "cancelled" || Date.now() >= Date.parse(e.end_at)) return new Set();
  const { results } = await env.DB.prepare(
    `SELECT r.member_id FROM registrations r
     WHERE r.event_id = ?1 AND r.friend_index = 0
       AND EXISTS (SELECT 1 FROM events p JOIN registrations pr ON pr.event_id = p.id
         WHERE p.status != 'cancelled' AND p.start_at < ?2 AND pr.attended = 1)
       AND NOT EXISTS (SELECT 1 FROM registrations o JOIN events p ON p.id = o.event_id
         WHERE o.member_id = r.member_id AND o.friend_index = 0 AND o.attended = 1
           AND p.status != 'cancelled' AND p.start_at < ?2)`,
  )
    .bind(e.id, e.start_at)
    .all<{ member_id: string }>();
  return new Set(results.map((r) => r.member_id));
}

/** The admin page's view of an event; `viewer` is whoever is looking (their member id). */
export async function detail(env: Env, e: EventRow, viewer: string | null): Promise<EventDetail> {
  const [list, payee, manager, usage, canRestore, devices] = await Promise.all([
    roster(env, e.id),
    eventPayee(env.DB, e),
    eventManager(env.DB, e),
    photoUsage(env, e.id),
    restorable(env, e),
    eventDevices(env, e.id),
  ]);
  const payeeLabel = await payeeName(env.DB, payee);
  const managerLabel = manager === payee ? payeeLabel : await payeeName(env.DB, manager);
  return {
    ...toSummary(e, list.length, zoneOf(env)),
    courts: bookedCourts(e),
    roster: list,
    dunningStopped: e.dunning_stopped === 1,
    deletable: isDeletable(e),
    restorable: canRestore,
    autoEndAt: new Date(Date.parse(e.end_at) + NO_FEE_END_AFTER_MS).toISOString(),
    deadlineOffsetMin: e.deadline_offset_min,
    payee: { id: payee, name: payeeLabel, isMe: !!payee && payee === viewer },
    manager: { id: manager, name: managerLabel, isMe: !!manager && manager === viewer },
    photoUsage: usage,
    devices,
  };
}

/** Only history can be deleted for good: events that are archived (all paid) or cancelled. */
export const isDeletable = (e: EventRow): boolean => e.status === "settled" || e.status === "cancelled";

/**
 * 从数据库永久删除: removes the event and everything hanging off it in one transaction (children
 * first, for the foreign keys). Venmo payments matched to its bills go with it, both auto-matched
 * receipts and 待确认 rows the Owner linked by hand. Leaderboard, member spending and the Sheets
 * export are all computed from these tables, so the event simply stops counting everywhere.
 * Only its number, date and code are kept (deleted_events), so the number is never reused.
 */
export async function deleteEvent(env: Env, e: EventRow): Promise<void> {
  const bills = "SELECT id FROM payments WHERE event_id = ?1";
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM inbound_payments WHERE linked_payment_id IN (${bills})`).bind(e.id),
    env.DB.prepare(`DELETE FROM payment_receipts WHERE payment_id IN (${bills})`).bind(e.id),
    env.DB.prepare("DELETE FROM payments WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM settlements WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM registrations WHERE event_id = ?").bind(e.id),
    ...deleteQueue(env, e.id),
    // The tokens were spent all the same: the usage stays, just no longer tied to an event.
    env.DB.prepare("UPDATE ai_usage SET event_id = NULL WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM calories WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM like_titles WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM likes WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM put_away WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM event_devices WHERE event_id = ?").bind(e.id),
    ...deleteEventMatches(env, e.id),
    ...deleteTournament(env, e.id),
    env.DB.prepare("DELETE FROM extra_spend WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM calorie_uploads WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM notification_log WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM event_audit WHERE event_id = ?").bind(e.id),
    env.DB.prepare("DELETE FROM events WHERE id = ?").bind(e.id),
    env.DB.prepare("INSERT INTO deleted_events (id, number, code, date, deleted_at) VALUES (?, ?, ?, ?, ?)").bind(
      e.id,
      e.number,
      e.code,
      e.date,
      now(),
    ),
  ]);
}

export async function friendCap(env: Env): Promise<number> {
  const s = await getSettings(env.DB, ["friend_cap"]);
  const n = Number(s.friend_cap);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_FRIEND_CAP;
}

/** How many friends a member has on an event's list now, the group members they brought included. */
export async function friendCount(env: Env, eventId: number, memberId: string): Promise<number> {
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?1 AND ((member_id = ?2 AND friend_index > 0) OR paid_by = ?2)",
  )
    .bind(eventId, memberId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export interface CreateEventInput {
  /**
   * Who runs it and is paid for it: whoever creates it (the Owner when left out). Its time, venue
   * and deadline become that person's next 新建活动 defaults (lastKey).
   */
  managerId?: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  address: string;
  title?: string;
  notes?: string;
  /** 球场排队 on, with this many minutes per round; null or left out keeps it off. */
  queueRoundMin?: number | null;
  /** 无需收款: everyone pays the venue themselves, so nothing is settled or collected. */
  noFee?: boolean;
  /** 比赛: 男单 … 混双 and its scoring; left out for an ordinary event. */
  kind?: Kind | null;
  scoring?: Scoring | null;
  /** 比赛报名费 for each player; 0 is free, and then `noFee`. */
  entryFeeCents?: number | null;
  deadlineDays: number;
  deadlineHours: number;
  /**
   * 报名截止时间 off (Ke Li 2026-11-04): no deadline, sign-up stays open until the event ends unless
   * it is closed or finalized first. deadlineDays/deadlineHours are then only remembered for next time.
   */
  noDeadline?: boolean;
  /**
   * 群主 and 管理员 may create an event that has already started up to this many days ago (to record
   * one after the fact, or to test something tied to its time, like 卡路里); left out, nobody may.
   * It is created closed, quietly: see createEvent.
   */
  pastDays?: number;
}

/** 报名截止 as minutes before the start, from the form's days and hours (0–14 天、0–23 小时). */
export function deadlineOffset(deadlineDays: number, deadlineHours: number): number {
  const days = Math.floor(deadlineDays);
  const hours = Math.floor(deadlineHours);
  if (!(days >= 0 && days <= 14 && hours >= 0 && hours <= 23))
    throw badRequest("截止时间请选择提前 0–14 天、0–23 小时");
  return days * 1440 + hours * 60;
}

/** When sign-up closes: offsetMin before the start, or at the end when 报名截止时间 is off. */
export const deadlineFor = (startAt: string, endAt: string, noDeadline: boolean, offsetMin: number): string =>
  noDeadline ? endAt : new Date(Date.parse(startAt) - offsetMin * 60_000).toISOString();

export function validateEventInput(
  i: CreateEventInput,
  tz: string,
): {
  startAt: string;
  endAt: string;
  deadlineAt: string;
  offsetMin: number;
  /** Already started (pastDays only): created closed. */
  started: boolean;
} {
  if (!isDate(i.date)) throw badRequest("请选择日期");
  if (!isTime(i.startTime) || !isTime(i.endTime)) throw badRequest("请填写开始和结束时间");
  checkVenue(i.location, i.address);
  const offsetMin = deadlineOffset(i.deadlineDays, i.deadlineHours);
  const startAt = localToUtc(i.date, i.startTime, tz);
  let endAt = localToUtc(i.date, i.endTime, tz);
  // An end time earlier than the start means the session runs past midnight.
  if (endAt <= startAt) endAt = new Date(Date.parse(endAt) + 86400_000).toISOString();
  const deadlineAt = deadlineFor(startAt, endAt, !!i.noDeadline, offsetMin);
  const ts = now();
  const started = !!i.pastDays && i.pastDays > 0 && startAt <= ts;
  if (deadlineAt <= ts && !started)
    throw badRequest(i.noDeadline ? "这个活动已经结束了" : "按这个提前量算出的截止时间已经过了，请调整");
  // Without a deadline, an event already under way would otherwise get past the check above: making
  // one that has started stays for 群主 and 管理员 (pastDays), created closed as before.
  if (startAt <= ts && !started) throw badRequest("这个活动已经开始了");
  if (started && Date.parse(ts) - Date.parse(startAt) > i.pastDays! * 86400_000)
    throw badRequest(`已经开始的活动最多补建 ${i.pastDays} 天内的`);
  return { startAt, endAt, deadlineAt, offsetMin, started };
}

export const TITLE_MAX = 30;
/** How far back an already-started event may be created, unless 设置 says otherwise: half a year (Ke Li). */
export const DEFAULT_PAST_DAYS = 183;

/** 补建已开始的活动: how many days back, as set in 设置. */
export async function pastEventDays(env: Env): Promise<number> {
  const n = Number((await getSettings(env.DB, ["past_event_days"])).past_event_days);
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_PAST_DAYS;
}

/** The optional event title, trimmed; too long is refused rather than cut. */
export function cleanTitle(title: string | undefined): string {
  const t = (title ?? "").trim();
  if ([...t].length > TITLE_MAX) throw badRequest(`活动标题最多 ${TITLE_MAX} 个字`);
  return t;
}

export function cleanNotes(notes: string | undefined): string {
  const value = (notes ?? "").trim();
  if ([...value].length > 1000) throw badRequest("备注最多 1000 个字");
  return value;
}

/** 预定场地 as stored; anything unreadable counts as none. */
export function bookedCourts(e: { booked_courts?: string | null }): number[] {
  try {
    const list = JSON.parse(e.booked_courts ?? "[]");
    return Array.isArray(list) ? list.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

/** 预定场地 from the admin page: whole numbers 1–99, each once, in order. */
export function cleanBookedCourts(v: unknown): number[] {
  if (!Array.isArray(v)) throw badRequest("场地编号不对");
  const list = v.map(Number);
  if (list.some((n) => !Number.isInteger(n) || n < 1 || n > BOOKED_COURT_MAX))
    throw badRequest(`场地编号请填 1–${BOOKED_COURT_MAX}`);
  const out = [...new Set(list)].sort((a, b) => a - b);
  if (out.length > BOOKED_COURTS_MAX) throw badRequest(`最多 ${BOOKED_COURTS_MAX} 块场地`);
  return out;
}

export function checkVenue(venue: string, address: string): void {
  if (!venue.trim()) throw badRequest("请填写场馆");
  if ([...venue.trim()].length > 60) throw badRequest("场馆名最多 60 个字");
  if ([...address.trim()].length > 200) throw badRequest("地址最多 200 个字");
}

/**
 * Remembers a venue for the 最近的场馆 list: its address, and whether its last event used the
 * 排队系统 and 无需收款 (both go with the venue). `usual` is null for a 比赛, which has no queue and
 * its own fee: the venue then keeps what it had.
 */
export function saveVenue(
  env: Env,
  venue: string,
  address: string,
  usual: { queueRoundMin: number | null; noFee: boolean } | null,
  ts: string,
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO locations (name, address, queue_round_min, no_fee, last_used_at, use_count) VALUES (?1, ?2, ?3, ?4, ?5, 1)
     ON CONFLICT (name) DO UPDATE SET address = CASE WHEN excluded.address != '' THEN excluded.address ELSE address END,
       queue_round_min = CASE WHEN ?6 THEN excluded.queue_round_min ELSE queue_round_min END,
       no_fee = CASE WHEN ?6 THEN excluded.no_fee ELSE no_fee END, last_used_at = excluded.last_used_at,
       use_count = use_count + 1`,
  ).bind(venue, address, usual?.queueRoundMin ?? null, usual?.noFee ? 1 : 0, ts, usual ? 1 : 0);
}

/** started: it had already started (pastDays), so it was made closed and is to be kept quiet. */
export async function createEvent(env: Env, input: CreateEventInput): Promise<{ event: EventRow; started: boolean }> {
  const v = validateEventInput(input, await zoneNow(env));
  const location = input.location.trim();
  const address = input.address.trim();
  const title = cleanTitle(input.title);
  const notes = cleanNotes(input.notes);
  const ts = now();
  const owner = await ownerId(env.DB);
  const manager = input.managerId ?? owner;
  // The 活动编号 skips every number an event created on this date has ever had (including events
  // since moved to another date or deleted), so no number is handed out twice. If two requests race
  // for the same one, the unique index refuses the second insert and it takes the next letter.
  // From before numbers existed, codes of moved events and the numbers printed on bills count too:
  // either may be one this day's number would otherwise repeat.
  const base = eventNumberBase(input.date);
  let id: number | undefined;
  for (let attempt = 0; id === undefined; attempt++) {
    const { results } = await env.DB.prepare(
      `SELECT number FROM events WHERE number GLOB ?1 UNION SELECT number FROM deleted_events WHERE number GLOB ?1
       UNION SELECT 'jbm' || ?2 || lower(code) FROM events WHERE code GLOB ?3 AND substr(date, 1, 4) = ?2
       UNION SELECT 'jbm' || ?2 || lower(code) FROM deleted_events WHERE code GLOB ?3 AND substr(date, 1, 4) = ?2`,
    )
      .bind(`${base}*`, input.date.slice(0, 4), `${base.slice(7)}*`)
      .all<{ number: string }>();
    const billed = await env.DB.prepare("SELECT payment_code FROM payments WHERE lower(payment_code) GLOB ?")
      .bind(`*-${base}*`)
      .all<{ payment_code: string }>();
    const taken = new Set([
      ...results.map((r) => r.number),
      ...billed.results.map((r) => parsePaymentCode(r.payment_code)?.number ?? ""),
    ]);
    const number = nextEventNumber(input.date, taken);
    if (!number) throw badRequest("同一天的活动太多了");
    try {
      // The link's code: year, month and day (26-1105, 26-1105B). Before 2026-11-04 it was month
      // and day only (1006), which comes round again every year, so new events carry the year (Ke
      // Li 2026-11-04). Links already sent out stay as they are.
      const res = await env.DB.prepare(
        `INSERT INTO events (number, code, date, start_at, end_at, location, address, title, notes, queue_round_min, no_fee, deadline_at, deadline_offset_min, no_deadline, status, created_at, manager_id, payee_id, kind, scoring, entry_fee_cents)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
        .bind(
          number,
          yearCodeOf(number),
          input.date,
          v.startAt,
          v.endAt,
          location,
          address,
          title,
          notes,
          input.queueRoundMin ?? null,
          input.noFee ? 1 : 0,
          v.deadlineAt,
          v.offsetMin,
          input.noDeadline ? 1 : 0,
          // Already started: closed from the start, with no 报名截止 notice for a deadline long gone.
          v.started ? "closed" : "open",
          ts,
          manager,
          manager,
          input.kind ?? null,
          input.kind ? (input.scoring ?? null) : null,
          input.kind ? (input.entryFeeCents ?? null) : null,
        )
        .first<{ id: number }>();
      id = res!.id;
    } catch (err) {
      if (!String(err).includes("UNIQUE")) throw err;
      if (attempt >= 2) throw badRequest("同时创建的活动太多，请稍后再试");
    }
  }
  const key = (k: string) => lastKey(k, manager, owner);
  await env.DB.batch(
    v.started
      ? // An after-the-fact or test event: no 报名截止 for a deadline long gone, and the next
        // 新建活动 form and 最近的场馆 stay as the real events left them.
        [
          env.DB.prepare(
            "INSERT OR IGNORE INTO notification_log (event_id, type, sent_on, sent_at) VALUES (?, 'closed', ?, ?)",
          ).bind(id, v.deadlineAt, ts),
        ]
      : [
          saveVenue(
            env,
            location,
            address,
            input.kind ? null : { queueRoundMin: input.queueRoundMin ?? null, noFee: !!input.noFee },
            ts,
          ),
          setSetting(env.DB, key("last_start_time"), input.startTime),
          setSetting(env.DB, key("last_end_time"), input.endTime),
          setSetting(env.DB, key("last_location"), location),
          setSetting(env.DB, key("last_deadline_offset_min"), String(v.offsetMin)),
          setSetting(env.DB, key("last_no_deadline"), input.noDeadline ? "1" : "0"),
        ],
  );
  await syncDeadline(env, id);
  return { event: await getEvent(env, id), started: v.started };
}

/** Statuses in which the roster may still change (by the Owner). */
export const ROSTER_EDITABLE: EventStatus[] = ["open", "closed", "finalized"];
/** ROSTER_EDITABLE inside SQL: events that are not archived yet (still taking sign-ups, waiting for Finalize, or collecting). */
export const LIVE_SQL = `(${ROSTER_EDITABLE.map((s) => `'${s}'`).join(", ")})`;

export function assertRosterEditable(e: EventRow): void {
  if (e.status === "settled") throw badRequest("这个活动已收齐归档，不能再修改");
  if (e.status === "cancelled") throw badRequest("这个活动已取消");
}

/**
 * 带群友: the members someone brings and pays for, checked: active members on no row of the event
 * yet (and bringing nobody there themselves), or already brought by this same member. Each id
 * once; never the bringer themselves.
 */
export async function validateGuests(env: Env, eventId: number, bringer: string, raw: unknown): Promise<string[]> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) throw badRequest("群友名单格式不对");
  const ids = [...new Set(raw as string[])];
  if (ids.length === 0) return [];
  if (ids.includes(bringer)) throw badRequest("不能带自己");
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.username, m.status, m.deleted_at,
       EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = ?1 AND r.member_id = m.id) AS on_list,
       EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = ?1 AND r.paid_by = m.id) AS brings,
       (SELECT r.paid_by FROM registrations r WHERE r.event_id = ?1 AND r.member_id = m.id AND r.friend_index = 0) AS paid_by,
       (SELECT p.username FROM registrations r JOIN members p ON p.id = r.paid_by
          WHERE r.event_id = ?1 AND r.member_id = m.id AND r.friend_index = 0) AS by_name
     FROM members m WHERE m.id IN (SELECT value FROM json_each(?2))`,
  )
    .bind(eventId, JSON.stringify(ids))
    .all<{
      id: string;
      username: string;
      status: string;
      deleted_at: string | null;
      on_list: number;
      brings: number;
      paid_by: string | null;
      by_name: string | null;
    }>();
  const byId = new Map(results.map((r) => [r.id, r]));
  for (const id of ids) {
    const g = byId.get(id);
    if (!g || g.deleted_at || g.status !== "active") throw badRequest("只能带正常状态的群友");
    if (g.on_list && g.paid_by !== bringer)
      throw badRequest(g.paid_by ? `${g.username} 已经被 ${g.by_name} 带了` : `${g.username} 已经在名单上了`);
    if (g.brings) throw badRequest(`${g.username} 自己带了群友，不能再被带`);
  }
  return ids;
}

/** 选群友: everyone active but the viewer, by name, and whether (and why not) they can be brought to the event. */
export async function guestChoices(env: Env, eventId: number, viewer: string): Promise<GuestChoice[]> {
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.username,
       EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = ?1 AND (r.member_id = m.id OR r.paid_by = m.id)) AS on_list,
       r0.paid_by, p.username AS by_name
     FROM members m
     LEFT JOIN registrations r0 ON r0.event_id = ?1 AND r0.member_id = m.id AND r0.friend_index = 0
     LEFT JOIN members p ON p.id = r0.paid_by
     WHERE m.status = 'active' AND m.deleted_at IS NULL AND m.id != ?2
     ORDER BY m.username COLLATE NOCASE`,
  )
    .bind(eventId, viewer)
    .all<{ id: string; username: string; on_list: number; paid_by: string | null; by_name: string | null }>();
  return results.map((r) => ({
    id: r.id,
    name: r.username,
    state: !r.on_list ? "free" : r.paid_by === viewer ? "mine" : r.paid_by ? "brought" : "on",
    by: r.paid_by && r.paid_by !== viewer ? r.by_name : null,
  }));
}

/** How many group members a member brings to an event (带群友). */
export async function guestCount(env: Env, eventId: number, memberId: string): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND paid_by = ?")
    .bind(eventId, memberId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Who brought this member to the event and pays for them (带群友); null when they came on their own or aren't on it. */
export async function broughtBy(env: Env, eventId: number, memberId: string): Promise<string | null> {
  const r = await env.DB.prepare(
    "SELECT paid_by FROM registrations WHERE event_id = ? AND member_id = ? AND friend_index = 0",
  )
    .bind(eventId, memberId)
    .first<{ paid_by: string | null }>();
  return r?.paid_by ?? null;
}

/**
 * Puts a group member on an event, brought by (and billed to) `bringer`; RETURNING their id when
 * it did. Someone who got on the list themselves (or was brought by another) since validateGuests
 * stays as they are.
 */
export const insertGuest = (
  env: Env,
  eventId: number,
  guest: string,
  bringer: string,
  addedByOwner: boolean,
  ts: string,
) =>
  env.DB.prepare(
    `INSERT INTO registrations (event_id, member_id, friend_index, friend_name, attended, added_by_owner, created_at, updated_at, paid_by)
     SELECT ?1, ?2, 0, NULL, 1, ?3, ?4, ?4, ?5
     WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE event_id = ?1 AND member_id = ?2)
     ON CONFLICT DO NOTHING RETURNING member_id`,
  ).bind(eventId, guest, addedByOwner ? 1 : 0, ts, bringer);

/** The names of members, in the order given. */
export async function memberNames(env: Env, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { results } = await env.DB.prepare(
    "SELECT id, username FROM members WHERE id IN (SELECT value FROM json_each(?))",
  )
    .bind(JSON.stringify(ids))
    .all<{ id: string; username: string }>();
  const by = new Map(results.map((r) => [r.id, r.username]));
  return ids.map((id) => by.get(id) ?? "");
}

/**
 * Saves a member's sign-up: themselves (blank friend names fall back to "<member>的朋友<n>" at
 * display time), their friends by name and, unless `guests` is left out
 * (kept as they are), the group members they bring. Returns the group members added and taken off,
 * and the names of any it could not bring because they got on the list themselves just now.
 */
export async function setSignup(
  env: Env,
  eventId: number,
  memberId: string,
  friends: string[],
  addedByOwner: boolean,
  guests?: string[],
  /** A member's own sign-up: only while the event is still in one of these states, checked as it is written. */
  only?: EventStatus[],
): Promise<{ added: string[]; removed: string[]; missed: string[] }> {
  const ts = now();
  const existing = await env.DB.prepare(
    "SELECT friend_index, friend_name, attended, created_at, added_by_owner FROM registrations WHERE event_id = ? AND member_id = ?",
  )
    .bind(eventId, memberId)
    .all<{
      friend_index: number;
      friend_name: string | null;
      attended: number;
      created_at: string;
      added_by_owner: number;
    }>();
  checkFriendNames(
    friends,
    existing.results.map((r) => r.friend_name),
  );
  const prev = new Map(existing.results.map((r) => [r.friend_index, r]));
  // Friends keep the numbers they already have, in order, so a gap left by the Owner removing one
  // doesn't shift the rest onto another friend's row (and its 到场 mark); new ones go after them.
  const held = [...prev.keys()].filter((i) => i > 0).sort((a, b) => a - b);
  const indexes = friends.map((_, n) => held[n] ?? (held.at(-1) ?? 0) + n - held.length + 1);
  const rows = [{ i: 0, name: null }, ...friends.map((name, n) => ({ i: indexes[n]!, name: friendNameOf(name) }))];
  const own = [
    env.DB.prepare(
      `DELETE FROM registrations WHERE event_id = ? AND member_id = ? AND friend_index > 0
         AND friend_index NOT IN (SELECT value FROM json_each(?))`,
    ).bind(eventId, memberId, JSON.stringify(indexes)),
    ...rows.map((r) =>
      env.DB.prepare(
        `INSERT INTO registrations (event_id, member_id, friend_index, friend_name, attended, added_by_owner, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (event_id, member_id, friend_index) DO UPDATE SET friend_name = excluded.friend_name,
           updated_at = excluded.updated_at, paid_by = NULL`,
      ).bind(
        eventId,
        memberId,
        r.i,
        r.name,
        prev.get(r.i)?.attended ?? 1,
        prev.get(r.i)?.added_by_owner ?? (addedByOwner ? 1 : 0),
        prev.get(r.i)?.created_at ?? ts,
        ts,
      ),
    ),
  ];
  const brought =
    guests === undefined
      ? []
      : [
          env.DB.prepare(
            `DELETE FROM registrations WHERE event_id = ? AND paid_by = ?
               AND member_id NOT IN (SELECT value FROM json_each(?)) RETURNING member_id`,
          ).bind(eventId, memberId, JSON.stringify(guests)),
          ...guests.map((g) => insertGuest(env, eventId, g, memberId, addedByOwner, ts)),
        ];
  // 截止报名 may have won since the handler read the event: json() of a word is an error, which rolls
  // the whole batch back (as billing.ts does), so nobody gets on a list that has just closed.
  const guard = only
    ? [
        env.DB.prepare(
          `SELECT json('signup closed') WHERE NOT EXISTS
             (SELECT 1 FROM events WHERE id = ? AND status IN (SELECT value FROM json_each(?)))`,
        ).bind(eventId, JSON.stringify(only)),
      ]
    : [];
  const res = await env.DB.batch([...guard, ...own, ...brought]).catch((err) => {
    if (only && String(err).includes("malformed JSON")) throw badRequest(SIGNUP_CLOSED);
    throw err;
  });
  if (guests === undefined) return { added: [], removed: [], missed: [] };
  const ids = (r: D1Result | undefined) => ((r?.results ?? []) as { member_id: string }[]).map((x) => x.member_id);
  const at = guard.length + own.length;
  const removed = ids(res[at]);
  const added = res.slice(at + 1).flatMap(ids);
  let missed: string[] = [];
  if (guests.length > added.length) {
    const { results } = await env.DB.prepare(
      `SELECT m.username FROM members m WHERE m.id IN (SELECT value FROM json_each(?2))
         AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = ?1 AND r.member_id = m.id AND r.paid_by = ?3)`,
    )
      .bind(eventId, JSON.stringify(guests), memberId)
      .all<{ username: string }>();
    missed = results.map((r) => r.username);
  }
  return { added, removed, missed };
}

const SIGNUP_CLOSED = "报名已截止，不能再修改";
/**
 * Puts someone on the list for whom the website signs up (who joined by an event's link, or was let in
 * after asking to play): false when the event closed between being read and being written. They have
 * joined all the same, so that is not an error of theirs.
 */
export async function signUpIfOpen(env: Env, eventId: number, memberId: string): Promise<boolean> {
  try {
    await setSignup(env, eventId, memberId, [], false, undefined, ["open"]);
    return true;
  } catch (err) {
    if (err instanceof HttpError && err.message === SIGNUP_CLOSED) return false;
    throw err;
  }
}

/** setSignup's answer when someone it was to bring got on the list themselves in the meantime. */
export const guestsMissed = (names: string[]) =>
  new HttpError(409, "guest_taken", `${names.join("、")} 刚刚已经报名了，没能带上；其他的已经保存`);

/**
 * Takes a member off an event, with their friends and the group members they brought. Returns
 * whether anything went, the group members taken off with them (to tell them), and who brought
 * the member if someone did (to tell them).
 */
export async function removeSignup(
  env: Env,
  eventId: number,
  memberId: string,
): Promise<{ removed: boolean; guests: string[]; paidBy: string | null }> {
  const { results } = await env.DB.prepare(
    "DELETE FROM registrations WHERE event_id = ?1 AND (member_id = ?2 OR paid_by = ?2) RETURNING member_id, paid_by, friend_index",
  )
    .bind(eventId, memberId)
    .all<{ member_id: string; paid_by: string | null; friend_index: number }>();
  await unpair(env, eventId, memberId).run();
  return {
    removed: results.length > 0,
    guests: results.filter((r) => r.member_id !== memberId).map((r) => r.member_id),
    paidBy: results.find((r) => r.member_id === memberId && r.friend_index === 0)?.paid_by ?? null,
  };
}

/** A friend's name as saved: trimmed, at most 20 characters, null when blank. */
export const friendNameOf = (raw: string) => raw.trim().slice(0, 20) || null;

/**
 * Turns down friends' names with emoji or other symbols in them (rules.ts checkNameChars). Names
 * already on the list (`kept`) may stay as they are.
 */
export function checkFriendNames(friends: string[], kept: (string | null)[] = []): void {
  for (const f of friends) {
    const name = friendNameOf(f);
    if (!name || kept.includes(name)) continue;
    const err = checkFriendName(name);
    if (err) throw badRequest(err);
  }
}

/**
 * keep: friends already on the list, which may stay even above the cap (the Owner may have added
 * them); guests: how many group members come along too.
 */
export function validateFriends(raw: unknown, cap: number | null, keep = 0, guests = 0): string[] {
  if (!Array.isArray(raw)) throw badRequest("朋友名单格式不对");
  const friends = raw.map((f) => (typeof f === "string" ? f : ""));
  // Group members brought (带群友) count as friends towards the cap.
  if (cap !== null && friends.length + guests > Math.max(cap, keep))
    throw badRequest(
      keep > cap ? `最多带 ${cap} 个朋友；现在的 ${keep} 个可以保留，但不能再加` : `最多带 ${cap} 个朋友`,
    );
  if (friends.length + guests > Math.max(20, keep)) throw badRequest("朋友太多了");
  return friends;
}

/** 在场时间 sent with a sign-up, checked against the event's start and end (the group's time). */
export function checkEventStay(
  e: EventRow,
  arrive: unknown,
  leave: unknown,
  tz: string,
): { arrive: string | null; leave: string | null } {
  const r = checkStay(toLocal(e.start_at, tz).time, toLocal(e.end_at, tz).time, arrive, leave);
  if (typeof r === "string") throw badRequest(r);
  return r;
}

/** Saves a member's 在场时间 on their own row (friends go with them). */
export async function setStay(
  env: Env,
  eventId: number,
  memberId: string,
  stay: { arrive: string | null; leave: string | null },
) {
  await env.DB.prepare(
    "UPDATE registrations SET arrive_at = ?, leave_at = ? WHERE event_id = ? AND member_id = ? AND friend_index = 0",
  )
    .bind(stay.arrive, stay.leave, eventId, memberId)
    .run();
}
