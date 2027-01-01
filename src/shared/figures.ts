import { type AiPrices, aiCost } from "./ai";

/**
 * 群概况 (Ke Li 2026-12-24): what a group is like, in numbers about the group as a whole. Its Owner and
 * admins see their own in 设置; the 超级管理员 and the 审核员 see the same of every group in 管理.
 */
export const FIGURE_WEEKS = 12;
export const FIGURE_MONTHS = 6;

export type FigureUse = "photo" | "map" | "scores" | "settings" | "notes";
export interface AiMonth {
  /** "2026-12", in Pacific time. */
  month: string;
  /** Photos sent to be read; one a second model had to read too counts once. */
  photos: number;
  /** Tokens, not money: a model may get its price later. */
  used: { use: FigureUse; model: string; input: number; output: number }[];
}
export interface Figures {
  members: number;
  /** Members who came at least once in the last 30 days. */
  came: number;
  /** Events held in the last 30 days, and how many people came to one on average. */
  events: number;
  average: number;
  /** Events held in each of the last 12 weeks, Monday to Sunday, this week last. */
  weeks: number[];
  /** The last event held and the next one coming, YYYY-MM-DD. */
  last: string | null;
  next: string | null;
  /** Where they played in those 12 weeks, the most often first. */
  venues: { name: string; city: string; n: number }[];
  /** Events not over yet or not settled. Nothing of bills: money is a group's own matter (Ke Li 2026-12-25). */
  going: number;
  /** The last 6 months, this one last. */
  ai: AiMonth[];
  /** Photos a day at most. */
  cap: number;
  /** What the money is worked out with, where the website sets its own prices; added as it is sent, never kept. */
  prices?: AiPrices;
}

export type Activity = "active" | "quiet" | "idle";
/** By the last event: within 30 days, within 90, or longer ago. A new group has until then for its first. */
export function activityOf(f: Pick<Figures, "last" | "next"> | null, created: string, today: string): Activity {
  if (f?.next) return "active";
  const from = f?.last && f.last > created ? f.last : created;
  const days = Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000);
  return days <= 30 ? "active" : days <= 90 ? "quiet" : "idle";
}

export interface Spent {
  /** US$ at list prices; null when no model used has one. */
  cost: number | null;
  tokens: number;
  /** Of those, the ones on models without a price. */
  unpriced: number;
}
export function spentOn(used: AiMonth["used"], prices?: AiPrices): Spent {
  let cost: number | null = null;
  let tokens = 0;
  let unpriced = 0;
  for (const u of used) {
    const n = u.input + u.output;
    const c = aiCost(u.model, u.input, u.output, prices);
    tokens += n;
    if (c === null) unpriced += n;
    else cost = (cost ?? 0) + c;
  }
  // Nothing used costs nothing.
  return { cost: tokens === 0 ? 0 : cost, tokens, unpriced };
}

/**
 * AI 花销突然变多: over twice last month's, and more than small change. A group's first month with any
 * use has nothing to be twice of, and counts only from a larger sum.
 */
export const RISING_FROM = 2;
export const RISING_FIRST = 10;
export function rising(ai: AiMonth[]): boolean {
  const now = spentOn(ai[ai.length - 1]?.used ?? []).cost ?? 0;
  const before = spentOn(ai[ai.length - 2]?.used ?? []).cost ?? 0;
  return before > 0 ? now >= RISING_FROM && now > before * 2 : now >= RISING_FIRST;
}

/** The city in an address written the American way: "12 Main St, Milpitas, CA 95035". */
export function cityOf(address: string): string {
  const parts = address.split(",").map((p) => p.trim());
  const state = parts.findIndex((p, i) => i > 0 && /^[A-Z]{2}( \d{5}(-\d{4})?)?$/.test(p));
  return state > 0 ? parts[state - 1]! : "";
}
