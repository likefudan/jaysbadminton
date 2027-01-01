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
