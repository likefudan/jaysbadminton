import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAINTAINER_CONTACT } from "../src/shared/contact";
import { directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { FEEDBACK_A_DAY, FEEDBACK_MAX, FEEDBACK_SHOT_MAX, FEEDBACK_SHOTS, feedbackKey } from "../src/worker/feedback";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { tidyDirectory } from "../src/worker/tidy";
import { pinGiven } from "./helpers";

/** 问题反馈 under 我的: by email to the site maintainer, kept nowhere (Ke Li 2026-12-29). */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Rally <rally@example.com>",
} as unknown as Env;
const db = directory(env);
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const DEVICE = `User-Agent: ${ANDROID}\nScreen: 393x851 @2.75`;

async function signIn(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  await pinGiven(db, raw, `${name}@example.com`);
  return async (body: unknown, cookie = true) => {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups/feedback`, {
        method: "POST",
        headers: {
          ...(cookie && { Cookie: `jb_member=${raw}` }),
          Origin: ORIGIN,
          "Content-Type": "application/json",
          "User-Agent": ANDROID,
        },
        body: JSON.stringify(body),
      }),
      site,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}

let emails: {
  to: string[];
  subject: string;
  text: string;
  reply_to?: string;
  attachments?: { filename: string; content: string }[];
}[];
let mailStatus: number;
beforeEach(async () => {
  emails = [];
  mailStatus = 200;
  await db.batch([
    db.prepare("DELETE FROM site_settings WHERE key LIKE 'feedback_day:%'"),
    db.prepare("DELETE FROM accounts"),
  ]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${String(input)}`);
    emails.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "email1" }, { status: mailStatus });
  });
});
afterEach(() => vi.restoreAllMocks());

describe("问题反馈", () => {
  it("goes to the site maintainer with the device they chose to send, answered to who wrote it", async () => {
    const kevin = await signIn("kevin");
    expect((await kevin({ text: " 活动页是空白的 ", device: DEVICE })).status).toBe(200);
    expect(emails).toHaveLength(1);
    const mail = emails[0]!;
    expect(mail.to).toEqual([MAINTAINER_CONTACT]);
    expect(mail.reply_to).toBe("kevin@example.com");
    expect(mail.subject).toBe("【问题反馈】Android · Chrome 124");
    expect(mail.text).toContain("kevin@example.com");
    expect(mail.text).toContain("活动页是空白的");
    expect(mail.text).toContain("Screen: 393x851 @2.75");
  });

  it("says nothing of the device when they turned it off, not even the browser's own name", async () => {
    const kevin = await signIn("kevin");
    expect((await kevin({ text: "报名按钮没反应", device: "" })).status).toBe(200);
    const mail = emails[0]!;
    expect(mail.subject).toBe("【问题反馈】kevin");
    expect(mail.text).toContain("没有附设备信息");
    expect(mail.text).not.toContain("Android");
    expect(mail.text).not.toContain("Mozilla");
  });

  it("sends screenshots as the email's attachments: a few, and only JPEGs of a size the page makes", async () => {
    const kevin = await signIn("kevin");
    const shot = `/9j/${"A".repeat(400)}`;
    expect((await kevin({ text: "看截图", screenshots: [shot, `${shot}B`] })).status).toBe(200);
    expect(emails[0]!.attachments).toEqual([
      { filename: "screenshot-1.jpg", content: shot },
      { filename: "screenshot-2.jpg", content: `${shot}B` },
    ]);
    expect(emails[0]!.text).toContain("附了 2 张截图");
    expect((await kevin({ text: "没有截图" })).status).toBe(200);
    expect(emails[1]!.attachments).toBeUndefined();
    // One more than an email takes, a PNG, something that is no picture, and one far too large.
    expect((await kevin({ text: "x", screenshots: Array(FEEDBACK_SHOTS + 1).fill(shot) })).status).toBe(400);
    expect((await kevin({ text: "x", screenshots: ["iVBORw0KGgo="] })).status).toBe(400);
    expect((await kevin({ text: "x", screenshots: [shot, "/9j/<script>"] })).status).toBe(400);
    expect((await kevin({ text: "x", screenshots: [`/9j/${"A".repeat(FEEDBACK_SHOT_MAX)}`] })).status).toBe(400);
    expect(emails).toHaveLength(2);
    // Nothing of it in the directory: the day's count is all there is.
    const { results } = await db.prepare("SELECT value FROM site_settings").all<{ value: string }>();
    expect(results.some((r) => r.value.includes("/9j/"))).toBe(false);
  });

  it("keeps nothing of what was written, only how many were sent that day", async () => {
    const kevin = await signIn("kevin");
    await kevin({ text: "只在邮件里的一句话", device: DEVICE });
    const id = await db.prepare("SELECT id FROM accounts WHERE email = 'kevin@example.com'").first<string>("id");
    const { results } = await db
      .prepare("SELECT key, value FROM site_settings WHERE key LIKE 'feedback_day:%'")
      .all<{ key: string; value: string }>();
    expect(results).toEqual([{ key: feedbackKey(id!), value: `${new Date().toISOString().slice(0, 10)}:1` }]);
    // A count of an earlier day goes with the night's tidying.
    await db.prepare("UPDATE site_settings SET value = '2026-01-01:3' WHERE key = ?").bind(feedbackKey(id!)).run();
    await tidyDirectory(db, new Date());
    expect(await db.prepare("SELECT 1 FROM site_settings WHERE key LIKE 'feedback_day:%'").first()).toBeNull();
  });

  it("stops after a day's few, and refuses an empty, an overlong or a signed-out one", async () => {
    const kevin = await signIn("kevin");
    expect((await kevin({ text: "  " })).status).toBe(400);
    expect((await kevin({ text: "x".repeat(FEEDBACK_MAX + 1) })).status).toBe(400);
    expect((await kevin({ text: "x", device: "y".repeat(2001) })).status).toBe(400);
    expect((await kevin({ text: "x" }, false)).status).toBe(401);
    expect(emails).toHaveLength(0);
    for (let i = 0; i < FEEDBACK_A_DAY; i++) expect((await kevin({ text: `第 ${i} 次` })).status).toBe(200);
    expect((await kevin({ text: "再一次" })).status).toBe(400);
    expect(emails).toHaveLength(FEEDBACK_A_DAY);
  });

  it("says so when the email did not go out", async () => {
    const kevin = await signIn("kevin");
    mailStatus = 500;
    const res = await kevin({ text: "发不出去" });
    expect(res.status).toBe(503);
    expect(res.data.error.message).toContain(MAINTAINER_CONTACT);
  });
});

describe("the version a page was loaded with", () => {
  it("is written on the page the website sends, for 设备信息 to read", async () => {
    const assets = {
      fetch: async () =>
        new Response("<!doctype html><html><head><title>x</title></head><body></body></html>", {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    } as unknown as Fetcher;
    const res = await worker.fetch(
      new Request(`${ORIGIN}/groups/me`),
      { ...site, ASSETS: assets, APP_VERSION: "v2026.12.30" } as unknown as Env,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    expect(await res.text()).toContain('<html data-version="v2026.12.30">');
  });
});
