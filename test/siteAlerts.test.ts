import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { daysBefore } from "../src/worker/attendance";
import { directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { tellRunners } from "../src/worker/siteAlerts";
import { pinGiven } from "./helpers";

/** What waits in 管理 is also emailed to those who run the website (the review of 2026-12-24, F7). */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "Boss@Example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
} as unknown as Env;
const db = directory(env);
let mails: { to: string[]; subject: string; text: string }[];

beforeEach(async () => {
  await db.batch([
    ...["manage_log", "group_notes", "renames", "applications", "memberships", "groups", "accounts", "reviewers"].map(
      (t) => db.prepare(`DELETE FROM ${t}`),
    ),
    db.prepare("DELETE FROM site_settings WHERE key IN ('alerts_told', 'rising_seen', 'ai_budget')"),
  ]);
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    mails.push(JSON.parse(String(init?.body)));
    return Response.json({});
  });
});
afterEach(() => vi.restoreAllMocks());

async function signIn(email: string) {
  const raw = `session-${email}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${email}`, email)
    .run();
  await pinGiven(db, raw, email);
  return async (path: string, body?: unknown) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json()) as any };
  };
}
const today = toLocal(new Date(), DEFAULT_TZ).date;
const [before, month] = [daysBefore(`${today.slice(0, 7)}-01`, 1).slice(0, 7), today.slice(0, 7)];
/** A group whose AI cost was $1 last month and is this many dollars in `last`. */
const add = (slug: string, dollars: number, last = month) =>
  db
    .prepare(
      `INSERT INTO groups (id, slug, name, theme, created_at, figures)
       VALUES (?1, ?1, ?1, 'minimal-coral', '2026-01-01T00:00:00Z', ?2)
       ON CONFLICT (id) DO UPDATE SET figures = ?2`,
    )
    .bind(
      slug,
      JSON.stringify({
        ...{ members: 9, came: 5, events: 4, average: 8, weeks: [], last: today, next: null, venues: [] },
        ai: [
          { month: daysBefore(`${last}-01`, 1).slice(0, 7), photos: 1, used: used(1) },
          { month: last, photos: 2, used: used(dollars) },
        ],
      }),
    )
    .run();
const used = (dollars: number) => [{ use: "photo", model: "claude-opus-5", input: dollars * 200_000, output: 0 }];
const to = () => mails.map((m) => m.to[0]).sort();

describe("emails to those who run the website", () => {
  it("say at once that a group was flagged, to everyone who can act but the one who flagged it", async () => {
    const [boss, ada, lily] = [
      await signIn("boss@example.com"),
      await signIn("ada@example.com"),
      await signIn("lily@example.com"),
    ];
    await boss("/reviewers/add", { email: "lily@example.com" });
    await boss("/reviewers/add", { email: "ada@example.com", role: "admin" });
    await add("busy", 1);
    mails = [];
    // A plain note is for the page only.
    expect((await lily("/all/busy/note", { text: "看过了" })).status).toBe(200);
    expect(mails).toEqual([]);
    expect((await lily("/all/busy/note", { text: "群名像是冒用了球馆的名字", flagged: true })).status).toBe(200);
    expect(to()).toEqual(["ada@example.com", "boss@example.com"]);
    expect(mails[0]).toMatchObject({ subject: "「busy」被标记了" });
    expect(mails[0]!.text).toContain("lily@example.com）标记了「busy」，原因：群名像是冒用了球馆的名字");
    expect(mails[0]!.text).toContain(`${ORIGIN}/groups/manage/groups/busy`);
    // Flagged by one who runs the website: the others hear of it, in the language each last used.
    await db.prepare("UPDATE accounts SET lang = 'en' WHERE email = 'boss@example.com'").run();
    mails = [];
    expect((await ada("/all/busy/note", { text: "Too many photos", flagged: true })).status).toBe(200);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ["boss@example.com"], subject: '"busy" was flagged' });
  });

  it("say once a month that a group's AI cost shot up", async () => {
    const boss = await signIn("boss@example.com");
    await boss("/reviewers/add", { email: "ada@example.com", role: "admin" });
    await add("busy", 5);
    await add("calm", 1.5);
    // Its rise was in a month gone by, and nothing was sent since: not this month's news.
    await add("past", 5, before);
    mails = [];
    await tellRunners(site);
    expect(to()).toEqual(["ada@example.com", "boss@example.com"]);
    expect(mails[0]!.subject).toBe("「busy」这个月的 AI 花销涨得很快");
    expect(mails[0]!.text).toContain("· busy");
    expect(mails[0]!.text).not.toContain("calm");
    expect(mails[0]!.text).not.toContain("past");
    expect((await boss("/manage")).data.rising).toMatchObject([{ slug: "busy" }]);
    // The job runs every few minutes: nothing is said twice, whether or not anyone tapped 知道了.
    mails = [];
    await tellRunners(site);
    await boss("/all/busy/rising-seen", {});
    await tellRunners(site);
    expect(mails).toEqual([]);
    // Another group's rise is news of its own.
    await add("calm", 4);
    await tellRunners(site);
    expect(mails).toHaveLength(2);
    expect(mails[0]!.subject).toBe("「calm」这个月的 AI 花销涨得很快");
    // What was said in a month gone by is forgotten: the same group may rise again.
    await db
      .prepare("UPDATE site_settings SET value = ? WHERE key = 'alerts_told'")
      .bind(JSON.stringify({ "rising:busy": before, "rising:calm": before }))
      .run();
    await db.prepare("DELETE FROM site_settings WHERE key = 'rising_seen'").run();
    mails = [];
    await tellRunners(site);
    expect(mails).toHaveLength(2);
    expect(mails[0]!.subject).toBe("2 个群这个月的 AI 花销涨得很快");
  });

  it("say once that the month's AI budget is nearly spent, and once that it is all spent", async () => {
    const boss = await signIn("boss@example.com");
    await add("busy", 1.5);
    await add("calm", 1.5);
    expect((await boss("/settings", { budget: 4 })).status).toBe(200);
    mails = [];
    // $3 of $4: nothing yet.
    await tellRunners(site);
    expect(mails).toEqual([]);
    await add("calm", 1.9); // $3.40: past 80%
    await tellRunners(site);
    await tellRunners(site);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ["boss@example.com"], subject: "这个月的 AI 花销已到预算的 80%" });
    expect(mails[0]!.text).toContain(`${month} 到现在，全站的 AI 花了大约 $3.40，每月预算是 $4。`);
    await add("busy", 2);
    await add("calm", 2); // $4: all of it, and neither group's own cost more than doubled
    mails = [];
    await tellRunners(site);
    await tellRunners(site);
    expect(mails.map((m) => m.subject)).toEqual(["这个月的 AI 花销超过了预算"]);
    // A higher budget makes it "nearly" again: that was said already this month.
    expect((await boss("/settings", { budget: 5 })).status).toBe(200);
    mails = [];
    await tellRunners(site);
    expect(mails).toEqual([]);
    // Without a budget, or with nobody to tell, nothing is sent.
    expect((await boss("/settings", { budget: null })).status).toBe(200);
    await db.prepare("DELETE FROM site_settings WHERE key = 'alerts_told'").run();
    await tellRunners(site);
    await tellRunners({ ...site, SUPER_ADMIN_EMAIL: "" } as Env);
    expect(mails).toEqual([]);
  });
});
