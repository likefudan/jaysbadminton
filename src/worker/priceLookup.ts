import Anthropic from "@anthropic-ai/sdk";
import { AI_SLOTS, AI_USES, type AiPicks, type AiProvider, type AiUse } from "../shared/ai";
import type { PriceFound } from "../shared/types";
import { azureDeployedAs, MODEL_RE } from "./ai";
import type { Env } from "./env";
import { badRequest, HttpError } from "./http";
import { PRICE_MAX } from "./siteSettings";

/*
 * 模型单价 › 自动填写 (Ke Li 2027-01-01): one model's public price, looked up on the web for the row whose
 * button was pressed, and only put in that row's boxes: nothing is saved until 保存, so a price typed by
 * hand is never written over by a look-up of another model. Claude Platform does the looking, with its
 * web search tool, for the models of both platforms (Azure's API has no search we can count on). A price
 * counts only when a search was made and the page it is said to be from is one the search returned.
 */

/** The model that looks when none of the picks runs on Claude Platform. */
const LOOKER = "claude-sonnet-5-6";
const SEARCHES = 4;
/** A turn the server paused (its own loop's limit) is taken up again this many times. */
const RESUMES = 2;

const WHERE: Record<AiProvider, string> = {
  azure:
    "Microsoft Azure (Azure AI Foundry Models / Azure OpenAI), pay-as-you-go, Global Standard deployment where there are several",
  claude: "the Claude API of Anthropic (Claude Platform)",
};

function prompt(provider: AiProvider, model: string, deployedAs: string | null) {
  const named =
    deployedAs && deployedAs !== model
      ? `the model "${deployedAs}" (deployed under the name "${model}")`
      : `the model "${model}" (an API or deployment name, which may carry a version)`;
  return [
    `Search the web for the current public list price of ${named} on ${WHERE[provider]}.`,
    "Wanted: US dollars per 1 million tokens, for standard input and for standard output (not cached, not batch, not long-context, not fast mode).",
    "Prefer the provider's own pricing page. Do not answer from memory: give only numbers you read on a page this search returned, for exactly this model and not a sibling of it.",
    'End your answer with one line of JSON and nothing after it: {"found":true,"input":<number>,"output":<number>,"source":"<the URL of the page the numbers are on>"}, or {"found":false} when no page shows this model\'s price.',
  ].join("\n");
}

const sameHost = (a: string, b: string) => {
  try {
    return new URL(a).host.replace(/^www\./, "") === new URL(b).host.replace(/^www\./, "");
  } catch {
    return false;
  }
};

/** The last {...} of the answer, as the prompt asks for it. */
function lastJson(text: string): Record<string, unknown> | null {
  const from = text.lastIndexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    const o = JSON.parse(text.slice(from, to + 1));
    return o && typeof o === "object" ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const NOT_FOUND = "没有查到这个模型的公开价，请自己填";

export async function lookUpPrice(
  env: Env,
  provider: AiProvider,
  model: string,
  picks: Record<AiUse, AiPicks>,
): Promise<PriceFound> {
  if (!MODEL_RE.test(model)) throw badRequest("请选择模型");
  if (!env.ANTHROPIC_API_KEY) throw badRequest("自动填写要用 Claude Platform 的密钥，这个网站还没有设置");
  const looker =
    AI_USES.flatMap((u) => AI_SLOTS.map((s) => picks[u][s])).find((c) => c.provider === "claude")?.model ?? LOOKER;
  const deployedAs = provider === "azure" ? await azureDeployedAs(env, model).catch(() => null) : null;
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 90_000, maxRetries: 0 });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt(provider, model, deployedAs) }];
  const seen: string[] = [];
  let searches = 0;
  let text = "";
  try {
    for (let turn = 0; turn <= RESUMES; turn++) {
      const response = await client.beta.messages.create({
        model: looker,
        max_tokens: 4000,
        messages,
        output_config: { effort: "low" },
        // Called directly, so that each result comes back as a block whose URLs can be checked.
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: SEARCHES, allowed_callers: ["direct"] }],
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      searches += response.usage.server_tool_use?.web_search_requests ?? 0;
      text = "";
      for (const b of response.content) {
        if (b.type === "text") text += b.text;
        else if (b.type === "web_search_tool_result" && Array.isArray(b.content))
          for (const r of b.content) seen.push(r.url);
      }
      if (response.stop_reason !== "pause_turn") {
        if (response.stop_reason !== "end_turn") throw new Error(`stopped with ${response.stop_reason}`);
        break;
      }
      messages.push({ role: "assistant", content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
    }
  } catch (err) {
    console.error(`price look-up (${model}):`, err instanceof Error ? err.message : err);
    throw new HttpError(502, "price_lookup_failed", "这次没有查成，请稍后再试，或者自己填");
  }
  const said = lastJson(text);
  const { input, output, source } = said ?? {};
  const amount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= PRICE_MAX;
  if (
    said?.found !== true ||
    !amount(input) ||
    !amount(output) ||
    typeof source !== "string" ||
    !/^https:\/\/\S{1,490}$/.test(source) ||
    // Not from memory: it searched, and the page is one the search gave back.
    searches < 1 ||
    !seen.some((url) => url === source || sameHost(url, source))
  )
    throw new HttpError(404, "price_not_found", NOT_FOUND);
  return { input: Math.round(input * 10_000) / 10_000, output: Math.round(output * 10_000) / 10_000, source };
}
