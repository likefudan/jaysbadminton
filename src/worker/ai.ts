import Anthropic from "@anthropic-ai/sdk";
import {
  AI_DAILY_CAP_DEFAULT,
  AI_DAILY_CAP_MAX,
  AI_EFFORTS,
  AI_PROVIDERS,
  AI_USES,
  type AiChoice,
  type AiMenu,
  type AiDaily,
  type AiEffort,
  type AiPicks,
  type AiProvider,
  type AiSlot,
  AI_SLOTS,
  type AiUse,
  aiCost,
  type AiPrices,
  type PhotoUsage,
} from "../shared/ai";
import { localToUtc, toLocal } from "../shared/time";
import { getSettings } from "./db";
import type { Env } from "./env";
import { badRequest, HttpError } from "./http";
import { aiSettingKey, siteAiCap, sitePrices } from "./siteSettings";
import { zoneOf } from "./zone";

/**
 * AI 模型 (Ke Li, 2026-10-27): 拍照登记 and the release notice's 发版说明 each use a model the Owner
 * or an admin picks in 设置 from what is deployed on Ke Li's Azure (Microsoft Foundry). Claude
 * deployments are called through Foundry's Anthropic Messages API; the others (GPT, Grok) through
 * its OpenAI Responses API, which Foundry doesn't offer for Claude, and those that refuse it (Kimi,
 * DeepSeek: no reasoning effort) through Chat Completions. When the pick fails, Sonnet 5.5
 * on the same Azure answers instead.
 *
 * 首选 + 备选 (Ke Li, 2026-12-10): each use has a first choice and a backup that answers when the
 * first can't, and each runs on Azure or on Claude Platform (Anthropic's own API, ANTHROPIC_API_KEY).
 */
const AZURE_HOST = "https://happy-badminton-jay-main-1.openai.azure.com";

/** What each use runs on until someone picks: what it ran on before the menu (tested 2026-10-26). */
export const AI_DEFAULTS: Record<AiUse, AiPicks> = {
  photo: {
    primary: { provider: "azure", model: "claude-fable-5-1", effort: "low" },
    backup: { provider: "azure", model: "claude-sonnet-5-5", effort: "low" },
  },
  notes: {
    primary: { provider: "azure", model: "claude-sonnet-5-5", effort: "low" },
    backup: { provider: "azure", model: "claude-sonnet-5-5", effort: "low" },
  },
};

/** A deployment name as Azure allows it; anything else never reaches a URL or a request. */
export const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const key = aiSettingKey;

/** On the website of all groups the 超级管理员 picks for every group (siteSettings.ts); else the group's own 设置. */
export async function aiChoices(env: Env): Promise<Record<AiUse, AiPicks>> {
  if (env.SITE_SETTINGS) return aiChoicesIn((await env.SITE_SETTINGS()).values);
  const parts = ["provider", "model", "effort"] as const;
  return aiChoicesIn(
    await getSettings(
      env.DB,
      AI_USES.flatMap((u) => AI_SLOTS.flatMap((slot) => parts.map((p) => key(u, slot, p)))),
    ),
  );
}
export function aiChoicesIn(s: Record<string, string | undefined>): Record<AiUse, AiPicks> {
  const pick = (u: AiUse, slot: AiSlot): AiChoice => {
    const d = AI_DEFAULTS[u][slot];
    const provider = s[key(u, slot, "provider")] as AiProvider | undefined;
    const model = s[key(u, slot, "model")];
    const effort = s[key(u, slot, "effort")] as AiEffort | undefined;
    return {
      provider: provider && AI_PROVIDERS.includes(provider) ? provider : d.provider,
      model: model && MODEL_RE.test(model) ? model : d.model,
      effort: effort && AI_EFFORTS.includes(effort) ? effort : d.effort,
    };
  };
  return Object.fromEntries(
    AI_USES.map((u) => [u, { primary: pick(u, "primary"), backup: pick(u, "backup") }]),
  ) as Record<AiUse, AiPicks>;
}

/**
 * The deployments on the Azure resource that are ready to call, for the menu. The legacy
 * deployments list is the only one an API key can read (the newer one needs Azure sign-in).
 */
async function azureDeploymentList(env: Env): Promise<{ id: string; model: string | null }[]> {
  if (!env.AZURE_FOUNDRY_API_KEY) return [];
  const res = await fetch(`${AZURE_HOST}/openai/deployments?api-version=2022-12-01`, {
    headers: { "api-key": env.AZURE_FOUNDRY_API_KEY },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`deployments: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { id?: unknown; status?: unknown; model?: unknown }[] };
  return (body.data ?? [])
    .filter((d) => d.status === "succeeded" && typeof d.id === "string" && MODEL_RE.test(d.id))
    .map((d) => ({ id: d.id as string, model: typeof d.model === "string" && MODEL_RE.test(d.model) ? d.model : null }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
export const azureDeployments = async (env: Env) => (await azureDeploymentList(env)).map((d) => d.id);
/** The model behind a deployment's own name, which is what a price list knows (priceLookup.ts). */
export const azureDeployedAs = async (env: Env, id: string) =>
  (await azureDeploymentList(env)).find((d) => d.id === id)?.model ?? null;

/** The Claude models Claude Platform offers this key, for the menu (newest first, as the API lists them). */
export async function claudeModels(env: Env): Promise<string[]> {
  if (!env.ANTHROPIC_API_KEY) return [];
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 15_000, maxRetries: 1 });
  const ids: string[] = [];
  for await (const m of client.models.list({ limit: 100 })) if (isClaude(m.id) && MODEL_RE.test(m.id)) ids.push(m.id);
  return ids;
}

/**
 * The provider's lists for AI 模型's menu: what is deployed on Azure and what Claude Platform offers right
 * now. `ready` says the provider's key is set; one that doesn't answer is named in `failed` and the other
 * still shows.
 */
export async function aiMenu(env: Env): Promise<AiMenu> {
  const failed: string[] = [];
  const list = async (name: string, ready: boolean, get: () => Promise<string[]>) => {
    if (!ready) return [];
    try {
      return await get();
    } catch (err) {
      console.error(`ai models (${name}):`, err instanceof Error ? err.message : err);
      failed.push(name);
      return [];
    }
  };
  const ready = !!env.AZURE_FOUNDRY_API_KEY;
  const claudeReady = !!env.ANTHROPIC_API_KEY;
  const [models, claude] = await Promise.all([
    list("Azure", ready, () => azureDeployments(env)),
    list("Claude Platform", claudeReady, () => claudeModels(env)),
  ]);
  // Every provider with a key failed: nothing to pick from.
  if (failed.length && failed.length === Number(ready) + Number(claudeReady))
    throw new HttpError(
      502,
      "ai_models_failed",
      claudeReady ? "没有查到 AI 模型，请稍后再试" : "没有查到 Azure 上的模型，请稍后再试",
    );
  return { models, ready, claudeModels: claude, claudeReady, failed };
}

/**
 * AI 每天上限. A group on the website of all groups: its own where the 超级管理员 gave it one (0 turns its AI
 * off), else what every group gets. A website of its own: as set in its 设置 (200 until changed).
 */
export async function aiDailyCap(env: Env): Promise<number> {
  if (env.SITE_SETTINGS) {
    const site = await env.SITE_SETTINGS();
    return site.aiCap ?? siteAiCap(site.values);
  }
  const n = Number((await getSettings(env.DB, ["ai_daily_cap"])).ai_daily_cap);
  return Number.isInteger(n) && n >= 1 && n <= AI_DAILY_CAP_MAX ? n : AI_DAILY_CAP_DEFAULT;
}

/**
 * What a call counts as. AI 记比分 runs on 拍照登记's model but keeps a day's count of its own, so that
 * a busy evening of scores never leaves the court queue without its photos.
 */
export type AiCount = AiUse | "scores" | "query";

/** The cap and how many photos (or 记比分) went to a model since midnight (the group's time). */
export async function aiDaily(env: Env, at = new Date(), what: AiCount = "photo"): Promise<AiDaily> {
  const since = localToUtc(toLocal(at, zoneOf(env)).date, "00:00", zoneOf(env));
  const [cap, row] = await Promise.all([
    aiDailyCap(env),
    env.DB.prepare("SELECT COUNT(DISTINCT request) AS n FROM ai_usage WHERE use = ? AND created_at >= ?")
      .bind(what, since)
      .first<{ n: number }>(),
  ]);
  return { cap, used: row?.n ?? 0 };
}

/** Before a photo goes to a model: refused once the site has used up the day (the form still works by hand). */
export async function assertAiBudget(env: Env, what: "photo" | "scores" | "query" = "photo"): Promise<void> {
  const { cap, used } = await aiDaily(env, new Date(), what);
  if (what === "query") {
    if (cap === 0) throw badRequest("这个群的 AI 已经关闭，查不了");
    if (used >= cap) throw badRequest(`今天查数据的次数已经用完（每天最多 ${cap} 次），明天再查`);
    return;
  }
  if (cap === 0) throw badRequest("这个群的 AI 识别已经关闭，请手动填写");
  if (what === "scores" && used >= cap)
    throw badRequest(`今天的 AI 记比分已经用完（每天最多 ${cap} 次），请手动填写，明天再用`);
  if (env.SITE_SETTINGS && used >= cap)
    throw badRequest(`今天这个群的 AI 识别已经用完（每天最多 ${cap} 张），请手动填写，明天再用`);
  if (used >= cap) throw badRequest(`今天全站的 AI 识别已经用完（每天最多 ${cap} 次），请手动填写，明天再用`);
}

export interface AiRequest {
  text: string;
  /** A JPEG, base64. */
  image?: string;
  /** JSON Schema of the answer: an object, every property required, no others. */
  schema: Record<string, unknown>;
  maxTokens: number;
}

/** What a call used, as Azure reports it. */
interface Tokens {
  input: number;
  output: number;
}

interface Reader {
  name: string;
  /** Whose servers answer: once a call to one times out or can't connect, the rest of its readers are skipped. */
  provider: AiProvider;
  choice: AiChoice;
  /** `spent` hears the tokens as soon as Azure reports them, also when the answer can't be used. */
  read: (req: AiRequest, spent: (t: Tokens) => void) => Promise<unknown>;
}

const isClaude = (model: string) => model.startsWith("claude-");

/**
 * A Claude model through the Anthropic Messages API: Foundry's on Azure, or Claude Platform's.
 * On Claude Platform a model that declines for policy reasons is retried server-side on its
 * default fallback model (Foundry doesn't offer that).
 */
function claudeReader(provider: Reader["provider"], client: Anthropic, model: string, effort: AiEffort): Reader {
  return {
    name: `${provider === "azure" ? "azure" : "claude platform"} ${model}`,
    provider,
    choice: { provider, model, effort },
    async read(req, spent) {
      const params = {
        model,
        max_tokens: req.maxTokens,
        messages: [
          {
            role: "user" as const,
            content: [
              ...(req.image
                ? [
                    {
                      type: "image" as const,
                      source: { type: "base64" as const, media_type: "image/jpeg" as const, data: req.image },
                    },
                  ]
                : []),
              { type: "text" as const, text: req.text },
            ],
          },
        ],
        output_config: { effort, format: { type: "json_schema" as const, schema: req.schema } },
      };
      const response =
        provider === "claude"
          ? await client.beta.messages.create({
              ...params,
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default",
            })
          : await client.messages.create(params);
      spent({ input: response.usage.input_tokens, output: response.usage.output_tokens });
      if (response.stop_reason !== "end_turn") throw new Error(`stopped with ${response.stop_reason}`);
      return JSON.parse(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
    },
  };
}

/** How a non-Claude deployment takes a request: learnt on its first call, kept while the Worker runs. */
type OpenAiShape = "responses" | "chat" | "chat-plain";
const shapes = new Map<string, OpenAiShape>();

/**
 * Azure refusing the shape of a request (a parameter, response_format or the API itself), not its
 * content: e.g. "Unsupported parameter: 'reasoning.effort' is not supported with this model." A
 * missing deployment or a bad photo is not this, and goes straight to the fallback.
 */
const refusesShape = (status: number, message: string) =>
  (status === 400 || status === 404) && /unsupported|not supported|unrecognized request argument/i.test(message);

interface Answer {
  status: number;
  message: string;
  /** The answer's text, or why a 2xx answer can't be used. */
  text?: string;
  unusable?: string;
  usage?: Tokens;
}

async function postJson(url: string, apiKey: string, callMs: number, payload: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json" },
    signal: AbortSignal.timeout(callMs),
    body: JSON.stringify(payload),
  });
  return { res, body: (await res.json().catch(() => null)) as any };
}

/** GPT, Grok…: the Responses API, with effort and a strict schema. */
async function viaResponses(
  apiKey: string,
  model: string,
  effort: AiEffort,
  callMs: number,
  req: AiRequest,
): Promise<Answer> {
  const { res, body } = await postJson(`${AZURE_HOST}/openai/v1/responses`, apiKey, callMs, {
    model,
    max_output_tokens: req.maxTokens,
    reasoning: { effort },
    input: [
      {
        role: "user",
        content: [
          ...(req.image ? [{ type: "input_image", image_url: `data:image/jpeg;base64,${req.image}` }] : []),
          { type: "input_text", text: req.text },
        ],
      },
    ],
    text: { format: { type: "json_schema", name: "answer", schema: req.schema, strict: true } },
  });
  const usage = body?.usage && { input: body.usage.input_tokens ?? 0, output: body.usage.output_tokens ?? 0 };
  const message = `${body?.error?.message ?? ""}`;
  if (!res.ok) return { status: res.status, message, usage };
  if (body?.status !== "completed") return { status: res.status, message, usage, unusable: `status ${body?.status}` };
  const text = ((body.output ?? []) as { type: string; content?: { type: string; text?: string }[] }[])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
  return { status: res.status, message, text, usage };
}

/**
 * Kimi, DeepSeek…: Chat Completions, which these take where Responses refuses `reasoning.effort`
 * (tested on Ke Li's photos 2026-11-18). No effort: they have none to set. "chat-plain" is for a
 * model that won't take a schema either: the schema goes into the prompt instead.
 */
async function viaChat(apiKey: string, model: string, plain: boolean, callMs: number, req: AiRequest): Promise<Answer> {
  const text = plain
    ? `${req.text}\n\nAnswer with only a JSON object matching this JSON Schema, nothing else: ${JSON.stringify(req.schema)}`
    : req.text;
  const { res, body } = await postJson(`${AZURE_HOST}/openai/v1/chat/completions`, apiKey, callMs, {
    model,
    max_tokens: req.maxTokens,
    messages: [
      {
        role: "user",
        content: [
          ...(req.image ? [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${req.image}` } }] : []),
          { type: "text", text },
        ],
      },
    ],
    ...(plain
      ? {}
      : {
          response_format: { type: "json_schema", json_schema: { name: "answer", schema: req.schema, strict: true } },
        }),
  });
  const usage = body?.usage && { input: body.usage.prompt_tokens ?? 0, output: body.usage.completion_tokens ?? 0 };
  const message = `${body?.error?.message ?? ""}`;
  if (!res.ok) return { status: res.status, message, usage };
  const choice = body?.choices?.[0];
  if (choice?.finish_reason !== "stop")
    return { status: res.status, message, usage, unusable: `finished with ${choice?.finish_reason}` };
  return { status: res.status, message, text: `${choice?.message?.content ?? ""}`, usage };
}

/** The answer's JSON, also when a model wraps it in a ```json fence or a sentence. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < start) throw err;
    return JSON.parse(text.slice(start, end + 1));
  }
}

function openAiReader(apiKey: string, model: string, effort: AiEffort, callMs: number): Reader {
  return {
    name: `azure ${model}`,
    provider: "azure",
    choice: { provider: "azure", model, effort },
    async read(req, spent) {
      // Shape refusals come back within a second, so the tries fit in about one call's time.
      const total: Tokens = { input: 0, output: 0 };
      const order: OpenAiShape[] = ["responses", "chat", "chat-plain"];
      for (const shape of order.slice(order.indexOf(shapes.get(model) ?? "responses"))) {
        const a =
          shape === "responses"
            ? await viaResponses(apiKey, model, effort, callMs, req)
            : await viaChat(apiKey, model, shape === "chat-plain", callMs, req);
        if (a.usage) {
          total.input += a.usage.input;
          total.output += a.usage.output;
          spent({ ...total });
        }
        if (a.status >= 200 && a.status < 300) {
          shapes.set(model, shape);
          if (a.unusable) throw new Error(a.unusable);
          return parseJson(a.text ?? "");
        }
        if (!refusesShape(a.status, a.message)) throw new Error(`HTTP ${a.status} ${a.message}`);
        console.log(`ai ${model}: ${shape} refused (${a.status} ${a.message}), trying the next way`);
      }
      throw new Error(`${model}: no request shape accepted`);
    },
  };
}

/** Per call: the 首选 and the 备选 together stay under a minute and a half of 识别中…. */
const CALL_MS = 45_000;

/** How a call may differ from the use's pick in 设置. */
export interface AiOptions {
  /** The event the call is for, in ai_usage. */
  eventId?: number;
  /** The call's id in ai_usage, when the caller wants to find its rows (aiRequestCost). */
  request?: string;
  /** Asked with this effort whatever 设置 says (the model stays the pick): 球场图 is read once and with care. */
  effort?: AiEffort;
  /** What it is written down and counted as, when not `use` itself. */
  countAs?: AiCount;
  /** How long each reader may take, when more than the usual 45 seconds. */
  callMs?: number;
}

/**
 * Who to ask, in order: the 首选, then the 备选 (unless it is the same). A pick whose provider has
 * no key is left out.
 */
async function readers(env: Env, use: AiUse, opts: AiOptions): Promise<Reader[]> {
  const azureKey = env.AZURE_FOUNDRY_API_KEY;
  const claudeKey = env.ANTHROPIC_API_KEY;
  if (!azureKey && !claudeKey) return [];
  // No retry inside a call: the backup is the retry.
  const callMs = opts.callMs ?? CALL_MS;
  const { primary, backup } = (await aiChoices(env))[use];
  const order = [primary, backup].filter(
    (c, i) =>
      (c.provider === "azure" ? azureKey : claudeKey && isClaude(c.model)) &&
      !(i === 1 && c.provider === primary.provider && c.model === primary.model),
  );
  // SDK 1.x sends a key as `Authorization: Bearer`; Foundry's Anthropic endpoint takes its key in X-Api-Key,
  // so the Azure client keeps sending it there and nothing in Authorization.
  const azure =
    azureKey &&
    new Anthropic({
      apiKey: azureKey,
      baseURL: `${AZURE_HOST}/anthropic`,
      defaultHeaders: { "X-Api-Key": azureKey, Authorization: null },
      timeout: callMs,
      maxRetries: 0,
    });
  const platform = claudeKey && new Anthropic({ apiKey: claudeKey, timeout: callMs, maxRetries: 0 });
  return order.map((c) => {
    const effort = opts.effort ?? c.effort;
    if (c.provider === "claude") return claudeReader("claude", platform as Anthropic, c.model, effort);
    return isClaude(c.model)
      ? claudeReader("azure", azure as Anthropic, c.model, effort)
      : openAiReader(azureKey as string, c.model, effort, callMs);
  });
}

export const aiEnabled = (env: Env) => !!env.AZURE_FOUNDRY_API_KEY || !!env.ANTHROPIC_API_KEY;

/** A call that never got an answer: the provider is likely down, so its other readers would only wait too. */
const unreachable = (err: unknown) =>
  err instanceof Anthropic.APIConnectionError ||
  err instanceof TypeError ||
  ["TimeoutError", "AbortError"].includes((err as { name?: unknown } | null)?.name as string);

/**
 * The first answer any reader gives, parsed; undefined when none could (each failure logged).
 * Every call is written to ai_usage with its tokens (拍照登记用量), under `eventId` when given.
 */
export async function askAi(env: Env, use: AiUse, req: AiRequest, opts: AiOptions = {}): Promise<unknown> {
  const request = opts.request ?? crypto.randomUUID();
  const list = await readers(env, use, opts);
  const down = new Set<Reader["provider"]>();
  for (const [i, r] of list.entries()) {
    if (down.has(r.provider)) continue;
    let tokens: Tokens = { input: 0, output: 0 };
    const spent = (t: Tokens) => {
      tokens = t;
    };
    // A call that times out or errors before Azure reports usage is written with 0 tokens.
    const log = (ok: boolean) =>
      logUsage(env, {
        request,
        use: opts.countAs ?? use,
        eventId: opts.eventId,
        choice: r.choice,
        fallback: i > 0,
        tokens,
        ok,
      });
    try {
      const answer = await r.read(req, spent);
      await log(true);
      return answer;
    } catch (err) {
      if (unreachable(err)) down.add(r.provider);
      console.error(
        `ai ${use} (${r.name}):`,
        err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err instanceof Error ? err.message : err,
      );
      await log(false);
    }
  }
  return undefined;
}

/** The prices the money is worked out with: the website's own where it sets them (全站设置 › 模型单价). */
export async function aiPrices(env: Env): Promise<AiPrices | undefined> {
  return env.SITE_SETTINGS ? sitePrices((await env.SITE_SETTINGS()).values) : undefined;
}

/** What one askAi call is estimated to have cost in US$, the fallback's part too; null when a model has no price. */
export async function aiRequestCost(env: Env, request: string): Promise<number | null> {
  const { results } = await env.DB.prepare("SELECT model, input_tokens, output_tokens FROM ai_usage WHERE request = ?")
    .bind(request)
    .all<{ model: string; input_tokens: number; output_tokens: number }>();
  const prices = await aiPrices(env);
  let total = 0;
  for (const r of results) {
    const cost = aiCost(r.model, r.input_tokens, r.output_tokens, prices);
    if (cost === null) return null;
    total += cost;
  }
  return total;
}

/** One call into ai_usage; a failure to write it is logged and never fails the call itself. */
async function logUsage(
  env: Env,
  u: {
    request: string;
    use: AiCount;
    eventId?: number;
    choice: AiChoice;
    fallback: boolean;
    tokens: Tokens;
    ok: boolean;
  },
) {
  try {
    await env.DB.prepare(
      `INSERT INTO ai_usage (request, use, event_id, model, effort, fallback, input_tokens, output_tokens, ok, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        u.request,
        u.use,
        u.eventId ?? null,
        u.choice.model,
        u.choice.effort,
        u.fallback ? 1 : 0,
        u.tokens.input,
        u.tokens.output,
        u.ok ? 1 : 0,
        new Date().toISOString(),
      )
      .run();
  } catch (err) {
    console.error("ai usage not saved:", err instanceof Error ? err.message : err);
  }
}

/** 拍照登记用量 for the admin event page; null when nobody has sent a photo. */
export async function photoUsage(env: Env, eventId: number): Promise<PhotoUsage | null> {
  const [totalsRes, byModel] = await env.DB.batch([
    env.DB.prepare(
      `SELECT COUNT(*) AS photos, COALESCE(SUM(ok = 0), 0) AS failed FROM
         (SELECT request, MAX(ok) AS ok FROM ai_usage WHERE event_id = ? AND use = 'photo' GROUP BY request)`,
    ).bind(eventId),
    env.DB.prepare(
      `SELECT model, effort, fallback, COUNT(*) AS calls, SUM(input_tokens) AS input, SUM(output_tokens) AS output
         FROM ai_usage WHERE event_id = ? AND use = 'photo'
         GROUP BY model, effort, fallback ORDER BY fallback, calls DESC, model`,
    ).bind(eventId),
  ]);
  const totals = totalsRes!.results[0] as { photos: number; failed: number } | undefined;
  if (!totals?.photos) return null;
  const prices = await aiPrices(env);
  const results = byModel!.results as {
    model: string;
    effort: string;
    fallback: number;
    calls: number;
    input: number;
    output: number;
  }[];
  const rows = results.map((r) => ({
    model: r.model,
    effort: r.effort,
    fallback: r.fallback === 1,
    calls: r.calls,
    input: r.input,
    output: r.output,
    cost: aiCost(r.model, r.input, r.output, prices),
  }));
  return {
    photos: totals.photos,
    failed: totals.failed,
    tokens: rows.reduce((n, r) => n + r.input + r.output, 0),
    cost: rows.some((r) => r.cost !== null) ? rows.reduce((n, r) => n + (r.cost ?? 0), 0) : null,
    rows,
    ...(prices && {
      prices: Object.fromEntries(rows.flatMap((r) => (prices[r.model] ? [[r.model, prices[r.model]!]] : []))),
    }),
  };
}
