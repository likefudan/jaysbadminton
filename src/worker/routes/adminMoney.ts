import type { EmailStatus } from "../../shared/types";
import { Hono } from "hono";
import { dollars, parseDollars, settle, type SettleInput } from "../../shared/settle";
import type { InboundResponse, SettlementView } from "../../shared/types";
import {
  addReceipt,
  atPrice,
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
import { now, setSetting } from "../db";
import type { Env } from "../env";
import { assertRosterEditable, closeExpired, detail, getEvent, type EventRow } from "../events";
import { endNoFeeEvent } from "../noFee";
import { badRequest, num, readJson, str } from "../http";
import { ownerConfirms } from "../passwordReset";
import type { AdminEnv } from "../access";
import { can, eventManager, eventPayee, inboundPayee, lastValues } from "../organizers";
import { assertPayeeReady, payeeName, payeeSql } from "../payees";
import {
  LINKABLE,
  LINK_ARCHIVED_DAYS,
  emailStatus,
  inboundRows,
  noteTarget,
  linkCutoff,
  openPayments,
  refundRows,
} from "../inbound";
import { pushBills, sendSoon } from "../push";
import { actorId, audit, billOwner, money, record, rosterLabel } from "../audit";
import { DIAGNOSTIC_SETTING, paymentDiagnostics } from "../paymentDiagnostics";

/**
 * 出勤, 结算 and payments of an event, and the Venmo emails that pay them. Mounted under
 * /api/admin/:token like adminEvents.ts.
 */
export const adminMoneyRoutes = new Hono<AdminEnv>();

// ---- Attendance, settlement and payments ----

adminMoneyRoutes.post("/events/:id/attendance", async (c) => {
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

adminMoneyRoutes.get("/events/:id/settlement", async (c) => {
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

adminMoneyRoutes.post("/events/:id/preview", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertSettleable(e);
  const input = readInput(await readJson(c.req.raw));
  const rows = await settleRows(c.env, e.id);
  return c.json(settle(rows, atPrice(e, rows.length, input)));
});

adminMoneyRoutes.post("/events/:id/finalize", async (c) => {
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(c.req.param("id")));
  assertSettleable(e);
  const rows = await settleRows(c.env, e.id);
  const input = atPrice(e, rows.length, readInput(await readJson(c.req.raw)));
  if (rows.length === 0) throw badRequest("名单是空的，不能结算");
  await assertPayeeReady(c.env, e, c.get("actor").memberId);
  const was = await savedInput(c.env, e.id);
  const fees = (i: SettleInput) =>
    e.entry_fee_cents !== null
      ? `比赛报名费每人 ${money(e.entry_fee_cents)}，共 ${money(i.courtTotalCents)}`
      : `场地 ${money(i.courtTotalCents)}，用球 ${i.shuttleCount} 个 × ${money(i.shuttlePriceCents)}`;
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
adminMoneyRoutes.post("/events/:id/end", async (c) => {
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
adminMoneyRoutes.post("/payments/:pid/mark-paid", async (c) => {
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
adminMoneyRoutes.post("/receipts/:rid/remove", async (c) => {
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
adminMoneyRoutes.post("/payments/:pid/refunded", async (c) => {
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

adminMoneyRoutes.get("/inbound", async (c) => {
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
adminMoneyRoutes.post("/inbound/:iid/link", async (c) => {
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

adminMoneyRoutes.post("/inbound/:iid/ignore", async (c) => {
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
adminMoneyRoutes.post("/inbound/:iid/unignore", async (c) => {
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
adminMoneyRoutes.post("/inbound/:iid/delete", async (c) => {
  const res = await c.env.DB.prepare(
    `UPDATE inbound_payments SET deleted_from = state, state = 'deleted', deleted_at = ?
     WHERE id = ? AND state IN ('open', 'ignored')`,
  )
    .bind(now(), Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) throw badRequest("只能删除待确认或已忽略的收款；已关联的请在账单里撤销");
  return c.json({ ok: true });
});

adminMoneyRoutes.post("/inbound/:iid/restore", async (c) => {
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
adminMoneyRoutes.post("/inbound/:iid/purge", async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM inbound_payments WHERE id = ? AND state = 'deleted'")
    .bind(Number(c.req.param("iid")))
    .run();
  if (!res.meta.changes) throw badRequest("这笔收款不在「已删除」里");
  return c.json({ ok: true });
});

/** 清空 已删除: needs the admin password as well as the page's confirmation. */
adminMoneyRoutes.post("/inbound/trash/clear", async (c) => {
  await ownerConfirms(c.env, str((await readJson(c.req.raw)).password));
  const res = await c.env.DB.prepare("DELETE FROM inbound_payments WHERE state = 'deleted'").run();
  return c.json({ ok: true, removed: res.meta.changes });
});

/** 停止 / 恢复账单提醒: the event stays unarchived and its unpaid bills stay. */
adminMoneyRoutes.post("/events/:id/dunning", async (c) => {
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

/** 转发状态: when the last Venmo/Gmail email arrived and what happened to it. */
adminMoneyRoutes.get("/email-status", async (c) => c.json<EmailStatus>(await emailStatus(c.env)));

adminMoneyRoutes.get("/payment-diagnostics", async (c) => {
  const raw = c.req.query("before");
  const before = raw === undefined ? undefined : Number(raw);
  if (before !== undefined && (!Number.isSafeInteger(before) || before <= 0)) throw badRequest("诊断分页编号无效");
  return c.json(await paymentDiagnostics(c.env, before));
});

adminMoneyRoutes.post("/payment-diagnostics", async (c) => {
  const body = await readJson(c.req.raw);
  if (typeof body.enabled !== "boolean") throw badRequest("请选择开启或关闭诊断");
  await setSetting(c.env.DB, DIAGNOSTIC_SETTING, body.enabled ? "1" : "0").run();
  return c.json({ enabled: body.enabled });
});
