import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, createGroup, decide, directory, groupBySlug, suspendGroup } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import { setSetting } from "../src/worker/db";
import { encryptToken } from "../src/worker/lib/crypto";
import {
  askToMove,
  handleSharedUpdate,
  moveStatus,
  saveBotToken,
  sendToMember,
  sendToOwner,
  startBinding,
  stopOwnBot,
  telegramStatus,
  webhookSecret,
} from "../src/worker/telegram";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { ORIGIN, pinGiven } from "./helpers";

/** The website's bot, shared by the groups under /g/ (src/worker/telegram.ts). */
const site = withStore(env as unknown as Env);
const db = directory(env);
const groups: Record<string, Env> = {};
const LONGEST = "a-group-with-the-longest-slug1";
const OWN = `123:${"x".repeat(35)}`;

/** Chats Telegram will not deliver to. */
const refused = new Set<number>();
let calls: { bot: string; method: string; body: any }[] = [];
beforeEach(() => {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(String(input))!;
    calls.push({ bot: m[1]!, method: m[2]!, body: JSON.parse(String(init?.body ?? "{}")) });
    const username = m[1] === OWN ? "own_bot" : "shared_bot";
    const body = calls.at(-1)!.body;
    if (m[2] === "sendMessage" && refused.has(Number(body.chat_id)))
      return Response.json({ ok: false, description: "Forbidden: bot was blocked by the user" });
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
      await createGroup(db, a.id, { name: `<${slug.slice(0, 9)}>`, slug, theme: "court-coral" }),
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

  it("no longer takes a bot of a group's own", async () => {
    await expect(saveBotToken(groups.other!, OWN)).rejects.toThrow("共用");
  });
});

/** A group that came with a bot of its own (moved from a website of its own), on its way to the website's. */
describe("leaving a group's own bot for the website's", () => {
  const OWNER = 21;
  const HELPER = 22;
  // With organizers and admins, who have chats of their own.
  const on = { ...site, ORGANIZERS: "1" };
  let g: Env;
  const say = (text: string, chat: number) =>
    handleSharedUpdate(on, { message: { text, chat: { id: chat, type: "private", first_name: "Ming" } } });
  const status = () => moveStatus(g);
  const via = () => calls.filter((c) => c.method === "sendMessage").map((c) => (c.bot === OWN ? "own" : "shared"));

  beforeAll(async () => {
    g = await groupEnv(on, (await groupBySlug(db, "first"))!);
    await g.DB.batch([
      g.DB.prepare("DELETE FROM telegram_moves"),
      g.DB.prepare("DELETE FROM telegram_bindings"),
      setSetting(g.DB, "telegram_bot_token_enc", await encryptToken(OWN, g.TOKEN_KEY)),
      setSetting(g.DB, "telegram_bot_username", "own_bot"),
      setSetting(g.DB, "telegram_chat_id", String(OWNER)),
      g.DB.prepare(
        "INSERT INTO members (id, username, wechat_nickname, status, role, google_sub, requested_at, approved_at) VALUES ('M900', 'helper', 'helper', 'active', 'admin', 'g900', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
      ),
      g.DB.prepare("INSERT INTO telegram_bindings (member_id, chat_id, chat_name) VALUES ('M900', ?, 'Helper')").bind(
        String(HELPER),
      ),
      g.DB.prepare("INSERT INTO telegram_langs (chat_id, lang) VALUES (?, 'en') ON CONFLICT DO NOTHING").bind(
        String(HELPER),
      ),
    ]);
    await db.prepare("DELETE FROM telegram_chats").run();
  });

  it("keeps writing through the old bot until a chat has moved", async () => {
    await sendToOwner(g, () => "hello");
    expect(via()).toEqual(["own"]);
    expect(sent()).toEqual(["hello"]);
    expect(await status()).toMatchObject({ ownBot: true, botUsername: "own_bot", chats: 2, moved: 0, asked: 0 });
    const s = await telegramStatus(g, null);
    expect(s.move).toEqual({ link: "https://t.me/shared_bot?start=first_move", stopped: false });
    expect(s.botInSettings).toBe(false);
  });

  it("asks everyone through the old bot, each in their language, and shows who it did not reach", async () => {
    refused.add(HELPER);
    expect(await askToMove(g)).toMatchObject({ chats: 2, moved: 0, asked: 2, failed: 1 });
    const asked = calls.filter((c) => c.method === "sendMessage");
    expect(asked.map((c) => c.bot)).toEqual([OWN, OWN]);
    expect(asked[0]!.body.text).toContain("@shared_bot");
    expect(asked[0]!.body.reply_markup.inline_keyboard[0][0]).toEqual({
      text: "换到新的机器人",
      url: "https://t.me/shared_bot?start=first_move",
    });
    expect(asked[1]!.body.reply_markup.inline_keyboard[0][0].text).toBe("Move to the new bot");
    // The website's bot listens, or Start there would be lost.
    expect(calls.some((c) => c.method === "setWebhook" && c.bot !== OWN)).toBe(true);
    refused.clear();
    calls = [];
    expect(await askToMove(g)).toMatchObject({ asked: 2, failed: 0 });
  });

  it("moves a chat that presses Start at the website's bot, and nobody else's", async () => {
    await say("/start first_move", 999);
    expect(sent()).toEqual([]);
    await say("/start first_move", OWNER);
    expect(via()).toEqual(["shared"]);
    expect(sent()[0]).toContain("换好了");
    expect(await status()).toMatchObject({ chats: 2, moved: 1, asked: 1 });
    expect((await telegramStatus(g, null)).move).toBeUndefined();
    calls = [];
    await sendToOwner(g, () => "hello");
    await sendToMember(g, "M900", () => "hello");
    expect(via()).toEqual(["shared", "own"]);
    expect(sent()[0]).toBe("<b>&lt;first&gt;</b>\nhello");
    // Asked again: only whoever is still with the old bot.
    calls = [];
    await askToMove(g);
    expect(calls.filter((c) => c.method === "sendMessage").map((c) => c.body.chat_id)).toEqual([String(HELPER)]);
    // The website's bot answers the moved chat, not the other.
    calls = [];
    await say("管理页面", OWNER);
    expect(via()).toEqual(["shared"]);
    calls = [];
    await say("管理页面", HELPER);
    expect(sent()).toEqual([]);
  });

  it("connects whoever is new at the website's bot", async () => {
    const link = new URL(await startBinding(g, "M900"));
    expect(link.pathname).toBe("/shared_bot");
    await say(`/start ${link.searchParams.get("start")}`, 23);
    expect(await status()).toMatchObject({ chats: 2, moved: 2 });
    await g.DB.prepare("UPDATE telegram_bindings SET chat_id = ? WHERE member_id = 'M900'").bind(String(HELPER)).run();
    expect(await status()).toMatchObject({ chats: 2, moved: 1 });
  });

  it("shows 管理 › Telegram 机器人 the groups still with a bot of their own, to the 超级管理员 alone", async () => {
    const boss = { ...on, SUPER_ADMIN_EMAIL: "boss@example.com" };
    const ask = async (email: string, path: string, method = "GET") => {
      const raw = `session-${email}`;
      await env.DB.prepare(
        "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
      )
        .bind(await sha256(raw), `sub-${email}`, email)
        .run();
      await pinGiven(db, raw, email);
      return worker.fetch(
        new Request(`${ORIGIN}${path}`, {
          method,
          headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
          ...(method === "POST" && { body: "{}" }),
        }),
        boss as unknown as typeof env,
        { waitUntil: () => {} } as unknown as ExecutionContext,
      );
    };
    expect((await ask("ivy@example.com", "/api/groups/telegram")).status).toBe(403);
    const page = await ask("boss@example.com", "/api/groups/telegram");
    expect(page.status).toBe(200);
    const body = await page.json<{ bot: string; groups: { slug: string; chats: number }[]; ask: { text: string }[] }>();
    expect(body.bot).toBe("shared_bot");
    expect(body.groups).toMatchObject([{ slug: "first", ownBot: true, chats: 2, moved: 1 }]);
    expect(body.ask.map((a) => a.text.split("\n")[0])).toEqual([
      "📢 Telegram 通知要换机器人了",
      "📢 Telegram 通知要換機器人了",
      "📢 Telegram notices are moving to a new bot",
    ]);
    calls = [];
    const sentNow = await ask("boss@example.com", "/api/groups/all/first/telegram/ask", "POST");
    expect(sentNow.status).toBe(200);
    expect(await sentNow.json()).toMatchObject({ ok: true, asked: 1, failed: 0 });
    expect(via()).toEqual(["own"]);
  });

  it("switches the old bot off: the rest hear so, then nothing until they press Start", async () => {
    calls = [];
    expect(await stopOwnBot(g)).toMatchObject({ ownBot: false, chats: 2, moved: 1 });
    expect(calls.filter((c) => c.bot === OWN).map((c) => c.method)).toEqual(["sendMessage", "deleteWebhook"]);
    expect(sent()[0]).toContain("switched off");
    calls = [];
    expect(await sendToMember(g, "M900", () => "hello")).toBe(false);
    expect(sent()).toEqual([]);
    expect((await telegramStatus(g, "M900")).move).toEqual({
      link: "https://t.me/shared_bot?start=first_move",
      stopped: true,
    });
    await say("/start first_move", HELPER);
    expect(await sendToMember(g, "M900", () => "hello")).toBe(true);
    expect(await status()).toMatchObject({ ownBot: false, chats: 2, moved: 2 });
    await expect(stopOwnBot(g)).rejects.toThrow();
  });
});

describe("a group whose database a release has not reached yet", () => {
  it("still sends its notices and shows its numbers without the table of moved chats", async () => {
    const g = groups.other!;
    await g.DB.prepare("DROP TABLE telegram_moves").run();
    expect(await sendToOwner(g, () => "hello")).toBe(true);
    expect(await moveStatus(g)).toMatchObject({ ownBot: false, chats: 1, moved: 1 });
  });
});
