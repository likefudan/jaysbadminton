import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_DEFAULTS, aiChoices, aiDailyCap, assertAiBudget } from "../src/worker/ai";
import { SHORTCUT_INSTALL_URL, SHORTCUT_VERSION } from "../src/shared/calories";
import { shortcutSetting } from "../src/worker/calories";
import { accountFor, apply, createGroup, decide, directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { budgetLevel, forgetSiteSettings, GROUP_AI_CAP_DEFAULT } from "../src/worker/siteSettings";
import { pinGiven } from "./helpers";

/** 全站设置: the AI's models and limit, set once in 管理 for every group (src/worker/siteSettings.ts). */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com" } as Env;
const db = directory(env);
let north: Env;
let south: Env;

async function signIn(email: string) {
  const raw = `session-${email}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${email}`, email)
    .run();
  await pinGiven(db, raw, email);
  return async (path: string, body?: unknown) => {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    // biome-ignore lint/suspicious/noExplicitAny: a test reads whatever came back
    return { status: res.status, data: (await res.json()) as any };
  };
}

beforeEach(async () => {
  await db.batch(
    ["site_settings", "manage_log", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
      db.prepare(`DELETE FROM ${t}`),
    ),
  );
  forgetSiteSettings();
  const made: Env[] = [];
  for (const slug of ["north", "south"]) {
    const a = await accountFor(db, { provider: "google", sub: `owner-${slug}`, email: `${slug}@x.co`, name: slug });
    await decide(db, (await apply(db, a.id, { groupName: slug, place: "x", size: "10-30", intro: "x" })).id, true, "b");
    made.push(
      await groupEnv(withStore(site), await createGroup(db, a.id, { name: slug, slug, theme: "minimal-coral" })),
    );
  }
  [north, south] = made as [Env, Env];
});
afterEach(() => vi.restoreAllMocks());

describe("全站设置", () => {
  it("gives every group the same models and limit until the 超级管理员 changes them", async () => {
    expect(await aiDailyCap(north)).toBe(GROUP_AI_CAP_DEFAULT);
    expect(await aiChoices(north)).toEqual(AI_DEFAULTS);
    // A website with one group keeps its own 设置.
    expect(await aiDailyCap(withStore(site))).toBe(200);

    const boss = await signIn("boss@example.com");
    const pick = { provider: "claude", model: "claude-sonnet-5-5", effort: "medium" };
    expect((await boss("/settings", { ai: { photo: { primary: pick } }, cap: 12, budget: 300 })).status).toBe(200);
    expect((await boss("/settings")).data).toMatchObject({
      ai: { photo: { primary: pick, backup: AI_DEFAULTS.photo.backup } },
      cap: 12,
      budget: 300,
      groups: 2,
      own: 0,
    });
    for (const g of [north, south]) {
      expect(await aiDailyCap(g)).toBe(12);
      expect((await aiChoices(g)).photo.primary).toEqual(pick);
    }
    expect((await boss("/log")).data.map((l: { what: string; detail: string }) => [l.what, l.detail])).toEqual([
      ["ai_budget", "每月 不设 → $300"],
      ["ai_cap", "每群每天 30 → 12 张"],
      ["ai_models", "拍照登记首选 Claude Platform 的 claude-sonnet-5-5（medium）"],
    ]);
    // Saved again as it is: nothing new in the record. An empty budget takes it away.
    expect((await boss("/settings", { cap: 12, budget: null })).status).toBe(200);
    expect((await boss("/settings")).data.budget).toBeNull();
    expect((await boss("/log")).data).toHaveLength(4);
  });

  it("lets one group have a limit of its own, or no AI", async () => {
    const boss = await signIn("boss@example.com");
    expect((await boss("/all/north/ai-cap", { cap: 80 })).status).toBe(200);
    expect(await aiDailyCap(north)).toBe(80);
    expect(await aiDailyCap(south)).toBe(GROUP_AI_CAP_DEFAULT);
    expect((await boss("/all/north")).data).toMatchObject({ aiCap: 80, siteCap: 30 });
    expect((await boss("/settings")).data.own).toBe(1);

    expect((await boss("/all/north/ai-cap", { cap: 0 })).status).toBe(200);
    await expect(assertAiBudget(north)).rejects.toThrow("这个群的 AI 识别已经关闭");
    await expect(assertAiBudget(south)).resolves.toBeUndefined();

    expect((await boss("/all/north/ai-cap", { cap: null })).status).toBe(200);
    expect(await aiDailyCap(north)).toBe(GROUP_AI_CAP_DEFAULT);
    expect((await boss("/log")).data[0]).toMatchObject({
      what: "group_cap",
      subject: "north",
      detail: "关掉 AI → 跟全站一样",
    });
  });

  it("is the 超级管理员's alone, and takes only what makes sense", async () => {
    const boss = await signIn("boss@example.com");
    const lily = await signIn("lily@example.com");
    await boss("/reviewers/add", { email: "lily@example.com" });
    for (const who of [lily, await signIn("north@x.co")]) {
      expect((await who("/settings")).status).toBe(403);
      expect((await who("/settings/ai-models")).status).toBe(403);
      expect((await who("/settings", { cap: 5 })).status).toBe(403);
      expect((await who("/all/north/ai-cap", { cap: 5 })).status).toBe(403);
    }
    expect((await boss("/settings", { cap: 0 })).status).toBe(400);
    expect((await boss("/settings", { cap: 1.5 })).status).toBe(400);
    expect((await boss("/settings", { budget: -1 })).status).toBe(400);
    expect(
      (await boss("/settings", { ai: { photo: { primary: { provider: "x", model: "m", effort: "low" } } } })).status,
    ).toBe(400);
    expect((await boss("/all/north/ai-cap", { cap: -1 })).status).toBe(400);
    expect((await boss("/all/nobody/ai-cap", { cap: 1 })).status).toBe(404);
    expect(await aiDailyCap(north)).toBe(GROUP_AI_CAP_DEFAULT);
  });

  it("warns at 80% of the month's budget and at all of it", () => {
    expect(budgetLevel(300, 239)).toBeNull();
    expect(budgetLevel(300, 240)).toBe("near");
    expect(budgetLevel(300, 300)).toBe("over");
    expect(budgetLevel(null, 999)).toBeNull();
    expect(budgetLevel(300, null)).toBeNull();
  });

  it("has one 卡路里 Shortcut for every group, changed in 全站设置 and not in a group's own 设置", async () => {
    const boss = await signIn("boss@example.com");
    const built = { url: SHORTCUT_INSTALL_URL, version: SHORTCUT_VERSION };
    expect((await boss("/settings")).data.shortcut).toEqual(built);
    expect(await shortcutSetting(north)).toEqual(built);
    const next = { url: `https://www.icloud.com/shortcuts/${"ab12".repeat(8)}`, version: SHORTCUT_VERSION + 1 };
    for (const wrong of [{ ...next, url: "https://example.com/x" }, { ...next, version: 0 }, { url: next.url }, null])
      expect((await boss("/settings", { shortcut: wrong })).status, JSON.stringify(wrong)).toBe(400);
    expect((await boss("/settings", { shortcut: next })).status).toBe(200);
    expect((await boss("/settings")).data.shortcut).toEqual(next);
    for (const g of [north, south]) expect(await shortcutSetting(g)).toEqual(next);
    expect((await boss("/log")).data[0]).toMatchObject({ what: "shortcut" });
    // What a group saved for itself before no longer counts, and a website with one group keeps its own.
    await north.DB.prepare(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('calorie_shortcut_version', '99')",
    ).run();
    expect(await shortcutSetting(north)).toEqual(next);
    expect(await shortcutSetting(withStore(site))).toEqual(built);
  });
});
