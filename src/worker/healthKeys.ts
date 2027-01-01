/*
 * Where what the check of all groups reads (groupCheck.ts) is kept by those that write it. A file of
 * its own, with nothing in it but the names, so that the jobs need not load the check.
 */

/**
 * In a group's settings: the last failure of a job that only clears away what is kept for a while
 * (jobs.ts). Not cron_last_error, which the Owner's weekly digest reads out.
 */
export const TIDY_ERROR_AT = "tidy_last_error_at";
export const TIDY_ERROR = "tidy_last_error";
/** The same for the website's own jobs, in the directory's site_settings: {at, detail}. */
export const SITE_TIDY_ERROR = "tidy_last_error";
/** In site_settings: how each rehearsal of getting data back went (siteHealth.ts). */
export const DRILLS_KEY = "health_drills";
/** And what the last matching of the 头像 photos' files found (pictures.ts). */
export const PHOTOS_KEY = "photos_matched";

/**
 * In a group's settings, or the website's own: how pushes went (push.ts), for browsers ("web") and for
 * the phone apps ("app") apart, as they go through different services with different keys. When one
 * last went out, when one last could not be sent, and how many could not in a row since one went.
 * Nothing of whom they were for.
 */
export const PUSH_WAYS = ["web", "app"] as const;
export type PushWay = (typeof PUSH_WAYS)[number];
export const pushKeys = (way: PushWay) =>
  ({ okAt: `push_${way}_ok_at`, failedAt: `push_${way}_failed_at`, failures: `push_${way}_failures` }) as const;
export const PUSH_KEYS = PUSH_WAYS.flatMap((way) => Object.values(pushKeys(way)));

/** In a group's settings: when a Venmo receipt last arrived that the website could not read (health.ts). */
export const VENMO_UNREAD_AT = "venmo_unread_at";
/** In site_settings: what Telegram last said of the bot all groups share (telegram.ts watchBot): {at, trouble}. */
export const BOT_KEY = "telegram_bot_watched";
