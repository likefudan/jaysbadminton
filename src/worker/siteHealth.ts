import { directory } from "./directory";
import type { SiteHealth } from "../shared/types";
import type { Env } from "./env";
import { BACKUP_BIG, backupsOn } from "./groupBackup";
import { checkGroups, type Problem, type Sizes, WEBSITE } from "./groupCheck";
import { DIRECTORY_NAME } from "./groupDb";
import { DRILLS_KEY } from "./healthKeys";
import { HttpError } from "./http";
import { copiesFound } from "./accountAvatar";
import { photosMatched } from "./pictures";
import { isStaging } from "./site";

/*
 * 管理 › 健康: what the check of all groups last found (groupCheck.ts), kept so that whoever runs the
 * website reads it on a page, and how the weekly rehearsals of getting data back went. Until now the
 * check's findings went to the developers' Telegram group alone, and a rehearsal that failed showed
 * only as a failed run on GitHub.
 */

export interface Checked {
  at: string;
  /** Groups and the directory. */
  checked: number;
  more: boolean;
  problems: Problem[];
  /** None in what was kept before sizes were. */
  sizes?: Sizes;
}
export interface Drilled {
  at: string;
  ok: boolean;
}

const CHECK = "health_check";
const DRILLS = DRILLS_KEY;
/** The check runs every day and after each release: two days without one and it has stopped. */
export const CHECK_LATE_MS = 2 * 24 * 3600_000;
/** Not the test site, which is checked only when main changes. */
const late = (env: Env, checkedAt: string, at: number) => !isStaging(env) && at - Date.parse(checkedAt) > CHECK_LATE_MS;
/** A page shows so many; the count says the rest. */
const PROBLEMS_KEPT = 100;
const DRILLS_KEPT = 400;
/** 现在检查 wakes every group: not more often than this. */
const CHECK_AGAIN_MS = 60_000;

const read = async <T>(db: D1Database, key: string): Promise<T | null> => {
  const value = await db.prepare("SELECT value FROM site_settings WHERE key = ?").bind(key).first<string>("value");
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
};
const write = (db: D1Database, key: string, value: unknown) =>
  db
    .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
    .bind(key, JSON.stringify(value))
    .run();

/** Keeps what a check of all groups found. */
export async function keepCheck(
  env: Env,
  found: { checked: number; more: boolean; problems: Problem[]; sizes?: Sizes },
  at = Date.now(),
): Promise<void> {
  await write(directory(env), CHECK, {
    at: new Date(at).toISOString(),
    checked: found.checked,
    more: found.more,
    problems: found.problems.slice(0, PROBLEMS_KEPT),
    total: found.problems.length,
    sizes: found.sizes,
  });
}

/** Runs the check of all groups and keeps what it found. */
export async function checkAndKeep(env: Env, at = Date.now()): Promise<void> {
  if (!backupsOn(env)) throw new HttpError(404, "not_found", "这个网站没有打开备份，不能检查");
  await keepCheck(env, await checkGroups(env, at), at);
}

/** Keeps how a rehearsal of getting one group's data back went (groupBackup.ts drill). */
export async function keepDrill(env: Env, group: string, ok: boolean, at = Date.now()): Promise<void> {
  const db = directory(env);
  const all = (await read<Record<string, Drilled>>(db, DRILLS)) ?? {};
  all[group] = { at: new Date(at).toISOString(), ok };
  // The oldest go first, should there ever be more than fit.
  const kept = Object.entries(all)
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, DRILLS_KEPT);
  await write(db, DRILLS, Object.fromEntries(kept));
}

/** What the page shows: the last check with each group's name, and the rehearsals. */
export async function healthOf(env: Env): Promise<SiteHealth> {
  const db = directory(env);
  const [photos, copies, check, drills, groups] = await Promise.all([
    photosMatched(env),
    copiesFound(env),
    read<Checked & { total?: number }>(db, CHECK),
    read<Record<string, Drilled>>(db, DRILLS),
    db.prepare("SELECT id, slug, name FROM groups").all<{ id: string; slug: string; name: string }>(),
  ]);
  const bySlug = new Map(groups.results.map((g) => [g.slug, g]));
  const byId = new Map(groups.results.map((g) => [g.id, g]));
  const drilled = Object.entries(drills ?? {});
  const failed = drilled.filter(([, d]) => !d.ok);
  return {
    on: backupsOn(env),
    check: check && {
      at: check.at,
      late: late(env, check.at, Date.now()),
      checked: check.checked,
      more: check.more,
      total: check.total ?? check.problems.length,
      // How big the backups are, and from how much on the check says so. A group is named by its name.
      sizes: {
        directory: check.sizes?.directory ?? null,
        biggest: check.sizes?.biggest
          ? { ...check.sizes.biggest, name: bySlug.get(check.sizes.biggest.group)?.name ?? null }
          : null,
        big: BACKUP_BIG,
      },
      problems: check.problems.map((p) => ({
        what: p.what,
        detail: p.detail,
        // The directory and the website itself are no group; a group is named and linked.
        where: p.group === DIRECTORY_NAME ? "directory" : p.group === WEBSITE ? "website" : "group",
        slug: bySlug.has(p.group) ? p.group : null,
        name: bySlug.get(p.group)?.name ?? null,
      })),
    },
    photos,
    copies,
    drills: {
      // When the latest one ran, how many were rehearsed in the last five weeks, and those that failed.
      last:
        drilled
          .map(([, d]) => d.at)
          .sort()
          .pop() ?? null,
      done: drilled.filter(([, d]) => d.ok && Date.now() - Date.parse(d.at) < 35 * 24 * 3600_000).length,
      groups: groups.results.length + 1,
      failed: failed.map(([id, d]) => ({
        at: d.at,
        where: id === DIRECTORY_NAME ? "directory" : "group",
        slug: byId.get(id)?.slug ?? null,
        name: byId.get(id)?.name ?? null,
      })),
    },
  };
}

/** 现在检查, for who runs the website: at most once a minute, as it wakes every group. */
export async function checkNow(env: Env): Promise<void> {
  const last = await read<Checked>(directory(env), CHECK);
  if (last && Date.now() - Date.parse(last.at) < CHECK_AGAIN_MS)
    throw new HttpError(429, "too_soon", "刚检查过，请等一分钟再试");
  await checkAndKeep(env);
}

/** How many problems the last check found: the number on 管理's 健康 row. */
export async function troubleCount(env: Env): Promise<number> {
  const check = await read<Checked & { total?: number }>(directory(env), CHECK);
  return check ? (check.total ?? check.problems.length) : 0;
}

/** When the last check was, if it is so long ago that the daily one must have stopped. */
export async function checkStopped(env: Env, at = Date.now()): Promise<string | null> {
  if (!backupsOn(env)) return null;
  const check = await read<Checked>(directory(env), CHECK);
  return check && late(env, check.at, at) ? check.at : null;
}
