import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { localToUtc, toLocal } from "../src/shared/time";
import { OWNER_PIN, setPassword } from "../src/worker/auth";
import { directory, groupBySlug } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { changeZone, sameClock } from "../src/worker/zoneChange";
import { futureDate, pinGiven } from "./helpers";

/** 每群一个时区 (Ke Li 2026-12-24): chosen in the application, changed by the Owner with the 安全 PIN. */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com" } as unknown as Env;
const db = directory(env);
const LA = "America/Los_Angeles";
const NY = "America/New_York";
const TAIPEI = "Asia/Taipei";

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
      site,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
const FORM = {
  groupName: "Taipei Smash",
  slug: "tz-taipei",
  theme: "minimal-forest",
  approval: false,
  username: "Erin",
  place: "Taipei",
  size: "10-30",
  intro: "Saturdays",
  agreed: true,
};
const EVENT = { startTime: "19:00", endTime: "21:00", location: "Gym", deadlineDays: 1, deadlineHours: 0 };
const group = async (slug: string) => groupEnv(withStore(site), (await groupBySlug(db, slug))!);

describe("sameClock", () => {
  it("keeps the date and the clock time, winter and summer", () => {
    // 7 pm in Los Angeles on a winter and a summer day is 7 pm in New York and in Taipei that day.
    for (const date of ["2026-01-15", "2026-07-15"]) {
      const at = localToUtc(date, "19:00", LA);
      for (const to of [NY, TAIPEI, "Europe/London"])
        expect(toLocal(sameClock(at, LA, to), to), `${date} ${to}`).toMatchObject({ date, time: "19:00" });
      expect(sameClock(sameClock(at, LA, TAIPEI), TAIPEI, LA)).toBe(at);
    }
    expect(sameClock("2026-01-16T03:00:00.000Z", LA, NY)).toBe("2026-01-16T00:00:00.000Z");
  });
});

describe("a group's time zone", () => {
  let erin: Awaited<ReturnType<typeof signIn>>;
  let boss: typeof erin;
  beforeAll(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });
  const make = async (form: Record<string, unknown>) => {
    [erin, boss] = [await signIn("erin"), await signIn("boss")];
    await boss("/api/groups/manage");
    const sent = await erin("/api/groups/apply", form);
    if (sent.status !== 200) return sent;
    const { data } = await boss("/api/groups/applications");
    const id = (data.applications ?? data)[0].id;
    return boss(`/api/groups/applications/${id}/approve`, {});
  };

  it("is asked for in the application and is the new group's from the start", async () => {
    expect((await make({ ...FORM, timeZone: "Mars/Olympus" })).data.error.message).toBe("请选择时区");
    expect((await make({ ...FORM, timeZone: TAIPEI })).status).toBe(200);
    expect((await groupBySlug(db, "tz-taipei"))!.time_zone).toBe(TAIPEI);
    expect((await erin("/g/tz-taipei/api/public/site")).data.timeZone).toBe(TAIPEI);
    expect((await boss("/api/groups/all/tz-taipei")).data.timeZone).toBe(TAIPEI);

    // 19:00 typed there is 19:00 in Taipei, on the date typed.
    const date = futureDate(7);
    const made = await erin("/g/tz-taipei/api/admin/google/events", { ...EVENT, date });
    expect(made.status, JSON.stringify(made.data)).toBe(200);
    const g = await group("tz-taipei");
    const e = (await g.DB.prepare("SELECT date, start_at, deadline_at FROM events").first<Record<string, string>>())!;
    expect(e.date).toBe(date);
    expect(e.start_at).toBe(localToUtc(date, "19:00", TAIPEI));
    const s = (await erin("/g/tz-taipei/api/admin/google/settings")).data;
    expect(s).toMatchObject({ timeZone: TAIPEI, timeZoneChanges: true });
  });

  it("is Pacific time for an application that named none", async () => {
    const { slug: _, ...rest } = FORM;
    expect((await make({ ...rest, slug: "tz-none", groupName: "No Zone" })).status).toBe(200);
    expect((await groupBySlug(db, "tz-none"))!.time_zone).toBeNull();
    expect((await erin("/g/tz-none/api/public/site")).data.timeZone ?? LA).toBe(LA);
  });

  it("is changed by the Owner with the PIN, and every event keeps its date and clock times", async () => {
    // The website's own database starts empty for every test (test/setup.ts): they sign in again.
    [erin, boss] = [await signIn("erin"), await signIn("boss")];
    const g = await group("tz-taipei");
    const before = (await g.DB.prepare("SELECT id, date, start_at, end_at, deadline_at FROM events").all<any>())
      .results;
    // Two draws: one still open at 8 pm, one already made.
    const draw = localToUtc(futureDate(3), "20:00", TAIPEI);
    await g.DB.batch(
      ["open", "drawn"].map((status) =>
        g.DB.prepare(
          `INSERT INTO lotteries (title, pool_size, prizes, draw_at, status, seed, seed_hash, created_at)
           VALUES (?, 10, '[]', ?, ?, 's', 'h', '2026-01-01')`,
        ).bind(status, draw, status),
      ),
    );
    const change = (who: typeof erin, body: unknown) => who("/g/tz-taipei/api/admin/google/settings/time-zone", body);
    // No PIN yet: it says so and changes nothing.
    expect((await change(erin, { timeZone: NY, password: "123456" })).data.error.code).toBe("pin_needed");
    await setPassword(g, "135790", true);
    expect(await g.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(OWNER_PIN).first("value")).toBeTruthy();
    expect((await change(erin, { timeZone: NY, password: "000000" })).status).toBe(401);
    expect((await change(erin, { timeZone: "Nowhere/Town", password: "135790" })).status).toBe(400);
    expect((await change(boss, { timeZone: NY, password: "135790" })).status).toBeGreaterThanOrEqual(401);
    expect((await groupBySlug(db, "tz-taipei"))!.time_zone).toBe(TAIPEI);

    expect(await change(erin, { timeZone: NY, password: "135790" })).toEqual({
      status: 200,
      data: { timeZone: NY, events: before.length },
    });
    expect((await groupBySlug(db, "tz-taipei"))!.time_zone).toBe(NY);
    expect((await erin("/g/tz-taipei/api/public/site")).data.timeZone).toBe(NY);
    const after = (await g.DB.prepare("SELECT id, date, start_at, end_at, deadline_at FROM events").all<any>()).results;
    expect(after).toHaveLength(1);
    for (const [i, e] of after.entries()) {
      expect(e.date).toBe(before[i].date);
      for (const k of ["start_at", "end_at", "deadline_at"])
        expect(toLocal(e[k], NY), k).toEqual(toLocal(before[i][k], TAIPEI));
    }
    const draws = (await g.DB.prepare("SELECT title, draw_at FROM lotteries").all<any>()).results;
    expect(Object.fromEntries(draws.map((d) => [d.title, d.draw_at]))).toEqual({
      open: localToUtc(futureDate(3), "20:00", NY),
      drawn: draw,
    });
    // The next event typed is in the new zone at once.
    const date = futureDate(9);
    expect((await erin("/g/tz-taipei/api/admin/google/events", { ...EVENT, date })).status).toBe(200);
    const made = await g.DB.prepare("SELECT start_at FROM events WHERE date = ?").bind(date).first<string>("start_at");
    expect(made).toBe(localToUtc(date, "19:00", NY));
    const log = (await erin("/g/tz-taipei/api/admin/google/group-audit")).data.entries as { detail: string }[];
    expect(log.some((l) => l.detail.includes(`时区从 ${TAIPEI} 改成 ${NY}`))).toBe(true);
    // The same zone again moves nothing.
    expect((await change(erin, { timeZone: NY, password: "135790" })).data).toEqual({ timeZone: NY, events: 0 });
  });

  it("is not for a website of one group", async () => {
    await expect(changeZone(env as unknown as Env, LA, NY)).rejects.toThrow("不能改");
  });
});
