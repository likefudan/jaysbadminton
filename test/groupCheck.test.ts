import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error a plain script, without types
import { countsOf, fails, message } from "../scripts/check-groups.mjs";
// @ts-expect-error a plain script, without types
import { signed } from "../scripts/group-ops.mjs";
import { accountFor, apply, createGroup, decide, directory, suspendGroup } from "../src/worker/directory";
import type { BackupEnv } from "../src/worker/groupBackup";
import { BACKUP_LATE_MS, backupTrouble, checkGroups, FIRST_BACKUP_MS, type Problem } from "../src/worker/groupCheck";
import { groupDb } from "../src/worker/groupDb";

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
    ids[slug] = (await createGroup(db, a.id, { name: slug, slug, theme: "minimal-coral" })).id;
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
    expect(countsOf(problems)).toEqual({ upgrade: 1, backup: 1, jobs: 0 });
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
});
