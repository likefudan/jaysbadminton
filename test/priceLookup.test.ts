import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_DEFAULTS } from "../src/worker/ai";
import { lookUpPrice } from "../src/worker/priceLookup";
import { priceList, readPrices } from "../src/worker/siteSettings";

/** 模型单价 › 自动填写: one model's price from the web, only when it was really read on a page found there. */

const HOST = "https://happy-badminton-jay-main-1.openai.azure.com";
const KEYS = { ...env, ANTHROPIC_API_KEY: "claude-key", AZURE_FOUNDRY_API_KEY: "azure-key" };
const PAGE = "https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/";

interface Said {
  text: string;
  /** Pages the search returned. */
  results?: string[];
  searches?: number;
  stop?: string;
}
/** Claude Platform answering each call with the next of `said`; Azure lists one deployment. */
function platform(...said: Said[]) {
  const bodies: any[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    if (req.url.startsWith(`${HOST}/openai/deployments`))
      return Response.json({ data: [{ id: "gpt-main", model: "gpt-6.2-astra", status: "succeeded" }] });
    if (
      req.url !== "https://api.anthropic.com/v1/messages?beta=true" &&
      req.url !== "https://api.anthropic.com/v1/messages"
    )
      throw new Error(`unexpected ${req.url}`);
    bodies.push(await req.json());
    const s = said[Math.min(bodies.length, said.length) - 1]!;
    return Response.json({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-6",
      stop_reason: s.stop ?? "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10, server_tool_use: { web_search_requests: s.searches ?? 1 } },
      content: [
        { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "price" } },
        {
          type: "web_search_tool_result",
          tool_use_id: "srvtoolu_1",
          content: (s.results ?? []).map((url) => ({
            type: "web_search_result",
            url,
            title: "Pricing",
            encrypted_content: "x",
            page_age: null,
          })),
        },
        { type: "text", text: s.text },
      ],
    });
  });
  return bodies;
}
const found = (input: number, output: number, source = PAGE) =>
  `It costs that.\n${JSON.stringify({ found: true, input, output, source })}`;

afterEach(() => vi.restoreAllMocks());

describe("模型单价 › 自动填写", () => {
  it("gives the price read on a page the search returned, asking for the model behind an Azure deployment", async () => {
    const bodies = platform({ text: found(1.25, 10), results: [PAGE] });
    expect(await lookUpPrice(KEYS, "azure", "gpt-main", AI_DEFAULTS)).toEqual({
      input: 1.25,
      output: 10,
      source: PAGE,
    });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].tools).toEqual([
      { type: "web_search_20260318", name: "web_search", max_uses: 4, allowed_callers: ["direct"] },
    ]);
    expect(bodies[0].messages[0].content).toContain('"gpt-6.2-astra" (deployed under the name "gpt-main")');
    expect(bodies[0].messages[0].content).toContain("Microsoft Azure");
  });

  it("looks with a model picked on Claude Platform, and takes a paused turn up again", async () => {
    const picks = {
      ...AI_DEFAULTS,
      notes: {
        ...AI_DEFAULTS.notes,
        backup: { provider: "claude" as const, model: "claude-opus-5-6", effort: "low" as const },
      },
    };
    const page = "https://platform.claude.com/docs/en/about-claude/pricing";
    const bodies = platform(
      { text: "", stop: "pause_turn", results: [page] },
      { text: found(2, 10, page), searches: 0 },
    );
    expect(await lookUpPrice(KEYS, "claude", "claude-sonnet-5-6", picks)).toEqual({
      input: 2,
      output: 10,
      source: page,
    });
    expect(bodies.map((b) => [b.model, b.messages.length])).toEqual([
      ["claude-opus-5-6", 1],
      ["claude-opus-5-6", 2],
    ]);
  });

  it("refuses a price that was not read on a page of this search", async () => {
    const refused = async (...said: Said[]) => {
      vi.restoreAllMocks();
      platform(...said);
      return lookUpPrice(KEYS, "claude", "claude-sonnet-5-6", AI_DEFAULTS).then(
        () => "given",
        (e) => e.code,
      );
    };
    // From memory: no search made, or a page the search never returned.
    expect(await refused({ text: found(2, 10), searches: 0, results: [] })).toBe("price_not_found");
    expect(await refused({ text: found(2, 10, "https://example.com/prices"), results: [PAGE] })).toBe(
      "price_not_found",
    );
    expect(await refused({ text: '{"found":false}', results: [PAGE] })).toBe("price_not_found");
    expect(await refused({ text: "About $2.", results: [PAGE] })).toBe("price_not_found");
    expect(await refused({ text: found(-1, 10), results: [PAGE] })).toBe("price_not_found");
    expect(await refused({ text: found(2, 10), results: [PAGE], stop: "refusal" })).toBe("price_lookup_failed");
    // Another page of the same website is fine.
    expect(await refused({ text: found(2, 10, "https://azure.microsoft.com/pricing/x"), results: [PAGE] })).toBe(
      "given",
    );
  });

  it("needs Claude Platform's key", async () => {
    const bodies = platform({ text: found(2, 10), results: [PAGE] });
    await expect(
      lookUpPrice({ ...KEYS, ANTHROPIC_API_KEY: undefined }, "azure", "gpt-main", AI_DEFAULTS),
    ).rejects.toThrow("自动填写要用 Claude Platform 的密钥");
    expect(bodies).toHaveLength(0);
  });

  it("keeps the page a price was read on with the site's own price", () => {
    const { value } = readPrices([
      { model: "gpt-main", input: 1.25, output: 10, source: PAGE },
      { model: "grok-5", input: 3, output: 15 },
    ]);
    const list = priceList({ ai_prices: value });
    expect(list.find((p) => p.model === "gpt-main")).toEqual({
      model: "gpt-main",
      input: 1.25,
      output: 10,
      own: true,
      source: PAGE,
      list: null,
    });
    expect(list.find((p) => p.model === "grok-5")).not.toHaveProperty("source");
    expect(() => readPrices([{ model: "gpt-main", input: 1, output: 1, source: "javascript:alert(1)" }])).toThrow();
  });
});
