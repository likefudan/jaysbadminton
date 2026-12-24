import {
  AI_DAILY_CAP_MAX,
  AI_EFFORTS,
  AI_PROVIDER_NAME,
  AI_PROVIDERS,
  AI_SLOT_NAME,
  AI_SLOTS,
  AI_USE_NAME,
  AI_USES,
  type AiEffort,
  type AiProvider,
} from "../shared/ai";
import { toPacific } from "../shared/time";
import { badRequest } from "./http";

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

export const thisMonth = () => toPacific(new Date()).date.slice(0, 7);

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
