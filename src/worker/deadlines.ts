import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { objectEnv, objectName } from "./groupEnv";
import { recordCronError } from "./health";
import { deadlineNotices, nextDeadlineAlarm } from "./notify";

/**
 * One per event: an alarm set for its 截止前提醒, then its deadline, then 10 minutes before the
 * start, so 报名截止 goes out the moment sign-up closes and 快开始了 on time, instead of at the next
 * cron run. The cron still runs every 15 minutes and
 * sends anything an alarm missed; notification_log keeps the two from sending the same notice twice.
 */
export class DeadlineAlarm extends DurableObject<Env> {
  /** Points the alarm at the event's next moment, or clears it. Called whenever the deadline may have changed. */
  async sync(eventId: number, group?: string): Promise<void> {
    await this.ctx.storage.put({ eventId, ...(group && { group }) });
    const env = await objectEnv(this.env, group);
    const at = env ? await nextDeadlineAlarm(env, eventId) : null;
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  /** This one is not an event's: it runs a group's jobs (jobs.ts), now. */
  async startJobs(group: string): Promise<void> {
    await this.ctx.storage.put("jobs", group);
    await this.ctx.storage.setAlarm(Date.now());
  }

  /** The event was deleted from the database: drop its alarm and everything stored here. */
  async clear(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    const jobs = await this.ctx.storage.get<string>("jobs");
    if (jobs) {
      const group = await objectEnv(this.env, jobs);
      if (!group) return;
      // Loaded here: the jobs use nearly all of the Worker, which itself uses this file.
      const { runGroupJobs } = await import("./jobs");
      return runGroupJobs(this.env, group);
    }
    const eventId = await this.ctx.storage.get<number>("eventId");
    const env = await objectEnv(this.env, await this.ctx.storage.get<string>("group"));
    if (eventId === undefined || !env) return;
    try {
      await deadlineNotices(env, eventId);
    } catch (err) {
      await recordCronError(env, err); // shows up in the weekly digest's health check
      throw err; // Cloudflare retries a failed alarm
    }
    // After the reminder, the deadline is next; then 快开始了; after that there is nothing left.
    const next = await nextDeadlineAlarm(env, eventId, new Date(), true);
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }
}

/** The object that runs a group's jobs. */
export const groupJobs = (env: Env, group: string) => env.DEADLINES.get(env.DEADLINES.idFromName(`${group}:jobs`));

/** Re-aims an event's alarm. Never fails the request: the cron sends anything a missed alarm would have. */
export async function syncDeadline(env: Env, eventId: number): Promise<void> {
  try {
    await env.DEADLINES.get(env.DEADLINES.idFromName(objectName(env, String(eventId)))).sync(eventId, env.GROUP?.id);
  } catch (err) {
    console.error(`deadline alarm for event ${eventId} failed:`, err);
  }
}

/** After 从数据库永久删除. Like syncDeadline it never fails the request: a stray alarm finds no event and sends nothing. */
export async function clearDeadline(env: Env, eventId: number): Promise<void> {
  try {
    await env.DEADLINES.get(env.DEADLINES.idFromName(objectName(env, String(eventId)))).clear();
  } catch (err) {
    console.error(`clearing deadline alarm for event ${eventId} failed:`, err);
  }
}

/**
 * From the cron, and after the reminder settings change (every open event's reminder may have
 * moved): open events, and closed ones still to start (for 快开始了).
 */
export async function syncAllDeadlines(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT id FROM events WHERE status = 'open' OR (status = 'closed' AND start_at > ?)",
  )
    .bind(new Date().toISOString())
    .all<{ id: number }>();
  for (const r of results) await syncDeadline(env, r.id);
}
