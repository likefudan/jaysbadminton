import { DEVICE_DAYS } from "./devices";
import { forgetFeedbackDays } from "./feedback";
import type { Env } from "./env";
import { MAP_DAYS } from "./venueMap";
import { EVENT_DEVICE_DAYS } from "./eventDevices";

/*
 * What is kept only for a while (Ke Li 2026-12-25: collect as little as possible). The privacy policy's
 * 保存多久 says the same; change both together.
 */
const DAY = 86_400_000;
/** 操作记录: a group's, an event's and 管理's. */
export const RECORD_DAYS = 730;
/** Each call of an AI model; 群概况 reads the last six months. */
export const AI_USAGE_DAYS = 365;
/** An application to start a group, after it was decided. */
export const APPLICATION_DAYS = 90;

const before = (at: Date, days: number) => new Date(at.getTime() - days * DAY).toISOString();

/** From a group's cron. */
export async function tidyGroup(env: Env, at = new Date()): Promise<void> {
  const old = before(at, RECORD_DAYS);
  await env.DB.batch([
    // Let in without a review, their message was never to be decided on.
    env.DB.prepare(
      "UPDATE members SET application_message = NULL WHERE status != 'pending' AND application_message IS NOT NULL",
    ),
    env.DB.prepare("DELETE FROM group_audit WHERE at < ?").bind(old),
    env.DB.prepare("DELETE FROM event_audit WHERE at < ?").bind(old),
    env.DB.prepare("DELETE FROM ai_usage WHERE created_at < ?").bind(before(at, AI_USAGE_DAYS)),
    // Which systems opened an event and signed up for it.
    env.DB.prepare("DELETE FROM event_devices WHERE event_id IN (SELECT id FROM events WHERE end_at < ?)").bind(
      before(at, EVENT_DEVICE_DAYS),
    ),
  ]);
}

/** From the website's cron, before the accounts nobody needs are forgotten: a refused applicant's may be one. */
export async function tidyDirectory(db: D1Database, at = new Date()): Promise<void> {
  const decided = before(at, APPLICATION_DAYS);
  await db.batch([
    db.prepare("DELETE FROM applications WHERE status = 'rejected' AND decided_at < ?").bind(decided),
    // Its group made, an application says how the group came to be: by whom, when, under which terms.
    db
      .prepare(
        `UPDATE applications SET intro = '', username = NULL
         WHERE status = 'approved' AND group_id IS NOT NULL AND decided_at < ? AND (intro != '' OR username IS NOT NULL)`,
      )
      .bind(decided),
    // Who asked for a new name is written to once, with the answer (renames.ts tellAsker).
    db
      .prepare(
        "UPDATE renames SET asked_email = NULL WHERE status != 'pending' AND asked_email IS NOT NULL AND decided_at < ?",
      )
      .bind(before(at, 1)),
    db.prepare("DELETE FROM manage_log WHERE at < ?").bind(before(at, RECORD_DAYS)),
    // Who an announcement went to goes with the announcement.
    db.prepare("DELETE FROM announce_to WHERE log_id NOT IN (SELECT id FROM manage_log)"),
    // Invite codes a month past their last day, and the wrong tries of yesterday.
    db.prepare("DELETE FROM invite_codes WHERE ends_on < ?").bind(before(at, 30).slice(0, 10)),
    db.prepare("DELETE FROM invite_tries WHERE at < ?").bind(before(at, 1)),
    db.prepare("DELETE FROM address_checks WHERE at < ?").bind(before(at, 1)),
    // Share links of events a month over, and how often each link was opened yesterday.
    db.prepare("DELETE FROM event_shares WHERE ends_at < ?").bind(before(at, 30)),
    db.prepare("DELETE FROM event_share_views WHERE hour < ?").bind(before(at, 1).slice(0, 13)),
    // How many browsers of each kind opened the website on a day.
    db.prepare("DELETE FROM device_counts WHERE day < ?").bind(before(at, DEVICE_DAYS).slice(0, 10)),
    // The street maps of venues nobody has played at for long.
    db.prepare("DELETE FROM venue_maps WHERE asked_on < ?").bind(before(at, MAP_DAYS).slice(0, 10)),
    // How many times each account sent 问题反馈 on a day before today.
    forgetFeedbackDays(db),
  ]);
}
