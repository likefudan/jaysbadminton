import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, decide, directory, groupBySlug } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { objectEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";

/** 建群 from an approval to a group that works, who is in it, and stopping it (src/worker/newGroup.ts). */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com" } as unknown as Env;
const db = directory(env);

async function signIn(name: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  return async (path: string, body?: unknown) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(ORIGIN + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
async function approve(name: string) {
  const a = await accountFor(db, { provider: "google", sub: `sub-${name}`, email: `${name}@example.com`, name });
  const form = { groupName: "周末羽毛球", place: "Sunnyvale", size: "10-30", intro: "每周六" };
  await decide(db, (await apply(db, a.id, form)).id, true, "boss@example.com");
}
const FORM = {
  name: "Sunnyvale 周末羽毛球",
  slug: "sv-weekend",
  theme: "minimal-forest",
  approval: true,
  username: "Kevin",
  password: "kevins-own-password",
};
let kevin: Awaited<ReturnType<typeof signIn>>;
let lily: typeof kevin;
let boss: typeof kevin;

describe("making a group", () => {
  beforeAll(() => approve("kevin"));
  // The site's own database starts empty for every test (test/setup.ts); the groups' stay.
  beforeEach(async () => {
    [kevin, lily, boss] = [await signIn("kevin"), await signIn("lily"), await signIn("boss")];
  });

  it("refuses what is not in order, and keeps the approval", async () => {
    expect((await lily("/api/groups/create", FORM)).data.error.message).toContain("要先申请");
    for (const wrong of [
      { name: " " },
      { slug: "x" },
      { slug: "sbbc" },
      { theme: "x" },
      { username: "" },
      { password: "1" },
    ])
      expect((await kevin("/api/groups/create", { ...FORM, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
    expect((await kevin("/api/groups/address?slug=sbbc")).data.problem).toContain("已经有人用了");
    expect((await kevin("/api/groups/address?slug=sv-weekend")).data.problem).toBeNull();
    expect((await kevin("/api/groups")).data.application).toMatchObject({ status: "approved", used: false });
  });

  it("makes one that is the applicant's own at once, once", async () => {
    expect(await kevin("/api/groups/create", FORM)).toEqual({
      status: 200,
      data: { slug: "sv-weekend", name: FORM.name },
    });
    expect((await kevin("/api/groups/create", { ...FORM, slug: "another" })).status).toBe(400);
    expect((await kevin("/api/groups/address?slug=sv-weekend")).data.problem).toContain("已经有人用了");
    expect((await kevin("/api/groups")).data.groups).toMatchObject([
      { slug: "sv-weekend", role: "owner", stopped: false },
    ]);

    // 加群: found by its whole 群号 (or a link to it), by anyone, signed in or not; nothing else finds it.
    for (const typed of ["sv-weekend", " SV-Weekend ", `${ORIGIN}/g/sv-weekend/e/26-1105`])
      expect((await kevin(`/api/groups/find?name=${encodeURIComponent(typed)}`)).data, typed).toEqual({
        slug: "sv-weekend",
        name: FORM.name,
        color: expect.stringMatching(/^#/),
      });
    const open = await worker.fetch(new Request(`${ORIGIN}/api/groups/find?name=sv-weekend`), site, {
      waitUntil: () => {},
    } as unknown as ExecutionContext);
    expect([open.status, open.headers.get("Access-Control-Allow-Origin")]).toEqual([200, "*"]);
    for (const typed of ["", "sv", "sv-week", "sv%", "周末", "nobody"])
      expect((await kevin(`/api/groups/find?name=${encodeURIComponent(typed)}`)).status, typed).toBe(404);

    const G = "/g/sv-weekend";
    expect((await kevin(`${G}/api/public/site`)).data).toMatchObject({ title: FORM.name, theme: "minimal-forest" });
    expect((await kevin(`${G}/api/auth/session`)).data).toMatchObject({ hasMember: true, role: "owner" });
    expect((await kevin(`${G}/api/public/admin-setup`)).data).toEqual({ needed: false });
    expect((await kevin(`${G}/api/admin/google/members`)).data.active[0]).toMatchObject({
      username: "Kevin",
      isOwner: true,
    });
    expect((await lily(`${G}/api/admin/google/members`)).status).toBe(401);
    // Their own password works, and goes on working once it has been asked for.
    const change = (current: string, next: string) =>
      kevin(`${G}/api/admin/google/settings/password`, { current, next });
    expect((await change("wrong-password", "x".repeat(12))).status).toBe(401);
    expect((await change(FORM.password, "another-password")).status).toBe(200);
    expect((await change("another-password", FORM.password)).status).toBe(200);
  });

  it("keeps 「我的群」 in step with who is in it", async () => {
    const G = "/g/sv-weekend";
    const mine = async (who: typeof lily) => (await who("/api/groups")).data.groups;
    expect(await mine(lily)).toEqual([]);
    const join = { username: "Lily", wechatNickname: "Lily", message: "Kevin 的朋友", agreed: true };
    expect((await lily(`${G}/api/auth/register`, join)).status).toBe(200);
    expect(await mine(lily)).toMatchObject([{ slug: "sv-weekend", role: "member", pending: true }]);
    const members = (await kevin(`${G}/api/admin/google/members`)).data.pending as { id: string; username: string }[];
    const id = members.find((m) => m.username === "Lily")!.id;
    expect((await kevin(`${G}/api/admin/google/members/${id}/approve`, {})).status).toBe(200);
    expect(await mine(lily)).toMatchObject([{ pending: false }]);
  });

  it("is looked after in 管理: figures, notes and flags, and nobody's names", async () => {
    await db
      .prepare("INSERT OR IGNORE INTO reviewers (email, added_at) VALUES ('mei@example.com', '2026-12-01')")
      .run();
    const mei = await signIn("mei");
    expect((await kevin("/api/groups/all/sv-weekend")).status).toBe(403);
    const seen = (await mei("/api/groups/all/sv-weekend")).data;
    expect(seen).toMatchObject({ role: "reviewer", owner: "kevin", members: 2, helpers: 0, stopped: null, notes: [] });
    expect(seen.application.by).toBe("boss");
    expect(JSON.stringify(seen)).not.toMatch(/lily|@/i);
    const applied = `/api/groups/applications/${seen.application.id}`;
    expect((await mei(applied)).data).not.toHaveProperty("email");
    expect((await boss(applied)).data.email).toBe("kevin@example.com");
    expect(JSON.stringify((await mei("/api/groups/all")).data)).not.toContain("@");
    expect((await boss("/api/groups/all/sv-weekend")).data.ownerEmail).toBe("kevin@example.com");

    expect((await mei("/api/groups/all/sv-weekend/note", { text: " ", flagged: true })).status).toBe(400);
    expect((await mei("/api/groups/all/sv-weekend/note", { text: "AI 用得太多", flagged: true })).status).toBe(200);
    // Waits for the super admin alone: the number on the tab.
    expect((await mei("/api/groups")).data.waiting).toBe(0);
    expect((await boss("/api/groups")).data.waiting).toBe(1);
    const [flag] = (await boss("/api/groups/manage")).data.flags;
    expect(flag).toMatchObject({ slug: "sv-weekend", by: "mei", text: "AI 用得太多" });
    expect((await mei(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(403);
    expect((await boss(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(200);
    expect((await boss(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(400);
    expect((await boss("/api/groups")).data.waiting).toBe(0);
    expect((await mei("/api/groups/all/sv-weekend/stop", { reason: "x" })).status).toBe(403);
    // The group itself hears nothing of it, its Owner a reviewer or not.
    await db.prepare("INSERT INTO reviewers (email, added_at) VALUES ('kevin@example.com', '2026-12-01')").run();
    expect((await kevin("/api/groups/all/sv-weekend")).data.notes).toEqual([]);
    await db.prepare("DELETE FROM reviewers WHERE email = 'kevin@example.com'").run();
    expect((await mei("/api/groups/all/sv-weekend")).data.notes).toHaveLength(1);
    expect(JSON.stringify((await kevin("/api/groups")).data)).not.toContain("AI 用得太多");
  });

  it("stops answering while the super admin has it stopped", async () => {
    expect((await kevin("/api/groups/all")).status).toBe(403);
    expect((await boss("/api/groups/all")).data).toMatchObject([
      { slug: "sv-weekend", owner: "kevin", ownerEmail: "kevin@example.com", members: 2, stopped: false },
    ]);
    expect((await kevin("/api/groups/all/sv-weekend/stop", {})).status).toBe(403);
    expect((await boss("/api/groups/all/nobody/stop", { reason: "x" })).status).toBe(404);
    expect((await boss("/api/groups/all/sv-weekend/stop", {})).data.error.message).toBe("请写一下原因");
    expect((await boss("/api/groups/all/sv-weekend/stop", { reason: "三个月没有活动" })).status).toBe(200);
    expect((await boss("/api/groups/all/sv-weekend")).data.stopped).toMatchObject({
      by: "boss",
      reason: "三个月没有活动",
    });
    expect((await kevin("/api/groups")).data.groups).toMatchObject([{ stopped: true }]);

    const group = (await groupBySlug(db, "sv-weekend"))!;
    // Its alarms do nothing either.
    expect(await objectEnv(env as unknown as Env, group.id)).toBeUndefined();
    // The Worker looks again within a minute.
    const later = Date.now() + 61_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => later);
    const G = "/g/sv-weekend";
    expect((await kevin(`${G}/api/public/home`)).data.error.code).toBe("group_stopped");
    expect((await kevin(`${G}/api/admin/google/members`)).status).toBe(403);
    expect((await kevin(`${G}/api/public/site`)).data).toMatchObject({ title: FORM.name, stopped: true });
    clock.mockRestore();

    expect((await boss("/api/groups/all/sv-weekend/resume", {})).status).toBe(200);
    expect(await objectEnv(env as unknown as Env, group.id)).toBeDefined();
  });
});
