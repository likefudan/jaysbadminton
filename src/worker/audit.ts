import type { AuditEntry } from "../shared/types";
import type { Actor } from "./access";
import { now } from "./db";
import type { Env } from "./env";
import { friendLabel } from "./events";
import { ownerName } from "./payees";
import { pushStaffChange, sendRest } from "./push";
import { dollars } from "../shared/settle";

/**
 * 操作记录 (docs/design/organizers.zh.md §9): who changed what on an event, so that with several
 * people handling money "谁改的" has an answer. Written by the admin endpoints that change an
 * event's roster, fees, bills or hands, and by auto-matching as `system`. Members' own sign-ups
 * are not recorded. The rows go with the event when it is deleted for good (events.ts deleteEvent).
 */

/** actor_id of what the site did by itself: Venmo auto-matching and archiving once everyone paid. */
export const SYSTEM = "system";

/** actor_id of the Owner before their member record exists (the link login at first setup). */
export const OWNER = "owner";

export type AuditAction =
  | "create"
  | "edit"
  | "courts"
  | "close_now"
  | "reopen"
  | "cancel"
  | "restore"
  | "transfer"
  | "reassign"
  | "roster_add"
  | "confirm_list"
  | "roster_rename"
  | "roster_remove"
  | "self_signup"
  | "self_cancel"
  | "share_end"
  | "share_on"
  | "attendance"
  | "finalize"
  | "fee_edit"
  | "mark_paid"
  | "receipt_remove"
  | "refund"
  | "inbound_link"
  | "inbound_ignore"
  | "inbound_unignore"
  | "deactivate"
  | "dunning_stop"
  | "dunning_resume"
  | "auto_match"
  | "collected"
  | "end"
  | "draw";

/** Who did it, as stored: the admin page's caller. */
export const actorId = (actor: Pick<Actor, "memberId">): string => actor.memberId ?? OWNER;

/** The longest detail kept. */
export const DETAIL_MAX = 500;

/**
 * Records one entry after the change it describes has happened. `entry` works out which event and
 * what to say, or null when there turns out to be nothing to record. Any failure in it or in the
 * insert is logged rather than thrown: the change itself already went through, and an error would
 * invite a second click.
 */
export async function record(
  env: Env,
  actor: string,
  action: AuditAction,
  entry: () => Promise<{ eventId: number; detail: string } | null>,
) {
  try {
    const e = await entry();
    if (!e) return;
    await env.DB.prepare("INSERT INTO event_audit (event_id, actor_id, action, detail, at) VALUES (?, ?, ?, ?, ?)")
      .bind(e.eventId, actor, action, e.detail.slice(0, DETAIL_MAX), now())
      .run();
  } catch (err) {
    console.error("event_audit insert failed", { action, err });
  }
}

/** record() for a known event; `detail` may be a function (for text that needs a lookup) returning null to skip. */
export const audit = (
  env: Env,
  eventId: number,
  actor: string,
  action: AuditAction,
  detail: string | (() => Promise<string | null> | string | null),
) =>
  record(env, actor, action, async () => {
    const text = typeof detail === "string" ? detail : await detail();
    return text === null ? null : { eventId, detail: text };
  });

/** The event's log, newest first, with each actor named (by name, the Owner's included, or 系统). */
export async function auditRows(env: Env, eventId: number): Promise<AuditEntry[]> {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.actor_id, a.action, a.detail, a.at, m.username, m.is_owner
     FROM event_audit a LEFT JOIN members m ON m.id = a.actor_id
     WHERE a.event_id = ? ORDER BY a.at DESC, a.id DESC`,
  )
    .bind(eventId)
    .all<{
      id: number;
      actor_id: string;
      action: string;
      detail: string | null;
      at: string;
      username: string | null;
      is_owner: number | null;
    }>();
  const owner = await ownerName(env.DB);
  return results.map((r) => ({
    id: r.id,
    at: r.at,
    action: r.action,
    detail: r.detail ?? "",
    actor:
      r.actor_id === SYSTEM
        ? "系统"
        : r.actor_id === OWNER
          ? owner
          : r.username?.trim() || (r.is_owner === 1 ? owner : r.actor_id),
  }));
}

/** How the log names a friend: "Tom（Alice 带的朋友）", or "Alice的朋友2" when unnamed (as the roster does). */
export const friendName = (member: string, index: number, name: string | null) =>
  name?.trim() ? `${name.trim()}（${member} 带的朋友）` : friendLabel(member, index, null);

/** How the log names a roster row: the member, or the friend as friendName does. */
export async function rosterLabel(env: Env, registrationId: number): Promise<string | null> {
  const r = await env.DB.prepare(
    `SELECT r.friend_index, r.friend_name, m.username FROM registrations r JOIN members m ON m.id = r.member_id
     WHERE r.id = ?`,
  )
    .bind(registrationId)
    .first<{ friend_index: number; friend_name: string | null; username: string }>();
  if (!r) return null;
  return r.friend_index === 0 ? r.username : friendName(r.username, r.friend_index, r.friend_name);
}

/** Whose bill it is, as the log names it: the member's name. */
export async function billOwner(env: Env, memberId: string): Promise<string> {
  const m = await env.DB.prepare("SELECT username FROM members WHERE id = ?")
    .bind(memberId)
    .first<{ username: string }>();
  return m?.username ?? memberId;
}

export const money = (cents: number) => `$${dollars(cents)}`;

/**
 * 群操作记录 (admin-role.zh.md §7): who did what to the group rather than to one event: members,
 * appointments, global settings, exports and transfers. The Owner's own actions too.
 */
export type GroupAction =
  | "approve"
  | "auto_join"
  | "reject"
  | "note"
  | "link_regen"
  | "deactivate"
  | "reactivate"
  | "delete"
  | "appoint"
  | "appoint_admin"
  | "demote_admin"
  | "revoke"
  | "retire"
  | "settings"
  | "export"
  | "transfer"
  | "owner_change"
  | "leave"
  | "rejoin";

/** Records one group action after it has happened; like record(), a failure is logged, never thrown. */
const STAFF_ACTIONS: string[] = ["appoint", "appoint_admin", "demote_admin", "revoke", "retire"];

export async function groupAudit(
  env: Env,
  actor: Pick<Actor, "memberId">,
  action: GroupAction,
  targetId: string | null,
  detail: string,
): Promise<void> {
  try {
    await env.DB.prepare("INSERT INTO group_audit (actor_id, target_id, action, detail, at) VALUES (?, ?, ?, ?, ?)")
      .bind(actorId(actor), targetId, action, detail.slice(0, DETAIL_MAX), now())
      .run();
  } catch (err) {
    console.error("group_audit insert failed", { action, err });
  }
  // 管理员和组织者变动: the Owner hears of the ones someone else made (pushKinds.ts).
  if (STAFF_ACTIONS.includes(action))
    try {
      if (await pushStaffChange(env, actor.memberId, detail)) await sendRest(env);
    } catch (err) {
      console.error("push failed:", err);
    }
}

/** One page of 群操作记录, newest first; `before` is the last id of the previous page. */
export async function groupAuditRows(
  env: Env,
  before: number | null,
  limit = 30,
): Promise<{ entries: AuditEntry[]; more: boolean }> {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.actor_id, a.action, a.detail, a.at, m.username, m.is_owner
     FROM group_audit a LEFT JOIN members m ON m.id = a.actor_id
     WHERE ?1 IS NULL OR a.id < ?1 ORDER BY a.id DESC LIMIT ?2`,
  )
    .bind(before, limit + 1)
    .all<{
      id: number;
      actor_id: string;
      action: string;
      detail: string | null;
      at: string;
      username: string | null;
      is_owner: number | null;
    }>();
  const owner = await ownerName(env.DB);
  const entries = results.slice(0, limit).map((r) => ({
    id: r.id,
    at: r.at,
    action: r.action,
    detail: r.detail ?? "",
    actor: r.actor_id === OWNER ? owner : r.username?.trim() || (r.is_owner === 1 ? owner : r.actor_id),
  }));
  return { entries, more: results.length > limit };
}
