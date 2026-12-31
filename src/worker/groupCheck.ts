import { GROUP_MAIL_A_DAY, MAIL_KEYS } from "./approvalEmail";
import { directory } from "./directory";
import { BACKUP_BIG, type BackupEnv, type Size } from "./groupBackup";
import { DIRECTORY_NAME, groupDb } from "./groupDb";

/*
 * The check of all groups on the website they share, for what nobody would see otherwise:
 * - a group whose tables could not be brought up to a release is closed, while every other group works;
 * - one whose weekly backup stopped, or whose regular jobs (reminders, deadlines, archiving) no longer
 *   run, looks as it always did.
 * CI asks after every release and once a day (scripts/check-groups.mjs, at /api/ops/groups) and tells
 * the developers what it found. Asking wakes every group's object, so each one's tables are brought up
 * to the release then, not at its next visitor.
 */

export type Trouble = "upgrade" | "backup" | "big" | "jobs" | "email";
export interface Problem {
  /** The group's address under /g/, or "directory". */
  group: string;
  what: Trouble;
  detail: string;
}

const HOUR = 3600_000;
/** A backup is made every week; a failed one is tried again every hour. */
export const BACKUP_LATE_MS = 8 * 24 * HOUR;
/** The first one comes within a day of the object's first use. */
export const FIRST_BACKUP_MS = 2 * 24 * HOUR;
/** The cron starts a group's jobs every 15 minutes with an event going, every 44 without. */
export const JOBS_LATE_MS = 2 * HOUR;
/** A job that failed in the last day is told; an older failure has been told. */
export const JOB_ERROR_MS = 24 * HOUR;
const AT_ONCE = 50;
/** Two requests a group, and a Worker may make 10,000 for one of its own. */
const AT_MOST = 3000;

interface Health {
  backupAt: string | null;
  alarm: number | null;
  /** Of the last backup; none before the first one made since sizes are kept. */
  size?: Size | null;
}
/** How big the backups are (管理 › 健康): the directory's, and the group's whose backup is the biggest. */
export interface Sizes {
  directory: Size | null;
  biggest: (Size & { group: string }) | null;
}

const MB = 1_000_000;
/** A backup that is getting too big to be made (groupBackup.ts BACKUP_BIG), long before it fails. */
export const bigTrouble = (health: Health): string | null =>
  health.size && health.size.raw > BACKUP_BIG
    ? `its backup is ${(health.size.raw / MB).toFixed(1)} MB of rows; near ${(2 * BACKUP_BIG) / MB} MB one can no longer be made`
    : null;
interface Row {
  id: string;
  slug: string;
  created_at: string;
  jobs_at: string;
  suspended_at: string | null;
}

const said = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/** Once more after a moment: an object that was just restarting (a deploy) answers the second time. */
async function twice<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return ask();
  }
}

/** What is wrong with an object's backups, if anything. `born`: when it was first used, as far as known. */
export function backupTrouble(health: Health, born: number, at: number): string | null {
  if (health.backupAt)
    return at - Date.parse(health.backupAt) > BACKUP_LATE_MS
      ? `the last weekly backup is from ${health.backupAt}`
      : null;
  if (health.alarm === null) return "no backup yet, and none is planned";
  return at - born > FIRST_BACKUP_MS ? "no backup yet" : null;
}

async function checkGroup(env: BackupEnv, g: Row, at: number, sizes: Sizes): Promise<Problem[]> {
  const problem = (what: Trouble, detail: string): Problem => ({ group: g.slug, what, detail });
  let health: Health;
  try {
    // A new stub each time: one that failed stays broken.
    health = await twice(() => env.GROUPS.get(env.GROUPS.idFromName(g.id), { locationHint: "wnam" }).health());
  } catch (err) {
    return [problem("upgrade", said(err))];
  }
  const found: Problem[] = [];
  const backup = backupTrouble(health, Date.parse(g.created_at), at);
  if (backup) found.push(problem("backup", backup));
  const big = bigTrouble(health);
  if (big) found.push(problem("big", big));
  if (health.size && health.size.raw > (sizes.biggest?.raw ?? -1)) sizes.biggest = { ...health.size, group: g.slug };
  if (g.suspended_at) return found; // a stopped group's jobs don't run
  const due = Date.parse(g.jobs_at || g.created_at);
  if (at - due > JOBS_LATE_MS) found.push(problem("jobs", `its jobs were due at ${g.jobs_at || g.created_at}`));
  try {
    const { results } = await groupDb(env.GROUPS, g.id)
      .prepare(`SELECT key, value FROM settings WHERE key IN ('cron_last_error_at', 'cron_last_error', ${MAIL})`)
      .all<{ key: string; value: string }>();
    const last = Object.fromEntries(results.map((r) => [r.key, r.value]));
    if (last.cron_last_error_at && at - Date.parse(last.cron_last_error_at) < JOB_ERROR_MS)
      found.push(
        problem("jobs", `a job failed at ${last.cron_last_error_at}: ${(last.cron_last_error ?? "").slice(0, 200)}`),
      );
    const mail = mailTrouble(last, at);
    if (mail) found.push(problem("email", mail));
  } catch (err) {
    found.push(problem("upgrade", said(err)));
  }
  return found;
}

const MAIL = MAIL_KEYS.map((k) => `'${k}'`).join(", ");
/** One email that fails may be one address; several in a row, the latest lately, is the sending itself. */
export const MAIL_FAILURES = 3;
const DAY_MS = 86_400_000;
/** What is wrong with the emails a group, or the website itself, sends (approvalEmail.ts noteMail), if anything. */
export function mailTrouble(last: Record<string, string | undefined>, at: number): string | null {
  // A group whose day was full (GROUP_MAIL_A_DAY): its later emails that day were not sent.
  if (last.mail_capped_at && at - Date.parse(last.mail_capped_at) <= DAY_MS)
    return `it reached its limit of ${GROUP_MAIL_A_DAY} emails a day at ${last.mail_capped_at}; later ones that day were not sent`;
  const failures = Number(last.mail_failures ?? 0);
  if (failures < MAIL_FAILURES || !last.mail_failed_at || at - Date.parse(last.mail_failed_at) > JOB_ERROR_MS)
    return null;
  return `${failures} emails in a row could not be sent, the last at ${last.mail_failed_at}; one last went out at ${last.mail_ok_at ?? "no time"}`;
}

/** The website's own address in a problem: its emails are Rally's (applications, stopped groups, codes). */
export const WEBSITE = "website";

/** Every group and the directory. `more`: there are more groups than one request can ask. */
export async function checkGroups(
  env: BackupEnv,
  at = Date.now(),
): Promise<{ checked: number; problems: Problem[]; more: boolean; sizes: Sizes }> {
  const sizes: Sizes = { directory: null, biggest: null };
  if (!env.DIRECTORY) return { checked: 0, problems: [], more: false, sizes };
  let rows: Row[];
  try {
    rows = (
      await directory(env)
        .prepare(`SELECT id, slug, created_at, jobs_at, suspended_at FROM groups ORDER BY id LIMIT ${AT_MOST + 1}`)
        .all<Row>()
    ).results;
  } catch (err) {
    // Without the directory no group can be reached at all.
    return {
      checked: 1,
      problems: [{ group: DIRECTORY_NAME, what: "upgrade", detail: said(err) }],
      more: false,
      sizes,
    };
  }
  const more = rows.length > AT_MOST;
  if (more) rows.length = AT_MOST;
  const problems: Problem[] = [];
  // The directory has been there at least as long as its first group.
  const born = Math.min(...rows.map((g) => Date.parse(g.created_at)).filter((t) => !Number.isNaN(t)), at);
  try {
    const stub = env.DIRECTORY.get(env.DIRECTORY.idFromName(DIRECTORY_NAME), { locationHint: "wnam" });
    const health = await stub.health();
    sizes.directory = health.size ?? null;
    const backup = backupTrouble(health, born, at);
    if (backup) problems.push({ group: DIRECTORY_NAME, what: "backup", detail: backup });
    const big = bigTrouble(health);
    if (big) problems.push({ group: DIRECTORY_NAME, what: "big", detail: big });
  } catch (err) {
    problems.push({ group: DIRECTORY_NAME, what: "upgrade", detail: said(err) });
  }
  try {
    const { results } = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN (${MAIL})`).all<{
      key: string;
      value: string;
    }>();
    const mail = mailTrouble(Object.fromEntries(results.map((r) => [r.key, r.value])), at);
    if (mail) problems.push({ group: WEBSITE, what: "email", detail: mail });
  } catch (err) {
    problems.push({ group: WEBSITE, what: "email", detail: said(err) });
  }
  for (let i = 0; i < rows.length; i += AT_ONCE)
    problems.push(...(await Promise.all(rows.slice(i, i + AT_ONCE).map((g) => checkGroup(env, g, at, sizes)))).flat());
  return { checked: rows.length + 1, problems, more, sizes };
}

/** How many groups a week's rehearsal of getting data back takes on, besides the directory. */
export const DRILL_GROUPS = 10;
const WEEK = 7 * 24 * HOUR;

/**
 * Whose backup the weekly rehearsal brings back (groupBackup.ts drill): the directory every week, and
 * the groups in turn, so many a week, so that each one's own backup is proven to open and to hold its
 * data. With ten groups or fewer that is every group every week.
 */
export async function drillList(env: BackupEnv, at = Date.now(), atMost = DRILL_GROUPS): Promise<string[]> {
  if (!env.DIRECTORY) return [];
  const { results } = await directory(env).prepare("SELECT id FROM groups ORDER BY id").all<{ id: string }>();
  const ids = results.map((g) => g.id);
  if (ids.length <= atMost) return [DIRECTORY_NAME, ...ids];
  const from = (Math.floor(at / WEEK) * atMost) % ids.length;
  return [DIRECTORY_NAME, ...Array.from({ length: atMost }, (_, i) => ids[(from + i) % ids.length]!)];
}
