// What waits in 管理 for those who run the website (the 超级管理员 and the 网站管理员) and would
// wait unseen until one of them opens it: a group someone flagged, a group whose AI cost shot up,
// the month's AI budget nearly or wholly spent. Each is emailed to them once (the review of
// 2026-12-24, F7). Nothing here stops anything: the pages say the same, as before.
import { site, sendEmail } from "./approvalEmail";
import { type Account, directory, type Group } from "./directory";
import type { Env } from "./env";
import { spentOn } from "../shared/figures";
import { risingGroups, superAdmin, wholeSite } from "./manage";
import { SITE_TIDY_ERROR } from "./healthKeys";
import { checkStopped } from "./siteHealth";
import { budgetMail, flaggedMail, checkStoppedMail, risingMail, toEach } from "./siteMail";
import { allSiteSettings, type BudgetLevel, budgetLevel, siteBudget, sitePrices, thisMonth } from "./siteSettings";

/** Who can do something about it: the 超级管理员 and every 网站管理员. */
export async function runners(env: Env, db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT email FROM reviewers WHERE role = 'admin' ORDER BY added_at, email")
    .all<{ email: string }>();
  return [...new Set([superAdmin(env), ...results.map((r) => r.email.toLowerCase())])].filter((e): e is string => !!e);
}

/** A group was flagged: the others who run the website hear of it now, with the reason. */
export async function tellFlagged(env: Env, db: D1Database, by: Account, g: Group, reason: string): Promise<void> {
  const to = (await runners(env, db)).filter((e) => e !== by.email.toLowerCase());
  const at = Date.now();
  await toEach(
    db,
    to,
    flaggedMail,
    { group: g.name, reason, name: by.name, email: by.email, link: site(env, `/groups/manage/groups/${g.slug}`) },
    (email, mail, i) => sendEmail(env, { to: email, ...mail, key: `group-flag/${g.id}/${at}/${i}` }),
  );
}

/** What was told already, so that each thing is told once: {"<what>": "<month>"} or {"budget": "<month>:<level>"}. */
const TOLD = "alerts_told";
const RANK: Record<NonNullable<BudgetLevel>, number> = { near: 1, over: 2 };

async function told(db: D1Database): Promise<{ raw: string | null; was: Record<string, string> }> {
  const raw = await db.prepare("SELECT value FROM site_settings WHERE key = ?").bind(TOLD).first<string>("value");
  try {
    return { raw, was: raw ? (JSON.parse(raw) as Record<string, string>) : {} };
  } catch {
    return { raw, was: {} };
  }
}

/** Takes the note of what is about to be told; false when another run took it first, which then tells. */
async function take(db: D1Database, raw: string | null, next: Record<string, string>): Promise<boolean> {
  const value = JSON.stringify(next);
  const done = raw
    ? await db.prepare("UPDATE site_settings SET value = ?1 WHERE key = ?2 AND value = ?3").bind(value, TOLD, raw).run()
    : await db
        .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO NOTHING")
        .bind(TOLD, value)
        .run();
  return done.meta.changes > 0;
}

/** From the job that runs every few minutes: emails what is new of the groups' AI cost and the month's budget. */
export async function tellRunners(env: Env): Promise<void> {
  const db = directory(env);
  const to = await runners(env, db);
  if (!to.length) return;
  const month = thisMonth();
  const [{ raw, was }, all, set, rising] = await Promise.all([
    told(db),
    wholeSite(db),
    allSiteSettings(db),
    risingGroups(db),
  ]);
  // Other months' notes are of no use any more.
  const next = Object.fromEntries(Object.entries(was).filter(([, m]) => m.startsWith(month)));
  const news = rising.filter((g) => next[`rising:${g.slug}`] !== month);
  for (const g of news) next[`rising:${g.slug}`] = month;

  const budget = siteBudget(set);
  const spent = spentOn(all.months.find((m) => m.month === month)?.used ?? [], sitePrices(set)).cost;
  const level = budgetLevel(budget, spent);
  const before = (next.budget ?? "").split(":")[1] as NonNullable<BudgetLevel> | undefined;
  // "Nearly" is not said after "over", when the budget was raised in between.
  const crossed = level && RANK[level] > (before ? RANK[before] : 0) ? level : null;
  if (crossed) next.budget = `${month}:${crossed}`;

  if (!news.length && !crossed) return;
  if (!(await take(db, raw, next))) return;
  const at = Date.now();
  const link = site(env, "/groups/manage");
  if (news.length)
    await toEach(db, to, risingMail, { groups: news.map((g) => g.name), link }, (email, mail, i) =>
      sendEmail(env, { to: email, ...mail, key: `ai-rising/${month}/${at}/${i}` }),
    );
  if (crossed && budget && spent != null)
    await toEach(
      db,
      to,
      budgetMail,
      { level: crossed, spent: spent.toFixed(2), limit: budget, month, link },
      (email, mail, i) => sendEmail(env, { to: email, ...mail, key: `ai-budget/${month}/${crossed}/${i}` }),
    );
}

/**
 * One of the website's own jobs that clear away what is kept only for a while failed: kept for the
 * check of all groups (groupCheck.ts), which tells who runs the website. Never fails itself.
 */
export async function siteJobFailed(env: Env, what: string, err: unknown): Promise<void> {
  try {
    const detail = `${what}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200);
    await directory(env)
      .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
      .bind(SITE_TIDY_ERROR, JSON.stringify({ at: new Date().toISOString(), detail }))
      .run();
  } catch {
    // Recording must never turn one failure into two.
  }
}

/** The check a stop of which was told already: each stop is told once. */
const STOP_TOLD = "health_stop_told";

/**
 * From the job that runs every few minutes: the check of all groups, which finds everything else, has
 * not run for two days. It can't say so itself, and 管理 › 健康 only shows it to who opens the page.
 */
export async function tellStopped(env: Env): Promise<void> {
  const last = await checkStopped(env);
  if (!last) return;
  const db = directory(env);
  const to = await runners(env, db);
  if (!to.length) return;
  // Only the run that writes the note tells.
  const noted = await db
    .prepare(
      `INSERT INTO site_settings (key, value) VALUES (?1, ?2)
       ON CONFLICT (key) DO UPDATE SET value = ?2 WHERE value <> ?2`,
    )
    .bind(STOP_TOLD, last)
    .run();
  if (!noted.meta.changes) return;
  await toEach(db, to, checkStoppedMail, { last, link: site(env, "/groups/manage/health") }, (email, mail, i) =>
    sendEmail(env, { to: email, ...mail, key: `check-stopped/${last}/${i}` }),
  );
}
