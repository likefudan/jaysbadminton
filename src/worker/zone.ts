import { DEFAULT_TZ } from "../shared/time";
import type { Env } from "./env";

/**
 * The time zone a group's dates and clock times are in (Ke Li 2026-12-24: 每群一个时区). Everything a
 * group shows, sends or counts by the day goes by it. A website of one group, and a group that names
 * none, is on Pacific time.
 */
export const zoneOf = (env: Pick<Env, "GROUP">): string => env.GROUP?.timeZone || DEFAULT_TZ;

/** What belongs to the website as a whole (the AI's month, 管理) stays on Pacific time, whatever a group's zone. */
export const SITE_TZ = DEFAULT_TZ;
