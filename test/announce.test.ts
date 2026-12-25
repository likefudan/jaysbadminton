import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { pinGiven } from "./helpers";

/** The 超级管理员 writes to every group's Owner by email (the review of 2026-12-24, F6). */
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
  await db.batch(
    [
      "manage_log",
      "announce_to",
      "manage_confirmed",
      "group_notes",
      "renames",
      "applications",
      "memberships",
      "groups",
      "accounts",
      "reviewers",
    ].map((t) => db.prepare(`DELETE FROM ${t}`)),
  );
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    mails.push(JSON.parse(String(init?.body)));
    return Response.json({});
  });
});
afterEach(() => vi.restoreAllMocks());

async function signIn(email: string, pin = true) {
  const raw = `session-${email}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${email}`, email)
    .run();
  if (pin) await pinGiven(db, raw, email);
  return async (path: string, body?: unknown) => {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    return { status: res.status, data: (await res.json()) as any };
  };
}

async function group(slug: string, owner: string, lang: string | null = null, stopped = false) {
  const id = `g-${slug}`;
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO accounts (id, provider, sub, email, name, created_at, lang) VALUES (?, 'google', ?, ?, ?, '2026-01-01', ?)",
      )
      .bind(`a-${owner}`, `sub-${owner}`, owner, owner.split("@")[0], lang),
    db
      .prepare(
        "INSERT INTO groups (id, slug, name, theme, owner_id, created_at, suspended_at) VALUES (?, ?, ?, 'coral', ?, '2026-01-01', ?)",
      )
      .bind(id, slug, slug.toUpperCase(), `a-${owner}`, stopped ? "2026-12-01T00:00:00.000Z" : null),
  ]);
}

describe("an announcement to every Owner", () => {
  it("reaches each Owner once in their language, with a copy to the sender, and is kept on record", async () => {
    await group("north", "ann@example.com");
    await group("south", "ann@example.com"); // two groups, one email
    await group("east", "ben@example.com", "en");
    await group("west", "cho@example.com", "zh-TW", true); // a stopped group's Owner hears it too
    const boss = await signIn("boss@example.com");

    // A group whose Owner has no address to write to is named, not passed over in silence.
    await db
      .prepare(
        "INSERT INTO groups (id, slug, name, theme, owner_id, created_at) VALUES ('g-lost', 'lost', 'LOST', 'coral', NULL, '2026-02-01')",
      )
      .run();
    expect((await boss("/announce")).data).toEqual({ owners: 3, none: ["LOST"], past: [] });
    const said = { subject: "  条款  更新 ", text: "1 月 1 日起条款有变化。\n请看 /terms。" };
    const sent = await boss("/announce", said);
    expect(sent).toEqual({ status: 200, data: { to: 3, sent: 3, none: 1 } });

    expect(mails.map((m) => m.to[0]).sort()).toEqual([
      "ann@example.com",
      "ben@example.com",
      "boss@example.com",
      "cho@example.com",
    ]);
    const to = (email: string) => mails.find((m) => m.to[0] === email)!;
    expect(to("ann@example.com").subject).toBe("Rally约球公告：条款 更新");
    expect(to("ben@example.com").subject).toBe("Badminton Rally announcement: 条款 更新");
    expect(to("cho@example.com").subject).toBe("Rally約球公告：条款 更新");
    for (const m of mails) expect(m.text.startsWith("1 月 1 日起条款有变化。\n请看 /terms。\n\n")).toBe(true);

    const { past } = (await boss("/announce")).data;
    expect(past).toMatchObject([{ subject: "条款 更新", text: said.text, listed: 4 }]);
    // Who it went to, with each Owner's groups: the sender's own copy is not among them.
    expect((await boss(`/announce/${past[0].id}`)).data).toEqual([
      { email: "", groups: "LOST", result: "none" },
      { email: "ann@example.com", groups: "NORTH、SOUTH", result: "sent" },
      { email: "ben@example.com", groups: "EAST", result: "sent" },
      { email: "cho@example.com", groups: "WEST", result: "sent" },
    ]);
    expect((await boss("/log")).data[0]).toMatchObject({ what: "announce", subject: "条款 更新" });
  });

  it("is the super admin's alone, wants the 管理 PIN, and is not sent twice in a row", async () => {
    await group("north", "ann@example.com");
    await db
      .prepare("INSERT INTO reviewers (email, role, added_at) VALUES ('admin@example.com', 'admin', '2026-01-01')")
      .run();
    const said = { subject: "维护", text: "周日凌晨维护一小时。" };

    const admin = await signIn("admin@example.com");
    expect((await admin("/announce")).status).toBe(403);
    expect((await admin("/announce", said)).status).toBe(403);
    expect((await admin("/announce/1")).status).toBe(403);
    const owner = await signIn("ann@example.com");
    expect((await owner("/announce", said)).status).toBe(403);

    const noPin = await signIn("boss@example.com", false);
    expect((await noPin("/announce", said)).data.error.code).toBe("pin_needed");
    expect(mails).toEqual([]);

    const boss = await signIn("boss@example.com");
    expect((await boss("/announce", { subject: "", text: "x" })).status).toBe(400);
    expect((await boss("/announce", { subject: "x", text: "y".repeat(4001) })).status).toBe(400);
    expect((await boss("/announce", said)).status).toBe(200);
    const count = mails.length;
    expect((await boss("/announce", said)).status).toBe(400);
    expect(mails.length).toBe(count);
  });

  it("says which emails the email service refused", async () => {
    await group("north", "ann@example.com");
    await group("east", "ben@example.com");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) =>
      JSON.parse(String(init?.body)).to[0] === "ben@example.com"
        ? new Response("no", { status: 422 })
        : Response.json({}),
    );
    const boss = await signIn("boss@example.com");
    const sent = await boss("/announce", { subject: "维护", text: "周日凌晨维护一小时。" });
    expect(sent.data).toEqual({ to: 2, sent: 1, none: 0 });
    const { past } = (await boss("/announce")).data;
    expect((await boss(`/announce/${past[0].id}`)).data).toEqual([
      { email: "ben@example.com", groups: "EAST", result: "failed" },
      { email: "ann@example.com", groups: "NORTH", result: "sent" },
    ]);
  });
});
