import {
  AI_DAILY_CAP_MAX,
  AI_EFFORTS,
  AI_PROVIDER_NAME,
  AI_PRICES,
  AI_PROVIDERS,
  AI_SLOT_NAME,
  AI_SLOTS,
  AI_USE_NAME,
  AI_USES,
  type AiEffort,
  type AiPrices,
  type AiProvider,
} from "../shared/ai";
import { DEFAULT_LIKE_HOURS, DEFAULT_LIKE_PCT, LIKE_HOURS_MAX } from "../shared/rules";
import { toLocal } from "../shared/time";
import { badRequest } from "./http";
import { SITE_TZ } from "./zone";

/*
 * 全站设置 (Ke Li 2026-12-24): on the website of all groups the 超级管理员 sets these once, in 管理, and every
 * group goes by them: which models the AI runs on, and how many photos a group may send it a day (one
 * API key pays for all of them). They are in the directory (site_settings); a group reads them through
 * its environment (groupEnv.ts), never the directory itself. A website with one group keeps its own, in 设置.
 */

/** Photos a day for each group until the 超级管理员 says otherwise (Ke Li 2026-12-24). */
export const GROUP_AI_CAP_DEFAULT = 30;
export const BUDGET_MAX = 100_000;

export interface SiteSettings {
  values: Record<string, string>;
  /** This group's own limit: null as the site's, 0 with the AI off. */
  aiCap: number | null;
}

/** How long an isolate goes by what it read: a change reaches every group within this. */
const KNOWN_MS = 60_000;
const known = new Map<string, { at: number; settings: Promise<SiteSettings> }>();
export const forgetSiteSettings = () => known.clear();

export async function allSiteSettings(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare("SELECT key, value FROM site_settings").all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

/** For a group's environment: the site's settings and the group's own limit, read at most once a minute. */
export function siteSettingsOf(db: D1Database, groupId: string): () => Promise<SiteSettings> {
  return () => {
    const hit = known.get(groupId);
    if (hit && Date.now() - hit.at < KNOWN_MS) return hit.settings;
    const settings = Promise.all([
      allSiteSettings(db),
      db.prepare("SELECT ai_cap FROM groups WHERE id = ?").bind(groupId).first<number | null>("ai_cap"),
    ]).then(([values, aiCap]) => ({ values, aiCap: aiCap ?? null }));
    known.set(groupId, { at: Date.now(), settings });
    // A read that failed is not kept.
    settings.catch(() => known.delete(groupId));
    return settings;
  };
}

export const setSiteSettings = (db: D1Database, values: Record<string, string>) =>
  db.batch(
    Object.entries(values).map(([k, v]) =>
      db
        .prepare(
          "INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        )
        .bind(k, v),
    ),
  );

/** What every group may send a day, as the site has it. */
export function siteAiCap(values: Record<string, string>): number {
  const n = Number(values.ai_daily_cap);
  return values.ai_daily_cap && Number.isInteger(n) && n >= 1 && n <= AI_DAILY_CAP_MAX ? n : GROUP_AI_CAP_DEFAULT;
}

/** The month's budget in US$, or null with none set. It only warns (80% and 100%): nothing stops by itself. */
export function siteBudget(values: Record<string, string>): number | null {
  const n = Number(values.ai_budget);
  return values.ai_budget && Number.isInteger(n) && n >= 1 && n <= BUDGET_MAX ? n : null;
}
export type BudgetLevel = "near" | "over" | null;
export const budgetLevel = (budget: number | null, spent: number | null): BudgetLevel =>
  !budget || !spent ? null : spent >= budget ? "over" : spent >= budget * 0.8 ? "near" : null;

/** A limit as a form sent it: a whole number of photos. */
export function readCap(v: unknown, min: number): number {
  const n = typeof v === "number" ? v : Number.NaN;
  if (!Number.isInteger(n) || n < min || n > AI_DAILY_CAP_MAX)
    throw badRequest(`AI 每天上限请填 ${min}–${AI_DAILY_CAP_MAX}`);
  return n;
}

export const thisMonth = () => toLocal(new Date(), SITE_TZ).date.slice(0, 7);

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Where a pick is kept: the 首选 under the keys it had before there was a 备选. */
export const aiSettingKey = (use: string, slot: string, part: "provider" | "model" | "effort") =>
  slot === "primary" ? `ai_${use}_${part}` : `ai_${use}_${slot}_${part}`;

/**
 * AI 模型 as a form sent it: 首选 and 备选 per use, each any name Azure could have deployed or a Claude model
 * on Claude Platform (the menu only offers what is there). The settings to store, and what changed in words.
 */
export function readAiPicks(ai: unknown): { values: Record<string, string>; said: string[] } {
  const values: Record<string, string> = {};
  const said: string[] = [];
  for (const use of AI_USES) {
    const picks = (ai as Record<string, unknown> | undefined)?.[use] as Record<string, unknown> | undefined;
    if (!picks) continue;
    for (const slot of AI_SLOTS) {
      const o = picks[slot] as { provider?: unknown; model?: unknown; effort?: unknown } | undefined;
      if (!o) continue;
      const provider = String(o.provider ?? "") as AiProvider;
      const model = String(o.model ?? "").trim();
      const effort = String(o.effort ?? "") as AiEffort;
      if (!AI_PROVIDERS.includes(provider)) throw badRequest("请选择平台");
      if (!MODEL_RE.test(model) || (provider === "claude" && !model.startsWith("claude-")))
        throw badRequest("请选择模型");
      if (!AI_EFFORTS.includes(effort)) throw badRequest("请选择思考强度");
      values[aiSettingKey(use, slot, "provider")] = provider;
      values[aiSettingKey(use, slot, "model")] = model;
      values[aiSettingKey(use, slot, "effort")] = effort;
      said.push(`${AI_USE_NAME[use]}${AI_SLOT_NAME[slot]} ${AI_PROVIDER_NAME[provider]} 的 ${model}（${effort}）`);
    }
  }
  return { values, said };
}

/*
 * 模型单价 (Ke Li 2026-12-24, the design's 「模型单价」): US$ per million tokens, input and output, for a
 * model the list in shared/ai.ts has no price for (GPT, Grok…) or has another price for than the bill
 * shows. Kept as the site's own entries only (ai_prices); a model without one goes by the list.
 */
export const PRICE_MAX = 10_000;
export const PRICES_MAX = 40;
const SOURCE_RE = /^https:\/\/\S{1,490}$/;
/** `source`: the page an 自动填写 read the price on (priceLookup.ts); one typed by hand has none. */
type OwnPrices = Record<string, { input: number; output: number; source?: string }>;

function ownPrices(values: Record<string, string>): OwnPrices {
  try {
    const kept = JSON.parse(values.ai_prices || "{}") as OwnPrices;
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}
/** Every price the money is worked out with: the list's, and the site's own over them. */
export function sitePrices(values: Record<string, string>): AiPrices {
  const all: AiPrices = { ...AI_PRICES };
  for (const [model, p] of Object.entries(ownPrices(values)))
    all[model] = { name: AI_PRICES[model]?.name ?? model, input: p.input, output: p.output };
  return all;
}
/** For the page: each model with a price, and whether that is the site's own. */
export function priceList(values: Record<string, string>) {
  const own = ownPrices(values);
  return Object.entries(sitePrices(values)).map(([model, p]) => ({
    model,
    input: p.input,
    output: p.output,
    own: !!own[model],
    ...(own[model]?.source && { source: own[model].source }),
    /** The list's price, to go back to. */
    list: AI_PRICES[model] ? { input: AI_PRICES[model].input, output: AI_PRICES[model].output } : null,
  }));
}
/** The site's own prices as a form sent them: the whole list of them, each a model and two amounts. */
export function readPrices(v: unknown): { value: string; said: string } {
  if (!Array.isArray(v) || v.length > PRICES_MAX) throw badRequest("模型单价填得不对");
  const own: OwnPrices = {};
  for (const row of v as { model?: unknown; input?: unknown; output?: unknown; source?: unknown }[]) {
    const model = String(row?.model ?? "").trim();
    if (!MODEL_RE.test(model)) throw badRequest("请填模型的名字");
    const amount = (n: unknown) => {
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > PRICE_MAX)
        throw badRequest("单价请填 0–10000 的数");
      return Math.round(n * 10_000) / 10_000;
    };
    own[model] = { input: amount(row.input), output: amount(row.output) };
    if (row.source !== undefined) {
      if (typeof row.source !== "string" || !SOURCE_RE.test(row.source)) throw badRequest("模型单价填得不对");
      own[model].source = row.source;
    }
  }
  const said = Object.entries(own).map(([m, p]) => `${m} ${p.input} / ${p.output}`);
  return { value: JSON.stringify(own), said: said.join("；") || "全部按公开价" };
}
/** Read from the directory, for what is worked out there (管理). */
export const pricesOf = async (db: D1Database) => sitePrices(await allSiteSettings(db));

/*
 * 新群默认设置 (the 管理 design, 「设新群的默认值」): what a group starts with in its own 设置, which its
 * Owner changes there as before. Only a group made after a change gets it; 入群审核 is not here, as
 * whoever applies for the group picks that in the application.
 */
export interface NewGroupDefaults {
  /** 补建已开始的活动: how many days back. */
  pastEventDays: number;
  /** 带朋友上限 per member and event. */
  friendCap: number;
  /** 比分记录 on from the start. */
  scoresOn: boolean;
  /** 点赞: how many hours after an event, and the share of the players each may like, in %. */
  likeHours: number;
  likePct: number;
}
const DAYS_MAX = 3650;
export const NEW_GROUP_DEFAULTS: NewGroupDefaults = {
  pastEventDays: 183,
  friendCap: 3,
  scoresOn: false,
  likeHours: DEFAULT_LIKE_HOURS,
  likePct: DEFAULT_LIKE_PCT,
};
const whole = (v: string | undefined, min: number, max: number, or: number) => {
  const n = Number(v);
  return v && Number.isInteger(n) && n >= min && n <= max ? n : or;
};
export function newGroupDefaults(values: Record<string, string>): NewGroupDefaults {
  return {
    pastEventDays: whole(values.new_past_event_days, 1, 3650, NEW_GROUP_DEFAULTS.pastEventDays),
    friendCap: whole(values.new_friend_cap, 0, 10, NEW_GROUP_DEFAULTS.friendCap),
    scoresOn: values.new_scores_on ? values.new_scores_on === "1" : NEW_GROUP_DEFAULTS.scoresOn,
    likeHours: whole(values.new_like_hours, 1, LIKE_HOURS_MAX, NEW_GROUP_DEFAULTS.likeHours),
    likePct: whole(values.new_like_pct, 1, 100, NEW_GROUP_DEFAULTS.likePct),
  };
}
/** As a form sent them: the settings to keep, and what they are in words. */
export function readNewGroupDefaults(v: unknown): { values: Record<string, string>; said: string } {
  const o = (v ?? {}) as Record<string, unknown>;
  const days = o.pastEventDays;
  const cap = o.friendCap;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 3650)
    throw badRequest(`补建天数请填 1–${DAYS_MAX}`);
  if (typeof cap !== "number" || !Number.isInteger(cap) || cap < 0 || cap > 10) throw badRequest("带朋友上限请填 0–10");
  const scores = o.scoresOn === true;
  const int = (n: unknown, min: number, max: number): n is number =>
    typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
  if (!int(o.likeHours, 1, LIKE_HOURS_MAX)) throw badRequest(`点赞时间请填 1–${LIKE_HOURS_MAX} 小时`);
  if (!int(o.likePct, 1, 100)) throw badRequest("点赞比例请填 1–100");
  return {
    values: {
      new_past_event_days: String(days),
      new_friend_cap: String(cap),
      new_scores_on: scores ? "1" : "0",
      new_like_hours: String(o.likeHours),
      new_like_pct: String(o.likePct),
    },
    said: `补建 ${days} 天内，带朋友上限 ${cap}，比分记录${scores ? "开" : "关"}，点赞 ${o.likeHours} 小时内、${o.likePct}%`,
  };
}
/** The group's own settings a new group is given (newGroup.ts). */
export function newGroupSettings(values: Record<string, string>): Record<string, string> {
  const d = newGroupDefaults(values);
  return {
    past_event_days: String(d.pastEventDays),
    friend_cap: String(d.friendCap),
    scores_on: d.scoresOn ? "1" : "0",
    like_hours: String(d.likeHours),
    like_pct: String(d.likePct),
  };
}
