/**
 * 连续出勤 by the week (今天 page, Ke Li 2026-12-15): how many weeks in a row, Monday to Sunday,
 * they came at least once, up to now. A week that has only begun doesn't break the run: until they
 * come this week it counts up to last week.
 */
const DAY = 86_400_000;

/** Which week a YYYY-MM-DD date is in, counting Monday-to-Sunday weeks from a fixed Monday. */
export function weekOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  // 1970-01-01 was a Thursday: three days on from the Monday of its week.
  return Math.floor((Date.UTC(y, m - 1, d) / DAY + 3) / 7);
}

export function weekStreak(attended: Iterable<string>, today: string): number {
  const weeks = new Set<number>();
  for (const date of attended) if (date <= today) weeks.add(weekOf(date));
  let week = weekOf(today);
  if (!weeks.has(week)) week--;
  let run = 0;
  while (weeks.has(week)) {
    run++;
    week--;
  }
  return run;
}
