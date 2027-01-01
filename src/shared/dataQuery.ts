/**
 * 查数据 (Ke Li 2027-01-01): the Owner or an admin asks a question about the group, such as 「这个月有哪些人
 * 打球超过三次」. The AI only turns the sentence into this sheet; it sees no names and no data. Our own code
 * checks the sheet and reads the group's events and sign-ups with it. Money, emails and who liked whom
 * can't be asked for: the sheet has no word for them.
 */

/** What each line of the answer is about. */
export const QUERY_ROWS = ["member", "event", "venue", "weekday", "month"] as const;
export type QueryRows = (typeof QUERY_ROWS)[number];

/**
 * What is counted. Of a member: events they came to themselves, times they signed up and were marked
 * absent, friends they brought. Of an event: everyone who came, friends too. Of a venue, a weekday or a
 * month: events held, everyone who came, and that per event.
 */
export const QUERY_MEASURES = {
  member: ["attended", "absent", "friends"],
  event: ["players"],
  venue: ["events", "players", "average"],
  weekday: ["events", "players", "average"],
  month: ["events", "players", "average"],
} as const satisfies Record<QueryRows, readonly string[]>;
export type QueryMeasure = (typeof QUERY_MEASURES)[QueryRows][number];

/** Days counted back include today, as 出勤统计 does. */
export const QUERY_PERIODS = ["month", "last_month", "30", "90", "year", "all"] as const;
export type QueryPeriod = (typeof QUERY_PERIODS)[number];

export const QUERY_OPS = ["gt", "gte", "lt", "lte", "eq"] as const;
export type QueryOp = (typeof QUERY_OPS)[number];

export const QUERY_TEXT_MAX = 200;
/** Lines of an answer at most; how many more there were is told. */
export const QUERY_LINES_MAX = 200;
const WORD_MAX = 40;

export interface DataQuery {
  rows: QueryRows;
  measure: QueryMeasure;
  /** One of ours, or the group's own days "YYYY-MM-DD", both counted. */
  period: QueryPeriod | { from: string; to: string };
  /** Only events on these days of the week (0 = Sunday); empty for all. */
  weekdays: number[];
  /** Only events whose venue has this in its name; "" for all. */
  venue: string;
  /** Only members with this in their name; "" for all. */
  who: string;
  /** Only lines whose number is more than `value`, at least it, and so on; null for all. */
  op: QueryOp | null;
  value: number;
  order: "desc" | "asc";
  /** Only the first so many lines; null for all. */
  limit: number | null;
}

export interface QueryLine {
  /** A member's name, a venue's, a date "YYYY-MM-DD", a month "YYYY-MM" or a weekday 0 to 6. */
  name: string;
  /** Of an event: its venue. */
  more?: string;
  value: number;
}

export interface QueryAnswer {
  query: DataQuery;
  /** The days it covers; `from` null for 全部. */
  from: string | null;
  to: string;
  lines: QueryLine[];
  /** Lines left out beyond QUERY_LINES_MAX. */
  left: number;
}

/** What 查数据 answers: the lines, or why this can't be asked here (in the model's words). */
export type QueryReply = { answer: QueryAnswer; cant: "" } | { answer: null; cant: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(v));
const word = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, WORD_MAX) : "");

/** The sheet, if it is one: every field ours, whoever wrote it (the model, or a page). Null otherwise. */
export function checkQuery(v: unknown): DataQuery | null {
  if (typeof v !== "object" || v === null) return null;
  const q = v as Record<string, unknown>;
  const rows = q.rows as QueryRows;
  if (!QUERY_ROWS.includes(rows)) return null;
  const measure = q.measure as QueryMeasure;
  if (!(QUERY_MEASURES[rows] as readonly string[]).includes(measure)) return null;
  let period: DataQuery["period"];
  if (QUERY_PERIODS.includes(q.period as QueryPeriod)) period = q.period as QueryPeriod;
  else {
    const p = q.period as { from?: unknown; to?: unknown } | null;
    if (!p || !isDay(p.from) || !isDay(p.to) || p.from > p.to) return null;
    period = { from: p.from, to: p.to };
  }
  const weekdays = Array.isArray(q.weekdays)
    ? [...new Set(q.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [];
  const op = QUERY_OPS.includes(q.op as QueryOp) ? (q.op as QueryOp) : null;
  const value = typeof q.value === "number" && Number.isFinite(q.value) && q.value >= 0 ? q.value : 0;
  const limit = Number.isInteger(q.limit) && (q.limit as number) >= 1 ? Math.min(q.limit as number, 100) : null;
  return {
    rows,
    measure,
    period,
    weekdays: weekdays.length === 7 ? [] : weekdays,
    venue: word(q.venue),
    who: rows === "member" ? word(q.who) : "",
    op,
    value: op ? Math.min(value, 100_000) : 0,
    order: q.order === "asc" ? "asc" : "desc",
    limit,
  };
}
