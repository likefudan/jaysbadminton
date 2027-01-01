import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { NOTICE_KEEP_DAYS, noticeBlocks, noticePlain, titleLength } from "../src/shared/notice";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import type { Env } from "../src/worker/env";
import { tidyNotices } from "../src/worker/notices";
import { hubAnswer } from "../src/worker/hub";
import { Client, ORIGIN, appoint, approveMember, futureDate, request, setUpAdmin, signedAs } from "./helpers";

const anon = new Client();
// A JPEG's first bytes are all the server looks at.
const jpeg = (fill: number) => btoa(String.fromCharCode(0xff, 0xd8, 0xff, fill, fill, fill));
const notice = (over: Record<string, unknown> = {}) => ({
  title: "周六队内赛：按队穿深色或浅色上衣",
  body: "红队请穿**深色**上衣。\n- 18:00 抽签",
  untilDate: futureDate(3),
  untilTime: "22:00",
  ...over,
});
const bucket = (env as unknown as Env).PICTURES!;
const files = async () => (await bucket.list({ prefix: "notices/" })).objects.map((o) => o.key);

describe("群通知", () => {
  // The bucket is not emptied between tests as the database is.
  beforeEach(async () => {
    const left = await files();
    if (left.length) await bucket.delete(left);
  });

  it("is sent by the Owner, and read by members in good standing alone", async () => {
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const bob = await approveMember(ctx, "Bob");
    const sent = await ctx.admin.call(`${ctx.base}/notices`, notice({ pictures: [jpeg(1), jpeg(2)] }));
    expect(sent.status).toBe(200);
    const id = sent.data.notice.id as number;
    expect(sent.data.notice).toMatchObject({ by: "Jay", pictures: 2 });
    expect(toLocal(sent.data.notice.until, DEFAULT_TZ)).toMatchObject({ date: futureDate(3), time: "22:00" });

    const list = await anon.call(`${amy.base}/notices`);
    expect(list.data.notices.map((n: { id: number }) => n.id)).toEqual([id]);
    const one = await anon.call(`${amy.base}/notices/${id}`);
    expect(one.data).toMatchObject({ title: notice().title, body: notice().body, by: "Jay" });
    const picture = async (base: string, n: number) => {
      const { path, cookie } = await signedAs(`${base}/notices/${id}/pictures/${n}`);
      return exports.default.fetch(`${ORIGIN}${path}`, { headers: cookie ? { Cookie: cookie } : {} });
    };
    const got = await picture(amy.base, 1);
    expect(got.headers.get("Content-Type")).toBe("image/jpeg");
    expect(got.headers.get("Cache-Control")).toContain("private");
    expect([...new Uint8Array(await got.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 2, 2, 2]);
    expect((await picture(amy.base, 2)).status).toBe(404);
    // On Rally's 今天 and 活动 for Amy.
    expect((await hubAnswer(env, "Amy@gmail.com", "google-Amy")).notices?.map((n) => n.id)).toEqual([id]);

    // 停用: nothing of it, the pictures neither; nor for anyone who is not signed in.
    await ctx.admin.call(`${ctx.base}/members/${bob.id}/deactivate`, {});
    expect((await anon.call(`${bob.base}/notices`)).data.notices ?? []).toEqual([]);
    expect((await anon.call(`${bob.base}/notices/${id}`)).status).toBe(404);
    expect((await picture(bob.base, 0)).status).toBe(404);
    expect((await hubAnswer(env, "Bob@gmail.com", "google-Bob")).notices).toBeUndefined();
    expect((await anon.call(`/api/m/session/notices/${id}`)).status).toBeGreaterThanOrEqual(400);
    // Still waiting to be let in.
    await request("/api/auth/session");
    const { createMember } = await import("../src/worker/members");
    const cat = await createMember(env, {
      username: "Cat",
      wechatNickname: "Cat",
      status: "pending",
      googleSub: "google-Cat",
      googleEmail: "Cat@gmail.com",
    });
    expect((await anon.call(`/api/m/${cat.id}/notices/${id}`)).status).toBeGreaterThanOrEqual(400);
    expect((await hubAnswer(env, "Cat@gmail.com", "google-Cat")).notices).toBeUndefined();
  });

  it("checks what is sent", async () => {
    const ctx = await setUpAdmin();
    const send = async (over: Record<string, unknown>) =>
      (await ctx.admin.call(`${ctx.base}/notices`, notice(over))).status;
    expect(await send({ title: " " })).toBe(400);
    expect(await send({ title: "字".repeat(41) })).toBe(400);
    expect(await send({ title: "字".repeat(40) })).toBe(200);
    expect(await send({ title: "a".repeat(80) })).toBe(200);
    expect(await send({ title: "a".repeat(81) })).toBe(400);
    expect(await send({ body: "" })).toBe(400);
    expect(await send({ body: "字".repeat(2001) })).toBe(400);
    expect(await send({ untilDate: futureDate(-1) })).toBe(400);
    expect(await send({ untilDate: futureDate(120) })).toBe(400);
    expect(await send({ untilTime: "25:00" })).toBe(400);
    expect(await send({ pictures: Array.from({ length: 5 }, (_, i) => jpeg(i)) })).toBe(400);
    expect(await send({ pictures: [btoa("GIF89a")] })).toBe(400);
    // Nothing refused left a picture behind.
    expect(await files()).toEqual([]);
  });

  it("is for the Owner and admins to send, not organizers or members", async () => {
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const bob = await approveMember(ctx, "Bob");
    const org = await appoint(amy.id, "Amy", "organizer");
    const adm = await appoint(bob.id, "Bob", "admin");
    expect((await request("/api/admin/google/notices", org, notice())).status).toBe(403);
    expect((await request("/api/admin/google/notices", org)).status).toBe(403);
    const sent = await request("/api/admin/google/notices", adm, notice());
    expect(sent.status).toBe(200);
    const audit = await env.DB.prepare("SELECT action, detail FROM group_audit ORDER BY id DESC LIMIT 1").first();
    expect(audit).toMatchObject({ action: "notice", detail: `发了群通知「${notice().title}」` });
  });

  it("pushes to everyone else in good standing when asked, under a kind of its own", async () => {
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const bob = await approveMember(ctx, "Bob");
    const sub = (memberId: string, n: number) =>
      env.DB.prepare(
        "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES (?, ?, 'k', 'a', ?)",
      )
        .bind(`https://fcm.googleapis.com/fcm/send/${n}`, memberId, new Date().toISOString())
        .run();
    const owner = await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<string>("id");
    await sub(owner!, 0);
    await sub(amy.id, 1);
    await sub(bob.id, 2);
    await ctx.admin.call(`${ctx.base}/members/${bob.id}/deactivate`, {});
    await ctx.admin.call(`${ctx.base}/notices`, notice());
    const queued = () =>
      env.DB.prepare("SELECT member_id, kind, payload FROM push_outbox WHERE kind = 'notice'").all<{
        member_id: string;
        kind: string;
        payload: string;
      }>();
    expect((await queued()).results).toEqual([]);
    const sent = await ctx.admin.call(`${ctx.base}/notices`, notice({ push: true }));
    const rows = (await queued()).results;
    expect(rows.map((r) => r.member_id)).toEqual([amy.id]);
    expect(JSON.parse(rows[0]!.payload)).toMatchObject({
      title: `Jay：${notice().title}`,
      body: "红队请穿深色上衣。\n18:00 抽签",
      url: `/n/${sent.data.notice.id}`,
    });
    // The member has a switch for it.
    const kinds = (await anon.call(`${amy.base}/push`)).data.kinds as { id: string; on: boolean }[];
    expect(kinds.find((k) => k.id === "notice")).toEqual({ id: "notice", on: true });
  });

  it("is deleted with its pictures: by hand, and half a year after its time on top", async () => {
    const ctx = await setUpAdmin();
    const a = (await ctx.admin.call(`${ctx.base}/notices`, notice({ pictures: [jpeg(1)] }))).data.notice;
    const b = (await ctx.admin.call(`${ctx.base}/notices`, notice({ pictures: [jpeg(2), jpeg(3)] }))).data.notice;
    expect(await files()).toHaveLength(3);
    expect((await ctx.admin.call(`${ctx.base}/notices/${a.id}/delete`, {})).status).toBe(200);
    expect(await files()).toHaveLength(2);
    expect((await ctx.admin.call(`${ctx.base}/notices/${a.id}/delete`, {})).status).toBe(404);
    // Past its time it is no longer on top, and still kept.
    const later = (days: number) => new Date(Date.parse(b.until) + days * 86_400_000);
    await tidyNotices(env, later(NOTICE_KEEP_DAYS - 1));
    expect((await ctx.admin.call(`${ctx.base}/notices`)).data.notices).toHaveLength(1);
    await tidyNotices(env, later(NOTICE_KEEP_DAYS + 1));
    expect((await ctx.admin.call(`${ctx.base}/notices`)).data.notices).toEqual([]);
    expect(await files()).toEqual([]);
  });

  it("reads the text's few formats and nothing else", () => {
    expect(titleLength("周六 Cup")).toBe(4);
    expect(noticeBlocks("# 穿什么\n- 红队：**深色**\n- 蓝队\n\n见 https://example.com/a。<b>x</b>")).toEqual([
      { kind: "h", parts: [{ text: "穿什么" }] },
      { kind: "ul", items: [[{ text: "红队：" }, { text: "深色", bold: true }], [{ text: "蓝队" }]] },
      { kind: "p", parts: [{ text: "见 " }, { text: "https://example.com/a", link: true }, { text: "。<b>x</b>" }] },
    ]);
    expect(noticeBlocks("2 ** 3")).toEqual([{ kind: "p", parts: [{ text: "2 ** 3" }] }]);
    expect(noticePlain("# 穿什么\n- **深色**上衣")).toBe("穿什么\n深色上衣");
  });
});
