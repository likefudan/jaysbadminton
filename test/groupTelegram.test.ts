import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, createGroup, decide, directory, suspendGroup } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import { saveBotToken, sendToOwner, startBinding, telegramStatus, webhookSecret } from "../src/worker/telegram";
import { ORIGIN } from "./helpers";

/** The website's bot, shared by the groups under /g/ (src/worker/telegram.ts). */
const site = withStore(env as unknown as Env);
const db = directory(env);
const groups: Record<string, Env> = {};
const LONGEST = "a-group-with-the-longest-slug1";
const OWN = `123:${"x".repeat(35)}`;

let calls: { bot: string; method: string; body: any }[] = [];
beforeEach(() => {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(String(input))!;
    calls.push({ bot: m[1]!, method: m[2]!, body: JSON.parse(String(init?.body ?? "{}")) });
    const username = m[1] === OWN ? "own_bot" : "shared_bot";
    return Response.json({ ok: true, result: { username, message_id: 1 } });
  });
});
afterEach(() => vi.restoreAllMocks());

beforeAll(async () => {
  await db.batch(
    ["telegram_chats", "applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)),
  );
  for (const slug of ["first", "other", LONGEST]) {
    const a = await accountFor(db, { provider: "google", sub: slug, email: `${slug}@x.co`, name: slug });
    const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
    await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
    groups[slug] = await groupEnv(
      site,
      await createGroup(db, a.id, { name: `<${slug.slice(0, 9)}>`, slug, theme: "minimal-coral" }),
    );
  }
});

const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => c.body.text as string);
const say = async (text: string, chat = 7) => {
  const r = await exports.default.fetch(`${ORIGIN}/api/telegram/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(site) },
    body: JSON.stringify({ message: { text, chat: { id: chat, type: "private", first_name: "Ming" } } }),
  });
  expect(r.status).toBe(200);
};
const connect = async (slug: string, chat = 7) => {
  const code = new URL(await startBinding(groups[slug]!, null)).searchParams.get("start")!;
  await say(`/start ${code}`, chat);
  return code;
};
const isConnected = async (slug: string) => (await telegramStatus(groups[slug]!, null)).connected;

describe("the website's bot, shared by the groups under /g/", () => {
  it("connects a group's Owner, with its webhook kept at the website", async () => {
    const code = await connect(LONGEST, 9);
    expect(code.length).toBeLessThanOrEqual(64);
    const hook = calls.find((c) => c.method === "setWebhook")!;
    expect(hook.body.url).toBe(`${new URL(site.SITE_ORIGIN).origin}/api/telegram/webhook`);
    expect(hook.body.secret_token).toBe(await webhookSecret(site));
    expect(await isConnected(LONGEST)).toBe(true);
    expect(await isConnected("first")).toBe(false);
    expect((await telegramStatus(site, null)).connected).toBe(false);
    // The code is spent.
    calls = [];
    await say(`/start ${code}`, 10);
    expect(sent()).toEqual([]);
  });

  it("says which group a message is from", async () => {
    await connect("first");
    await connect("other");
    calls = [];
    await sendToOwner(groups.first!, () => "hello");
    expect(sent()).toEqual(["<b>&lt;first&gt;</b>\nhello"]);
  });

  it("hands what a chat writes to that chat's groups, and to nobody else's", async () => {
    await say("管理页面");
    expect(sent().map((t) => t.split("\n")[0])).toEqual(["<b>&lt;first&gt;</b>", "<b>&lt;other&gt;</b>"]);
    expect(sent()[0]).toContain("/g/first/admin");
    calls = [];
    await say("语言");
    expect(sent()).toHaveLength(1);
    calls = [];
    await say("管理页面", 12345);
    expect(sent()).toEqual([]);
  });

  it("leaves out a stopped group", async () => {
    await suspendGroup(db, "first", true);
    await say("管理页面");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toContain("other");
    await suspendGroup(db, "first", false);
  });

  it("gives way to a bot of the group's own", async () => {
    await saveBotToken(groups.other!, OWN);
    expect(await isConnected("other")).toBe(false);
    calls = [];
    const code = new URL(await startBinding(groups.other!, null)).searchParams.get("start")!;
    expect(code).not.toContain("two_");
    const hook = calls.find((c) => c.method === "setWebhook")!;
    expect(hook.bot).toBe(OWN);
    expect(hook.body.url).toContain("/g/other/api/telegram/webhook");
    calls = [];
    await say("管理页面");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toContain("/g/first/");
  });
});
