import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error a plain script, without types
import { countsOf, fails, message } from "../scripts/check-groups.mjs";
// @ts-expect-error a plain script, without types
import { signed } from "../scripts/group-ops.mjs";
import { accountFor, apply, createGroup, decide, directory, groupBySlug, suspendGroup } from "../src/worker/directory";
import { BACKUP_BIG, type BackupEnv } from "../src/worker/groupBackup";
import {
  BACKUP_LATE_MS,
  backupTrouble,
  bigTrouble,
  checkGroups,
  drillList,
  FIRST_BACKUP_MS,
  DRILL_LATE_MS,
  mailTrouble,
  PHOTOS_LATE_MS,
  PUSH_FAILURES,
  aiTrouble,
  type Problem,
  pushTrouble,
  photosTrouble,
  siteTrouble,
} from "../src/worker/groupCheck";
import { emailProblemAlert, recordTidyError } from "../src/worker/health";
import { BOT_WAITING, botTrouble, watchBot } from "../src/worker/telegram";
import { PHOTOS_KEY } from "../src/worker/healthKeys";
import { notePushes } from "../src/worker/push";
import { siteJobFailed, tellStopped } from "../src/worker/siteAlerts";
import { GROUP_MAIL_A_DAY, sendEmail } from "../src/worker/approvalEmail";
import { setSetting } from "../src/worker/db";
import type { Env } from "../src/worker/env";
import { groupDb, withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import {
  CHECK_LATE_MS,
  checkAndKeep,
  checkNow,
  checkStopped,
  healthOf,
  keepDrill,
  troubleCount,
} from "../src/worker/siteHealth";

/** The check of all groups after a release and every day (src/worker/groupCheck.ts). */
const site = env as unknown as BackupEnv;
const db = directory(site);
const ids: Record<string, string> = {};
const DAY = 24 * 3600_000;

const stub = (slug: string) => site.GROUPS.get(site.GROUPS.idFromName(ids[slug]!));
const of = (problems: Problem[], slug: string) => problems.filter((p) => p.group === slug).map((p) => p.what);

beforeAll(async () => {
  await db.batch(["applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)));
  for (const slug of ["well", "broken", "stale", "stuck", "stopped"]) {
    const a = await accountFor(db, { provider: "google", sub: slug, email: `${slug}@x.co`, name: slug });
    const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
    await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
    ids[slug] = (await createGroup(db, a.id, { name: slug, slug, theme: "court-coral" })).id;
  }
});

describe("the check of all groups", () => {
  it("finds nothing wrong with new groups, and wakes each one", async () => {
    const { checked, problems, more } = await checkGroups(site);
    expect({ checked, problems, more }).toEqual({ checked: 6, problems: [], more: false });
    // Each has its tables and its first backup planned.
    expect((await stub("well").health()).alarm).toBeGreaterThan(Date.now());
  });

  it("names a group whose tables can't be brought up to the release, and still checks the others", async () => {
    // As after a release with a step this group's data can't take: a column that is already there.
    const step = env.TEST_MIGRATIONS.find((m) => m.queries.some((q) => /ALTER TABLE \w+ ADD COLUMN/i.test(q)))!;
    await runInDurableObject(stub("broken"), (_object, state) => {
      state.storage.sql.exec("DELETE FROM d1_migrations WHERE name = ?", step.name);
    });
    await stub("broken")
      .restart()
      .catch(() => {});
    const { checked, problems } = await checkGroups(site);
    expect(checked).toBe(6);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ group: "broken", what: "upgrade" });
    expect(problems[0]!.detail).toMatch(/duplicate column/i);
  });

  it("names a group whose weekly backup is late, or whose jobs stopped or failed", async () => {
    const old = new Date(Date.now() - BACKUP_LATE_MS - DAY).toISOString();
    await runInDurableObject(stub("stale"), (_object, state) => {
      state.storage.kv.put("backup", { at: old, name: "x" });
    });
    await db.prepare("UPDATE groups SET jobs_at = ? WHERE slug IN ('stuck', 'stopped')").bind(old).run();
    await suspendGroup(db, "stopped", true);
    await groupDb(site.GROUPS, ids.well!)
      .prepare("INSERT INTO settings (key, value) VALUES ('cron_last_error_at', ?), ('cron_last_error', 'boom')")
      .bind(new Date().toISOString())
      .run();
    const { problems } = await checkGroups(site);
    expect(of(problems, "stale")).toEqual(["backup"]);
    expect(of(problems, "stuck")).toEqual(["jobs"]);
    expect(of(problems, "stopped")).toEqual([]); // a stopped group's jobs don't run
    expect(of(problems, "well")).toEqual(["jobs"]);
    expect(problems.find((p) => p.group === "well")!.detail).toContain("boom");
    // A failure of more than a day ago has been told.
    await groupDb(site.GROUPS, ids.well!)
      .prepare("UPDATE settings SET value = ? WHERE key = 'cron_last_error_at'")
      .bind(new Date(Date.now() - 2 * DAY).toISOString())
      .run();
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
  });

  it("names a group, or the website itself, whose emails keep failing to go out", async () => {
    const mail = { ...site, RESEND_API_KEY: "re_test", EMAIL_FROM: "x@x.co" };
    const group = await groupEnv(withStore(mail), (await groupBySlug(db, "well"))!);
    const send = (env: Env) => sendEmail(env, { to: "a@x.co", subject: "s", text: "t", key: "k" });
    const answer = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 500 }));
    // One that fails may be one address; three in a row is the sending itself.
    expect([await send(group), await send(group)]).toEqual(["failed", "failed"]);
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    expect(await send(group)).toBe("failed");
    for (let i = 0; i < 3; i++) await send(mail);
    const { problems } = await checkGroups(site);
    expect(of(problems, "well")).toEqual(["email"]);
    expect(of(problems, "website")).toEqual(["email"]);
    expect(problems.find((p) => p.group === "well")!.detail).toContain("3 emails in a row");
    // Nothing of whom it was for is kept, or told.
    expect(JSON.stringify(problems)).not.toContain("a@x.co");
    // One that goes out ends it; and an old failure has been told.
    answer.mockImplementation(async () => Response.json({ id: "1" }));
    expect(await send(group)).toBe("sent");
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    expect(
      mailTrouble({ mail_failures: "5", mail_failed_at: new Date(Date.now() - 2 * DAY).toISOString() }, Date.now()),
    ).toBeNull();
    // A group's day holds so many emails (they all go through the website's one account): the ones
    // after that are not sent, and the check names the group.
    const day = (n: number, date = new Date().toISOString().slice(0, 10)) =>
      setSetting(group.DB, "mail_day", `${date}:${n}`).run();
    await day(GROUP_MAIL_A_DAY - 1);
    expect(await send(group)).toBe("sent");
    const posted = answer.mock.calls.length;
    expect([await send(group), await send(group)]).toEqual(["failed", "failed"]);
    expect(answer.mock.calls.length).toBe(posted);
    expect((await checkGroups(site)).problems.find((p) => p.group === "well")!.detail).toContain(
      `limit of ${GROUP_MAIL_A_DAY} emails a day`,
    );
    // The website's own emails are not a group's; and another day starts from one.
    for (let i = 0; i < 3; i++) expect(await send(mail)).toBe("sent");
    await day(GROUP_MAIL_A_DAY + 5, "2020-01-01");
    expect(await send(group)).toBe("sent");
    expect(mailTrouble({ mail_capped_at: new Date(Date.now() - 2 * DAY).toISOString() }, Date.now())).toBeNull();
    await group.DB.prepare("DELETE FROM settings WHERE key = 'mail_capped_at'").run();
    await send(mail);
    answer.mockRestore();
  });

  it("rehearses getting data back for the directory every week and for the groups in turn", async () => {
    const all = Object.values(ids).sort();
    expect(await drillList(site)).toEqual(["directory", ...all]);
    const WEEK = 7 * DAY;
    // Two a week: every group has its turn, and none twice before the others.
    const turns = await Promise.all([0, 1, 2].map((w) => drillList(site, w * WEEK, 2)));
    expect(turns.every((t) => t[0] === "directory" && t.length === 3)).toBe(true);
    expect([...new Set(turns.flatMap((t) => t.slice(1)))].sort()).toEqual(all);
  });

  it("keeps what it found, and how the rehearsals went, for 管理 › 健康", async () => {
    expect((await healthOf(site)).check).toBeNull();
    await stub("well").backup(ids.well!);
    await checkAndKeep(site);
    const { on, check } = await healthOf(site);
    expect(on).toBe(true);
    expect(check).toMatchObject({ checked: 6, more: false });
    expect(check!.total).toBe(check!.problems.length);
    // How big the backups are: the directory's and the biggest group's, once one was made.
    expect(check!.sizes.big).toBe(BACKUP_BIG);
    expect(check!.sizes.biggest).toMatchObject({ group: "well", name: "well", raw: expect.any(Number) });
    expect(check!.sizes.biggest!.raw).toBeGreaterThan(check!.sizes.biggest!.bytes);
    // A group is named, with its address; the page links to it.
    expect(check!.problems.find((p) => p.slug === "broken")).toMatchObject({
      what: "upgrade",
      where: "group",
      name: "broken",
    });
    expect(await troubleCount(site)).toBe(check!.total);
    // 现在检查 wakes every group: once a minute.
    await expect(checkNow(site)).rejects.toThrow("刚检查过");
    await keepDrill(site, "directory", true);
    await keepDrill(site, ids.well!, true);
    await keepDrill(site, ids.stale!, false);
    expect((await healthOf(site)).drills).toMatchObject({
      done: 2,
      groups: 6,
      failed: [{ where: "group", slug: "stale", name: "stale" }],
    });
    // One that works the next time is no longer listed.
    await keepDrill(site, ids.stale!, true);
    expect((await healthOf(site)).drills).toMatchObject({ done: 3, failed: [] });
  });

  it("says so when a backup is getting too big to be made", () => {
    const health = (raw: number) => ({ backupAt: null, alarm: null, size: { raw, bytes: raw / 4 } });
    expect(bigTrouble({ backupAt: null, alarm: null })).toBeNull();
    expect(bigTrouble(health(BACKUP_BIG))).toBeNull();
    expect(bigTrouble(health(BACKUP_BIG + 1_000_000))).toMatch(/9\.0 MB of rows; near 16 MB/);
  });

  it("knows a first backup that never came from one that is still to come", () => {
    const at = Date.now();
    const planned = { backupAt: null, alarm: at + 1000 };
    expect(backupTrouble(planned, at - DAY, at)).toBeNull();
    expect(backupTrouble(planned, at - FIRST_BACKUP_MS - 1000, at)).toBe("no backup yet");
    expect(backupTrouble({ backupAt: null, alarm: null }, at, at)).toMatch(/none is planned/);
    expect(backupTrouble({ backupAt: new Date(at - 7 * DAY).toISOString(), alarm: null }, 0, at)).toBeNull();
    expect(backupTrouble({ backupAt: new Date(at - 9 * DAY).toISOString(), alarm: at }, 0, at)).toMatch(/is from/);
  });

  it("answers only a signed request", async () => {
    const ask = (init: RequestInit) =>
      exports.default.fetch(new Request("https://x.test/api/ops/groups", { method: "POST", ...init }));
    expect((await ask(signed({ action: "check" }, "wrong"))).status).toBe(403);
    const res = await ask(signed({ action: "check" }, site.GROUP_BACKUP_KEY));
    expect(res.status).toBe(200);
    const { checked, problems } = (await res.json()) as { checked: number; problems: Problem[] };
    expect(checked).toBe(6);
    expect(of(problems, "broken")).toEqual(["upgrade"]);
  });
});

describe("what CI does with the check", () => {
  const problems: Problem[] = [
    { group: "sbbc", what: "upgrade", detail: "duplicate column name: x" },
    { group: "directory", what: "backup", detail: "no backup yet" },
  ];

  it("fails a release only for a group that can't be opened, the daily run for anything", () => {
    expect(fails(problems, "upgrade")).toBe(1);
    expect(fails(problems.slice(1), "upgrade")).toBe(0);
    expect(fails(problems.slice(1), undefined)).toBe(1);
    expect(fails([], undefined)).toBe(0);
    expect(countsOf(problems)).toEqual({
      upgrade: 1,
      backup: 1,
      big: 0,
      tidy: 0,
      push: 0,
      ai: 0,
      venmo: 0,
      telegram: 0,
      photos: 0,
      drill: 0,
      jobs: 0,
      email: 0,
    });
  });

  it("tells the developers which groups, in words", () => {
    const text = message({
      origin: "https://badminton.llmat.dev",
      when: "发布 v2026.12.24 之后",
      checked: 5,
      problems,
      more: false,
      link: "https://github.com/x/y/actions/runs/1",
    });
    expect(text).toContain("badminton.llmat.dev 发布 v2026.12.24 之后检查了 4 个群和群目录，有 2 个问题");
    expect(text).toContain("· /g/sbbc：数据库升级失败，这个群现在打不开（duplicate column name: x）");
    expect(text).toContain("· 群目录：每周备份没有按时做（no backup yet）");
    expect(text.endsWith("actions/runs/1")).toBe(true);
    const many = message({
      origin: "https://x.test",
      when: "",
      checked: 31,
      problems: Array.from({ length: 30 }, () => problems[0]!),
      more: true,
    });
    expect(many).toContain("…还有 10 条");
    expect(many).toContain("没有全部检查到");
  });

  it("names what is no longer cleared away, in a group or by the website itself", async () => {
    const group = await groupEnv(withStore(site), (await groupBySlug(db, "well"))!);
    await recordTidyError(group, new Error("no such table: old_things"));
    await siteJobFailed(site, "tidying the directory", new Error("boom"));
    const { problems } = await checkGroups(site);
    expect(of(problems, "well")).toEqual(["tidy"]);
    expect(problems.find((p) => p.group === "well")!.detail).toContain("old_things");
    expect(of(problems, "website")).toEqual(["tidy"]);
    expect(problems.find((p) => p.group === "website")!.detail).toContain("tidying the directory: boom");
    // Not the Owner's to act on: the weekly digest's own note stays as it was.
    const digest = await group.DB.prepare("SELECT value FROM settings WHERE key = 'cron_last_error'").first("value");
    expect(digest).toBe("boom");
    // A failure of more than a day ago has been told.
    const later = (await siteTrouble(db, [], Date.now() + 2 * DAY)).filter((p) => p.what === "tidy");
    expect(later).toEqual([]);
    await group.DB.prepare("DELETE FROM settings WHERE key LIKE 'tidy_last_error%'").run();
    await db.prepare("DELETE FROM site_settings WHERE key = 'tidy_last_error'").run();
  });

  it("names a rehearsal that failed, and says when the rehearsals stopped", async () => {
    const groups = Object.entries(ids).map(([slug, id]) => ({ id, slug }));
    await keepDrill(site, ids.stale!, false);
    await keepDrill(site, "gone-group", false);
    const found = await siteTrouble(db, groups, Date.now());
    // A group that is no longer there has nothing to get back.
    expect(found).toEqual([{ group: "stale", what: "drill", detail: expect.stringContaining("failed") }]);
    expect(of((await checkGroups(site)).problems, "stale")).toContain("drill");
    await keepDrill(site, ids.stale!, true);
    await keepDrill(site, "gone-group", true);
    expect(await siteTrouble(db, groups, Date.now())).toEqual([]);
    // Every Monday: nine days without one and it no longer runs.
    const late = await siteTrouble(db, groups, Date.now() + DRILL_LATE_MS + DAY);
    expect(late).toEqual([
      { group: "website", what: "drill", detail: expect.stringContaining("last weekly rehearsal") },
    ]);
  });

  it("names 头像 photos whose file is gone, and a matching that stopped", async () => {
    const at = Date.now();
    const iso = new Date(at).toISOString();
    expect(photosTrouble(null, at)).toBeNull();
    expect(photosTrouble({ at: iso, lost: 0 }, at)).toBeNull();
    expect(photosTrouble({ at: iso, lost: 2 }, at)).toBe("2 photos have no file any more");
    expect(photosTrouble({ at: iso }, at + PHOTOS_LATE_MS + 1000)).toMatch(/last matched/);
    await db
      .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
      .bind(PHOTOS_KEY, JSON.stringify({ at: iso, rows: 3, files: 2, lost: 1 }))
      .run();
    expect(of((await checkGroups(site)).problems, "website")).toEqual(["photos"]);
    await db.prepare("DELETE FROM site_settings WHERE key = ?").bind(PHOTOS_KEY).run();
  });

  it("names a group whose pushes keep failing to go out, browsers' and the apps' apart", async () => {
    const group = await groupEnv(withStore(site), (await groupBySlug(db, "well"))!);
    const web = (outcome: "sent" | "retry" | "drop" | "gone") => ({ endpoint: "https://push.example/1", outcome });
    const app = (outcome: "sent" | "retry") => ({ endpoint: "fcm:token-of-an-app-0123456789", outcome });
    // One browser that no longer takes them is not the sending itself; one that is gone is nothing at all.
    await notePushes(group, [web("retry"), web("drop"), web("gone")]);
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    await notePushes(
      group,
      Array.from({ length: PUSH_FAILURES - 2 }, () => web("retry")),
    );
    const { problems } = await checkGroups(site);
    expect(of(problems, "well")).toEqual(["push"]);
    expect(problems.find((p) => p.group === "well")!.detail).toMatch(/^10 pushes to browsers in a row/);
    // Nothing of whom it was for is kept, or told.
    expect(JSON.stringify(problems)).not.toContain("push.example");
    // One that goes out ends it, also beside others that fail.
    await notePushes(group, [web("retry"), web("sent")]);
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    // The apps' pushes go through a service of their own: browsers that work don't hide that it stopped.
    const apps = {
      ...group,
      FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "e", private_key: "k" }),
    };
    await notePushes(apps, [...Array.from({ length: PUSH_FAILURES }, () => app("retry")), web("sent")]);
    expect((await checkGroups(site)).problems.find((p) => p.group === "well")!.detail).toMatch(/to the phone apps/);
    // Turned off here on purpose: not counted.
    await notePushes(group, [app("retry")]);
    const failures = await group.DB.prepare("SELECT value FROM settings WHERE key = 'push_app_failures'").first(
      "value",
    );
    expect(failures).toBe(String(PUSH_FAILURES));
    // An old row of failures has been told.
    const old = new Date(Date.now() - 2 * DAY).toISOString();
    expect(pushTrouble({ push_web_failures: "50", push_web_failed_at: old }, Date.now())).toBeNull();
    await group.DB.prepare("DELETE FROM settings WHERE key LIKE 'push_%'").run();
  });

  it("names a group whose AI mostly gets no answer, or that got a Venmo receipt it could not read", async () => {
    const group = await groupEnv(withStore(site), (await groupBySlug(db, "well"))!);
    const asked = (request: string, ok: number, at = new Date().toISOString()) =>
      group.DB.prepare(
        "INSERT INTO ai_usage (request, use, model, effort, ok, created_at) VALUES (?, 'photo', 'm', 'low', ?, ?)",
      )
        .bind(request, ok, at)
        .run();
    // The first model failed and the other answered: that one was answered.
    await asked("a", 0);
    await asked("a", 1);
    await asked("b", 0);
    await asked("c", 0);
    // Of yesterday's nothing is told any more.
    await asked("old", 0, new Date(Date.now() - 2 * DAY).toISOString());
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    await asked("d", 0);
    const { problems } = await checkGroups(site);
    expect(of(problems, "well")).toEqual(["ai"]);
    expect(problems.find((p) => p.group === "well")!.detail).toMatch(/^3 of the 4 things asked/);
    expect(aiTrouble(10, 3)).toBeNull(); // most were answered
    await group.DB.prepare("DELETE FROM ai_usage").run();

    // Venmo changing its emails is every group's trouble: told here as well as to the Owner.
    await emailProblemAlert(group, "wrong_recipient");
    expect(of((await checkGroups(site)).problems, "well")).toEqual([]);
    await emailProblemAlert(group, "parse_failed");
    expect(of((await checkGroups(site)).problems, "well")).toEqual(["venmo"]);
    await group.DB.prepare("DELETE FROM settings WHERE key = 'venmo_unread_at'").run();
  });

  it("asks Telegram once an hour how the bot all groups share is, and names what is wrong", async () => {
    const at = Date.now();
    const hook = { url: "https://x.co/api/telegram/webhook", pending_update_count: 0 };
    expect(botTrouble({ ok: true, result: hook }, at)).toBeNull();
    expect(botTrouble({ ok: false, error_code: 401, description: "Unauthorized" }, at)).toMatch(
      /refuses the bot's token/,
    );
    expect(botTrouble({ ok: true, result: { url: "" } }, at)).toMatch(/hears nothing/);
    expect(botTrouble({ ok: true, result: { ...hook, pending_update_count: BOT_WAITING + 1 } }, at)).toMatch(/waiting/);
    const failed = { ...hook, last_error_date: Math.floor(at / 1000) - 60, last_error_message: "Wrong response: 500" };
    expect(botTrouble({ ok: true, result: failed }, at)).toMatch(/Wrong response: 500/);
    expect(
      botTrouble({ ok: true, result: { ...failed, last_error_date: failed.last_error_date - 2 * 86400 } }, at),
    ).toBeNull();

    let said: unknown = { ok: true, result: failed };
    const answer = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(said));
    try {
      await watchBot(site, db, at);
      expect(String(answer.mock.calls[0]![0])).toContain("/getWebhookInfo");
      expect(of((await checkGroups(site)).problems, "website")).toEqual(["telegram"]);
      // Not asked again within the hour; after it, what is well again is no longer told.
      said = { ok: true, result: hook };
      await watchBot(site, db, at + 60_000);
      expect(answer).toHaveBeenCalledTimes(1);
      await watchBot(site, db, at + 3601_000);
      expect(answer).toHaveBeenCalledTimes(2);
      expect(of((await checkGroups(site)).problems, "website")).toEqual([]);
      // Telegram not answering at all says nothing of the bot: what was kept stays.
      answer.mockImplementation(async () => {
        throw new Error("network");
      });
      await watchBot(site, db, at + 2 * 3601_000);
      expect(of((await checkGroups(site)).problems, "website")).toEqual([]);
    } finally {
      answer.mockRestore();
      await db.prepare("DELETE FROM site_settings WHERE key = 'telegram_bot_watched'").run();
    }
  });

  it("tells who runs the website, once, that the daily check itself has stopped", async () => {
    await checkAndKeep(site);
    expect((await healthOf(site)).check!.late).toBe(false);
    expect(await checkStopped(site)).toBeNull();
    const mail = { ...site, RESEND_API_KEY: "re_test", EMAIL_FROM: "x@x.co", SUPER_ADMIN_EMAIL: "boss@x.co" };
    const answer = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "1" }));
    await tellStopped(mail);
    expect(answer).not.toHaveBeenCalled();
    // Two days later nothing has checked since.
    vi.useFakeTimers({ now: Date.now() + CHECK_LATE_MS + DAY, toFake: ["Date"] });
    try {
      expect((await healthOf(site)).check!.late).toBe(true);
      // The test site is checked only when main changes.
      expect(await checkStopped({ ...site, ENVIRONMENT: "staging" })).toBeNull();
      await tellStopped(mail);
      expect(answer).toHaveBeenCalledTimes(1);
      const sent = JSON.parse(String(answer.mock.calls[0]![1]!.body));
      expect(sent.to).toEqual(["boss@x.co"]);
      expect(sent.subject).toBe("所有群的每日检查停了");
      // The next run of the jobs does not say it again.
      await tellStopped(mail);
      expect(answer).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      answer.mockRestore();
    }
  });
});
