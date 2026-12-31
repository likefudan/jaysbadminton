import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Client, approveMember, billingScenario, createTestEvent, expire, googleJoin, setUpAdmin } from "./helpers";

const anon = new Client();

describe("join requests", () => {
  it("assigns increasing member IDs that are never reused", async () => {
    const a = await googleJoin("Alice", "爱丽丝");
    const b = await googleJoin("Bob", "小鲍");
    expect(a.data.id).toBe("M001");
    expect(b.data.id).toBe("M002");

    const { admin, base } = await setUpAdmin(); // the Owner becomes M003
    await admin.call(`${base}/members/M002/reject`, {});
    const c = await googleJoin("Carol", "卡罗");
    expect(c.data.id).toBe("M004");
  });

  it("rejects duplicate usernames case-insensitively", async () => {
    await googleJoin("Alice", "a");
    const dup = await googleJoin("alice", "b");
    expect(dup.status).toBe(409);
    expect(dup.data.error.message).toBe("这个用户名已被使用，请换一个");
  });

  it("validates fields with Chinese messages", async () => {
    const res = await googleJoin("  ", "x");
    expect(res.status).toBe(400);
    expect(res.data.error.message).toBe("请填写用户名");
    expect((await googleJoin("Dan", " ")).data.error.message).toBe("请填写昵称");
    expect((await googleJoin("Dan", "d", { message: "长".repeat(201) })).data.error.message).toBe("留言最多 200 个字");
  });

  it("keeps the optional note to the admin and shows it in the queue", async () => {
    const ctx = await setUpAdmin();
    await googleJoin("Erin", "erin_wx", { message: "小明介绍的" });
    await googleJoin("Finn", "finn");
    const pending = (await ctx.admin.call(`${ctx.base}/members`)).data.pending;
    expect(
      pending.map((m: { username: string; applicationMessage: string }) => [m.username, m.applicationMessage]),
    ).toEqual([
      ["Erin", "小明介绍的"],
      ["Finn", ""],
    ]);
  });

  it("takes no application without a sign-in, and has no 用邮箱注册", async () => {
    const dan = { username: "Dan", wechatNickname: "d", email: "dan@example.com" };
    expect((await anon.call("/api/auth/register", dan)).status).toBe(401);
    expect((await anon.call("/api/public/join", dan)).status).toBe(404);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM members").first("n")).toBe(0);
  });
});

describe("the Owner's password", () => {
  /** What asks for it: changing where the money goes. */
  const tries = async () => {
    const { admin, base } = await setUpAdmin();
    const change = (current: string, next: string) => admin.call(`${base}/settings/password`, { current, next });
    return { change, pay: (password: string) => admin.call(`${base}/settings/payment`, { password }) };
  };
  const wrong = async (pay: Awaited<ReturnType<typeof tries>>["pay"], times: number) => {
    for (let i = 0; i < times; i++) expect((await pay("bad")).status).toBe(401);
  };

  it("opens no page: the old admin link and its sign-in are gone", async () => {
    await setUpAdmin();
    for (const path of ["/api/admin/any-token/members", "/api/public/admin-setup"])
      expect((await anon.call(path)).status, path).toBe(404);
    expect((await anon.call("/api/admin/any-token/login", { password: "initial-password" })).status).toBe(404);
    expect((await anon.call("/api/m/any-token/me")).status).toBe(404);
  });

  it("can be changed, and then only the new one counts", async () => {
    const { change, pay } = await tries();
    expect((await change("initial-password", "short")).data.error.message).toBe("密码至少 8 位");
    expect((await change("initial-password", "new-password-1")).status).toBe(200);
    expect((await pay("initial-password")).status).toBe(401);
    expect((await pay("new-password-1")).status).toBe(200);
  });

  it("is set anew by a changed ADMIN_PASSWORD secret", async () => {
    const { change, pay } = await tries();
    await change("initial-password", "new-password-1");
    // Simulate the stored fingerprint belonging to an older secret value.
    await env.DB.prepare("UPDATE settings SET value = 'old' WHERE key = 'admin_password_env_fp'").run();
    expect((await pay("new-password-1")).status).toBe(401);
    expect((await pay("initial-password")).status).toBe(200);
  });

  it("locks for 15 minutes after 5 wrong attempts", async () => {
    const { pay } = await tries();
    await wrong(pay, 5);
    const locked = await pay("initial-password");
    expect(locked.status).toBe(429);
    expect(locked.data.error.message).toBe("密码错误次数过多，请 15 分钟后再试");
  });

  it("parallel wrong attempts can't get past the 5-attempt limit", async () => {
    const { pay } = await tries();
    const statuses = (await Promise.all(Array.from({ length: 12 }, () => pay("bad")))).map((r) => r.status);
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect((await pay("initial-password")).status).toBe(429);
  });

  it("starts counting again once the lock runs out", async () => {
    const { pay } = await tries();
    await wrong(pay, 5);
    await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'admin_login_locked_until'")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run();
    await wrong(pay, 4);
    expect((await pay("initial-password")).status).toBe(200);
  });
});

describe("members", () => {
  async function approvedMember() {
    const ctx = await setUpAdmin();
    const dan = await approveMember(ctx, "Dan");
    return { ...ctx, id: dan.id, me: dan.base };
  }

  it("lets someone in once approved, not while they wait", async () => {
    const { me, id } = await approvedMember();
    expect((await anon.call(`${me}/me`)).data).toEqual({
      id,
      username: "Dan",
      wechatNickname: "Dan",
      isOwner: false,
      canAdmin: false,
      active: true,
      avatar: null,
      avatarMode: "google",
      googlePicture: false,
      greeting: "big",
    });
    const eve = await googleJoin("Eve", "e");
    expect((await anon.call(`/api/m/${eve.data.id}/me`)).data.error.code).toBe("pending_approval");
  });

  it("a disabled member can still pay but cannot sign up, and can be restored", async () => {
    const { me, id, admin, base } = await approvedMember();
    const e = await createTestEvent({ admin, base });
    await admin.call(`${base}/members/${id}/deactivate`, {});
    expect((await anon.call(`${me}/me`)).data.active).toBe(false);
    expect((await anon.call(`${me}/events/${e.id}/signup`, { friends: [] })).data.error.message).toContain("已停用");
    expect((await anon.call(`${me}/events`)).data.events).toEqual([]); // only bills are shown
    expect((await admin.call(`${base}/members`)).data.inactive.map((m: { id: string }) => m.id)).toEqual([id]);

    expect((await admin.call(`${base}/members/${id}/reactivate`, {})).data).toEqual({ ok: true });
    expect((await anon.call(`${me}/events/${e.id}/signup`, { friends: [] })).status).toBe(200);
  });

  it("deletes only disabled members who owe nothing, keeping them under 已删除", async () => {
    const { me, id, admin, base } = await approvedMember();
    expect((await admin.call(`${base}/members/${id}/delete`, {})).status).toBe(400); // still active
    await admin.call(`${base}/members/${id}/deactivate`, {});
    const e = await createTestEvent({ admin, base });
    await env.DB.prepare(
      "INSERT INTO payments (event_id, member_id, amount_due_cents, payment_code, status, amount_paid_cents) VALUES (?, ?, 1250, 'x', 'partial', 250)",
    )
      .bind(e.id, id)
      .run();
    expect((await admin.call(`${base}/members`)).data.inactive[0].owingCents).toBe(1000);
    expect((await admin.call(`${base}/members/${id}/delete`, {})).data.error.message).toContain("$10.00 没付清");

    await env.DB.prepare("UPDATE payments SET status = 'paid', amount_paid_cents = 1250").run();
    expect((await admin.call(`${base}/members/${id}/delete`, {})).status).toBe(200);
    // Their sign-in no longer leads to a member: the account is off the record.
    expect((await anon.call(`${me}/me`)).status).toBe(401);
    const list = (await admin.call(`${base}/members`)).data;
    expect(list.inactive).toEqual([]);
    expect(list.deleted.map((m: { id: string }) => m.id)).toEqual([id]);
    expect((await admin.call(`${base}/members/${id}/reactivate`, {})).status).toBe(400);
  });

  it("keeps a disabled member who is still on a list not yet settled", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const e = await createTestEvent(ctx);
    await new Client().call(`${alice.base}/events/${e.id}/signup`, { friends: [] });
    await expire(e.id); // closed: disabling keeps the sign-up
    await ctx.admin.call(`${ctx.base}/members/${alice.id}/deactivate`, {});
    const refused = await ctx.admin.call(`${ctx.base}/members/${alice.id}/delete`, {});
    expect(refused.status).toBe(400);
    expect(refused.data.error.message).toContain("还没结算");
    const d = (await ctx.admin.call(`${ctx.base}/events/${e.id}`)).data;
    await ctx.admin.call(`${ctx.base}/events/${e.id}/roster/${d.roster[0].id}/remove`, {});
    expect((await ctx.admin.call(`${ctx.base}/members/${alice.id}/delete`, {})).status).toBe(200);
  });

  it("keeps a disabled member who is on a settled list that is not collected yet", async () => {
    const s = await billingScenario();
    await s.admin.call(`${s.eb}/finalize`, s.fees);
    const bob = (await s.admin.call(`${s.eb}/settlement`)).data.payments.find(
      (p: { memberName: string }) => p.memberName === "Bob",
    );
    await s.admin.call(`${s.base}/payments/${bob.id}/mark-paid`, {});
    await s.admin.call(`${s.base}/members/${s.bob.id}/deactivate`, {});
    // Paid up, but a fee change could still bill him: refused until the event is collected.
    const refused = await s.admin.call(`${s.base}/members/${s.bob.id}/delete`, {});
    expect(refused.status).toBe(400);
    expect(refused.data.error.message).toContain("还没收齐");
    for (const p of (await s.admin.call(`${s.eb}/settlement`)).data.payments)
      if (p.status !== "paid") await s.admin.call(`${s.base}/payments/${p.id}/mark-paid`, {});
    expect((await s.admin.call(`${s.eb}`)).data.status).toBe("settled");
    expect((await s.admin.call(`${s.base}/members/${s.bob.id}/delete`, {})).status).toBe(200);
  });

  it("frees a deleted member's name; the old record is only 已删除成员 with its ID", async () => {
    const ctx = await setUpAdmin();
    const remove = async (id: string) => {
      await ctx.admin.call(`${ctx.base}/members/${id}/deactivate`, {});
      expect((await ctx.admin.call(`${ctx.base}/members/${id}/delete`, {})).status).toBe(200);
    };
    const first = await approveMember(ctx, "Alice");
    const e = await createTestEvent(ctx);
    await anon.call(`${first.base}/events/${e.id}/signup`, { friends: ["Tom"] });
    await expire(e.id); // past the deadline, so disabling keeps the sign-up
    // Settled (nothing to pay here), so the list no longer needs a member who can be billed.
    await ctx.admin.call(`${ctx.base}/events/${e.id}/finalize`, {
      courtTotal: "0",
      shuttleCount: 0,
      shuttlePrice: "0",
    });
    await remove(first.id);
    // Two Alices deleted in turn, a third one active: each stays distinct.
    const second = await approveMember(ctx, "alice");
    await remove(second.id);
    const third = await approveMember(ctx, "Alice");
    expect((await googleJoin("ALICE", "x")).status).toBe(409);

    const list = (await ctx.admin.call(`${ctx.base}/members`)).data;
    expect(list.deleted.map((m: { username: string }) => m.username).sort()).toEqual([
      `已删除成员（${first.id}）`,
      `已删除成员（${second.id}）`,
    ]);
    expect(list.active.find((m: { id: string }) => m.id === third.id).username).toBe("Alice");
    const roster = (await ctx.admin.call(`${ctx.base}/events/${e.id}`)).data.roster.map(
      (r: { name: string }) => r.name,
    );
    expect(roster).toContain(`已删除成员（${first.id}）`);
    // The friend they brought keeps the place, not the name.
    expect(roster).not.toContain("Tom");
    expect(roster).toContain(`已删除成员（${first.id}）的朋友1`);
  });

  it("members can rename themselves, keeping names unique", async () => {
    const { me } = await approvedMember();
    expect((await anon.call(`${me}/rename`, { username: "jay" })).status).toBe(409);
    expect((await anon.call(`${me}/rename`, { username: "Danny" })).status).toBe(200);
    expect((await anon.call(`${me}/me`)).data.username).toBe("Danny");
  });

  it("members can change their own 昵称, emoji and all, but not to empty", async () => {
    const { me } = await approvedMember();
    expect((await anon.call(`${me}/wechat`, { wechatNickname: "  " })).status).toBe(400);
    expect((await anon.call(`${me}/wechat`, { wechatNickname: "x".repeat(200) })).status).toBe(400);
    expect((await anon.call(`${me}/wechat`, { wechatNickname: " 小丹🏸 " })).status).toBe(200);
    expect((await anon.call(`${me}/me`)).data.wechatNickname).toBe("小丹🏸");
    expect((await anon.call(`${me}/profile`)).data.wechatNickname).toBe("小丹🏸");
  });
});

describe("site title", () => {
  it("defaults to Jay's 羽毛球 and can be changed by the Owner", async () => {
    expect((await anon.call("/api/public/site")).data.title).toBe("Jay's 羽毛球");
    const { admin, base } = await setUpAdmin();
    const empty = await admin.call(`${base}/settings`, { siteTitle: "  " });
    expect(empty.data.error.message).toBe("请填写网站标题");
    await admin.call(`${base}/settings`, { siteTitle: "周二羽毛球" });
    expect((await anon.call("/api/public/site")).data.title).toBe("周二羽毛球");
    expect((await admin.call(`${base}/settings`)).data.siteTitle).toBe("周二羽毛球");
  });
});

describe("tab bar transparency", () => {
  it("defaults to the clearest glass, is one choice for the group, takes 1–4 only", async () => {
    expect((await anon.call("/api/public/site")).data.glass).toBe(1);
    const { admin, base } = await setUpAdmin();
    expect((await admin.call(`${base}/settings`)).data.glass).toBe(1);
    expect((await admin.call(`${base}/settings`, { glass: 3 })).status).toBe(200);
    expect((await anon.call("/api/public/site")).data.glass).toBe(3);
    expect((await admin.call(`${base}/settings`)).data.glass).toBe(3);
    expect((await admin.call(`${base}/settings`, { glass: 5 })).status).toBe(400);
    expect((await admin.call(`${base}/settings`, { glass: "2" })).status).toBe(400);
  });
});

describe("default appearance", () => {
  it("defaults to 夜场, accepts the schemes and nothing else", async () => {
    expect((await anon.call("/api/public/site")).data.theme).toBe("court-night");
    const { admin, base } = await setUpAdmin();
    expect((await admin.call(`${base}/settings`, { theme: "court-violet" })).status).toBe(200);
    expect((await anon.call("/api/public/site")).data.theme).toBe("court-violet");
    expect((await admin.call(`${base}/settings`, { theme: "lagoon" })).status).toBe(400);
    expect((await admin.call(`${base}/settings`, { theme: "minimal-ocean" })).status).toBe(400);
  });

  it("maps a look saved before these schemes to its nearest one", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('theme', 'sakura')").run();
    expect((await anon.call("/api/public/site")).data.theme).toBe("court-flame");
    await env.DB.prepare("UPDATE settings SET value = 'minimal-forest' WHERE key = 'theme'").run();
    expect((await anon.call("/api/public/site")).data.theme).toBe("court-green");
  });

  it("takes the old default, which nobody picked, as today's default", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('theme', 'minimal-coral')").run();
    expect((await anon.call("/api/public/site")).data.theme).toBe("court-night");
  });
});

describe("reset all data", () => {
  it("needs the phrase and the password, then keeps only the Owner", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const e = await createTestEvent(ctx, { joinSelf: true });
    // Rows hanging off the event that the reset must clear first (court queue, calories, AI usage).
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO queue_photos (event_id, member_id, created_at) VALUES (?, ?, '2026-11-03T00:00:00Z')",
      ).bind(e.id, alice.id),
      env.DB.prepare(
        `INSERT INTO ai_usage (request, use, event_id, model, effort, input_tokens, output_tokens, ok, created_at)
         VALUES ('r1', 'photo', ?, 'claude-fable-5-1', 'low', 1, 1, 1, '2026-11-03T00:00:00Z')`,
      ).bind(e.id),
    ]);
    expect(
      (await ctx.admin.call(`${ctx.base}/settings/reset`, { confirm: "清空", password: "initial-password" })).status,
    ).toBe(400);
    expect(
      (await ctx.admin.call(`${ctx.base}/settings/reset`, { confirm: "清空所有数据", password: "wrong" })).status,
    ).toBe(401);
    expect(
      (await ctx.admin.call(`${ctx.base}/settings/reset`, { confirm: "清空所有数据", password: "initial-password" }))
        .status,
    ).toBe(200);

    expect((await anon.call("/api/public/home")).data.currentEvents).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events").first("n")).toBe(0);
    // The Owner goes on as they were, and whoever joins next is numbered after them.
    const { results } = await env.DB.prepare("SELECT id, username, is_owner FROM members").all();
    expect(results).toEqual([{ id: "M001", username: "Jay", is_owner: 1 }]);
    expect((await ctx.admin.call(`${ctx.base}/members`)).status).toBe(200);
    expect((await googleJoin("Ming", "Ming")).data.id).toBe("M002");
  });
});

describe("join form flood guard", () => {
  it("stops taking applications once 30 are waiting", async () => {
    await env.DB.batch(
      Array.from({ length: 30 }, (_, i) =>
        env.DB.prepare(
          "INSERT INTO members (id, username, wechat_nickname, status, requested_at) VALUES (?, ?, 'x', 'pending', 'x')",
        ).bind(`P${i}`, `bot${i}`),
      ),
    );
    const res = await googleJoin("Real", "Real");
    expect(res.status).toBe(429);
    expect(res.data.error.message).toContain("待审核的申请太多");
  });
});
