import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { encryptToken } from "../src/worker/lib/crypto";
import { setUpAdmin } from "./helpers";

/** What the database holds after TOKEN_KEY was replaced: values encrypted under another key. */
const underOldKey = () => encryptToken("some-old-secret", "the-key-that-was-lost");

describe("after TOKEN_KEY was replaced", () => {
  it("the Sheets card still loads and asks for a new key", async () => {
    const ctx = await setUpAdmin();
    await ctx.admin.call(`${ctx.base}/sheets/enable`, {});
    await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'export_key_enc'")
      .bind(await underOldKey())
      .run();
    const lost = await ctx.admin.call(`${ctx.base}/sheets`);
    expect(lost).toMatchObject({ status: 200, data: { enabled: true, script: null, keyLost: true } });
    expect((await ctx.admin.call(`${ctx.base}/sheets/enable`, {})).status).toBe(200);
    expect((await ctx.admin.call(`${ctx.base}/sheets`)).data).toMatchObject({ keyLost: false });
    expect((await ctx.admin.call(`${ctx.base}/sheets`)).data.script).toContain("const KEY");
  });
});
