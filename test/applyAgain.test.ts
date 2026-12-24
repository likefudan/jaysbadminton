import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import {
  AGAIN_DAYS,
  IDLE_DAYS,
  applyAfter,
  directory,
  forgetIdleAccounts,
  tellsReviewers,
} from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { pinGiven } from "./helpers";

/** Applying again and again, and accounts nobody uses (the review of 2026-12-24, S7). */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com" } as unknown as Env;
const db = directory(env);
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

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
  groupName: "Try Again",
  slug: "try-again",
  theme: "minimal-forest",
  approval: false,
  username: "Ivy",
  place: "San Jose",
  size: "10-30",
  intro: "Saturdays",
  agreed: true,
};
const idOf = (email: string) => db.prepare("SELECT id FROM accounts WHERE email = ?").bind(email).first<string>("id");

describe("applying again", () => {
  beforeAll(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });

  it("is open at once after one refusal, and waits a few days after two", async () => {
    const [ivy, boss] = [await signIn("ivy"), await signIn("boss")];
    await boss("/api/groups/manage");
    const refuse = async () => {
      const { data } = await boss("/api/groups/applications");
      const id = (data.applications ?? data)[0].id;
      expect((await boss(`/api/groups/applications/${id}/reject`, { note: "再想想" })).status).toBe(200);
    };
    expect((await ivy("/api/groups/apply", FORM)).status).toBe(200);
    await refuse();
    // Once refused: they may send a better one right away.
    expect((await ivy("/api/groups")).data.applyAfter).toBeNull();
    expect((await ivy("/api/groups/apply", FORM)).status).toBe(200);
    await refuse();
    // Twice: not for a few days, and the page is told from when.
    const me = (await ivy("/api/groups")).data;
    const days = (Date.parse(me.applyAfter) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(AGAIN_DAYS - 0.01);
    expect(days).toBeLessThanOrEqual(AGAIN_DAYS);
    const again = await ivy("/api/groups/apply", FORM);
    expect(again.status).toBe(400);
    expect(again.data.error.message).toBe("最近两次申请都没有通过，请过几天再申请");

    const account = (await idOf("ivy@example.com"))!;
    // The days over, they may; and refusals from long ago don't count.
    expect(await applyAfter(db, account, new Date(Date.now() + (AGAIN_DAYS + 0.01) * DAY).toISOString())).toBeNull();
    await db.prepare("UPDATE applications SET decided_at = ? WHERE account_id = ?").bind(ago(40), account).run();
    expect(await applyAfter(db, account)).toBeNull();
    expect((await ivy("/api/groups/apply", FORM)).status).toBe(200);
  });

  it("tells the reviewers about one account's applications at most once an hour", async () => {
    await signIn("ivy");
    const account = (await idOf("ivy@example.com"))!;
    await db.prepare("UPDATE accounts SET told_at = NULL WHERE id = ?").bind(account).run();
    const at = "2026-12-24T10:00:00.000Z";
    expect(await tellsReviewers(db, account, at)).toBe(true);
    expect(await tellsReviewers(db, account, "2026-12-24T10:30:00.000Z")).toBe(false);
    expect(await tellsReviewers(db, account, "2026-12-24T10:59:59.000Z")).toBe(false);
    expect(await tellsReviewers(db, account, "2026-12-24T11:00:01.000Z")).toBe(true);
    // Changing what waits and applying anew went through the route: it noted the time itself.
    const ivy = await signIn("ivy");
    await db.prepare("UPDATE accounts SET told_at = NULL WHERE id = ?").bind(account).run();
    expect((await ivy("/api/groups/apply", { ...FORM, replace: true, intro: "Sundays too" })).status).toBe(200);
    const told = await db.prepare("SELECT told_at FROM accounts WHERE id = ?").bind(account).first<string>("told_at");
    expect(told).toBeTruthy();
    expect((await ivy("/api/groups/apply", { ...FORM, replace: true, intro: "And Mondays" })).status).toBe(200);
    expect(await db.prepare("SELECT told_at FROM accounts WHERE id = ?").bind(account).first("told_at")).toBe(told);
  });
});

describe("accounts nobody uses", () => {
  it("are forgotten after 90 days, but never one in a group, with an application or with a role", async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
    const old = ago(IDLE_DAYS + 1);
    const account = (id: string, created: string) =>
      db
        .prepare("INSERT INTO accounts (id, provider, sub, email, name, created_at) VALUES (?, 'google', ?, ?, ?, ?)")
        .bind(id, `sub-${id}`, `${id}@example.com`, id, created);
    await db.batch([
      ...["idle", "member", "owner", "applied", "reviewer", "boss"].map((id) => account(id, old)),
      account("new", ago(IDLE_DAYS - 1)),
      db
        .prepare(
          "INSERT INTO groups (id, slug, number, name, theme, owner_id, created_at) VALUES ('g1', 'kept', 90, 'Kept', 'minimal-forest', 'owner', ?)",
        )
        .bind(old),
      db
        .prepare(
          "INSERT INTO memberships (account_id, group_id, role, pending, joined_at) VALUES ('member', 'g1', 'member', 0, ?)",
        )
        .bind(old),
      db
        .prepare(
          `INSERT INTO applications (account_id, group_name, place, size, intro, status, applied_at, decided_at)
         VALUES ('applied', 'No', 'x', '1-10', 'x', 'rejected', ?1, ?1)`,
        )
        .bind(old),
      db.prepare("INSERT INTO reviewers (email, added_at) VALUES ('reviewer@example.com', ?)").bind(old),
    ]);
    expect(await forgetIdleAccounts(db, "Boss@Example.com")).toBe(1);
    const { results } = await db.prepare("SELECT id FROM accounts ORDER BY id").all<{ id: string }>();
    expect(results.map((r) => r.id)).toEqual(["applied", "boss", "member", "new", "owner", "reviewer"]);
    // Nothing more to forget the next time.
    expect(await forgetIdleAccounts(db, "boss@example.com")).toBe(0);
  });
});
