import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { daysBefore } from "../src/worker/attendance";
import { directory } from "../src/worker/directory";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { pinGiven } from "./helpers";

const ORIGIN = "https://jaysbadminton.test";
const site = () => ({
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "Boss@Example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
});
const db = directory(env);
let mails: { to: string[]; subject: string; text: string }[];

beforeEach(async () => {
  await db.batch(
    ["manage_log", "group_notes", "renames", "applications", "memberships", "groups", "accounts", "reviewers"].map(
      (t) => db.prepare(`DELETE FROM ${t}`),
    ),
  );
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    mails.push(JSON.parse(String(init?.body)));
    return Response.json({});
  });
});
afterEach(() => vi.restoreAllMocks());

/** Signed in as this Google account (or Apple ID); answers what a call does, its emails sent. */
async function signIn(email: string, sub = `sub-${email}`) {
  const raw = `session-${email}-${sub}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), sub, email)
    .run();
  await pinGiven(db, raw, email);
  return (path: string, body?: unknown, origin = ORIGIN) => call(path, body, `jb_member=${raw}`, origin);
}
async function call(path: string, body?: unknown, cookie = "", origin = ORIGIN, bindings: unknown = site()) {
  const work: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(`${ORIGIN}/api/groups${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    bindings as typeof env,
    { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
  );
  await Promise.all(work);
  return { status: res.status, data: (await res.json()) as any };
}
const FORM = {
  groupName: "周末羽毛球",
  slug: "weekend-club",
  theme: "minimal-coral",
  approval: true,
  username: "Kevin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "每周六",
  agreed: true,
};

describe("applying to start a group, and deciding it", () => {
  it("goes from the application to the super admin's approval, each told by email", async () => {
    const kevin = await signIn("kevin@example.com");
    const boss = await signIn("boss@example.com");
    expect((await kevin("")).data).toMatchObject({ role: null, groups: [], application: null, waiting: 0 });
    expect((await kevin("/apply", { ...FORM, agreed: false })).status).toBe(400);
    expect((await kevin("/apply", FORM)).status).toBe(200);
    expect(mails.map((m) => m.to)).toEqual([["boss@example.com"]]);
    expect(mails[0]!.text).toContain("周末羽毛球");
    expect((await kevin("")).data.application).toMatchObject({ status: "pending" });

    expect((await boss("")).data).toMatchObject({ role: "super", waiting: 1 });
    const [a] = (await boss("/applications")).data;
    expect(a).toMatchObject({ name: "kevin", size: "10-30", mine: false });
    expect(mails[0]!.text).toContain(`/groups/manage/applications/${a.id}`);
    expect((await boss(`/applications/${a.id}`)).data).toMatchObject({
      email: "kevin@example.com",
      applicant: { joined: 0, owns: 0, before: 0, refused: 0 },
    });
    // The approval makes the group (test/oneStep.test.ts follows it from there).
    expect((await boss(`/applications/${a.id}/approve`, { note: " 欢迎 " })).data).toMatchObject({
      status: "approved",
      slug: "weekend-club",
    });
    expect(mails[1]).toMatchObject({ to: ["kevin@example.com"], subject: "你的建群申请通过了" });
    expect(mails[1]!.text).toContain("审核的人说：欢迎");
    expect((await boss("/applications")).data).toEqual([]);
    expect((await boss("/applications/decided")).data).toMatchObject([
      { status: "approved", decidedBy: "boss", note: "欢迎", slug: "weekend-club" },
    ]);
    // What the reviewer wrote is on the applicant's own page too, not in the email alone.
    expect((await kevin("")).data.application).toMatchObject({ status: "approved", used: true, note: "欢迎" });
  });

  it("lets a 审核员 decide others' applications, not their own, and nothing more", async () => {
    const boss = await signIn("boss@example.com");
    const lily = await signIn("lily@example.com");
    const kevin = await signIn("kevin@example.com");
    expect((await lily("/applications")).status).toBe(403);
    expect((await boss("/reviewers/add", { email: "nobody" })).status).toBe(400);
    expect((await boss("/reviewers/add", { email: " Lily@Example.com " })).data).toMatchObject([
      { email: "lily@example.com", decided: 0 },
    ]);
    expect((await lily("")).data.role).toBe("reviewer");
    expect((await lily("/reviewers")).status).toBe(403);
    expect((await lily("/reviewers/add", { email: "kevin@example.com" })).status).toBe(403);

    const own = (await lily("/apply", { ...FORM, slug: "lilys-club", username: "Lily" })).data;
    const other = (await kevin("/apply", FORM)).data;
    // Both hear of Kevin's; Lily is not asked about her own.
    expect(mails.map((m) => m.to[0]).sort()).toEqual(["boss@example.com", "boss@example.com", "lily@example.com"]);
    expect((await lily(`/applications/${own.id}/approve`, {})).status).toBe(403);
    expect((await lily("/applications")).data.map((x: { mine: boolean }) => x.mine)).toEqual([true, false]);
    expect((await kevin("")).data.application).toMatchObject({ status: "pending", note: null });
    expect((await lily(`/applications/${other.id}/reject`, { note: "请写清楚在哪里打球" })).status).toBe(200);
    expect(mails.at(-1)).toMatchObject({ to: ["kevin@example.com"], subject: "你的建群申请没有通过" });
    expect((await kevin("")).data.application).toMatchObject({ status: "rejected", note: "请写清楚在哪里打球" });
    // The first decision counts.
    expect((await boss(`/applications/${other.id}/approve`, {})).status).toBe(400);
    expect((await boss(`/applications/${own.id}/approve`, {})).status).toBe(200);

    // What each decided; the emails and names of others only where they are needed.
    expect((await lily("/applications/decided?by=me")).data.map((x: { id: number }) => x.id)).toEqual([other.id]);
    expect((await lily("/manage")).data).toEqual({
      role: "reviewer",
      rally: false,
      pending: 0,
      oldest: null,
      renames: 0,
      decided: 1,
      groups: 1,
    });
    expect((await boss("/reviewers")).data).toMatchObject([{ name: "lily", decided: 1 }]);
    expect((await lily("/log")).status).toBe(403);
    expect((await boss("/log")).data.map((x: { what: string }) => x.what)).toEqual([
      "approve",
      "reject",
      "add_reviewer",
    ]);

    expect((await boss("/reviewers/remove", { email: "lily@example.com" })).data).toEqual([]);
    expect((await lily("/applications")).status).toBe(403);
    expect((await lily("/manage")).status).toBe(403);
  });

  it("puts the groups' figures together for the super admin, one by one for a 审核员", async () => {
    const boss = await signIn("boss@example.com");
    const lily = await signIn("lily@example.com");
    const kevin = await signIn("kevin@example.com");
    await boss("/reviewers/add", { email: "lily@example.com" });
    const today = toLocal(new Date(), DEFAULT_TZ).date;
    const used = (input: number) => [{ use: "photo", model: "claude-opus-5", input, output: 0 }];
    const [before, month] = [daysBefore(`${today.slice(0, 7)}-01`, 1).slice(0, 7), today.slice(0, 7)];
    const add = (slug: string, input: number, stopped: string | null, last: string) =>
      db
        .prepare(
          `INSERT INTO groups (id, slug, name, theme, created_at, suspended_at, figures) VALUES (?1, ?1, ?1, 'minimal-coral', '2026-01-01T00:00:00Z', ?2, ?3)`,
        )
        .bind(
          slug,
          stopped,
          JSON.stringify({
            ...{
              members: 9,
              came: 5,
              events: 4,
              average: 8,
              weeks: [],
              last,
              next: null,
              going: 1,
              unpaid: 2,
              cap: 30,
            },
            venues: [{ name: "Smash Center", city: "Milpitas", n: 3 }],
            ai: [
              { month: before, photos: 1, used: used(200_000) },
              { month, photos: 2, used: used(input) },
            ],
          }),
        )
        .run();
    await add("busy", 1_000_000, null, today);
    await add("calm", 200_000, null, daysBefore(today, 40));
    await add("off", 400_000, "2026-12-01", daysBefore(today, 200));

    expect((await boss("/manage")).data).toMatchObject({
      groups: 3,
      active: 1,
      events: 8,
      ai: { cost: 8, tokens: 1_600_000 },
      rising: [{ slug: "busy" }],
    });
    // It waits for the super admin, on the tab too.
    expect((await boss("")).data.waiting).toBe(1);
    expect((await lily("")).data.waiting).toBe(0);
    expect((await lily("/manage")).data.ai).toBeUndefined();
    expect((await lily("/ai")).status).toBe(403);
    const { months, groups } = (await boss("/ai")).data;
    expect(months.map((m: { photos: number }) => m.photos)).toEqual([3, 6]);
    expect(groups.map((g: { slug: string; cost: number }) => [g.slug, g.cost])).toEqual([
      ["busy", 5],
      ["off", 2],
      ["calm", 1],
    ]);

    const list = (await lily("/all")).data as { slug: string }[];
    expect(list.find((g) => g.slug === "calm")).toMatchObject({ activity: "quiet", members: 9, events: 4, ai: 1 });
    // A 审核员 is told nothing of payments; who can stop a group, how many bills that would leave open.
    const busy = (await lily("/all/busy")).data;
    expect(busy).toMatchObject({ activity: "active", figures: { came: 5 } });
    expect(busy.figures).not.toHaveProperty("unpaid");
    expect((await boss("/all/busy")).data.figures).toMatchObject({ came: 5, unpaid: 2 });
    // 管理 › 健康 is for who runs the website. Where the tests run nothing has been checked yet.
    expect((await lily("/health")).status).toBe(403);
    expect((await lily("/health/check", {})).status).toBe(403);
    expect((await boss("/health")).data).toMatchObject({ check: null, drills: { last: null, failed: [] } });
    expect((await boss("/manage")).data.trouble).toBe(0);
    // The rise is said on the group's page to who runs the website; 知道了 takes it off what waits, for the month.
    expect(busy).not.toHaveProperty("rising");
    expect((await boss("/all/busy")).data.rising).toBe(true);
    expect((await boss("/all/calm")).data.rising).toBe(false);
    expect((await lily("/all/busy/rising-seen", {})).status).toBe(403);
    expect((await boss("/all/busy/rising-seen", {})).status).toBe(200);
    expect((await boss("/all/busy")).data.rising).toBe(false);
    expect((await boss("/manage")).data.rising).toEqual([]);
    expect((await boss("")).data.waiting).toBe(0);
    // Next month's rise comes up again.
    await db.prepare("UPDATE site_settings SET value = ? WHERE key = 'rising_seen'").bind('{"busy":"2020-01"}').run();
    expect((await boss("/manage")).data.rising).toMatchObject([{ slug: "busy" }]);

    const { id } = (await kevin("/apply", { ...FORM, place: "milpitas 附近" })).data;
    const near = (await lily(`/applications/${id}`)).data.nearby;
    expect(near.map((g: { slug: string }) => g.slug).sort()).toEqual(["busy", "calm"]);
  });

  it("says no to what isn't there or can't be read", async () => {
    const boss = await signIn("boss@example.com");
    const kevin = await signIn("kevin@example.com");
    expect((await boss("/applications/999")).status).toBe(404);
    const { id } = (await kevin("/apply", FORM)).data;
    expect((await kevin(`/applications/${id}`)).status).toBe(403);
    expect((await boss(`/applications/${id}/reject`, { note: "长".repeat(301) })).status).toBe(400);
    expect((await boss("/applications")).data).toHaveLength(1);
  });

  it("gives a role to Google accounts only, and to nobody signed out or on another site", async () => {
    const apple = await signIn("boss@example.com", "apple:123");
    expect((await apple("")).data.role).toBeNull();
    expect((await call("")).status).toBe(401);
    const boss = await signIn("boss@example.com");
    expect((await boss("/reviewers/add", { email: "a@b.co" }, "https://evil.test")).status).toBe(403);
    expect((await call("", undefined, "", ORIGIN, { ...site(), DIRECTORY: undefined })).status).toBe(404);
  });
});
