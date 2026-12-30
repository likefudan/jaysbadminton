import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { localToUtc } from "../src/shared/time";
import worker from "../src/worker/index";
import { hubGroupsWhole } from "../src/worker/hub";
import { groupTagOf } from "../src/shared/groupTags";
import { accountFor, apply, createGroup, decide, directory, groupBySlug, suspendGroup } from "../src/worker/directory";
import { setSetting } from "../src/worker/db";
import type { Env } from "../src/worker/env";
import { groupEnv } from "../src/worker/groupEnv";
import { createMember } from "../src/worker/members";
import { noteGroup } from "../src/worker/newGroup";
import { ORIGIN, appoint, createTestEvent, googleJoin, setUpAdmin } from "./helpers";

/** What a group's site tells the 总入口 about one Google account (src/worker/hub.ts). */
const HUB = "https://hub.test";
const withHub = { ...env, HUB_ORIGIN: HUB, SITE_ORIGIN: ORIGIN, ORGANIZERS: "1" };

let privateKey: CryptoKey, jwk: Awaited<ReturnType<typeof exportJWK>>;
beforeAll(async () => {
  const pair = await generateKeyPair("ES256", { extractable: true });
  privateKey = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "hub-test", alg: "ES256", use: "sig" };
});
beforeEach(() => {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${HUB}/.well-known/jwks.json`) return Response.json({ keys: [jwk] });
    if (url.startsWith("https://api.telegram.org/")) return Response.json({ ok: true, result: { message_id: 1 } });
    return real(input as RequestInfo, init);
  });
});
afterEach(() => vi.restoreAllMocks());

async function question(
  email: string,
  o: { aud?: string; iss?: string; iat?: number; key?: CryptoKey; claims?: Record<string, unknown> } = {},
) {
  return new SignJWT({ email, ...o.claims })
    .setProtectedHeader({ alg: "ES256", kid: "hub-test" })
    .setIssuer(o.iss ?? HUB)
    .setAudience(o.aud ?? ORIGIN)
    .setIssuedAt(o.iat)
    .setExpirationTime("2m")
    .sign(o.key ?? privateKey);
}

async function ask(token: string | null, bindings: object = withHub) {
  const res = await worker.fetch(
    new Request(`${ORIGIN}/api/hub/me`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    bindings as typeof env,
    {} as ExecutionContext,
  );
  return { status: res.status, data: (await res.json()) as any };
}

describe("what the website of all groups tells the 总入口", () => {
  const groups = async (token: string | null, bindings: object = withHub, path = "/api/hub/groups") => {
    const res = await worker.fetch(
      new Request(ORIGIN + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
      bindings as typeof env,
      {} as ExecutionContext,
    );
    return { status: res.status, data: (await res.json()) as any };
  };

  it("lists the groups an account is in, by Google or by the Apple ID bound to it", async () => {
    const db = directory(env as unknown as Env);
    const root = { ...withHub } as unknown as Env;
    const made: Record<string, Env> = {};
    for (const slug of ["hub-north", "hub-south", "hub-shut"]) {
      const a = await accountFor(db, { provider: "google", sub: `boss-${slug}`, email: `${slug}@x.co`, name: slug });
      const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
      await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
      const g = await createGroup(db, a.id, { name: slug, slug, theme: "court-blue" });
      made[slug] = await groupEnv(root, g);
      if (slug === "hub-south") continue; // Alice is in the other two
      const m = await createMember(made[slug]!, { username: "Alice", wechatNickname: "alice-wx", status: "active" });
      await made[slug]!.DB.prepare(
        "UPDATE members SET google_sub = 'g-alice', google_email = 'alice@x.co', apple_sub = 'a.alice' WHERE id = ?",
      )
        .bind(m.id)
        .run();
      await setSetting(made[slug]!.DB, "theme", "court-blue").run();
      await noteGroup(root, made[slug]!);
      if (slug === "hub-shut") await suspendGroup(db, slug, true);
    }
    const alice = await groups(await question("alice@x.co", { claims: { sub: "g-alice" } }));
    expect(alice.data.groups).toHaveLength(1);
    expect(alice.data.groups[0]).toMatchObject({
      slug: "hub-north",
      // The tag colour its number gives it, whatever look the group has (Ke Li 2026-12-28).
      color: groupTagOf({ tag: null, number: (await groupBySlug(db, "hub-north"))!.number }),
      site: { name: "hub-north" },
      member: { name: "Alice", pending: false },
    });
    // The one its Owner picked, also for a group that moved here from a website of its own with an icon.
    await directory(withHub).prepare("UPDATE groups SET icon = 'green', tag = 'rose' WHERE slug = 'hub-north'").run();
    expect((await groups(await question("alice@x.co"))).data.groups[0].color).toBe("#e88aac");
    const apple = await new SignJWT({ apple: "a.alice" })
      .setProtectedHeader({ alg: "ES256", kid: "hub-test" })
      .setIssuer(HUB)
      .setAudience(ORIGIN)
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    expect((await groups(apple)).data.groups).toMatchObject([{ slug: "hub-north" }]);
    expect((await groups(await question("nobody@x.co"))).data.groups).toEqual([]);
    expect((await groups(null)).status).toBe(401);

    // 管理 for the two roles, and one's own application until the group is made.
    const boss = { ...withHub, SUPER_ADMIN_EMAIL: "boss@x.co" };
    expect((await groups(await question("nobody@x.co"), boss)).data).not.toHaveProperty("manage");
    const nora = await accountFor(db, { provider: "google", sub: "g-nora", email: "nora@x.co", name: "Nora" });
    const { id } = await apply(db, nora.id, { groupName: "Nora 的群", place: "x", size: "10-30", intro: "x" });
    expect((await groups(await question("boss@x.co"), boss)).data.manage).toEqual({ role: "super", waiting: 1 });
    const mine = await groups(await question("nora@x.co", { claims: { sub: "g-nora" } }), boss);
    expect(mine.data).toMatchObject({ groups: [], application: { name: "Nora 的群", status: "pending" } });
    await decide(db, id, false, "boss@x.co");
    const brief = await groups(await question("boss@x.co"), boss, "/api/hub/groups?brief=1");
    expect(brief.data).toEqual({ groups: [], manage: { role: "super", waiting: 0 } });
    // Who runs a group has 管理 too, with nothing of the whole site's; a member of one has not.
    await db
      .prepare(
        `INSERT INTO memberships (account_id, group_id, role, pending, joined_at)
         SELECT a.id, g.id, 'owner', 0, 'now' FROM accounts a, groups g WHERE a.sub = 'boss-hub-north' AND g.slug = 'hub-north'
         ON CONFLICT DO UPDATE SET role = 'owner', pending = 0`,
      )
      .run();
    const owner = await groups(await question("hub-north@x.co", { claims: { sub: "boss-hub-north" } }), boss);
    expect(owner.data.manage).toEqual({ role: null, waiting: 0 });
    expect((await groups(await question("alice@x.co"), boss)).data).not.toHaveProperty("manage");
    // An Apple ID's address names nobody.
    expect((await groups(apple, boss)).data).not.toHaveProperty("manage");
    // Not on a group's own website, nor from inside one group.
    expect((await groups(await question("alice@x.co"), { ...withHub, DIRECTORY: undefined })).status).toBe(404);
    expect((await groups(await question("alice@x.co"), withHub, "/g/hub-north/api/hub/groups")).status).toBe(404);
  });
});

describe("what a site tells the 总入口", () => {
  it("is off until the site is given the 总入口's address", async () => {
    expect((await ask(await question("alice@gmail.com"), { ...env, HUB_ORIGIN: undefined })).status).toBe(404);
  });

  it("refuses questions the 总入口 didn't sign for this site", async () => {
    await setUpAdmin();
    expect((await ask(null)).status).toBe(401);
    expect((await ask("nonsense")).status).toBe(401);
    expect((await ask(await question("a@gmail.com", { aud: "https://other.test" }))).status).toBe(401);
    expect((await ask(await question("a@gmail.com", { iss: "https://evil.test" }))).status).toBe(401);
    expect((await ask(await question("a@gmail.com", { iat: Math.floor(Date.now() / 1000) - 600 }))).status).toBe(401);
    const other = (await generateKeyPair("ES256")).privateKey;
    expect((await ask(await question("a@gmail.com", { key: other }))).status).toBe(401);
  });

  it("knows nobody for an account that never joined", async () => {
    await setUpAdmin();
    const { status, data } = await ask(await question("stranger@gmail.com"));
    expect(status).toBe(200);
    expect(data.member).toBeNull();
    expect(data.events).toEqual([]);
    expect(data.site.name).toBeTruthy();
  });

  it("shows someone still waiting the group but not its events", async () => {
    const ctx = await setUpAdmin();
    await createTestEvent(ctx);
    await googleJoin("Alice", "alice-wx", { email: "alice@gmail.com" });
    const { data } = await ask(await question("Alice@Gmail.com"));
    expect(data.member).toMatchObject({ name: "Alice", pending: true });
    expect(data.events).toEqual([]);
  });

  it("goes by the Google account's own number when the 总入口 sends it, not by the address", async () => {
    const ctx = await setUpAdmin();
    const joined = await googleJoin("Alice", "alice-wx", { email: "alice@gmail.com" });
    await ctx.admin.call(`${ctx.base}/members/${joined.data.id}/approve`, {});
    const row = await env.DB.prepare("SELECT google_sub FROM members WHERE id = ?")
      .bind(joined.data.id)
      .first<{ google_sub: string }>();
    // The same account under a new address is still Alice.
    const own = await ask(await question("alice.new@gmail.com", { claims: { sub: row!.google_sub } }));
    expect(own.data.member).toMatchObject({ name: "Alice" });
    // Another account that now holds her old address is nobody here.
    const other = await ask(await question("alice@gmail.com", { claims: { sub: "someone-else" } }));
    expect(other.data.member).toBeNull();
  });

  it("lists a member's coming events, whether they are on them, and their role", async () => {
    const ctx = await setUpAdmin();
    const joined = await googleJoin("Alice", "alice-wx", { email: "alice@gmail.com" });
    expect((await ctx.admin.call(`${ctx.base}/members/${joined.data.id}/approve`, {})).status).toBe(200);
    const event = await createTestEvent(ctx);
    let { data } = await ask(await question("alice@gmail.com"));
    // With the 昵称 typed for this group and the member's picture here, for Rally's 我的.
    expect(data.member).toMatchObject({ name: "Alice", pending: false, role: "member", unpaidCents: 0 });
    expect(data.member.nickname).toBe("alice-wx");
    expect(data.member).toHaveProperty("avatar");
    expect(data.events).toHaveLength(1);
    expect(data.events[0]).toMatchObject({
      id: event.id,
      code: event.code,
      status: "open",
      signedUp: false,
      headcount: 0,
    });
    // What a 比赛 is of; an ordinary event says nothing of it.
    expect(data.events[0]).not.toHaveProperty("kind");
    expect(data.events[0].date).toMatch(/^\d{4}-\d\d-\d\d$/);
    // The moment itself and the zone the date and clock times are in, for a page of several groups.
    expect(data.events[0]).toMatchObject({
      startAt: localToUtc(data.events[0].date, "19:00", "America/Los_Angeles"),
      timeZone: "America/Los_Angeles",
    });

    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/m/session/events/${event.id}/signup`, {
        method: "POST",
        headers: { Cookie: joined.cookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ friends: [] }),
      }),
      withHub as typeof env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    await appoint(joined.data.id, "Alice", "organizer");
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events[0]).toMatchObject({ signedUp: true, headcount: 1 });
    await env.DB.prepare("UPDATE events SET kind = 'XD' WHERE id = ?").bind(event.id).run();
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events[0].kind).toBe("XD");
    expect(data.member.role).toBe("organizer");
    // How many wait to be let in is told only to who lets them in (群主, 管理员), for Rally's 管理.
    await googleJoin("Bob", "bob-wx", { email: "bob@gmail.com" });
    expect(data.member).not.toHaveProperty("waiting");
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.member).not.toHaveProperty("waiting");
    await appoint(joined.data.id, "Alice", "admin");
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.member).toMatchObject({ role: "admin", waiting: 1 });
  });

  it("tells an event they just played for a day after its end, apart from the coming ones", async () => {
    const ctx = await setUpAdmin();
    const joined = await googleJoin("Alice", "alice-wx", { email: "alice@gmail.com" });
    expect((await ctx.admin.call(`${ctx.base}/members/${joined.data.id}/approve`, {})).status).toBe(200);
    const event = await createTestEvent(ctx);
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/m/session/events/${event.id}/signup`, {
        method: "POST",
        headers: { Cookie: joined.cookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ friends: [] }),
      }),
      withHub as typeof env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    const ended = (hoursAgo: number) =>
      env.DB.prepare("UPDATE events SET status = 'closed', start_at = ?, end_at = ? WHERE id = ?")
        .bind(
          new Date(Date.now() - (hoursAgo + 2) * 3600_000).toISOString(),
          new Date(Date.now() - hoursAgo * 3600_000).toISOString(),
          event.id,
        )
        .run();
    // An hour after its end: there, marked, and not something to sign up for.
    await ended(1);
    let { data } = await ask(await question("alice@gmail.com"));
    expect(data.events).toHaveLength(1);
    expect(data.events[0]).toMatchObject({ id: event.id, played: true, status: "closed", signedUp: true });
    // 收起: put away by themselves, it is no longer told.
    const mid = (await env.DB.prepare("SELECT member_id FROM registrations WHERE event_id = ?").bind(event.id).first<{
      member_id: string;
    }>())!.member_id;
    await env.DB.prepare("INSERT INTO put_away (member_id, event_id) VALUES (?, ?)").bind(mid, event.id).run();
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events).toHaveLength(0);
    await env.DB.prepare("DELETE FROM put_away").run();
    // Marked absent: they didn't play it.
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ?").bind(event.id).run();
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events).toHaveLength(0);
    await env.DB.prepare("UPDATE registrations SET attended = 1 WHERE event_id = ?").bind(event.id).run();
    // Past the hours likes may be given and past a day: gone. Nor is a cancelled one told.
    await setSetting(env.DB, "like_hours", "2").run();
    await ended(25);
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events).toHaveLength(0);
    await ended(1);
    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(event.id).run();
    ({ data } = await ask(await question("alice@gmail.com")));
    expect(data.events).toHaveLength(0);
  });
});

describe("someone in more groups than one answer holds", () => {
  it("is told how many are left out, stopped ones not counted", async () => {
    const db = directory(env);
    const many = await accountFor(db, { provider: "google", sub: "g-many", email: "many@x.co", name: "Many" });
    const n = 33;
    await db.batch(
      Array.from({ length: n }, (_, i) => [
        db
          .prepare(
            `INSERT INTO groups (id, slug, name, theme, created_at, suspended_at)
             VALUES (?1, ?1, ?1, 'court-coral', '2026-01-01T00:00:00Z', ?2)`,
          )
          .bind(`many-${i}`, i === 0 ? "2026-12-01T00:00:00Z" : null),
        db
          .prepare(
            "INSERT INTO memberships (account_id, group_id, role, pending, joined_at) VALUES (?, ?, 'member', 0, '2026-01-01')",
          )
          .bind(many.id, `many-${i}`),
      ]).flat(),
    );
    // 33 groups, one of them stopped: 30 are looked into, 2 are not.
    expect((await hubGroupsWhole(env as unknown as Env, "many@x.co", "g-many", null)).more).toBe(2);
    expect((await hubGroupsWhole(env as unknown as Env, "nobody@x.co", "g-nobody", null)).more).toBe(0);
    await db.batch([
      db.prepare("DELETE FROM memberships WHERE account_id = ?").bind(many.id),
      db.prepare("DELETE FROM groups WHERE id LIKE 'many-%'"),
    ]);
  });
});
