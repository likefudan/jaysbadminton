import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DeadlineAlarm } from "../src/worker/deadlines";
import { accountFor, apply, createGroup, decide, directory, suspendGroup } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import { startGroupJobs } from "../src/worker/jobs";

/** The cron's jobs for the groups under /g/ (src/worker/jobs.ts). */
const site = withStore(env as unknown as Env);
const db = directory(env);
const groups: Record<string, { id: string; env: Env }> = {};

const dueAt = (slug: string) =>
  db.prepare("SELECT jobs_at FROM groups WHERE slug = ?").bind(slug).first<string>("jobs_at");
const minutesTo = async (slug: string) => (Date.parse((await dueAt(slug))!) - Date.now()) / 60_000;

/** An event whose sign-up closed an hour ago and which nobody has closed yet. */
const overdue = (of: Env) => {
  const at = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  return of.DB.prepare(
    `INSERT INTO events (code, date, start_at, end_at, location, deadline_at, deadline_offset_min, status, created_at)
     VALUES ('26-1', ?, ?, ?, 'x', ?, 60, 'open', ?)`,
  )
    .bind(at(20).slice(0, 10), at(20), at(22), at(-1), at(-48))
    .run();
};
const status = (of: Env) => of.DB.prepare("SELECT status FROM events").first<string>("status");

// The jobs run by themselves, in alarms nobody here awaits. One still running when this file ends
// (a group with an event going leaves no sign of having finished) was cut off in the middle, and
// Vitest then failed the whole run with "Closing rpc while "resolve" was pending", every test green.
// So the file counts the jobs that started and waits for every alarm to end before it does.
const alarm = DeadlineAlarm.prototype.alarm;
let jobs = 0;
const running = new Set<Promise<void>>();
DeadlineAlarm.prototype.alarm = function (this: DeadlineAlarm) {
  const run = (async () => {
    if (await this.ctx.storage.get("jobs")) jobs++; // the others are events' own alarms, which the jobs aim
    await alarm.call(this);
  })().finally(() => running.delete(run));
  running.add(run);
  return run;
};
afterAll(async () => {
  // Two groups' jobs in the first test, three in the last; then nothing running, twice in a row, as a
  // job's last step can set off an event's alarm.
  const quiet = () => expect([jobs, running.size]).toEqual([5, 0]);
  await vi.waitFor(quiet, { timeout: 8000, interval: 20 });
  await new Promise((r) => setTimeout(r, 100));
  await vi.waitFor(quiet, { timeout: 1000, interval: 20 });
  DeadlineAlarm.prototype.alarm = alarm;
});

beforeAll(async () => {
  await db.batch(["applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)));
  for (const slug of ["busy", "idle", "stopped"]) {
    const a = await accountFor(db, { provider: "google", sub: slug, email: `${slug}@x.co`, name: slug });
    const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
    await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
    const g = await createGroup(db, a.id, { name: slug, slug, theme: "minimal-coral" });
    groups[slug] = { id: g.id, env: await groupEnv(site, g) };
  }
  await overdue(groups.busy!.env);
  await overdue(groups.stopped!.env);
  await suspendGroup(db, "stopped", true);
});

describe("the groups' regular jobs", () => {
  it("run for each group in its own object, and not for a stopped one", async () => {
    expect(await startGroupJobs(site)).toBe(2);
    // Their alarms go off by themselves.
    await vi.waitFor(async () => expect(await status(groups.busy!.env)).toBe("closed"), 10_000);
    expect(await status(groups.stopped!.env)).toBe("open");
  });

  it("tell the directory the group's figures, for 管理", async () => {
    const seen = () => db.prepare("SELECT figures FROM groups WHERE slug = 'busy'").first<string>("figures");
    await vi.waitFor(async () => expect(JSON.parse((await seen())!)).toMatchObject({ members: 0, going: 1 }), 10_000);
  });

  it("come again at the next cron where an event is going, later where none is", async () => {
    await vi.waitFor(async () => expect(await minutesTo("idle")).toBeGreaterThan(30), 10_000);
    expect(await minutesTo("busy")).toBeLessThan(15);
    expect(await startGroupJobs(site)).toBe(0);
    await db.prepare("UPDATE groups SET jobs_at = ''").run();
    await suspendGroup(db, "stopped", false);
    expect(await startGroupJobs(site)).toBe(3);
    await vi.waitFor(async () => expect(await status(groups.stopped!.env)).toBe("closed"), 10_000);
    await vi.waitFor(async () => expect(await minutesTo("idle")).toBeGreaterThan(30), 10_000);
  });
});
