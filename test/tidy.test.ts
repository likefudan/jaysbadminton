import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { directory, forgetIdleAccounts } from "../src/worker/directory";
import { APPLICATION_DAYS, tidyDirectory, tidyGroup } from "../src/worker/tidy";

/** What is kept only for a while (Ke Li 2026-12-25: collect as little as possible). */
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe("what is kept only for a while", () => {
  it("a group forgets the message of a decided application, records after 2 years and AI calls after 1", async () => {
    const db = env.DB;
    const member = (id: string, status: string) =>
      db
        .prepare(
          "INSERT INTO members (id, username, wechat_nickname, status, requested_at, application_message) VALUES (?, ?, '', ?, ?, '我是小明的朋友')",
        )
        .bind(id, id, status, ago(1));
    const audit = (at: string) =>
      db.prepare("INSERT INTO group_audit (actor_id, action, detail, at) VALUES ('T1', 'approve', '', ?)").bind(at);
    const used = (at: string) =>
      db
        .prepare(
          "INSERT INTO ai_usage (request, use, model, effort, input_tokens, output_tokens, ok, created_at) VALUES (?, 'photo', 'm', 'low', 1, 1, 1, ?)",
        )
        .bind(at, at);
    await db.batch([
      member("T1", "active"),
      member("T2", "pending"),
      audit(ago(800)),
      audit(ago(700)),
      used(ago(400)),
      used(ago(300)),
    ]);
    await tidyGroup(env);
    const { results } = await db
      .prepare("SELECT id, application_message AS m FROM members WHERE id IN ('T1', 'T2') ORDER BY id")
      .all();
    expect(results).toEqual([
      { id: "T1", m: null },
      { id: "T2", m: "我是小明的朋友" },
    ]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM group_audit").first("n")).toBe(1);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM ai_usage").first("n")).toBe(1);
  });

  it("the website forgets a refused application after 90 days, and then its account; an approved one keeps who and when", async () => {
    const db = directory(env);
    const old = ago(APPLICATION_DAYS + 1);
    const recent = ago(APPLICATION_DAYS - 1);
    const account = (id: string) =>
      db
        .prepare("INSERT INTO accounts (id, provider, sub, email, name, created_at) VALUES (?, 'google', ?, ?, ?, ?)")
        .bind(id, `sub-${id}`, `${id}@example.com`, id, ago(400));
    const applied = (who: string, status: string, at: string, group: string | null) =>
      db
        .prepare(
          `INSERT INTO applications (account_id, group_name, place, size, intro, status, applied_at, decided_at, group_id, username, used_at)
           VALUES (?1, ?1, 'San Jose', '10-30', 'Saturdays', ?2, ?3, ?3, ?4, 'Ivy', ?5)`,
        )
        .bind(who, status, at, group, group && at);
    const rename = (id: number, status: string, at: string | null) =>
      db
        .prepare(
          `INSERT INTO renames (id, group_id, old_name, new_name, asked_by, asked_email, asked_at, status, decided_at)
           VALUES (?, 'tg', 'A', 'B', 'Ivy', 'ivy@example.com', ?, ?, ?)`,
        )
        .bind(id, ago(5), status, at);
    const logged = (at: string) =>
      db
        .prepare("INSERT INTO manage_log (at, by_email, what, subject) VALUES (?, 'boss@example.com', 'stop', 'x')")
        .bind(at);
    await db.batch([
      ...["refused", "lately", "owner"].map(account),
      db.prepare(
        "INSERT INTO groups (id, slug, number, name, theme, owner_id, created_at) VALUES ('tg', 'tidy', 91, 'Tidy', 'minimal-forest', 'owner', '2026-01-01')",
      ),
      applied("refused", "rejected", old, null),
      applied("lately", "rejected", recent, null),
      applied("owner", "approved", old, "tg"),
      rename(901, "approved", ago(2)),
      rename(902, "pending", null),
      logged(ago(800)),
      logged(ago(700)),
    ]);
    const gone = await db.prepare("SELECT id FROM manage_log ORDER BY at LIMIT 1").first<number>("id");
    const kept = await db.prepare("SELECT id FROM manage_log ORDER BY at DESC LIMIT 1").first<number>("id");
    await db.batch(
      [gone, kept].map((id) =>
        db
          .prepare("INSERT INTO announce_to (log_id, email, groups, result) VALUES (?, 'ivy@example.com', 'G', 'sent')")
          .bind(id),
      ),
    );
    await tidyDirectory(db);
    // Who an old announcement went to is forgotten with it.
    expect((await db.prepare("SELECT log_id FROM announce_to").all()).results).toEqual([{ log_id: kept }]);
    const { results } = await db
      .prepare("SELECT account_id AS who, place, size, intro, username FROM applications ORDER BY account_id")
      .all();
    expect(results).toEqual([
      { who: "lately", place: "San Jose", size: "10-30", intro: "Saturdays", username: "Ivy" },
      { who: "owner", place: "San Jose", size: "10-30", intro: "", username: null },
    ]);
    const emails = await db.prepare("SELECT id, asked_email AS e FROM renames ORDER BY id").all();
    expect(emails.results).toEqual([
      { id: 901, e: null },
      { id: 902, e: "ivy@example.com" },
    ]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM manage_log").first("n")).toBe(1);
    // Nothing holds the refused applicant's account any more.
    await forgetIdleAccounts(db, null);
    const left = await db.prepare("SELECT id FROM accounts ORDER BY id").all<{ id: string }>();
    expect(left.results.map((a) => a.id)).toEqual(["lately", "owner"]);
  });
});
