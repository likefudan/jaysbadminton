import { directory } from "./directory";
import type { Env } from "./env";
import { remindExpiredPayees } from "./appointments";
import { purgeCourtMapHistory, rekeyCourtMaps, tendCourtMapPhotos } from "./courtMap";
import { purgeCourtPhotos } from "./courtPhoto";
import { purgeEndedQueues } from "./courtQueue";
import { groupJobs, syncAllDeadlines } from "./deadlines";
import { eraseOldDeleted } from "./erase";
import { closeExpired } from "./events";
import { noteFigures } from "./figures";
import { pruneEmailLog, recordCronError, recordTidyError } from "./health";
import { purgeDeletedInbound, purgeGmailConfirmations } from "./inbound";
import { tendLeft } from "./leaving";
import { lotteryCron } from "./lottery";
import { endDueNoFeeEvents } from "./noFee";
import { runScheduled } from "./notify";
import { purgePaymentDiagnostics } from "./paymentDiagnostics";
import { sendReleaseNotices } from "./releaseNotice";
import { archiveUnsettled } from "./settleDeadline";
import { tidyGroup } from "./tidy";
import { tidyNotices } from "./notices";
import { retireOwnBot, upgradeCommands, upgradeWebhookSecret } from "./telegram";

/**
 * What the cron does every 15 minutes for one group: a website of its own, or one of those under /g/.
 * One job failing leaves the others.
 */
export async function runJobs(env: Env): Promise<void> {
  // Independent of the rest of cron and the opt-in switch: other job failures must not
  // prevent diagnostic data from expiring.
  try {
    await purgePaymentDiagnostics(env);
  } catch (err) {
    console.error("payment diagnostic cleanup failed:", err);
    await recordTidyError(env, err);
  }
  try {
    await purgeEndedQueues(env); // 球馆账号, courts and what photos showed once the event's queue is over
    await purgeCourtPhotos(env); // and what photos showed, after 7 days
    await purgeCourtMapHistory(env); // 球场图: replaced plans, after 30 days
    await tendCourtMapPhotos(env); // and photos the reader dropped or never took
    await rekeyCourtMaps(env); // and plans kept under an address as it used to be told apart
  } catch (err) {
    console.error("court queue cleanup failed:", err);
    await recordTidyError(env, err);
  }
  try {
    await tidyGroup(env); // what is kept only for a while: old records, messages of applications decided
  } catch (err) {
    console.error("tidying what is kept failed:", err);
    await recordTidyError(env, err);
  }
  try {
    await tidyNotices(env); // 群通知 half a year past their time on top, with their pictures
  } catch (err) {
    console.error("tidying old notices failed:", err);
    await recordTidyError(env, err);
  }
  try {
    await eraseOldDeleted(env); // members deleted before deleting removed everything about them
  } catch (err) {
    console.error("erasing old deleted members failed:", err);
    await recordTidyError(env, err);
  }
  try {
    await tendLeft(env); // 退群: deleted once their days are up, reminded weekly while they owe
  } catch (err) {
    console.error("tending those who left failed:", err);
    await recordCronError(env, err);
  }
  try {
    await endDueNoFeeEvents(env); // 无需收款 events an hour past their end go to history
  } catch (err) {
    console.error("ending 无需收款 events failed:", err);
    await recordCronError(env, err);
  }
  try {
    await archiveUnsettled(env); // past their 结算期限 without a Finalize: to history, nothing billed
  } catch (err) {
    console.error("archiving unsettled events failed:", err);
    await recordCronError(env, err);
  }
  try {
    await lotteryCron(env); // 抽奖: the reminder before, the results after (pushes go out below)
  } catch (err) {
    console.error("lottery notices failed:", err);
    await recordCronError(env, err);
  }
  try {
    await closeExpired(env);
    // Re-aims every open event's alarm, so events created before alarms existed (or whose
    // sync failed) still get theirs.
    await syncAllDeadlines(env);
    await runScheduled(env);
    await purgeDeletedInbound(env); // 已删除 Venmo payments older than 30 days
    await purgeGmailConfirmations(env); // organizers' Gmail confirmation codes after 24 hours
    await remindExpiredPayees(env); // former organizers whose account no longer takes payments
    await pruneEmailLog(env);
    await upgradeWebhookSecret(env);
    await upgradeCommands(env); // /language in the bot menu of a bot set up before it
    await retireOwnBot(env); // a bot of its own that no chat hears from any more
  } catch (err) {
    console.error("scheduled run failed:", err);
    await recordCronError(env, err);
  }
}

/** How often a group with an event going has its jobs run: at every cron. */
const BUSY_MS = 14 * 60_000;
/** And one without: less than an hour, as the weekly digest goes out within one hour of the week. */
const IDLE_MS = 44 * 60_000;
/** At most this many in one cron run: the ones waiting longest, so the rest are next. */
const AT_ONCE = 2000;

/**
 * From the cron, on the website of all groups: starts the jobs of every group that is due. Each runs in
 * an object of its own (deadlines.ts), so one group can't hold up another and thousands fit.
 */
export async function startGroupJobs(env: Env): Promise<number> {
  const at = Date.now();
  const { results } = await directory(env)
    .prepare(
      `UPDATE groups SET jobs_at = ? WHERE id IN (
         SELECT id FROM groups WHERE jobs_at <= ? AND suspended_at IS NULL ORDER BY jobs_at LIMIT ${AT_ONCE}
       ) RETURNING id`,
    )
    .bind(new Date(at + BUSY_MS).toISOString(), new Date(at).toISOString())
    .all<{ id: string }>();
  for (let i = 0; i < results.length; i += 50) {
    const started = await Promise.allSettled(results.slice(i, i + 50).map((g) => groupJobs(env, g.id).startJobs(g.id)));
    for (const s of started) if (s.status === "rejected") console.error("starting a group's jobs failed:", s.reason);
  }
  return results.length;
}

/** One group's jobs, in its object. With no event going, less often from then on. */
export async function runGroupJobs(site: Env, env: Env): Promise<void> {
  await runJobs(env);
  try {
    await noteFigures(site, env); // 群概况 for 管理
  } catch (err) {
    console.error("noting a group's figures failed:", err);
  }
  try {
    await sendReleaseNotices(env); // what the website handed this group after a release (releaseNotice.ts)
  } catch (err) {
    console.error("release notice failed:", err);
  }
  const going = await env.DB.prepare(
    "SELECT 1 FROM events WHERE status IN ('open', 'closed', 'finalized') LIMIT 1",
  ).first();
  if (going) return;
  await directory(site)
    .prepare("UPDATE groups SET jobs_at = ? WHERE id = ?")
    .bind(new Date(Date.now() + IDLE_MS).toISOString(), env.GROUP!.id)
    .run();
}
