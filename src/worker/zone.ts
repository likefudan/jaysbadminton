import { DEFAULT_TZ, isZone } from "../shared/time";
import type { Env } from "./env";

/**
 * The time zone a group's dates and clock times are in (Ke Li 2026-12-24: 每群一个时区). Everything a
 * group shows, sends or counts by the day goes by it. A website of one group, and a group that names
 * none, is on Pacific time.
 */
export const zoneOf = (env: Pick<Env, "GROUP">): string => env.GROUP?.timeZone || DEFAULT_TZ;

/**
 * The same, asked of the directory this moment where the group is on the website of all groups: for
 * what turns a clock time someone typed into a moment. The Worker remembers a group for a minute, and
 * within a minute of its Owner changing the zone that would put a new event hours off.
 */
export const zoneNow = async (env: Pick<Env, "GROUP" | "ZONE">): Promise<string> => {
  const now = env.ZONE ? await env.ZONE.now() : null;
  return now && isZone(now) ? now : env.ZONE ? DEFAULT_TZ : zoneOf(env);
};

/** What belongs to the website as a whole (the AI's month, 管理) stays on Pacific time, whatever a group's zone. */
export const SITE_TZ = DEFAULT_TZ;
