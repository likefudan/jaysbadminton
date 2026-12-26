import type { LeavePreview } from "../shared/types";
import { DEFAULT_LEAVE_DAYS, checkLeaveDays } from "../shared/rules";
import { dollars } from "../shared/settle";
import { revokeOrganizer } from "./appointments";
import { SYSTEM, audit, groupAudit } from "./audit";
import { type BotLang, bt } from "./botLang";
import { getSettings, now } from "./db";
import type { Env } from "./env";
import { eraseMember, erasedName } from "./erase";
import { LIVE_SQL, closeExpired } from "./events";
import { badRequest } from "./http";
import { autoJoinEnabled } from "./joining";
import type { MemberRow } from "./members";
import { isStaff } from "./organizers";
import { pushLeftOwing } from "./push";
import { siteTitle } from "./site";
import { escapeHtml, sendToOwnerAndAdmins } from "./telegram";
import { toLocal } from "../shared/time";
import { zoneOf } from "./zone";

/*
 * 退群 (Ke Li 2026-12-26: 「用户可以自由退群，如果有欠款的话会一直保留显示并且提醒他。群主那边会收到
 * 退群的申请。如果没有欠款的话……三十天自动处理……如果有欠款的话，要让群主手动处理。」).
 *
 * Leaving takes effect at once: the member is 已停用 as if stopped by the group (they see no events and
 * get none of its news, and can still open and pay their bills), with `left_at` saying it was their own
 * doing. With nothing owed and no list left to settle, they are deleted like any deleted member
 * (erase.ts) once the group's days have passed; until then they can come back as the member they were.
 * With money owed nothing happens by itself: they are reminded once a week, and whoever runs the group
 * sees them under 成员 › 已退群.
 */

const DAY = 86_400_000;
/** One reminder of what is owed in so many days. */
export const REMIND_DAYS = 7;

/** After how many days someone who left with nothing owed is deleted: 30 unless the group says otherwise. */
export async function leaveDays(env: Env): Promise<number> {
  const n = Number((await getSettings(env.DB, ["leave_days"])).leave_days);
  return checkLeaveDays(n) ? DEFAULT_LEAVE_DAYS : n;
}

/** What they still owe on bills that are out, in cents. */
const owing = async (env: Env, id: string): Promise<number> =>
  (
    await env.DB.prepare(
      "SELECT SUM(amount_due_cents - amount_paid_cents) AS owing FROM payments WHERE member_id = ? AND status != 'paid'",
    )
      .bind(id)
      .first<{ owing: number | null }>()
  )?.owing ?? 0;

type Listed = { id: number; date: string; title: string; location: string; status: string };
/** The lists not settled yet that they, or someone they pay for, are on. */
const listed = async (env: Env, id: string): Promise<Listed[]> =>
  (
    await env.DB.prepare(
      `SELECT e.id, e.date, e.title, e.location, e.status FROM events e
       WHERE e.status IN ('open', 'closed', 'finalized')
         AND EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = e.id AND (r.member_id = ?1 OR r.paid_by = ?1))
       ORDER BY e.start_at`,
    )
      .bind(id)
      .all<Listed>()
  ).results;

/** Why they can't leave now, or null. The Owner hands the group over first; an event one runs is seen through first. */
async function refusal(env: Env, m: MemberRow): Promise<string | null> {
  if (m.is_owner) return "群主不能退群，请先把群主转交给别人";
  if (m.status !== "active") return m.left_at ? "你已经退出这个群了" : "你的账号已停用，不用再退群";
  if (!isStaff(m.role)) return null;
  const running = await env.DB.prepare(
    `SELECT date FROM events WHERE (payee_id = ?1 OR manager_id = ?1) AND status IN ${LIVE_SQL} ORDER BY start_at LIMIT 1`,
  )
    .bind(m.id)
    .first<{ date: string }>();
  return running ? `你负责的 ${running.date} 活动还没收齐归档。请等它收齐归档，或者转交给别人，再退群` : null;
}

/** What leaving would do, for the page that asks 「确定退群吗」. */
export async function leavePreview(env: Env, m: MemberRow): Promise<LeavePreview> {
  await closeExpired(env);
  const [refused, events, owingCents, days] = await Promise.all([
    refusal(env, m),
    listed(env, m.id),
    owing(env, m.id),
    leaveDays(env),
  ]);
  const of = (open: boolean) =>
    events.filter((e) => (e.status === "open") === open).map((e) => ({ date: e.date, title: e.title || e.location }));
  return { refused, cancels: of(true), stays: of(false), owingCents, days, staff: isStaff(m.role) };
}

/** 退群, by the member themselves. */
export async function leaveGroup(env: Env, m: MemberRow): Promise<{ owingCents: number }> {
  await closeExpired(env); // an event past its deadline keeps its sign-ups, and its bill comes later
  const refused = await refusal(env, m);
  if (refused) throw badRequest(refused);
  const ts = now();
  const leaving = [
    // `role = 'member'`: whoever was an organizer or admin has given that up in the same step, below.
    env.DB.prepare(
      `UPDATE members SET status = 'inactive', left_at = ?2, rejoin_asked_at = NULL, left_reminded_at = ?2
       WHERE id = ?1 AND status = 'active' AND is_owner = 0 AND role = 'member'`,
    ).bind(m.id, ts),
    // As 停用 does: off the lists still open, with the friends and members they brought.
    env.DB.prepare(
      `DELETE FROM registrations WHERE (member_id = ?1 OR paid_by = ?1) AND event_id IN (SELECT id FROM events WHERE status = 'open')
         AND EXISTS (SELECT 1 FROM members WHERE id = ?1 AND left_at = ?2)
       RETURNING event_id`,
    ).bind(m.id, ts),
  ];
  let done: D1Result[] = [];
  if (isStaff(m.role)) await revokeOrganizer(env, m, "self", { with: leaving, withResults: (r) => (done = r) });
  else done = await env.DB.batch(leaving);
  if (!done[0]?.meta.changes) throw badRequest("刚才有别的操作改了你的身份或状态，请刷新页面后再试");
  const events = new Set((done[1]?.results ?? []).map((r) => (r as { event_id: number }).event_id));
  for (const id of events) await audit(env, id, m.id, "self_cancel", `${m.username} 退群，和带的朋友一起移出名单`);
  const owingCents = await owing(env, m.id);
  await groupAudit(
    env,
    { memberId: m.id },
    "leave",
    m.id,
    owingCents > 0 ? `${m.username} 退群，还有 $${dollars(owingCents)} 没付清` : `${m.username} 退群`,
  );
  const days = await leaveDays(env);
  try {
    await sendToOwnerAndAdmins(env, (l: BotLang) =>
      escapeHtml(
        [
          bt(l, "{name} 退群了。", { name: m.username }),
          owingCents > 0
            ? bt(l, "还有 {amount} 没付清：不会自动归档，收齐或标记已付之后，请在管理页「成员 › 已退群」处理。", {
                amount: `$${dollars(owingCents)}`,
              })
            : bt(l, "没有欠款：{days} 天后自动归档，不用处理。想提前处理，可以在管理页「成员 › 已退群」删除或恢复。", {
                days,
              }),
        ].join("\n"),
      ),
    );
  } catch {
    /* 成员 › 已退群 shows them all the same. */
  }
  return { owingCents };
}

/**
 * 重新加入, before they are deleted: back as the member they were, with their history. At once where
 * the group lets people in without a review; else whoever runs the group is asked and lets them back
 * with 恢复. Answers whether they are back.
 */
export async function rejoin(env: Env, m: MemberRow): Promise<{ back: boolean }> {
  if (m.status !== "inactive" || !m.left_at || m.deleted_at) throw badRequest("你没有退出这个群");
  if (await autoJoinEnabled(env)) {
    const back = await env.DB.prepare(
      `UPDATE members SET status = 'active', left_at = NULL, rejoin_asked_at = NULL, left_reminded_at = NULL
       WHERE id = ? AND status = 'inactive' AND left_at IS NOT NULL AND deleted_at IS NULL`,
    )
      .bind(m.id)
      .run();
    if (back.meta.changes) await groupAudit(env, { memberId: m.id }, "rejoin", m.id, `${m.username} 重新加入`);
    return { back: true };
  }
  // Asked once a day at most, however often the button is pressed.
  const asked = await env.DB.prepare(
    `UPDATE members SET rejoin_asked_at = ?2 WHERE id = ?1 AND left_at IS NOT NULL AND deleted_at IS NULL
       AND (rejoin_asked_at IS NULL OR rejoin_asked_at < ?3)`,
  )
    .bind(m.id, now(), new Date(Date.now() - DAY).toISOString())
    .run();
  if (asked.meta.changes)
    try {
      await sendToOwnerAndAdmins(env, (l: BotLang) =>
        escapeHtml(
          bt(l, "{name} 退群后想重新加入。同意的话，请在管理页「成员 › 已退群」点「恢复」。", { name: m.username }),
        ),
      );
    } catch {
      /* 成员 › 已退群 shows the request all the same. */
    }
  return { back: false };
}

/**
 * From the cron. Those who left long enough ago, owe nothing and are on no list that may still bill
 * them are deleted; those who owe are reminded once a week on the phones where they had pushes on.
 */
export async function tendLeft(env: Env, at = new Date()): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT * FROM members WHERE left_at IS NOT NULL AND deleted_at IS NULL AND status = 'inactive' ORDER BY left_at LIMIT 200",
  ).all<MemberRow & { left_at: string; left_reminded_at: string | null }>();
  if (results.length === 0) return;
  const due = new Date(at.getTime() - (await leaveDays(env)) * DAY).toISOString();
  const remind = new Date(at.getTime() - REMIND_DAYS * DAY).toISOString();
  for (const m of results) {
    const cents = await owing(env, m.id);
    if (cents > 0) {
      if ((m.left_reminded_at ?? m.left_at) > remind) continue;
      const mine = await env.DB.prepare(
        "UPDATE members SET left_reminded_at = ?2 WHERE id = ?1 AND left_reminded_at IS ?3",
      )
        .bind(m.id, at.toISOString(), m.left_reminded_at)
        .run();
      if (mine.meta.changes)
        await pushLeftOwing(env, m.id, {
          title: "还有没付清的费用",
          body: `你已退出 ${await siteTitle(env)}，还有 $${dollars(cents)} 没付清。点开查看和付款。`,
          url: "/me",
          tag: "left-owing",
        });
      continue;
    }
    if (m.left_at > due || (await listed(env, m.id)).length > 0) continue;
    if (await eraseMember(env, m)) {
      const day = toLocal(m.left_at, zoneOf(env)).date;
      await groupAudit(env, { memberId: SYSTEM }, "delete", m.id, `${erasedName(m)} ${day} 退群，到期自动归档`);
    }
  }
}
