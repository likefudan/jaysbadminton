import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_DAYS } from "../src/shared/groupEnd";
import { directory, groupBySlug, slugFree } from "../src/worker/directory";
import type { BackupEnv } from "../src/worker/groupBackup";
import { groupDb } from "../src/worker/groupDb";
import { endOf, readyToDelete, remindOwners } from "../src/worker/groupEnd";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { waitingFor } from "../src/worker/manage";
import { pinGiven } from "./helpers";

/** 停用满 90 天，你确认后删 (Ke Li 2026-12-24): reminders to the Owner, then the 超级管理员's own delete. */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
} as unknown as BackupEnv;
const db = directory(env);
const DAY = 86_400_000;
let mails: { to: string[]; subject: string; text: string }[];

async function signIn(name: string, lang?: string) {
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
        headers: {
          Cookie: `jb_member=${raw}`,
          Origin: ORIGIN,
          "Content-Type": "application/json",
          ...(lang && { "X-Lang": lang }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
const FORM = {
  groupName: "Quiet Club",
  slug: "quiet-club",
  theme: "minimal-forest",
  approval: false,
  username: "Erin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "Saturdays",
  agreed: true,
};
const to = (who: string) => mails.filter((m) => m.to[0] === `${who}@example.com`);
/** As if it had been stopped `days` ago. */
const stoppedFor = (days: number, at = Date.now()) =>
  db
    .prepare("UPDATE groups SET suspended_at = ? WHERE slug = 'quiet-club'")
    .bind(new Date(at - days * DAY).toISOString())
    .run();
const row = async () => (await groupBySlug(db, "quiet-club"))!;

describe("a group that stays stopped", () => {
  let erin: Awaited<ReturnType<typeof signIn>>;
  let boss: typeof erin;
  let ann: typeof erin;
  beforeAll(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers", "deleted_groups"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });
  beforeEach(async () => {
    mails = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
      mails.push(JSON.parse(String(init?.body)));
      return Response.json({ id: "1" });
    });
    // The website's own database starts empty for every test (test/setup.ts): they sign in again.
    [erin, boss, ann] = [await signIn("erin", "en"), await signIn("boss"), await signIn("ann")];
  });
  afterEach(() => void vi.restoreAllMocks());

  it("is said to be kept for 90 days when it is stopped, and its Owner is reminded at 30 and at 7", async () => {
    await boss("/api/groups/manage");
    expect((await erin("/api/groups/apply", FORM)).status).toBe(200);
    const { data } = await boss("/api/groups/applications");
    expect((await boss(`/api/groups/applications/${(data.applications ?? data)[0].id}/approve`, {})).status).toBe(200);
    expect((await boss("/api/groups/all/quiet-club/stop", { reason: "no events for a year" })).status).toBe(200);
    const told = to("erin").at(-1)!;
    expect(told.subject).toBe('"Quiet Club" has been stopped');
    expect(told.text).toContain(`stopped for ${KEPT_DAYS} days`);
    expect(told.text).toContain(`${ORIGIN}/g/quiet-club/me`);

    // The page of the group in 管理 says the day; nothing waits yet.
    const now = Date.now();
    const page = (await boss("/api/groups/all/quiet-club")).data;
    expect(page.stopped.end).toMatchObject({ daysLeft: KEPT_DAYS, ready: false });
    expect(Date.parse(page.stopped.end.on) - Date.parse(page.stopped.at)).toBe(KEPT_DAYS * DAY);
    mails = [];
    expect(await remindOwners(site)).toBe(0);

    // 59 days: not yet. 60: thirty days left, said once.
    await stoppedFor(59, now);
    expect(await remindOwners(site, new Date(now))).toBe(0);
    await stoppedFor(60, now);
    expect(await remindOwners(site, new Date(now))).toBe(1);
    expect(await remindOwners(site, new Date(now))).toBe(0);
    expect(to("erin")).toHaveLength(1);
    expect(to("erin")[0]!.subject).toBe('"Quiet Club" will be deleted in 30 days');
    expect(to("erin")[0]!.text).toContain(new Date(now + 30 * DAY).toISOString().slice(0, 10));
    expect(to("erin")[0]!.text).toContain(`${ORIGIN}/g/quiet-club/`);
    expect((await row()).end_told).toBe("30");

    // 83 days: a week left.
    await stoppedFor(82, now);
    expect(await remindOwners(site, new Date(now))).toBe(0);
    await stoppedFor(83, now);
    expect(await remindOwners(site, new Date(now))).toBe(1);
    expect(await remindOwners(site, new Date(now))).toBe(0);
    expect(to("erin").at(-1)!.subject).toBe('"Quiet Club" will be deleted in 7 days');
    expect(await row()).toMatchObject({ end_told: "7", end_told_at: new Date(now).toISOString() });
    // Nobody else is written to.
    expect(mails).toHaveLength(2);
  });

  it("can be deleted only after the 90 days and a week after the last reminder", async () => {
    const g = await row();
    const at = Date.parse(g.end_told_at!);
    expect(endOf(g, new Date(at + 6 * DAY))).toMatchObject({ daysLeft: 1, ready: false });
    expect(endOf(g, new Date(at + 7 * DAY))).toMatchObject({ daysLeft: 0, ready: true });
    // A reminder that went out late still gives its week.
    expect(endOf({ ...g, end_told_at: new Date(at + 20 * DAY).toISOString() }, new Date(at + 21 * DAY))).toMatchObject({
      daysLeft: 0,
      ready: false,
    });
    expect(endOf({ ...g, end_told: "30" }, new Date(at + 30 * DAY))!.ready).toBe(false);
    expect(endOf({ ...g, suspended_at: null })).toBeNull();
    expect(await readyToDelete(db, new Date(at + 6 * DAY))).toEqual([]);
    expect(await readyToDelete(db, new Date(at + 7 * DAY))).toEqual([
      { slug: "quiet-club", name: "Quiet Club", stoppedAt: g.suspended_at },
    ]);
    expect((await boss("/api/groups/all/quiet-club/delete", { confirm: "quiet-club" })).data.error.message).toBe(
      "这个群还不能删除",
    );
  });

  it("opened again starts over: no reminder is remembered", async () => {
    expect((await boss("/api/groups/all/quiet-club/resume", {})).status).toBe(200);
    expect(await row()).toMatchObject({ suspended_at: null, end_told: null, end_told_at: null });
    expect((await boss("/api/groups/all/quiet-club/stop", { reason: "again" })).status).toBe(200);
    expect(await row()).toMatchObject({ end_told: null });
  });

  it("is deleted by the super admin alone, for good: data, backups, everyone's place; the 群号 stays taken", async () => {
    const g = await row();
    const store = site.GROUPS.get(site.GROUPS.idFromName(g.id));
    const backup = await store.backup(g.id);
    expect((await site.BACKUPS.list({ prefix: `${g.id}/` })).objects.map((o) => o.key)).toContain(backup);
    expect(await groupDb(site.GROUPS, g.id).prepare("SELECT COUNT(*) AS n FROM members").first("n")).toBe(1);
    // Stopped 98 days ago, the last reminder 8 days ago.
    await db
      .prepare("UPDATE groups SET suspended_at = ?, end_told = '7', end_told_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 98 * DAY).toISOString(), new Date(Date.now() - 8 * DAY).toISOString(), g.id)
      .run();
    expect(await waitingFor(db, "super")).toBe(1);
    expect(await waitingFor(db, "admin")).toBe(0);
    expect((await boss("/api/groups/manage")).data.deletable).toEqual([
      { slug: "quiet-club", name: "Quiet Club", stoppedAt: expect.any(String) },
    ]);
    expect((await boss("/api/groups/all/quiet-club")).data.stopped.end).toMatchObject({ daysLeft: 0, ready: true });

    // A 网站管理员 stops and resumes, and deletes nothing; its Owner can't either.
    await boss("/api/groups/reviewers/add", { email: "ann@example.com", role: "admin" });
    expect((await ann("/api/groups/manage")).data.deletable).toBeUndefined();
    expect((await ann("/api/groups/all/quiet-club/delete", { confirm: "quiet-club" })).status).toBe(403);
    expect((await erin("/api/groups/all/quiet-club/delete", { confirm: "quiet-club" })).status).toBe(403);
    // The 群号 typed again, exactly.
    expect((await boss("/api/groups/all/quiet-club/delete", { confirm: "quiet" })).status).toBe(400);
    expect(await groupBySlug(db, "quiet-club")).not.toBeNull();

    mails = [];
    expect(await boss("/api/groups/all/quiet-club/delete", { confirm: "quiet-club" })).toEqual({
      status: 200,
      data: { ok: true },
    });
    expect(await groupBySlug(db, "quiet-club")).toBeNull();
    expect((await site.BACKUPS.list({ prefix: `${g.id}/` })).objects).toEqual([]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE group_id = ?").bind(g.id).first("n")).toBe(0);
    expect(await db.prepare("SELECT slug, number FROM deleted_groups").all()).toMatchObject({
      results: [{ slug: "quiet-club", number: g.number }],
    });
    // Its Owner is told, in their language; they are in no group now.
    expect(to("erin")).toHaveLength(1);
    expect(to("erin")[0]!.subject).toBe('"Quiet Club" has been deleted');
    expect((await erin("/api/groups")).data.groups).toEqual([]);
    expect((await boss("/api/groups/log")).data[0]).toMatchObject({ what: "delete", subject: "Quiet Club" });
    expect((await boss("/api/groups/all/quiet-club")).status).toBe(404);
    expect((await erin("/g/quiet-club/api/public/site")).status).toBe(404);
    expect(await waitingFor(db, "super")).toBe(0);

    // Nobody gets the 群号 again, nor the number.
    expect(await slugFree(db, "quiet-club")).toBe(false);
    expect((await erin("/api/groups/address?slug=quiet-club")).data.problem).toContain("已经有人用了");
    expect((await erin("/api/groups/apply", { ...FORM, slug: "quiet-club-2" })).status).toBe(200);
    const { data } = await boss("/api/groups/applications");
    expect((await boss(`/api/groups/applications/${(data.applications ?? data)[0].id}/approve`, {})).status).toBe(200);
    expect((await groupBySlug(db, "quiet-club-2"))!.number).toBeGreaterThan(g.number);
  });
});
