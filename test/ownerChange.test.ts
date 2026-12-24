import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { OWNER_PIN, setPassword } from "../src/worker/auth";
import { directory, groupBySlug } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { payeeProfile } from "../src/worker/organizers";
import { futureDate, pinGiven } from "./helpers";

/**
 * 更换群主 (Ke Li 2026-12-24): the Owner asks an admin with the 安全 PIN, the admin accepts, and the old
 * Owner is an admin from then on with everything that was theirs; or the 超级管理员 names an admin.
 */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com", ORGANIZERS: "1" } as unknown as Env;
const db = directory(env);
const G = "/g/hand-over/api/admin/google";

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
type As = Awaited<ReturnType<typeof signIn>>;
const group = async () => groupEnv(withStore(site), (await groupBySlug(db, "hand-over"))!);
const EVENT = { startTime: "19:00", endTime: "21:00", location: "Gym", deadlineDays: 1, deadlineHours: 0 };

/** Someone in the group who signs in with an account. */
async function join(g: Env, id: string, name: string, role: string) {
  await g.DB.prepare(
    `INSERT INTO members (id, username, wechat_nickname, status, is_owner, requested_at, approved_at, google_sub, google_email, role, role_since)
     VALUES (?, ?, '', 'active', 0, '2026-01-01', '2026-01-01', ?, ?, ?, '2026-01-02')`,
  )
    .bind(id, name, `sub-${name.toLowerCase()}`, `${name.toLowerCase()}@example.com`, role)
    .run();
}
const one = <T>(g: Env, sql: string, ...args: unknown[]) =>
  g.DB.prepare(sql)
    .bind(...args)
    .first<T>();
const setting = (g: Env, key: string) => one<{ value: string }>(g, "SELECT value FROM settings WHERE key = ?", key);

describe("a group's Owner changes", () => {
  let erin: As;
  let finn: As;
  let gus: As;
  let boss: As;
  const everyone = async () => {
    // The website's own database starts empty for every test (test/setup.ts): they sign in again.
    [erin, finn, gus, boss] = [await signIn("erin"), await signIn("finn"), await signIn("gus"), await signIn("boss")];
  };
  beforeAll(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
  });

  it("is offered with the PIN to an admin, and nothing changes until they accept", async () => {
    await everyone();
    await boss("/api/groups/manage");
    await erin("/api/groups/apply", {
      groupName: "Hand Over",
      slug: "hand-over",
      theme: "minimal-forest",
      approval: false,
      username: "Erin",
      place: "San Jose",
      size: "10-30",
      intro: "Saturdays",
      agreed: true,
    });
    const { data } = await boss("/api/groups/applications");
    expect((await boss(`/api/groups/applications/${(data.applications ?? data)[0].id}/approve`, {})).status).toBe(200);
    const g = await group();
    const owner = (await one<{ id: string }>(g, "SELECT id FROM members WHERE is_owner = 1"))!.id;
    await join(g, "M901", "Finn", "admin");
    await join(g, "M902", "Gus", "organizer");
    await join(g, "M903", "Hal", "member");

    // What is Erin's stands where no name is kept; Finn's is under his id.
    await g.DB.batch([
      g.DB.prepare(
        `INSERT INTO settings (key, value) VALUES ('venmo_username', 'erin-v'), ('venmo_email', 'erin@venmo.test'),
           ('zelle_account', 'erin zelle'), ('email_last_at', '2026-12-01T00:00:00.000Z'),
           ('telegram_chat_id', '111'), ('telegram_chat_name', 'Erin chat')
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      ),
      g.DB.prepare(
        `INSERT INTO payment_profiles (member_id, venmo_username, venmo_email, zelle_account, updated_at)
         VALUES ('M901', 'finn-v', 'finn@venmo.test', NULL, '2026-01-01')`,
      ),
      g.DB.prepare("INSERT INTO telegram_bindings (member_id, chat_id, chat_name) VALUES ('M901', '222', 'Finn chat')"),
      g.DB.prepare(
        "INSERT INTO group_audit (actor_id, target_id, action, detail, at) VALUES ('owner', NULL, 'settings', 'old', '2026-01-01')",
      ),
    ]);
    const mine = await erin(`${G}/events`, { ...EVENT, date: futureDate(7) });
    expect(mine.status, JSON.stringify(mine.data)).toBe(200);
    const theirs = await finn(`${G}/events`, { ...EVENT, date: futureDate(8) });
    expect(theirs.status, JSON.stringify(theirs.data)).toBe(200);
    // What a new event of each of them starts from.
    await g.DB.prepare(
      `INSERT INTO settings (key, value) VALUES ('last_location', 'Erin Gym'), ('last_start_time', '19:00'),
         ('last_location:M901', 'Finn Gym') ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    ).run();
    await g.DB.prepare("DELETE FROM settings WHERE key = 'last_start_time:M901'").run();
    // One from before events named their manager.
    await g.DB.prepare("UPDATE events SET manager_id = NULL, payee_id = NULL WHERE manager_id = ?").bind(owner).run();

    // Only the Owner sees who it can go to: the admins, and nobody else.
    expect((await finn(`${G}/owner-change`)).status).toBe(403);
    expect((await erin(`${G}/owner-change`)).data).toEqual({ admins: [{ id: "M901", name: "Finn" }], offer: null });

    // The PIN first; then only to an admin.
    const offer = (to: string, password = "135790") => erin(`${G}/owner-change/offer`, { to, password });
    expect((await offer("M901")).data.error.code).toBe("pin_needed");
    await setPassword(g, "135790", true);
    expect((await offer("M901", "000000")).status).toBe(401);
    for (const to of ["M902", "M903", owner, "nobody"]) expect((await offer(to)).status, to).toBe(400);
    expect((await finn(`${G}/owner-change/offer`, { to: "M901", password: "135790" })).status).toBe(403);

    const made = await offer("M901");
    expect(made.status, JSON.stringify(made.data)).toBe(200);
    expect(made.data.offer.to).toEqual({ id: "M901", name: "Finn" });
    // Finn's pages say who asks; nobody else's do.
    expect((await finn(`${G}/settings`)).data.ownerOffer.from).toBe("Erin");
    expect((await erin(`${G}/settings`)).data.ownerOffer).toBeNull();
    // Nothing has changed, and only Finn can accept.
    expect((await one<{ id: string }>(g, "SELECT id FROM members WHERE is_owner = 1"))!.id).toBe(owner);
    expect((await gus(`${G}/owner-change/accept`, {})).status).toBe(403);
    expect((await erin(`${G}/owner-change/accept`, {})).status).toBe(400);

    // Taken back: there is nothing to accept. Said no to: the same.
    expect((await erin(`${G}/owner-change/withdraw`, {})).data.offer).toBeNull();
    expect((await finn(`${G}/owner-change/accept`, {})).status).toBe(400);
    expect((await finn(`${G}/settings`)).data.ownerOffer).toBeNull();
    await offer("M901");
    expect((await finn(`${G}/owner-change/decline`, {})).status).toBe(200);
    expect((await erin(`${G}/owner-change`)).data.offer).toBeNull();
    expect((await finn(`${G}/owner-change/accept`, {})).status).toBe(400);

    // An offer that was not taken in time is no offer.
    await offer("M901");
    await g.DB.prepare("UPDATE settings SET value = ? WHERE key = 'owner_offer'")
      .bind(JSON.stringify({ to: "M901", at: "2026-01-01T00:00:00.000Z" }))
      .run();
    expect((await erin(`${G}/owner-change`)).data.offer).toBeNull();
    expect((await finn(`${G}/owner-change/accept`, {})).status).toBe(400);
  });

  it("happens when the admin accepts: the old Owner is an admin and keeps what was theirs", async () => {
    await everyone();
    const g = await group();
    const old = (await one<{ id: string }>(g, "SELECT id FROM members WHERE is_owner = 1"))!.id;
    expect((await erin(`${G}/owner-change/offer`, { to: "M901", password: "135790" })).status).toBe(200);
    const done = await finn(`${G}/owner-change/accept`, {});
    expect(done.status, JSON.stringify(done.data)).toBe(200);
    expect(done.data.owner).toBe("Finn");

    const { results: people } = await g.DB.prepare(
      "SELECT id, is_owner, role FROM members WHERE id IN (?, 'M901') ORDER BY id",
    )
      .bind(old)
      .all<{ id: string; is_owner: number; role: string }>();
    expect(people.find((m) => m.id === "M901")).toMatchObject({ is_owner: 1, role: "member" });
    expect(people.find((m) => m.id === old)).toMatchObject({ is_owner: 0, role: "admin" });

    // Erin's event, which named nobody, is still Erin's; Finn's is Finn's.
    const { results: events } = await g.DB.prepare("SELECT manager_id, payee_id FROM events ORDER BY date").all();
    expect(events).toEqual([
      { manager_id: old, payee_id: old },
      { manager_id: "M901", payee_id: "M901" },
    ]);
    // Where to pay each of them is what it was.
    expect(await payeeProfile(g.DB, old)).toMatchObject({ venmoUsername: "erin-v", venmoEmail: "erin@venmo.test" });
    expect(await payeeProfile(g.DB, "M901")).toMatchObject({ venmoUsername: "finn-v", venmoEmail: "finn@venmo.test" });
    expect((await setting(g, "venmo_username"))!.value).toBe("finn-v");
    expect(await setting(g, "zelle_account")).toBeNull();
    expect(await setting(g, "email_last_at")).toBeNull();
    expect(await one(g, "SELECT zelle_account, email_last_at FROM payment_profiles WHERE member_id = ?", old)).toEqual({
      zelle_account: "erin zelle",
      email_last_at: "2026-12-01T00:00:00.000Z",
    });
    expect(await one(g, "SELECT 1 FROM payment_profiles WHERE member_id = 'M901'")).toBeNull();
    // Their Telegram chats too.
    expect((await setting(g, "telegram_chat_id"))!.value).toBe("222");
    expect((await setting(g, "telegram_chat_name"))!.value).toBe("Finn chat");
    expect(await one(g, "SELECT chat_id, chat_name FROM telegram_bindings WHERE member_id = ?", old)).toEqual({
      chat_id: "111",
      chat_name: "Erin chat",
    });
    expect(await one(g, "SELECT 1 FROM telegram_bindings WHERE member_id = 'M901'")).toBeNull();
    // And what a new event of theirs starts from.
    expect((await setting(g, "last_location"))!.value).toBe("Finn Gym");
    expect((await setting(g, `last_location:${old}`))!.value).toBe("Erin Gym");
    expect((await setting(g, `last_start_time:${old}`))!.value).toBe("19:00");
    expect(await setting(g, "last_start_time")).toBeNull();
    expect(await setting(g, "last_location:M901")).toBeNull();
    // What "the Owner" did before is under Erin's name, and the change is in the log.
    expect(await one(g, "SELECT actor_id FROM group_audit WHERE detail = 'old'")).toEqual({ actor_id: old });
    expect(
      await one(g, "SELECT actor_id, target_id FROM group_audit WHERE action = 'owner_change' ORDER BY id DESC"),
    ).toEqual({ actor_id: "M901", target_id: "M901" });
    // The PIN was Erin's: there is none now, and the offer is spent.
    expect((await setting(g, OWNER_PIN))!.value).toBe("none");
    expect(await setting(g, "admin_password_hash")).toBeNull();
    expect((await finn(`${G}/owner-change/offer`, { to: old, password: "135790" })).data.error.code).toBe("pin_needed");
    expect(await setting(g, "owner_offer")).toBeNull();

    // Finn has the Owner's pages and Erin an admin's.
    expect((await finn(`${G}/owner-change`)).data.admins).toEqual([{ id: old, name: "Erin" }]);
    expect((await erin(`${G}/owner-change`)).status).toBe(403);
    expect((await erin(`${G}/settings`)).status).toBe(200);
    expect((await finn(`${G}/owner-change/accept`, {})).status).toBe(400);
    // The directory follows: the group is Finn's there too.
    const row = await db
      .prepare("SELECT a.email FROM groups g JOIN accounts a ON a.id = g.owner_id WHERE g.slug = 'hand-over'")
      .first<{ email: string }>();
    expect(row?.email).toBe("finn@example.com");
    const { results: roles } = await db
      .prepare(
        `SELECT a.email, m.role FROM memberships m JOIN accounts a ON a.id = m.account_id
         JOIN groups g ON g.id = m.group_id WHERE g.slug = 'hand-over' AND m.role IN ('owner', 'admin') ORDER BY a.email`,
      )
      .all();
    expect(roles).toEqual([
      { email: "erin@example.com", role: "admin" },
      { email: "finn@example.com", role: "owner" },
    ]);
  });

  it("is named by the super admin alone, by the email of an admin of the group", async () => {
    await everyone();
    const g = await group();
    const name = (who: As, email: string) => who("/api/groups/all/hand-over/owner", { email });
    expect((await name(finn, "erin@example.com")).status).toBe(403);
    await boss("/api/groups/reviewers", { email: "gus@example.com", role: "admin" });
    expect((await name(gus, "erin@example.com")).status).toBe(403);
    expect((await name(boss, "")).status).toBe(400);
    // Not someone who only plays there, nor an organizer, nor the Owner as they are.
    for (const email of ["hal@example.com", "gus@example.com", "finn@example.com", "nobody@example.com"])
      expect((await name(boss, email)).data.error.message, email).toBe("这个邮箱不是这个群现在的管理员");

    const done = await name(boss, " Erin@Example.com ");
    expect(done.status, JSON.stringify(done.data)).toBe(200);
    expect(done.data.owner).toBe("Erin");
    expect(await one(g, "SELECT username FROM members WHERE is_owner = 1")).toEqual({ username: "Erin" });
    expect(await one(g, "SELECT role FROM members WHERE id = 'M901'")).toEqual({ role: "admin" });
    // Everything is back where it was before Finn took over.
    expect((await setting(g, "venmo_username"))!.value).toBe("erin-v");
    expect((await setting(g, "telegram_chat_id"))!.value).toBe("111");
    expect((await setting(g, "last_location"))!.value).toBe("Erin Gym");
    expect((await setting(g, "last_location:M901"))!.value).toBe("Finn Gym");
    expect(await payeeProfile(g.DB, "M901")).toMatchObject({ venmoUsername: "finn-v" });
    expect(
      await one(g, "SELECT actor_id, detail FROM group_audit WHERE action = 'owner_change' ORDER BY id DESC"),
    ).toMatchObject({ actor_id: "system" });
    // It is in 管理's record, and the directory has Erin as the Owner again.
    const log = (await boss("/api/groups/log")).data;
    expect(JSON.stringify(log)).toContain("从 Finn 换成 Erin");
    const row = await db
      .prepare("SELECT a.email FROM groups g JOIN accounts a ON a.id = g.owner_id WHERE g.slug = 'hand-over'")
      .first<{ email: string }>();
    expect(row?.email).toBe("erin@example.com");
  });
});
