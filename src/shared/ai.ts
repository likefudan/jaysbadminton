/** AI 模型 in 设置: what each use runs on (src/worker/ai.ts). */
export const AI_USES = ["photo", "notes"] as const;
export type AiUse = (typeof AI_USES)[number];
export const AI_USE_NAME: Record<AiUse, string> = { photo: "拍照登记", notes: "发版说明" };

/**
 * AI 每天上限 (Ke Li 2026-11-18: 全站每日封顶，管理员可以设置): how many photos (拍照登记 and 球场图)
 * the whole site may send to a model in one day of the group's. Counted in photos, not dollars: some
 * deployments have no price here.
 */
export const AI_DAILY_CAP_DEFAULT = 200;
export const AI_DAILY_CAP_MAX = 9999;
export interface AiDaily {
  cap: number;
  /** Photos sent today (the group's time). */
  used: number;
}

export const AI_EFFORTS = ["low", "medium", "high"] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/**
 * Where a use's model runs (Ke Li 2026-12-10: 在设置里手动选 Claude Platform): her Azure (Microsoft
 * Foundry), or Claude Platform, Anthropic's own API.
 */
export const AI_PROVIDERS = ["azure", "claude"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const AI_PROVIDER_NAME: Record<AiProvider, string> = { azure: "Azure", claude: "Claude Platform" };

export interface AiChoice {
  provider: AiProvider;
  model: string;
  effort: AiEffort;
}

/** 首选 and 备选 (Ke Li 2026-12-10): the backup answers when the first choice can't. */
export const AI_SLOTS = ["primary", "backup"] as const;
export type AiSlot = (typeof AI_SLOTS)[number];
export const AI_SLOT_NAME: Record<AiSlot, string> = { primary: "首选", backup: "备选" };
export type AiPicks = Record<AiSlot, AiChoice>;

/**
 * 拍照登记用量: Anthropic's list prices in US$ per million tokens (checked 2026-11-03). Claude on
 * Azure (Microsoft Foundry) is billed at these rates; what the sponsor actually pays may differ, so
 * the page calls it an estimate. Deployments not listed here (GPT, Grok…) show tokens only.
 */
export type AiPrices = Record<string, { name: string; input: number; output: number }>;
export const AI_PRICES: AiPrices = {
  "claude-fable-5-2": { name: "Fable 5.2", input: 8, output: 40 },
  "claude-fable-5-1": { name: "Fable 5.1", input: 10, output: 50 },
  "claude-fable-5": { name: "Fable 5", input: 10, output: 50 },
  "claude-opus-5-5": { name: "Opus 5.5", input: 4, output: 20 },
  "claude-opus-5": { name: "Opus 5", input: 5, output: 25 },
  "claude-sonnet-5-5": { name: "Sonnet 5.5", input: 2, output: 10 },
  "claude-sonnet-5": { name: "Sonnet 5", input: 2, output: 10 },
  "claude-haiku-5-5": { name: "Haiku 5.5", input: 0.1, output: 0.5 },
};

/** The estimated price of some tokens on a model, in US$; null when the model has no price. */
export function aiCost(model: string, input: number, output: number, prices: AiPrices = AI_PRICES): number | null {
  const p = prices[model];
  return p ? (input * p.input + output * p.output) / 1e6 : null;
}

/** 拍照登记用量 on the admin event page: one row per model (and whether it was the fallback). */
export interface AiUsageRow {
  model: string;
  effort: string;
  fallback: boolean;
  calls: number;
  input: number;
  output: number;
  /** US$, or null when the model has no price. */
  cost: number | null;
}

export interface PhotoUsage {
  /** Photos sent to be read (a photo the fallback read too counts once). */
  photos: number;
  /** Photos no model could read. */
  failed: number;
  tokens: number;
  /** US$, summed over the models that have a price; null when none has one. */
  cost: number | null;
  rows: AiUsageRow[];
  /** The prices it was worked out with, where the website sets its own (全站设置 › 模型单价). */
  prices?: AiPrices;
}

/** GET …/settings/ai-models, a group's and the website's: what each provider offers right now. */
export interface AiMenu {
  /** On Azure: what is deployed; `ready` says its key is set. */
  models: string[];
  ready: boolean;
  /** On Claude Platform: the Claude models it offers; `claudeReady` says its key is set. */
  claudeModels?: string[];
  claudeReady?: boolean;
  /** Providers that didn't answer just now. */
  failed?: string[];
}
