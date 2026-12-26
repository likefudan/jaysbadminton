import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OWNER_TERMS_VERSION } from "../src/shared/ownerTerms";
import { directory } from "../src/worker/directory";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { pinGiven } from "./helpers";

/**
 * 建群 in one step (Ke Li 2026-12-24): an application that says everything, a group made by the approval,
 * a number for good, a 安全 PIN in place of a password, and a new name only after review.
 */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
};
const db = directory(env);
let mails: { to: string[]; subject: string; text: string }[];

async function signIn(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  await pinGiven(db, raw, `${name}@example.com`);
  return async (path: string, body?: unknown) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(ORIGIN + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site as unknown as typeof env,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
const FORM = {
  groupName: "Sunnyvale 周末羽毛球",
  slug: "one-step",
  theme: "court-coral",
  approval: false,
  username: "Kevin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "每周六",
  agreed: true,
};
const G = "/g/one-step";
const A = `${G}/api/admin/google`;
let kevin: Awaited<ReturnType<typeof signIn>>;
let lily: typeof kevin;
let boss: typeof kevin;

describe("a group from one application", () => {
  beforeAll(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });
  // The site's own database starts empty for every test (test/setup.ts); the directory and the groups stay.
  beforeEach(async () => {
    [kevin, lily, boss] = [await signIn("kevin"), await signIn("lily"), await signIn("boss")];
    mails = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
      mails.push(JSON.parse(String(init?.body)));
      return Response.json({});
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("asks for everything at once and holds the 群号 while it waits", async () => {
    for (const wrong of [{ slug: "x" }, { slug: "" }, { username: "" }, { groupName: " " }])
      expect((await kevin("/api/groups/apply", { ...FORM, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
    const sent = (await kevin("/api/groups/apply", FORM)).data;
    expect(sent).toMatchObject({ status: "pending", groupSlug: "one-step", theme: "court-night", approval: false });
    expect(mails.at(-1)!.text).toContain("群号：one-step");
    // Which 群主条款 they agreed to stays with the application.
    expect(
      await db.prepare("SELECT terms_version FROM applications WHERE id = ?").bind(sent.id).first("terms_version"),
    ).toBe(OWNER_TERMS_VERSION);
    // Nobody else can ask for it, or take it for a group, meanwhile.
    expect((await lily("/api/groups/address?slug=one-step")).data.problem).toContain("已经有人用了");
    expect((await lily("/api/groups/apply", { ...FORM, username: "Lily" })).data.error.message).toContain(
      "已经有人用了",
    );
    // A 群号 that reads as the website's own is nobody's.
    for (const slug of ["settings", "rally-fans", "sunnyvale-official"])
      expect((await lily("/api/groups/address?slug=" + slug)).data.problem, slug).toContain("已经有人用了");
    // While it waits it is theirs to change: the 群号 stays theirs, and one waits, not two.
    expect((await kevin("/api/groups/address?slug=one-step")).data.problem).toBeNull();
    expect((await kevin("/api/groups/apply", { ...FORM, intro: "改过的" })).status).toBe(400);
    const told = mails.length;
    const changed = (await kevin("/api/groups/apply", { ...FORM, intro: "改过的", replace: true })).data;
    expect(changed).toMatchObject({ status: "pending", groupSlug: "one-step", intro: "改过的" });
    expect(changed.id).not.toBe(sent.id);
    const waiting = async () => (await boss("/api/groups/applications")).data.map((a: { id: number }) => a.id);
    expect(await waiting()).toEqual([changed.id]);
    // The reviewers were emailed a moment ago: no second email within the hour, 管理 shows what waits now.
    expect(mails.length).toBe(told);
    // A change that can't be taken leaves the one that waits.
    expect((await kevin("/api/groups/apply", { ...FORM, slug: "x", replace: true })).status).toBe(400);
    expect(await waiting()).toEqual([changed.id]);
    // Or theirs to take back, once: the 群号 is free again and they may apply anew.
    expect((await lily("/api/groups/apply/withdraw", {})).status).toBe(400);
    expect((await kevin("/api/groups/apply/withdraw", {})).status).toBe(200);
    expect((await kevin("/api/groups/apply/withdraw", {})).status).toBe(400);
    expect(await waiting()).toEqual([]);
    expect((await lily("/api/groups/address?slug=one-step")).data.problem).toBeNull();
    const anew = (await kevin("/api/groups/apply", FORM)).data;
    // A refusal lets go of it; asking again takes it back.
    expect((await boss(`/api/groups/applications/${anew.id}/reject`, { note: "写清楚一点" })).status).toBe(200);
    expect((await lily("/api/groups/address?slug=one-step")).data.problem).toBeNull();
    expect((await kevin("/api/groups/apply", { ...FORM, intro: "每周六上午，Sunnyvale 社区中心" })).status).toBe(200);
  });

  it("makes the group the moment it is approved, with a number that is its own for good", async () => {
    const [a] = (await boss("/api/groups/applications")).data;
    expect(a).toMatchObject({ groupSlug: "one-step", username: "Kevin" });
    // What the website gives new groups to start with (全站设置 › 新群默认设置).
    const newGroups = { pastEventDays: 30, friendCap: 1, scoresOn: true, likeHours: 48, likePct: 20 };
    expect((await boss("/api/groups/settings", { newGroups })).status).toBe(200);
    const done = (await boss(`/api/groups/applications/${a.id}/approve`, {})).data;
    expect(done).toMatchObject({ status: "approved", used: true, slug: "one-step" });
    expect((await kevin(`${A}/settings`)).data).toMatchObject({
      pastEventDays: 30,
      friendCap: 1,
      scoresOn: true,
      likes: { hours: 48, pct: 20 },
    });
    // 0 to 3 are kept for the four groups that had websites of their own.
    expect(done.number).toBeGreaterThanOrEqual(4);
    expect(mails.at(-1)).toMatchObject({ to: ["kevin@example.com"], subject: "你的建群申请通过了" });
    expect(mails.at(-1)!.text).toContain(`编号 #${String(done.number).padStart(3, "0")}，群号 one-step`);
    expect((await boss(`/api/groups/applications/${a.id}/approve`, {})).status).toBe(400);

    const mine = (await kevin("/api/groups")).data;
    expect(mine.groups).toMatchObject([{ slug: "one-step", number: done.number, role: "owner" }]);
    expect(mine.application.made).toEqual({ slug: "one-step", number: done.number, name: FORM.groupName });
    expect((await kevin(`${G}/api/public/site`)).data).toMatchObject({
      title: FORM.groupName,
      theme: "court-night",
    });
    expect((await kevin(`${G}/api/auth/session`)).data).toMatchObject({ hasMember: true, role: "owner", pin: "none" });
    expect((await kevin(`${A}/members`)).data.active[0]).toMatchObject({ username: "Kevin", isOwner: true });

    // The next group gets the next number, and a number is never given again: not when its group is gone.
    const next = async (slug: string) => {
      const sent = (await lily("/api/groups/apply", { ...FORM, slug, username: "Lily" })).data;
      const made = (await boss(`/api/groups/applications/${sent.id}/approve`, {})).data;
      await db.prepare("DELETE FROM applications WHERE id = ?").bind(sent.id).run();
      return made.number as number;
    };
    const second = await next("second-one");
    expect(second).toBe(done.number + 1);
    await db.prepare("DELETE FROM groups WHERE slug = 'second-one'").run();
    expect(await next("third-one")).toBe(second + 1);
    await db.prepare("DELETE FROM groups WHERE slug = 'third-one'").run();
  });

  it("confirms what is dangerous with a 安全 PIN, set by a code sent to the Owner, that signs nobody in", async () => {
    const clear = (password: string) => kevin(`${A}/inbound/trash/clear`, { password });
    // None yet: nothing dangerous goes through, with whatever is typed.
    expect((await clear("")).data.error).toMatchObject({ code: "pin_needed" });
    expect((await clear("123456")).data.error).toMatchObject({ code: "pin_needed" });
    expect((await lily(`${A}/settings/password/code`, {})).status).toBe(404);
    expect((await kevin(`${A}/settings/password/code`, {})).data).toEqual({ sentTo: "k***@example.com" });
    expect(mails.at(-1)).toMatchObject({ to: ["kevin@example.com"] });
    expect(mails.at(-1)!.subject).toContain("安全 PIN");
    const code = /验证码是 (\d{8})/.exec(mails.at(-1)!.text)![1]!;
    // Six digits, and nothing else.
    for (const next of ["12345", "1234567", "abcdef", "a-long-password"])
      expect((await kevin(`${A}/settings/password/reset`, { code, next })).status, next).toBe(400);
    expect((await kevin(`${A}/settings/password/reset`, { code, next: "246810" })).status).toBe(200);
    expect((await kevin(`${G}/api/auth/session`)).data.pin).toBe("set");
    expect((await clear("135790")).data.error).toMatchObject({ code: "wrong_password", message: "安全 PIN 不对" });
    expect((await clear("246810")).data).toEqual({ ok: true, removed: 0 });

    // It opens no door: not the admin link's sign-in, not the first-time setup.
    expect((await lily(`${G}/api/admin/anything/login`, { password: "246810" })).status).not.toBe(200);
    expect((await lily(`${G}/api/public/admin-setup`, { password: "246810", username: "Lily" })).status).not.toBe(200);
    expect((await lily(`${A}/members`)).status).toBe(404);
  });

  it("changes its name only after review, and never its 群号 or number", async () => {
    const title = async () => (await kevin(`${G}/api/public/site`)).data.title;
    const before = (await kevin("/api/groups")).data.groups[0];
    expect((await kevin(`${A}/settings`)).data).toMatchObject({ titleReviewed: true, titleWaiting: null });
    expect((await kevin(`${A}/settings`, { siteTitle: "南湾周末羽毛球" })).data).toEqual({
      ok: true,
      titleWaiting: "南湾周末羽毛球",
    });
    expect(await title()).toBe(FORM.groupName);
    expect((await kevin(`${A}/settings`)).data.titleWaiting).toBe("南湾周末羽毛球");
    expect(mails.at(-1)).toMatchObject({ to: ["boss@example.com"] });
    expect(mails.at(-1)!.subject).toContain("改群名申请");

    // It waits with the applications, for those above the groups; not for who runs the group.
    await db.prepare("INSERT INTO reviewers (email, added_at) VALUES ('kevin@example.com', '2026-12-01')").run();
    await db.prepare("INSERT INTO reviewers (email, added_at) VALUES ('lily@example.com', '2026-12-01')").run();
    expect((await boss("/api/groups")).data.waiting).toBe(1);
    expect((await boss("/api/groups/manage")).data.renames).toBe(1);
    const [r] = (await kevin("/api/groups/renames")).data;
    expect(r).toMatchObject({ slug: "one-step", oldName: FORM.groupName, newName: "南湾周末羽毛球", mine: true });
    expect((await kevin(`/api/groups/renames/${r.id}/approve`, {})).status).toBe(403);
    expect((await lily("/api/groups/renames")).data[0].mine).toBe(false);

    // Asking again replaces what waits; a no leaves the name as it is and tells who asked.
    await kevin(`${A}/settings`, { siteTitle: "South Bay Weekend" });
    expect((await lily(`/api/groups/renames/${r.id}/reject`, {})).status).toBe(400);
    const [again] = (await lily("/api/groups/renames")).data;
    expect(again.newName).toBe("South Bay Weekend");
    expect((await kevin(`/api/groups/renames/${again.id}/reject`, {})).status).toBe(403);
    expect((await lily(`/api/groups/renames/${again.id}/reject`, { note: "请用中文名" })).status).toBe(200);
    expect(mails.at(-1)).toMatchObject({ to: ["kevin@example.com"] });
    expect(mails.at(-1)!.text).toContain("请用中文名");
    expect(await title()).toBe(FORM.groupName);

    // The name the group has takes a request back; a yes puts the new one everywhere.
    await kevin(`${A}/settings`, { siteTitle: "又一个名字" });
    expect((await kevin(`${A}/settings`, { siteTitle: FORM.groupName })).data).toEqual({ ok: true });
    expect((await lily("/api/groups/renames")).data).toEqual([]);
    await kevin(`${A}/settings`, { siteTitle: "南湾周末羽毛球" });
    const [last] = (await lily("/api/groups/renames")).data;
    expect((await lily(`/api/groups/renames/${last.id}/approve`, {})).status).toBe(200);
    expect(await title()).toBe("南湾周末羽毛球");
    expect((await kevin(`${A}/settings`)).data).toMatchObject({ siteTitle: "南湾周末羽毛球", titleWaiting: null });
    expect((await kevin("/api/groups")).data.groups[0]).toEqual({ ...before, name: "南湾周末羽毛球" });
    expect((await boss("/api/groups/log")).data.map((x: { what: string }) => x.what).slice(0, 2)).toEqual([
      "rename",
      "keep_name",
    ]);
    await db.prepare("DELETE FROM reviewers").run();
  });

  it("empties with the PIN and stays its Owner's", async () => {
    // Lily joins with the invite code Kevin gives her.
    const joins = async (form: object) =>
      lily("/api/groups/invite/join", { code: (await kevin(`/api/groups/invite?group=one-step`)).data.code, ...form });
    const reset = (password: string) => kevin(`${A}/settings/reset`, { confirm: "清空所有数据", password });
    expect((await joins({ username: "Lily", wechatNickname: "Lily", agreed: true })).status).toBe(200);
    expect((await kevin(`${A}/members`)).data.active).toHaveLength(2);
    expect((await reset("000000")).status).toBe(401);
    expect((await reset("246810")).status).toBe(200);
    expect((await kevin(`${G}/api/auth/session`)).data).toMatchObject({ hasMember: true, role: "owner", pin: "set" });
    expect((await kevin(`${A}/members`)).data.active).toMatchObject([{ username: "Kevin", isOwner: true }]);
    expect((await kevin(`${G}/api/public/site`)).data).toMatchObject({
      title: "南湾周末羽毛球",
      theme: "court-night",
    });
    expect((await kevin(`${G}/api/public/admin-setup`)).data).toEqual({ needed: false });
    // The next to join is numbered after the Owner, not over them (and waits: the settings are the first ones again).
    expect((await joins({ username: "Lily", wechatNickname: "Lily", agreed: true })).status).toBe(200);
    const { active, pending } = (await kevin(`${A}/members`)).data;
    expect([...active, ...pending].map((m: { id: string }) => m.id).sort()).toEqual(["M001", "M002"]);
  });
});
