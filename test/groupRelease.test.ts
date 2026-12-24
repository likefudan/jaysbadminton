import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, createGroup, decide, directory, suspendGroup } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import { sendReleaseNotices } from "../src/worker/releaseNotice";
import { listReleases } from "../src/worker/releases";
import { startBinding, webhookSecret } from "../src/worker/telegram";
import { ORIGIN } from "./helpers";

/** 正式版发布通知 on the website of all groups: every group under /g/ hears of the website's release. */
const site = withStore(env as unknown as Env);
const KEYED = { ...site, AZURE_FOUNDRY_API_KEY: "test-key" };
const db = directory(env);
const groups: Record<string, Env> = {};
const CHATS: Record<string, number> = { first: 7, other: 8, stopped: 9 };

let sent: { chat: number; text: string }[] = [];
let asked = 0;
beforeEach(() => {
  sent = [];
  asked = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://happy-badminton-jay-main-1.openai.azure.com/")) {
      asked++;
      const lines = { simplified: ["可以选时区了"], traditional: ["可以選時區了"], english: ["Pick a time zone"] };
      return Response.json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify(lines) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 500, output_tokens: 100 },
      });
    }
    if (!url.startsWith("https://api.telegram.org/bottest-bot-token/")) throw new Error(`unexpected fetch ${url}`);
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.endsWith("/sendMessage")) sent.push({ chat: Number(body.chat_id), text: body.text });
    return Response.json({ ok: true, result: { username: "shared_bot", message_id: 1 } });
  });
});
afterEach(() => vi.restoreAllMocks());

const say = async (text: string, chat: number) => {
  const r = await exports.default.fetch(`${ORIGIN}/api/telegram/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": await webhookSecret(site) },
    body: JSON.stringify({ message: { text, chat: { id: chat, type: "private", first_name: "Ming" } } }),
  });
  expect(r.status).toBe(200);
};

beforeAll(async () => {
  await db.batch(
    ["telegram_chats", "applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)),
  );
  await site.DB.prepare("DELETE FROM release_notices").run();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ ok: true, result: { username: "shared_bot", message_id: 1 } }),
  );
  for (const slug of Object.keys(CHATS)) {
    const a = await accountFor(db, { provider: "google", sub: slug, email: `${slug}@x.co`, name: slug });
    const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
    await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
    groups[slug] = await groupEnv(site, await createGroup(db, a.id, { name: slug, slug, theme: "minimal-coral" }));
    // Its Owner's chat with the website's bot.
    const code = new URL(await startBinding(groups[slug]!, null)).searchParams.get("start")!;
    await say(`/start ${code}`, CHATS[slug]!);
  }
  await suspendGroup(db, "stopped", true);
  vi.restoreAllMocks();
});

const record = (tag: string, changes: string[]) =>
  site.DB.prepare("INSERT INTO release_notices (tag, changes, created_at) VALUES (?, ?, ?)")
    .bind(tag, JSON.stringify(changes), new Date().toISOString())
    .run();
const copy = (slug: string, tag: string) =>
  groups[slug]!.DB.prepare("SELECT lines, sent_at FROM release_notices WHERE tag = ?")
    .bind(tag)
    .first<{ lines: string | null; sent_at: string | null }>();
const about = (tag: string) => sent.filter((s) => s.text.includes(tag));
const to = (chat: number, tag: string) => about(tag).filter((s) => s.chat === chat);

describe("a release of the website of all groups", () => {
  it("reaches each group's Owner once, with lines written a single time for all of them", async () => {
    await record("v2026.12.24", ["每群一个时区"]);
    expect(await sendReleaseNotices(KEYED)).toBe(1);
    // Each group's own jobs send it.
    await vi.waitFor(() => expect(about("v2026.12.24")).toHaveLength(2), 10_000);
    expect(to(CHATS.first!, "v2026.12.24")[0]!.text).toContain("可以选时区了");
    expect(to(CHATS.first!, "v2026.12.24")[0]!.text).toContain("/g/first");
    expect(to(CHATS.other!, "v2026.12.24")).toHaveLength(1);
    expect(asked).toBe(1);
    await vi.waitFor(async () => expect((await copy("other", "v2026.12.24"))?.sent_at).toBeTruthy(), 10_000);

    // 版本和更新记录 of a group shows it.
    expect((await listReleases(groups.first!)).releases[0]).toMatchObject({ tag: "v2026.12.24" });
    // A stopped group is told nothing, and has the record for when it is open again.
    expect(to(CHATS.stopped!, "v2026.12.24")).toHaveLength(0);
    expect((await copy("stopped", "v2026.12.24"))?.lines).toContain("可以选时区了");

    // The cron looks again: nothing is left to do.
    expect(await sendReleaseNotices(KEYED)).toBe(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(about("v2026.12.24")).toHaveLength(2);
    expect(asked).toBe(1);
  });

  it("goes on at the next run where there are more groups than one run takes", async () => {
    await suspendGroup(db, "stopped", false);
    // This group was told of the version before it moved here: it keeps what it has.
    await groups
      .other!.DB.prepare(
        "INSERT INTO release_notices (tag, changes, created_at, sent_at) VALUES ('v2026.12.25', '[]', ?1, ?1)",
      )
      .bind(new Date().toISOString())
      .run();
    await record("v2026.12.25", []);
    const waiting = () =>
      site.DB.prepare("SELECT sent_at FROM release_notices WHERE tag = 'v2026.12.25'").first<string | null>("sent_at");

    expect(await sendReleaseNotices(KEYED, new Date(), 2)).toBe(1);
    expect(await waiting()).toBeNull();
    expect(await sendReleaseNotices(KEYED, new Date(), 2)).toBe(1);
    expect(await waiting()).toBeTruthy();

    await vi.waitFor(() => expect(about("v2026.12.25")).toHaveLength(2), 10_000);
    expect(to(CHATS.other!, "v2026.12.25")).toHaveLength(0);
    expect(to(CHATS.first!, "v2026.12.25")).toHaveLength(1);
    expect(to(CHATS.stopped!, "v2026.12.25")).toHaveLength(1);
    // No list of changes: nothing was asked of a model.
    expect(asked).toBe(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(about("v2026.12.25")).toHaveLength(2);
  });
});
