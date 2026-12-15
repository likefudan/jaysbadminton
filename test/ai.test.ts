import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askAi, azureDeployments } from "../src/worker/ai";
import worker from "../src/worker/index";
import { describeChanges } from "../src/worker/releaseNotice";
import { ORIGIN, setUpAdmin } from "./helpers";

/** 设置 → AI 模型: each use runs on the model picked from what is deployed on Azure. */

const HOST = "https://happy-badminton-jay-main-1.openai.azure.com";
const AZURE = { ...env, AZURE_FOUNDRY_API_KEY: "azure-key" };
const SCHEMA = {
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
};

interface Call {
  url: string;
  key: string | null;
  body: any;
}

/** The key a request carries: Azure's in api-key or X-Api-Key, Claude Platform's as a bearer token, never both. */
function sentKey(req: Request): string | null {
  const keys = [
    req.headers.get("api-key"),
    req.headers.get("x-api-key"),
    req.headers.get("authorization")?.replace(/^Bearer /, "") ?? null,
  ].filter((k) => k !== null);
  if (keys.length > 1) throw new Error(`more than one key header on ${req.url}`);
  // Foundry reads its key from api-key or X-Api-Key, not from Authorization.
  if (req.url.startsWith(HOST) && req.headers.has("authorization")) throw new Error(`bearer key sent to ${req.url}`);
  return keys[0] ?? null;
}

/** Azure answering `answer`; the models in `down` fail. */
function models(answer: object, down: string[] = []) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    const body = (req.method === "POST" ? await req.json() : null) as any;
    calls.push({ url: req.url, key: sentKey(req), body });
    if (body && down.includes(body.model)) return Response.json({ error: { message: "down" } }, { status: 500 });
    if (req.url.startsWith(`${HOST}/openai/deployments`))
      return Response.json({
        data: [
          { id: "gpt-6.1-sol", status: "succeeded" },
          { id: "claude-fable-5-1", status: "succeeded" },
          { id: "claude-haiku-5-5", status: "failed" },
        ],
      });
    if (req.url === `${HOST}/openai/v1/responses`)
      return Response.json({
        status: "completed",
        usage: { input_tokens: 40, output_tokens: 12 },
        output: [
          { type: "reasoning", content: [] },
          { type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] },
        ],
      });
    return Response.json({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: body.model,
      content: [{ type: "text", text: JSON.stringify(answer) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
    });
  });
  return calls;
}

afterEach(() => vi.restoreAllMocks());

describe("AI 模型", () => {
  it("runs on the defaults until someone picks: Fable for photos, Sonnet for release notes", async () => {
    const calls = models({ ok: true });
    expect(await askAi(AZURE, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toEqual({ ok: true });
    expect(await askAi(AZURE, "notes", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toEqual({ ok: true });
    expect(calls.map((c) => [c.url, c.key, c.body.model, c.body.output_config.effort])).toEqual([
      [`${HOST}/anthropic/v1/messages`, "azure-key", "claude-fable-5-1", "low"],
      [`${HOST}/anthropic/v1/messages`, "azure-key", "claude-sonnet-5-5", "low"],
    ]);
  });

  it("lists what is deployed, and saves a pick per use that the next call follows", async () => {
    const ctx = await setUpAdmin();
    const calls = models({ ok: true });
    expect(await azureDeployments(AZURE)).toEqual(["claude-fable-5-1", "gpt-6.1-sol"]);
    expect(calls[0]!.key).toBe("azure-key");

    const r = await ctx.admin.call(`${ctx.base}/settings`, {
      ai: { photo: { primary: { provider: "azure", model: "gpt-6.1-sol", effort: "medium" } } },
    });
    expect(r.status).toBe(200);
    const sonnet = { provider: "azure", model: "claude-sonnet-5-5", effort: "low" };
    expect((await ctx.admin.call(`${ctx.base}/settings`)).data.ai).toEqual({
      photo: { primary: { provider: "azure", model: "gpt-6.1-sol", effort: "medium" }, backup: sonnet },
      notes: { primary: sonnet, backup: sonnet },
    });

    // GPT goes through the Responses API, with the photo as an image and the schema strict.
    calls.length = 0;
    expect(await askAi(AZURE, "photo", { text: "read", image: "AAAA", schema: SCHEMA, maxTokens: 100 })).toEqual({
      ok: true,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`${HOST}/openai/v1/responses`);
    expect(calls[0]!.key).toBe("azure-key");
    expect(calls[0]!.body).toMatchObject({
      model: "gpt-6.1-sol",
      reasoning: { effort: "medium" },
      text: { format: { type: "json_schema", strict: true, schema: SCHEMA } },
      input: [
        {
          role: "user",
          content: [
            { type: "input_image", image_url: "data:image/jpeg;base64,AAAA" },
            { type: "input_text", text: "read" },
          ],
        },
      ],
    });

    // Bad picks are refused: Claude Platform only has Claude models.
    for (const bad of [
      { provider: "azure", model: "../x", effort: "low" },
      { provider: "azure", model: "gpt-6.1-sol", effort: "max" },
      { provider: "openai", model: "gpt-6.1-sol", effort: "low" },
      { provider: "claude", model: "gpt-6.1-sol", effort: "low" },
    ])
      expect((await ctx.admin.call(`${ctx.base}/settings`, { ai: { notes: { backup: bad } } })).status).toBe(400);
  });

  it("falls back to the 备选 (Sonnet on Azure until changed) when the 首选 fails, and gives up when that fails too", async () => {
    let calls = models({ ok: true }, ["claude-fable-5-1"]);
    expect(await askAi(AZURE, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toEqual({ ok: true });
    expect(calls.map((c) => [c.url, c.body.model])).toEqual([
      [`${HOST}/anthropic/v1/messages`, "claude-fable-5-1"],
      [`${HOST}/anthropic/v1/messages`, "claude-sonnet-5-5"],
    ]);
    vi.restoreAllMocks();
    calls = models({ ok: true }, ["claude-fable-5-1", "claude-sonnet-5-5"]);
    expect(await askAi(AZURE, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toBeUndefined();
    // 首选 and 备选 the same: asked once.
    vi.restoreAllMocks();
    calls = models({ ok: true }, ["claude-sonnet-5-5"]);
    expect(await askAi(AZURE, "notes", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("runs the 首选 and the 备选 each on Azure or Claude Platform, as picked in 设置", async () => {
    const ctx = await setUpAdmin();
    const BOTH = { ...AZURE, ANTHROPIC_API_KEY: "claude-key" };
    const PLATFORM = "https://api.anthropic.com/v1/messages";
    // 首选 on Azure, 备选 on Claude Platform.
    await ctx.admin.call(`${ctx.base}/settings`, {
      ai: { photo: { backup: { provider: "claude", model: "claude-fable-5-2", effort: "medium" } } },
    });
    let calls = models({ ok: true }, ["claude-fable-5-1"]);
    expect(await askAi(BOTH, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toEqual({ ok: true });
    expect(calls.map((c) => [c.url, c.key, c.body.model])).toEqual([
      [`${HOST}/anthropic/v1/messages`, "azure-key", "claude-fable-5-1"],
      [PLATFORM, "claude-key", "claude-fable-5-2"],
    ]);
    // Claude Platform with its server-side refusal fallback; Azure without (Foundry has none).
    expect(calls[1]!.body).toMatchObject({ fallbacks: "default", output_config: { effort: "medium" } });
    expect(calls[0]!.body.fallbacks).toBeUndefined();

    // 首选 on Claude Platform: no Azure key needed, and a 备选 on Azure is left out without one.
    await ctx.admin.call(`${ctx.base}/settings`, {
      ai: {
        notes: {
          primary: { provider: "claude", model: "claude-opus-5-5", effort: "high" },
          backup: { provider: "azure", model: "claude-sonnet-5-5", effort: "low" },
        },
      },
    });
    vi.restoreAllMocks();
    calls = models({ ok: true }, ["claude-opus-5-5"]);
    expect(
      await askAi({ ...env, ANTHROPIC_API_KEY: "claude-key" }, "notes", { text: "hi", schema: SCHEMA, maxTokens: 100 }),
    ).toBeUndefined();
    expect(calls.map((c) => [c.url, c.key, c.body.model, c.body.output_config.effort])).toEqual([
      [PLATFORM, "claude-key", "claude-opus-5-5", "high"],
    ]);
  });

  it("doesn't wait for the 备选 on a provider that didn't answer the 首选 at all", async () => {
    const seen: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const body = (await new Request(input, init).json()) as any;
      seen.push(body.model);
      throw new TypeError("Network connection lost.");
    });
    expect(await askAi(AZURE, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 })).toBeUndefined();
    expect(seen).toEqual(["claude-fable-5-1"]);
  });

  it("writes each call and its tokens to ai_usage, the failed pick too", async () => {
    models({ ok: true }, ["claude-fable-5-1"]);
    await askAi(AZURE, "photo", { text: "hi", schema: SCHEMA, maxTokens: 100 });
    const { results } = await env.DB.prepare(
      "SELECT request, use, event_id, model, effort, fallback, input_tokens, output_tokens, ok FROM ai_usage ORDER BY id",
    ).all<any>();
    expect(results.map(({ request, ...r }) => r)).toEqual([
      // Azure's 500 says nothing about tokens.
      {
        use: "photo",
        event_id: null,
        model: "claude-fable-5-1",
        effort: "low",
        fallback: 0,
        input_tokens: 0,
        output_tokens: 0,
        ok: 0,
      },
      {
        use: "photo",
        event_id: null,
        model: "claude-sonnet-5-5",
        effort: "low",
        fallback: 1,
        input_tokens: 10,
        output_tokens: 5,
        ok: 1,
      },
    ]);
    expect(results[0].request).toBe(results[1].request);
  });

  it("writes release notes with the model picked for them", async () => {
    await env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES ('ai_notes_model', 'gpt-6.1-sol'), ('ai_notes_effort', 'low')",
    ).run();
    const calls = models({ simplified: ["新功能"], traditional: ["新功能"], english: ["New"] });
    expect(await describeChanges(AZURE, ["改动"])).toEqual({
      "zh-CN": ["新功能"],
      "zh-TW": ["新功能"],
      en: ["New"],
      more: 0,
    });
    expect(calls.map((c) => [c.url, c.body.model])).toEqual([[`${HOST}/openai/v1/responses`, "gpt-6.1-sol"]]);
    // The Responses API's usage is kept too.
    expect(await env.DB.prepare("SELECT use, model, input_tokens, output_tokens, ok FROM ai_usage").first()).toEqual({
      use: "notes",
      model: "gpt-6.1-sol",
      input_tokens: 40,
      output_tokens: 12,
      ok: 1,
    });
  });

  it("calls Kimi, DeepSeek and others that refuse the Responses API through Chat Completions", async () => {
    await env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES ('ai_photo_model', 'Kimi-K3.1-Pro'), ('ai_photo_effort', 'high')",
    ).run();
    const calls: Call[] = [];
    // Kimi takes Chat Completions with a schema; "Plain-1" takes no schema and fences its JSON.
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = new Request(input, init);
      const body = (await req.json()) as any;
      calls.push({ url: req.url, key: req.headers.get("api-key"), body });
      if (req.url === `${HOST}/openai/v1/responses`)
        return Response.json(
          { error: { message: "Unsupported parameter: 'reasoning.effort' is not supported with this model." } },
          { status: 400 },
        );
      if (body.model === "Plain-1" && body.response_format)
        return Response.json({ error: { message: "response_format json_schema is not supported" } }, { status: 400 });
      const content = body.model === "Plain-1" ? 'Here it is:\n```json\n{"ok":true}\n```' : '{"ok":true}';
      return Response.json({
        choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
        usage: { prompt_tokens: 30, completion_tokens: 7 },
      });
    });
    const read = () => askAi(AZURE, "photo", { text: "read", image: "AAAA", schema: SCHEMA, maxTokens: 100 });
    expect(await read()).toEqual({ ok: true });
    expect(calls.map((c) => c.url)).toEqual([`${HOST}/openai/v1/responses`, `${HOST}/openai/v1/chat/completions`]);
    expect(calls[1]!.key).toBe("azure-key");
    expect(calls[1]!.body).toEqual({
      model: "Kimi-K3.1-Pro",
      max_tokens: 100,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } },
            { type: "text", text: "read" },
          ],
        },
      ],
      response_format: { type: "json_schema", json_schema: { name: "answer", schema: SCHEMA, strict: true } },
    });
    // Its tokens are kept (the refusal reported none).
    expect(await env.DB.prepare("SELECT model, input_tokens, output_tokens, ok FROM ai_usage").all()).toMatchObject({
      results: [{ model: "Kimi-K3.1-Pro", input_tokens: 30, output_tokens: 7, ok: 1 }],
    });
    // Remembered: the next photo goes straight to Chat Completions.
    calls.length = 0;
    expect(await read()).toEqual({ ok: true });
    expect(calls.map((c) => c.url)).toEqual([`${HOST}/openai/v1/chat/completions`]);

    // A model that won't take a schema gets it in the prompt, and its answer still reads when wrapped.
    await env.DB.prepare("UPDATE settings SET value = 'Plain-1' WHERE key = 'ai_photo_model'").run();
    calls.length = 0;
    expect(await read()).toEqual({ ok: true });
    expect(calls).toHaveLength(3);
    expect(calls[2]!.body.response_format).toBeUndefined();
    expect(calls[2]!.body.messages[0].content[1].text).toContain(
      "Answer with only a JSON object matching this JSON Schema",
    );
  });

  it("says when there is no key", async () => {
    const ctx = await setUpAdmin();
    models({});
    expect((await ctx.admin.call(`${ctx.base}/settings/ai-models`)).data).toEqual({
      models: [],
      ready: false,
      claudeModels: [],
      claudeReady: false,
      failed: [],
    });
  });

  it("lists Claude Platform's Claude models next to Azure's, and still shows one when the other fails", async () => {
    let claudeUp = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = new Request(input, init);
      if (req.url.startsWith(`${HOST}/openai/deployments`))
        return Response.json({ data: [{ id: "gpt-6.1-sol", status: "succeeded" }] });
      expect(req.headers.get("authorization")).toBe("Bearer claude-key");
      if (!claudeUp) return Response.json({ error: { message: "down" } }, { status: 500 });
      return Response.json({
        data: [
          {
            id: "claude-fable-5-2",
            type: "model",
            display_name: "Claude Fable 5.2",
            created_at: "2026-11-01T00:00:00Z",
          },
          {
            id: "claude-sonnet-5-5",
            type: "model",
            display_name: "Claude Sonnet 5.5",
            created_at: "2026-10-01T00:00:00Z",
          },
        ],
        has_more: false,
        first_id: "claude-fable-5-2",
        last_id: "claude-sonnet-5-5",
      });
    });
    const ctx = await setUpAdmin();
    // Through the Worker with both keys, as the admin.
    const list = async () => {
      const res = await worker.fetch(
        new Request(`${ORIGIN}${ctx.base}/settings/ai-models`, { headers: { Cookie: ctx.admin.cookie } }),
        { ...AZURE, ANTHROPIC_API_KEY: "claude-key" },
        {} as ExecutionContext,
      );
      return (await res.json()) as any;
    };
    expect(await list()).toEqual({
      models: ["gpt-6.1-sol"],
      ready: true,
      claudeModels: ["claude-fable-5-2", "claude-sonnet-5-5"],
      claudeReady: true,
      failed: [],
    });
    claudeUp = false;
    expect(await list()).toMatchObject({
      models: ["gpt-6.1-sol"],
      claudeModels: [],
      failed: ["Claude Platform"],
    });
  });
});
