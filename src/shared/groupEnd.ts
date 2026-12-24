// What becomes of a group that stays stopped (Ke Li 2026-12-24: 停用满 90 天，你确认后删).

/** A stopped group is kept this many days before it can be deleted. */
export const KEPT_DAYS = 90;
/** Its Owner is reminded this many days before that; the last reminder comes at least that early. */
export const REMINDERS = [30, 7] as const;
const DAY_MS = 86_400_000;

/** The moment a group stopped at `stoppedAt` has been kept long enough. */
export const keptUntil = (stoppedAt: string): string =>
  new Date(Date.parse(stoppedAt) + KEPT_DAYS * DAY_MS).toISOString();
