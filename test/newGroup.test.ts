import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountAvatarOf, copiesFound, gatherCopies } from "../src/worker/accountAvatar";
import { faceOf } from "../src/worker/avatars";
import type { MemberRow } from "../src/worker/members";
import { accountFor, apply, decide, directory, groupBySlug } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { objectEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { GROUP_TAGS, groupTagOf, tagInTurn, tagShareColours } from "../src/shared/groupTags";
import { setSetting } from "../src/worker/db";
import { noteGroup } from "../src/worker/newGroup";
import { matchPhotos, photoFile, photosMatched } from "../src/worker/pictures";
import { newGroupSettings } from "../src/worker/siteSettings";
import { pinGiven } from "./helpers";

/** 建群 from an approval to a group that works, who is in it, and stopping it (src/worker/newGroup.ts). */
const ORIGIN = "https://jaysbadminton.test";
const site = { ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com" } as unknown as Env;
const db = directory(env);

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
/** A file, not JSON: the answer as it came. */
const rawGet = (path: string, raw: string) =>
  worker.fetch(new Request(ORIGIN + path, { headers: { Cookie: `jb_member=${raw}` } }), site, {
    waitUntil: () => {},
  } as unknown as ExecutionContext);
async function approve(name: string) {
  const a = await accountFor(db, { provider: "google", sub: `sub-${name}`, email: `${name}@example.com`, name });
  const form = { groupName: "周末羽毛球", place: "Sunnyvale", size: "10-30", intro: "每周六" };
  await decide(db, (await apply(db, a.id, form)).id, true, "boss@example.com");
}
const FORM = {
  name: "Sunnyvale 周末羽毛球",
  slug: "sv-weekend",
  theme: "court-coral",
  approval: true,
  username: "Kevin",
  password: "kevins-own-password",
};
/** Joining with the group's invite code of today, which one of the group gives (routes/groups.ts). */
async function joins(inviter: typeof kevin, who: typeof kevin, slug: string, form: object) {
  const { code } = (await inviter(`/api/groups/invite?group=${slug}`)).data;
  return who("/api/groups/invite/join", { code, ...form });
}
let kevin: Awaited<ReturnType<typeof signIn>>;
let lily: typeof kevin;
let boss: typeof kevin;

describe("making a group", () => {
  beforeAll(() => approve("kevin"));
  // The site's own database starts empty for every test (test/setup.ts); the groups' stay.
  beforeEach(async () => {
    [kevin, lily, boss] = [await signIn("kevin"), await signIn("lily"), await signIn("boss")];
  });

  it("refuses what is not in order, and keeps the approval", async () => {
    expect((await lily("/api/groups/create", FORM)).data.error.message).toContain("要先申请");
    for (const wrong of [{ name: " " }, { slug: "x" }, { slug: "sbbc" }, { username: "" }, { password: "1" }])
      expect((await kevin("/api/groups/create", { ...FORM, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
    expect((await kevin("/api/groups/address?slug=sbbc")).data.problem).toContain("已经有人用了");
    expect((await kevin("/api/groups/address?slug=sv-weekend")).data.problem).toBeNull();
    expect((await kevin("/api/groups")).data.application).toMatchObject({ status: "approved", used: false });
  });

  it("makes one that is the applicant's own at once, once", async () => {
    expect(await kevin("/api/groups/create", FORM)).toEqual({
      status: 200,
      data: { slug: "sv-weekend", name: FORM.name, number: expect.any(Number) },
    });
    expect((await kevin("/api/groups/create", { ...FORM, slug: "another" })).status).toBe(400);
    expect((await kevin("/api/groups/address?slug=sv-weekend")).data.problem).toContain("已经有人用了");
    expect((await kevin("/api/groups")).data.groups).toMatchObject([
      { slug: "sv-weekend", role: "owner", stopped: false },
    ]);

    // Nothing finds it by its 群号 (Ke Li 2026-12-26): the old lookup is gone, signed in or not.
    expect((await kevin("/api/groups/find?name=sv-weekend")).status).toBe(404);

    const G = "/g/sv-weekend";
    expect((await kevin(`${G}/api/public/site`)).data).toMatchObject({ title: FORM.name, theme: "court-night" });
    expect((await kevin(`${G}/api/auth/session`)).data).toMatchObject({ hasMember: true, role: "owner" });
    expect((await kevin(`${G}/api/admin/google/members`)).data.active[0]).toMatchObject({
      username: "Kevin",
      isOwner: true,
    });
    // To who is not in it, the group is not there at all (gate.test.ts).
    expect((await lily(`${G}/api/admin/google/members`)).status).toBe(404);
    // Their own password works, and goes on working once it has been asked for. What replaces it in a
    // group here is a 安全 PIN (Ke Li 2026-12-24): six digits, which confirm and sign nobody in.
    const change = (current: string, next: string) =>
      kevin(`${G}/api/admin/google/settings/password`, { current, next });
    expect((await change("wrong-password", "135790")).status).toBe(401);
    expect((await kevin(`${G}/api/auth/session`)).data.pin).toBeUndefined();
    expect((await change(FORM.password, "another-password")).status).toBe(400);
    expect((await change(FORM.password, "135790")).status).toBe(200);
    expect((await kevin(`${G}/api/auth/session`)).data.pin).toBe("set");
    expect((await change("135790", "246810")).status).toBe(200);
  });

  it("keeps 「我的群」 in step with who is in it", async () => {
    const G = "/g/sv-weekend";
    const mine = async (who: typeof lily) => (await who("/api/groups")).data.groups;
    expect(await mine(lily)).toEqual([]);
    const join = { username: "Lily", wechatNickname: "Lily", message: "Kevin 的朋友", agreed: true };
    expect((await joins(kevin, lily, "sv-weekend", join)).status).toBe(200);
    expect(await mine(lily)).toMatchObject([{ slug: "sv-weekend", role: "member", pending: true }]);
    const members = (await kevin(`${G}/api/admin/google/members`)).data.pending as { id: string; username: string }[];
    const id = members.find((m) => m.username === "Lily")!.id;
    expect((await kevin(`${G}/api/admin/google/members/${id}/approve`, {})).status).toBe(200);
    expect(await mine(lily)).toMatchObject([{ pending: false }]);
    // 管理 is theirs who run a group, not a member's.
    expect((await kevin("/api/groups")).data.manages).toBe(true);
    expect((await lily("/api/groups")).data.manages).toBe(false);
  });

  it("turns this browser's pushes on for every group of the account at once, and off group by group", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair;
    const point = Buffer.from((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    const browser = {
      endpoint: "https://fcm.googleapis.com/fcm/send/lily-phone",
      keys: { p256dh: point.toString("base64url"), auth: Buffer.alloc(16).toString("base64url") },
    };
    // Nothing yet: the groups she is a member of, none with this browser.
    const before = (await lily("/api/groups/push", {})).data;
    expect(before.publicKey).toMatch(/^[\w-]{80,}$/);
    expect(before.groups).toMatchObject([{ slug: "sv-weekend", name: "Sunnyvale 周末羽毛球", on: false }]);
    // On at once, with one push to say so.
    const on = (await lily("/api/groups/push", { ...browser, set: { on: true }, welcome: true })).data;
    expect(on.groups).toMatchObject([{ slug: "sv-weekend", on: true }]);
    const g = (await objectEnv(site, (await groupBySlug(db, "sv-weekend"))!.id))!;
    const rows = () =>
      g.DB.prepare("SELECT member_id FROM push_subscriptions WHERE endpoint = ?").bind(browser.endpoint).all();
    expect((await rows()).results).toEqual([{ member_id: on.groups[0].memberId }]);
    // 接收哪些通知: the kinds of her role there, one of them off and on again; not another group's, nor a kind
    // her role has none of.
    expect(on.groups[0].kinds).toEqual(["event", "start", "bill", "roster", "notice"].map((id) => ({ id, on: true })));
    const less = (await lily("/api/groups/push", { ...browser, kind: { slug: "sv-weekend", kind: "bill", on: false } }))
      .data;
    expect(less.groups[0].kinds.filter((k: { on: boolean }) => !k.on)).toEqual([{ id: "bill", on: false }]);
    expect(less.groups[0].on).toBe(true);
    expect((await g.DB.prepare("SELECT member_id, kind FROM push_off").all()).results).toEqual([
      { member_id: on.groups[0].memberId, kind: "bill" },
    ]);
    await lily("/api/groups/push", { ...browser, kind: { slug: "elsewhere", kind: "event", on: false } });
    expect((await lily("/api/groups/push", { kind: { slug: "sv-weekend", kind: "join", on: false } })).status).toBe(
      400,
    );
    await lily("/api/groups/push", { ...browser, kind: { slug: "sv-weekend", kind: "bill", on: true } });
    expect(await g.DB.prepare("SELECT COUNT(*) AS n FROM push_off").first()).toEqual({ n: 0 });
    // 发送测试通知: to this browser, from the group that has it; another browser has none to test.
    expect((await lily("/api/groups/push/test", browser)).data).toEqual({ result: "sent" });
    expect(
      (await lily("/api/groups/push/test", { endpoint: "https://fcm.googleapis.com/fcm/send/other" })).data,
    ).toEqual({ result: "none" });
    expect((await boss("/api/groups/push/test", browser)).data).toEqual({ result: "none" });
    // Another browser of hers is another question; someone else's account gets nothing of hers.
    expect(
      (await lily("/api/groups/push", { endpoint: "https://fcm.googleapis.com/fcm/send/other" })).data.groups,
    ).toMatchObject([{ on: false }]);
    expect((await boss("/api/groups/push", { ...browser, set: { on: false } })).data.groups).toEqual([]);
    expect((await rows()).results).toHaveLength(1);
    // One group off, by name; a group that isn't hers changes nothing.
    await lily("/api/groups/push", { ...browser, set: { slug: "nope", on: false } });
    expect((await rows()).results).toHaveLength(1);
    const off = (await lily("/api/groups/push", { ...browser, set: { slug: "sv-weekend", on: false } })).data;
    expect(off.groups).toMatchObject([{ slug: "sv-weekend", on: false }]);
    expect((await rows()).results).toEqual([]);
    // A group that doesn't answer is left out and said so, rather than failing the whole page; what was
    // asked of that very group still fails.
    await g.DB.prepare("ALTER TABLE push_off RENAME TO push_off_away").run();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await lily("/api/groups/push", browser)).toMatchObject({ status: 200, data: { groups: [], partial: true } });
    expect(
      (await lily("/api/groups/push", { ...browser, kind: { slug: "sv-weekend", kind: "bill", on: false } })).status,
    ).toBe(500);
    await g.DB.prepare("ALTER TABLE push_off_away RENAME TO push_off").run();
    expect((await lily("/api/groups/push", browser)).data.partial).toBeUndefined();
    // What isn't a browser's subscription is refused, and signing in comes first.
    expect((await lily("/api/groups/push", { endpoint: "https://evil.example/x", set: { on: true } })).status).toBe(
      400,
    );
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups/push`, { method: "POST", headers: { Origin: ORIGIN }, body: "{}" }),
      site,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(401);
  });

  it("tells 我的群 and 活动 each group of the account's, as the group knows them", async () => {
    const { data, status } = await lily("/api/groups/home");
    expect(status).toBe(200);
    for (const g of data.groups) {
      expect(g.home).toMatch(/^\/g\/[a-z0-9-]+$/);
      expect(g.member).toMatchObject({ pending: expect.any(Boolean), unpaidCents: expect.any(Number) });
      expect(Array.isArray(g.events)).toBe(true);
    }
    expect(data.groups.length).toBeGreaterThan(0);
  });

  it("gives an event the street map of its address once there is one, and the picture to anyone", async () => {
    const g = (await objectEnv(site, (await groupBySlug(db, "sv-weekend"))!.id))!;
    const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    await g.DB.prepare(
      `INSERT INTO events (code, number, date, start_at, end_at, location, address, title, notes, status, deadline_at, deadline_offset_min, created_at)
       VALUES ('map-1', 'map-1', '2030-01-01', ?, ?, 'Gym', '9 Map St, Fremont', '', '', 'open', ?, 240, ?)`,
    )
      .bind(at(24), at(26), at(20), at(0))
      .run();
    const event = async () =>
      (await lily("/api/groups/home")).data.groups
        .flatMap((x: { events: { code: string; map?: string }[] }) => x.events)
        .find((e: { code: string }) => e.code === "map-1");
    expect(await event()).toMatchObject({ address: "9 Map St, Fremont" });
    // 活动地图 is off at first: the address isn't even put down to be looked up. The Owner turns it on.
    const asked = () =>
      db.prepare("SELECT COUNT(*) FROM venue_maps WHERE address = '9 map st, fremont'").first("COUNT(*)");
    const settings = "/g/sv-weekend/api/admin/google/settings";
    expect((await kevin(settings)).data.venueMaps).toBe(false);
    expect(await asked()).toBe(0);
    expect((await lily(settings, { venueMaps: true })).status).toBe(401);
    expect((await kevin(settings, { venueMaps: true })).status).toBe(200);
    expect((await kevin(settings)).data.venueMaps).toBe(true);
    expect((await event()).map).toBeUndefined();
    expect(await asked()).toBe(1);
    await db.prepare("UPDATE venue_maps SET svg = '<svg/>' WHERE address = '9 map st, fremont'").run();
    const { map, id, deadlineAt } = await event();
    expect(deadlineAt).toBeTruthy();
    // The event's own page has the same card, so the same map.
    expect((await lily(`/g/sv-weekend/api/m/session/events/${id}`)).data.event.map).toBe(map);
    const picture = (path: string) =>
      worker.fetch(new Request(ORIGIN + path), site, { waitUntil: () => {} } as unknown as ExecutionContext);
    const res = await picture(map);
    expect([res.status, res.headers.get("Content-Type"), await res.text()]).toEqual([200, "image/svg+xml", "<svg/>"]);
    expect(res.headers.get("Cache-Control")).toContain("immutable");
    const none = await picture("/api/groups/venue-map/nothing.svg");
    expect([none.status, none.headers.get("Cache-Control")]).toEqual([404, "no-store"]);
    // Off again: the court lines are back, on both.
    await kevin(settings, { venueMaps: false });
    expect((await event()).map).toBeUndefined();
    expect((await lily(`/g/sv-weekend/api/m/session/events/${id}`)).data.event.map).toBeUndefined();
    await g.DB.prepare("DELETE FROM events WHERE code = 'map-1'").run();
  });

  it("头像 is the account's: set under 我的, her groups show it and keep no copy of it", async () => {
    const g = (await objectEnv(site, (await groupBySlug(db, "sv-weekend"))!.id))!;
    const hers = () =>
      g.DB.prepare("SELECT avatar FROM members WHERE google_sub = 'sub-lily'").first<string | null>("avatar");
    expect((await lily("/api/groups/avatar")).data).toMatchObject({ avatarMode: "google" });
    const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
    // The group has a copy from before, when each group kept its own.
    const copies = () => g.DB.prepare("SELECT COUNT(*) AS n FROM member_avatars").first<number>("n");
    await g.DB.batch([
      g.DB.prepare(
        "INSERT INTO member_avatars (id, member_id, image, created_at) SELECT 'copy-from-before', id, x'ffd8ffe0', '2026-12-01T00:00:00.000Z' FROM members WHERE google_sub = 'sub-lily'",
      ),
      g.DB.prepare("UPDATE members SET avatar = 'copy-from-before' WHERE google_sub = 'sub-lily'"),
    ]);
    const set = (await lily("/api/groups/avatar", { image })).data;
    expect(set.avatarMode).toBe("own");
    // The account keeps it (Ke Li 2026-12-28), and the group none: its copy of the one before went with it.
    const kept = () =>
      db
        .prepare("SELECT avatar, avatar_at IS NOT NULL AS settled FROM accounts WHERE sub = 'sub-lily'")
        .first<{ avatar: string | null; settled: number }>();
    let id = (await kept())!.avatar;
    expect(set.avatar).toBe(`/g/sv-weekend/api/public/avatars/${id}`);
    expect([await hers(), await copies()]).toEqual([null, 0]);
    // The photo is a file as well (pictures.ts), the same bytes; a second one takes the first one's place.
    const files = async () => (await site.PICTURES!.list({ prefix: "avatars/" })).objects.map((o) => o.key);
    expect(await files()).toEqual([`avatars/${id}`]);
    expect(Buffer.from((await photoFile(site, id!))!).toString("base64")).toBe(image);
    await lily("/api/groups/avatar", { image });
    const second = (await kept())!.avatar!;
    expect(await files()).toEqual([`avatars/${second}`]);
    id = (await kept())!.avatar;
    set.avatar = `/g/sv-weekend/api/public/avatars/${id}`;
    // Her group's address serves the account's photo, and the group shows hers by the account's.
    expect((await lily(set.avatar)).status).toBe(200);
    expect((await lily("/g/sv-weekend/api/public/avatars/copy-from-before")).status).toBe(404);
    expect((await lily("/g/sv-weekend/api/m/session/me")).data).toMatchObject({
      avatar: `/api/public/avatars/${id}`,
      avatarMode: "own",
    });
    // The photo is the file alone: the directory's row says whose it is and holds none.
    const inRow = () =>
      db.prepare("SELECT length(image) AS n FROM account_avatars WHERE id = ?").bind(id).first<number>("n");
    expect(await inRow()).toBe(0);
    const served = async (photo = id!) => {
      const bytes = await accountAvatarOf(site, "any").photo(photo);
      return bytes && Buffer.from(bytes).toString("base64");
    };
    expect(await served()).toBe(image);
    // A row from before still holds its photo, which is served where its file is gone.
    const old = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);
    await db.prepare("UPDATE account_avatars SET image = ? WHERE id = ?").bind(old, id).run();
    expect(await served()).toBe(image);
    await site.PICTURES!.delete(`avatars/${id}`);
    expect(await served()).toBe(old.toString("base64"));
    await site.PICTURES!.put(`avatars/${id}`, Buffer.from(image, "base64"));
    await db.prepare("UPDATE account_avatars SET image = x'' WHERE id = ?").bind(id).run();
    expect(await served("no-such-photo")).toBeNull();
    // Whatever the group itself still says of her: what it shows is the account's.
    await g.DB.prepare("UPDATE members SET avatar = 'none' WHERE google_sub = 'sub-lily'").run();
    expect((await lily("/g/sv-weekend/api/m/session/me")).data.avatar).toBe(`/api/public/avatars/${id}`);
    // None, on purpose, in every group; and what isn't a photo is refused.
    expect((await lily("/api/groups/avatar/mode", { mode: "none" })).data).toMatchObject({
      avatar: null,
      avatarMode: "none",
    });
    expect(await hers()).toBe("none");
    expect(await kept()).toEqual({ avatar: "none", settled: 1 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM account_avatars").first<number>("n")).toBe(0);
    expect(await files()).toEqual([]);
    expect((await lily("/g/sv-weekend/api/m/session/me")).data.avatar).toBeNull();
    expect((await lily("/api/groups/avatar", { image: "bm90IGEgcGhvdG8=" })).status).toBe(400);
    expect(await kept()).toEqual({ avatar: "none", settled: 1 });
    // Someone in no group has nowhere to keep one.
    expect((await boss("/api/groups/avatar", { image })).status).toBe(409);
  });

  it("头像 photos' files are made the same as the directory's rows by the website's jobs", async () => {
    const bucket = site.PICTURES!;
    const files = async () => (await bucket.list({ prefix: "avatars/" })).objects.map((o) => o.key).sort();
    const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
    await lily("/api/groups/avatar", { image });
    const id = (await db.prepare("SELECT avatar FROM accounts WHERE sub = 'sub-lily'").first<string>("avatar"))!;
    const inRow = () =>
      db.prepare("SELECT length(image) AS n FROM account_avatars WHERE id = ?").bind(id).first<number>("n");
    const bytes = Buffer.from(image, "base64");
    // A photo from before the file was the photo: its row holds it and it has no file. It gets its file,
    // and gives the row's up at the next turn, once the file is seen to be the same.
    await db.prepare("UPDATE account_avatars SET image = ? WHERE id = ?").bind(bytes, id).run();
    await bucket.delete(`avatars/${id}`);
    // A file whose row went another way (a deleted account): it goes, but not one written just now.
    await bucket.put("avatars/gone", new Uint8Array([1]));
    await bucket.put("backups-are-not-here", new Uint8Array([1]));
    const now = Date.now();
    expect(await matchPhotos(site, now)).toMatchObject({
      rows: 1,
      files: 2,
      added: 1,
      removed: 0,
      missing: 0,
      kept: 1,
    });
    expect(await files()).toEqual(["avatars/gone", `avatars/${id}`].sort());
    expect(Buffer.from((await photoFile(site, id))!).toString("base64")).toBe(image);
    expect(await inRow()).toBe(bytes.length);
    expect(await matchPhotos(site, now + 2 * 3600_000)).toMatchObject({ rows: 1, files: 1, removed: 1, kept: 0 });
    expect(await files()).toEqual([`avatars/${id}`]);
    expect(await inRow()).toBe(0);
    // A file of as many bytes that is not the same photo: the row keeps its own.
    await db.prepare("UPDATE account_avatars SET image = ? WHERE id = ?").bind(bytes, id).run();
    await bucket.put(`avatars/${id}`, new Uint8Array([...bytes].reverse()));
    expect(await matchPhotos(site, now)).toMatchObject({ kept: 1, lost: 0 });
    expect(await inRow()).toBe(bytes.length);
    // Neither photo nor file: said as lost, and nothing is written.
    await db.prepare("UPDATE account_avatars SET image = x'' WHERE id = ?").bind(id).run();
    await bucket.delete(`avatars/${id}`);
    expect(await matchPhotos(site, now)).toMatchObject({ rows: 1, files: 0, added: 0, missing: 0, kept: 0, lost: 1 });
    await bucket.put(`avatars/${id}`, bytes);
    await matchPhotos(site, now);
    expect(await photosMatched(site)).toMatchObject({ rows: 1, files: 1, missing: 0 });
    expect(await bucket.head("backups-are-not-here")).toBeTruthy();
    await bucket.delete("backups-are-not-here");
    await lily("/api/groups/avatar/mode", { mode: "google" });
    expect(await files()).toEqual([]);
  });

  it("gives a group's mark the tag colour its Owner picked, else the one in turn, the same for everyone (Ke Li 2026-12-28)", async () => {
    const seen = async (who: typeof lily) => [
      (await who("/api/groups/home")).data.groups[0].color,
      (await who("/api/groups")).data.groups[0].color,
      (await who("/api/groups/color?group=sv-weekend")).data.color,
    ];
    const hex = (id: string) => GROUP_TAGS.find((c) => c.id === id)!.hex;
    // A group nobody picked for: the tag colour its number gives it, whatever its look.
    const group = (await groupBySlug(db, "sv-weekend"))!;
    const turn = hex(tagInTurn(group.number));
    expect(await seen(lily)).toEqual([turn, turn, turn]);
    await db.prepare("UPDATE groups SET theme = 'court-green' WHERE slug = 'sv-weekend'").run();
    expect(await seen(lily)).toEqual([turn, turn, turn]);
    // What its Owner picks in the group's 设置 reaches the directory with the group's name and look.
    const g = (await objectEnv(site, group.id))!;
    const other = GROUP_TAGS.find((c) => c.hex !== turn)!;
    await setSetting(g.DB, "group_tag", other.id).run();
    await noteGroup(site, g);
    expect(await seen(lily)).toEqual([other.hex, other.hex, other.hex]);
    // The group's pages are told it too, for the share pictures. The look is not the group's any
    // more: whoever never picked has the app's, whatever its 设置 once held.
    await setSetting(g.DB, "theme", "court-green").run();
    expect((await lily("/g/sv-weekend/api/public/site")).data).toMatchObject({
      tag: other.hex,
      theme: "court-night",
    });
    expect(await seen(kevin)).toEqual([other.hex, other.hex, other.hex]);
    expect((await lily("/api/groups/color?group=sv-weekend")).data.name).toBeTruthy();
    // Not of a group one is not in; and nobody picks a colour of their own for a group.
    expect((await boss("/api/groups/color?group=sv-weekend")).status).toBe(404);
    expect((await lily("/api/groups/color", { slug: "sv-weekend", color: "teal" })).status).toBe(404);
    // In turn by number, round again past the last; what is not a tag colour counts as not picked.
    expect(tagInTurn(GROUP_TAGS.length)).toBe(tagInTurn(0));
    expect(new Set(GROUP_TAGS.map((_, n) => tagInTurn(n))).size).toBe(GROUP_TAGS.length);
    expect(groupTagOf({ tag: "#000000", number: 0 })).toBe(hex(tagInTurn(0)));
    // Its share pictures: the tag colour as ground, the words and the QR code in its dark shade.
    expect(tagShareColours("#a9d8f5")).toMatchObject({ from: "#a9d8f5", text: "#2c3840", link: "#2c3840" });
    expect(tagShareColours("court-night")).toBeUndefined();
  });

  it("keeps the account's 外观, the newest pick of any phone", async () => {
    expect((await lily("/api/groups/look")).data).toEqual({ look: null });
    const first = { theme: "court-blue", mode: "dark", at: 1000 };
    expect((await lily("/api/groups/look", first)).data.look).toEqual(first);
    // A pick made earlier on another phone, arriving late, changes nothing.
    expect((await lily("/api/groups/look", { theme: null, mode: "light", at: 999 })).data.look).toEqual(first);
    // No pick of a theme is a pick too (the group's own look); a time from the future is now.
    const later = (await lily("/api/groups/look", { theme: null, mode: "nope", at: 9e15 })).data.look;
    expect(later).toMatchObject({ theme: null, mode: "auto" });
    expect(later.at).toBeLessThanOrEqual(Date.now());
    expect((await lily("/api/groups/look")).data.look).toEqual(later);
    expect((await lily("/api/groups/look", { theme: "pink", mode: "dark" })).status).toBe(400);
    // 导航栏透明度 was part of it until the setting went (2026-12-31): one sent by an older page is not kept.
    expect((await lily("/api/groups/look", { theme: null, mode: "auto", glass: 3 })).data.look.glass).toBeUndefined();
    // 显示今天 too (Ke Li 2026-12-29): kept only when it is on, and only as true.
    expect((await lily("/api/groups/look", { theme: null, mode: "auto", today: true })).data.look.today).toBe(true);
    expect((await lily("/api/groups/look", { theme: null, mode: "auto", today: "1" })).data.look.today).toBeUndefined();
    expect((await lily("/api/groups/look", { theme: null, mode: "auto" })).data.look.today).toBeUndefined();
    // Each account its own.
    expect((await kevin("/api/groups/look")).data).toEqual({ look: null });
  });

  it("is looked after in 管理: figures, notes and flags, and nobody's names", async () => {
    await db
      .prepare("INSERT OR IGNORE INTO reviewers (email, added_at) VALUES ('mei@example.com', '2026-12-01')")
      .run();
    const mei = await signIn("mei");
    expect((await kevin("/api/groups/all/sv-weekend")).status).toBe(403);
    const seen = (await mei("/api/groups/all/sv-weekend")).data;
    expect(seen).toMatchObject({ role: "reviewer", owner: "kevin", members: 2, helpers: 0, stopped: null, notes: [] });
    expect(seen.application.by).toBe("boss");
    expect(JSON.stringify(seen)).not.toMatch(/lily|@/i);
    const applied = `/api/groups/applications/${seen.application.id}`;
    expect((await mei(applied)).data).not.toHaveProperty("email");
    expect((await boss(applied)).data.email).toBe("kevin@example.com");
    expect(JSON.stringify((await mei("/api/groups/all")).data)).not.toContain("@");
    expect((await boss("/api/groups/all/sv-weekend")).data.ownerEmail).toBe("kevin@example.com");
    // Nothing of a group's bills reaches the website: not who can stop the group either.
    expect(JSON.stringify((await boss("/api/groups/all/sv-weekend")).data)).not.toContain("unpaid");

    expect((await mei("/api/groups/all/sv-weekend/note", { text: " ", flagged: true })).status).toBe(400);
    expect((await mei("/api/groups/all/sv-weekend/note", { text: "AI 用得太多", flagged: true })).status).toBe(200);
    // Waits for the super admin alone: the number on the tab.
    expect((await mei("/api/groups")).data.waiting).toBe(0);
    expect((await boss("/api/groups")).data.waiting).toBe(1);
    const [flag] = (await boss("/api/groups/manage")).data.flags;
    expect(flag).toMatchObject({ slug: "sv-weekend", by: "mei", text: "AI 用得太多" });
    expect((await mei(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(403);
    expect((await boss(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(200);
    expect((await boss(`/api/groups/notes/${flag.id}/handled`, {})).status).toBe(400);
    expect((await boss("/api/groups")).data.waiting).toBe(0);
    expect((await mei("/api/groups/all/sv-weekend/stop", { reason: "x" })).status).toBe(403);
    // The group itself hears nothing of it, its Owner a reviewer or not.
    await db.prepare("INSERT INTO reviewers (email, added_at) VALUES ('kevin@example.com', '2026-12-01')").run();
    expect((await kevin("/api/groups/all/sv-weekend")).data.notes).toEqual([]);
    await db.prepare("DELETE FROM reviewers WHERE email = 'kevin@example.com'").run();
    expect((await mei("/api/groups/all/sv-weekend")).data.notes).toHaveLength(1);
    expect(JSON.stringify((await kevin("/api/groups")).data)).not.toContain("AI 用得太多");
  });

  it("stops answering while the super admin has it stopped", async () => {
    expect((await kevin("/api/groups/all")).status).toBe(403);
    expect((await boss("/api/groups/all")).data).toMatchObject([
      { slug: "sv-weekend", owner: "kevin", ownerEmail: "kevin@example.com", members: 2, stopped: false },
    ]);
    expect((await kevin("/api/groups/all/sv-weekend/stop", {})).status).toBe(403);
    expect((await boss("/api/groups/all/nobody/stop", { reason: "x" })).status).toBe(404);
    expect((await boss("/api/groups/all/sv-weekend/stop", {})).data.error.message).toBe("请写一下原因");
    expect((await boss("/api/groups/all/sv-weekend/stop", { reason: "三个月没有活动" })).status).toBe(200);
    expect((await boss("/api/groups/all/sv-weekend")).data.stopped).toMatchObject({
      by: "boss",
      reason: "三个月没有活动",
    });
    expect((await kevin("/api/groups")).data.groups).toMatchObject([{ stopped: true }]);

    const group = (await groupBySlug(db, "sv-weekend"))!;
    // Its alarms do nothing either.
    expect(await objectEnv(env as unknown as Env, group.id)).toBeUndefined();
    // The Worker looks again within a minute.
    const later = Date.now() + 61_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => later);
    const G = "/g/sv-weekend";
    expect((await kevin(`${G}/api/public/home`)).data.error.code).toBe("group_stopped");
    expect((await kevin(`${G}/api/admin/google/members`)).status).toBe(403);
    const site = (await kevin(`${G}/api/public/site`)).data;
    expect(site).toMatchObject({ title: FORM.name, stopped: true });
    expect(Date.parse(site.stoppedAt)).toBeLessThanOrEqual(Date.now());
    // Why: its Owner reads it on the page, a member and a visitor only that it is stopped.
    expect((await kevin(`${G}/api/auth/session`)).data).toMatchObject({ role: "owner", stopReason: "三个月没有活动" });
    expect((await lily(`${G}/api/auth/session`)).data).toMatchObject({ signedIn: true, hasMember: true });
    expect((await lily(`${G}/api/auth/session`)).data).not.toHaveProperty("stopReason");
    // How many wait to be let in is told to whoever lets them in, and to nobody else.
    expect((await kevin(`${G}/api/auth/session`)).data.waiting).toBe(0);
    expect((await lily(`${G}/api/auth/session`)).data).not.toHaveProperty("waiting");
    expect(JSON.stringify(site)).not.toContain("三个月");
    // The Owner can still take the group's data along; nobody else, and nothing but the export.
    const csv = await rawGet(`${G}/api/admin/google/export/members.csv`, "raw-kevin");
    expect(csv.status).toBe(200);
    expect(csv.headers.get("Content-Type")).toContain("text/csv");
    expect(await csv.text()).toContain("Kevin");
    expect((await rawGet(`${G}/api/admin/google/export/members.csv`, "raw-lily")).status).toBe(401);
    expect((await rawGet(`${G}/api/admin/google/export/members.csv`, "")).status).toBe(404);
    expect((await kevin(`${G}/api/admin/google/sheets`)).status).toBe(403);
    clock.mockRestore();

    expect((await boss("/api/groups/all/sv-weekend/resume", {})).status).toBe(200);
    expect(await objectEnv(env as unknown as Env, group.id)).toBeDefined();
  });

  it("has a 网站管理员 run the website: settings and stopping groups, naming nobody and deleting nothing", async () => {
    const ann = await signIn("ann");
    expect((await kevin("/api/groups/reviewers/add", { email: "ann@example.com", role: "admin" })).status).toBe(403);
    expect((await boss("/api/groups/reviewers/add", { email: "boss@example.com", role: "admin" })).status).toBe(400);
    expect((await boss("/api/groups/reviewers/add", { email: "Ann@example.com", role: "admin" })).data).toContainEqual(
      expect.objectContaining({ email: "ann@example.com", role: "admin" }),
    );
    // All a 审核员 is, and what the 超级管理员 sees of the whole site.
    const home = (await ann("/api/groups/manage")).data;
    expect(home).toMatchObject({ role: "admin", admins: 1, stopped: 0, flags: [] });
    expect((await ann("/api/groups/applications")).status).toBe(200);
    expect((await ann("/api/groups/all/sv-weekend")).data.ownerEmail).toBe("kevin@example.com");
    expect((await ann("/api/groups/ai")).status).toBe(200);
    expect((await ann("/api/groups/settings", { cap: 12 })).status).toBe(200);
    expect((await ann("/api/groups/all/sv-weekend/ai-cap", { cap: 3 })).status).toBe(200);
    expect((await ann("/api/groups/all/sv-weekend/stop", {})).data.error.message).toBe("请写一下原因");
    expect((await ann("/api/groups/all/sv-weekend/stop", { reason: "冒充别的群" })).status).toBe(200);
    expect((await boss("/api/groups/all/sv-weekend")).data.stopped).toMatchObject({ by: "ann", reason: "冒充别的群" });
    expect((await ann("/api/groups/all/sv-weekend/resume", {})).status).toBe(200);
    // Not theirs: who is named, and the record.
    expect((await ann("/api/groups/reviewers")).status).toBe(403);
    expect((await ann("/api/groups/reviewers/add", { email: "x@example.com" })).status).toBe(403);
    expect((await ann("/api/groups/reviewers/remove", { email: "mei@example.com" })).status).toBe(403);
    expect((await ann("/api/groups/log")).status).toBe(403);
    expect((await boss("/api/groups/log")).data.map((l: { what: string }) => l.what)).toEqual(
      expect.arrayContaining(["add_admin", "stop", "resume", "ai_cap", "group_cap"]),
    );
    // Named again as a 审核员, that is all they are; removed, nothing.
    expect((await boss("/api/groups/reviewers/add", { email: "ann@example.com" })).data).toContainEqual(
      expect.objectContaining({ email: "ann@example.com", role: "reviewer" }),
    );
    expect((await ann("/api/groups/manage")).data).not.toHaveProperty("stopped");
    expect((await ann("/api/groups/all/sv-weekend/stop", { reason: "x" })).status).toBe(403);
    expect((await ann("/api/groups/settings", { cap: 30 })).status).toBe(403);
    expect((await boss("/api/groups/reviewers/remove", { email: "ann@example.com" })).status).toBe(200);
    expect((await ann("/api/groups/manage")).status).toBe(403);
    expect((await boss("/api/groups/settings", { cap: 30 })).status).toBe(200);
    expect((await boss("/api/groups/all/sv-weekend/ai-cap", { cap: null })).status).toBe(200);
  });

  it("starts a new group with what the website gives new groups, and leaves the others alone", async () => {
    const usual = { pastEventDays: 183, friendCap: 3, scoresOn: false, likeHours: 24, likePct: 15 };
    expect((await boss("/api/groups/settings")).data.newGroups).toEqual(usual);
    for (const bad of [{ ...usual, pastEventDays: 0 }, { ...usual, friendCap: 11 }, { ...usual, likePct: 0 }, null])
      expect((await boss("/api/groups/settings", { newGroups: bad })).status).toBe(400);
    const newGroups = { pastEventDays: 30, friendCap: 1, scoresOn: true, likeHours: 48, likePct: 20 };
    expect((await boss("/api/groups/settings", { newGroups })).status).toBe(200);
    expect((await boss("/api/groups/settings")).data.newGroups).toEqual(newGroups);
    expect((await boss("/api/groups/log")).data.some((l: { what: string }) => l.what === "new_groups")).toBe(true);
    // What a group is given as it is made (test/oneStep.test.ts makes one).
    expect(newGroupSettings({ new_past_event_days: "30", new_friend_cap: "1", new_scores_on: "1" })).toEqual({
      past_event_days: "30",
      friend_cap: "1",
      scores_on: "1",
      like_hours: "24",
      like_pct: "15",
    });
    expect((await boss("/api/groups/settings", { newGroups: usual })).status).toBe(200);
  });

  it("works the AI's cost out with the website's own prices where it has them", async () => {
    const listed = (await boss("/api/groups/settings")).data.prices as { model: string; own: boolean }[];
    expect(listed.find((p) => p.model === "claude-haiku-5-5")).toMatchObject({ own: false, input: 0.1, output: 0.5 });
    // A model the list has no price for gets one, and one of the list's another.
    const prices = [
      { model: "gpt-5", input: 1.25, output: 10 },
      { model: "claude-haiku-5-5", input: 0.2, output: 1 },
    ];
    expect((await boss("/api/groups/settings", { prices })).status).toBe(200);
    const now = (await boss("/api/groups/settings")).data.prices as Record<string, unknown>[];
    expect(now.find((p) => p.model === "gpt-5")).toEqual({
      model: "gpt-5",
      input: 1.25,
      output: 10,
      own: true,
      list: null,
    });
    expect(now.find((p) => p.model === "claude-haiku-5-5")).toMatchObject({
      input: 0.2,
      own: true,
      list: { input: 0.1, output: 0.5 },
    });
    // The pages that show money get the prices it was worked out with.
    expect((await boss("/api/groups/ai")).data.prices["gpt-5"]).toEqual({ name: "gpt-5", input: 1.25, output: 10 });
    expect((await boss("/api/groups/log")).data.some((l: { what: string }) => l.what === "ai_prices")).toBe(true);
    for (const bad of [[{ model: "", input: 1, output: 1 }], [{ model: "gpt-5", input: -1, output: 1 }], "x"])
      expect((await boss("/api/groups/settings", { prices: bad })).status).toBe(400);
    // None of its own: the list's again.
    expect((await boss("/api/groups/settings", { prices: [] })).status).toBe(200);
    expect(((await boss("/api/groups/settings")).data.prices as { own: boolean }[]).some((p) => p.own)).toBe(false);
  });

  it("头像 shows in a group joined later, and a change made in one group shows in the other, with no copy in either", async () => {
    const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7]).toString("base64");
    expect((await lily("/api/groups/avatar", { image })).data.avatarMode).toBe("own");
    // A second group, made by someone else; she joins it.
    await approve("nora");
    const nora = await signIn("nora");
    const made = await nora("/api/groups/create", { ...FORM, name: "周三夜场", slug: "wed-night", username: "Nora" });
    expect(made.status).toBe(200);
    const join = { username: "Lily", wechatNickname: "莉莉", message: "", agreed: true };
    expect((await joins(nora, lily, "wed-night", join)).status).toBe(200);
    const there = (await objectEnv(site, (await groupBySlug(db, "wed-night"))!.id))!;
    const here = (await objectEnv(site, (await groupBySlug(db, "sv-weekend"))!.id))!;
    // Neither group holds a photo or a word of its own: each shows the account's.
    const own = async (g: typeof here) => [
      await g.DB.prepare("SELECT avatar FROM members WHERE google_sub = 'sub-lily'").first<string | null>("avatar"),
      await g.DB.prepare("SELECT COUNT(*) AS n FROM member_avatars").first<number>("n"),
    ];
    // (In the second group she still waits to be let in, so it is asked directly.)
    const shown = async (slug: string) => {
      const g = slug === "wed-night" ? there : here;
      const m = await g.DB.prepare("SELECT * FROM members WHERE google_sub = 'sub-lily'").first<MemberRow>();
      const me = await faceOf(g, m!);
      return [me.avatar, me.avatarMode];
    };
    const first = await db.prepare("SELECT avatar FROM accounts WHERE sub = 'sub-lily'").first<string>("avatar");
    expect([await own(here), await own(there)]).toEqual([
      [null, 0],
      [null, 0],
    ]);
    expect(await shown("wed-night")).toEqual([`/api/public/avatars/${first}`, "own"]);
    // Changed in the first group's own page: the second follows.
    const next = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 4, 4]).toString("base64");
    const changed = await lily("/g/sv-weekend/api/m/session/avatar", { image: next });
    const second = await db.prepare("SELECT avatar FROM accounts WHERE sub = 'sub-lily'").first<string>("avatar");
    expect(second).not.toBe(first);
    expect([changed.status, changed.data.avatar]).toEqual([200, `/api/public/avatars/${second}`]);
    expect(await shown("sv-weekend")).toEqual([`/api/public/avatars/${second}`, "own"]);
    expect(await shown("wed-night")).toEqual([`/api/public/avatars/${second}`, "own"]);
    expect([await own(here), await own(there)]).toEqual([
      [null, 0],
      [null, 0],
    ]);
    // And the account has it, from whichever group it was changed in.
    const onAccount = async () => {
      const avatar = await db.prepare("SELECT avatar FROM accounts WHERE sub = 'sub-lily'").first<string>("avatar");
      const image = avatar && (await photoFile(site, avatar));
      return image ? Buffer.from(image).toString("base64") : (avatar ?? null);
    };
    expect(await onAccount()).toBe(next);
    expect((await lily("/g/sv-weekend/api/m/session/avatar/mode", { mode: "google" })).status).toBe(200);
    expect([await own(here), await own(there), await onAccount()]).toEqual([[null, 0], [null, 0], null]);
    expect((await shown("wed-night"))[1]).toBe("google");
    // 不用头像 from a group's page: the account's word, and each group notes it.
    expect((await lily("/g/sv-weekend/api/m/session/avatar/mode", { mode: "none" })).status).toBe(200);
    expect(await shown("wed-night")).toEqual([null, "none"]);
    expect((await own(there))[0]).toBe("none");
    expect((await lily("/g/sv-weekend/api/m/session/me")).data).toMatchObject({ avatar: null, avatarMode: "none" });
    expect((await lily("/g/sv-weekend/api/m/session/avatar/mode", { mode: "selfie" })).status).toBe(400);
    expect((await lily("/g/sv-weekend/api/m/session/avatar/mode", { mode: "google" })).status).toBe(200);
  });

  it("an account from before takes its 头像 from its groups once, and they keep theirs (Ke Li 2026-12-28)", async () => {
    // Nora's photo is in her group only, as every photo was before the account kept one.
    const nora = await signIn("nora");
    const there = (await objectEnv(site, (await groupBySlug(db, "wed-night"))!.id))!;
    const old = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 5, 5, 5]);
    const her = (await there.DB.prepare("SELECT id FROM members WHERE google_sub = 'sub-nora'").first<string>("id"))!;
    await there.DB.batch([
      there.DB.prepare(
        "INSERT INTO member_avatars (id, member_id, image, created_at) VALUES ('old-photo', ?, ?, ?)",
      ).bind(her, old, "2026-12-01T00:00:00.000Z"),
      there.DB.prepare("UPDATE members SET avatar = 'old-photo' WHERE id = ?").bind(her),
    ]);
    const account = () =>
      db
        .prepare("SELECT avatar, avatar_at FROM accounts WHERE sub = 'sub-nora'")
        .first<{ avatar: string | null; avatar_at: string | null }>();
    expect(await account()).toEqual({ avatar: null, avatar_at: null });
    // Until the account has one, the group shows its own.
    expect((await nora("/g/wed-night/api/m/session/me")).data.avatar).toBe("/api/public/avatars/old-photo");
    // Rally's 我的 looks at it: the account takes a copy, and from then on the group shows the account's.
    const seen = (await nora("/api/groups/avatar")).data;
    const kept = (await account())!;
    expect(kept.avatar_at).toBeTruthy();
    expect(seen).toMatchObject({ avatar: `/g/wed-night/api/public/avatars/${kept.avatar}`, avatarMode: "own" });
    expect(Buffer.from((await photoFile(site, kept.avatar!))!).equals(old)).toBe(true);
    expect((await nora("/g/wed-night/api/m/session/me")).data.avatar).toBe(`/api/public/avatars/${kept.avatar}`);
    // Nothing of the group's was touched, and asking again changes nothing.
    expect(await there.DB.prepare("SELECT avatar FROM members WHERE id = ?").bind(her).first("avatar")).toBe(
      "old-photo",
    );
    await nora("/api/groups/avatar");
    expect((await account())!.avatar).toBe(kept.avatar);
    // The same when she joins another group before 我的 ever looked: the account takes it then.
    await db.batch([
      db.prepare("DELETE FROM account_avatars WHERE id = ?").bind(kept.avatar),
      db.prepare("UPDATE accounts SET avatar = NULL, avatar_at = NULL WHERE sub = 'sub-nora'"),
    ]);
    const row = await there.DB.prepare("SELECT * FROM members WHERE id = ?").bind(her).first<MemberRow>();
    await accountAvatarOf(site, "a-group-she-joins").bring(row!);
    const again = (await account())!;
    expect(again.avatar_at).not.toBeNull();
    expect(Buffer.from((await photoFile(site, again.avatar!))!).equals(old)).toBe(true);
    expect(await there.DB.prepare("SELECT avatar FROM members WHERE id = ?").bind(her).first("avatar")).toBe(
      "old-photo",
    );
  });

  it("the website's jobs have an account take the photo its groups keep, and delete the copy nobody is shown", async () => {
    const nora = await signIn("nora");
    const there = (await objectEnv(site, (await groupBySlug(db, "wed-night"))!.id))!;
    const account = () =>
      db
        .prepare("SELECT avatar, avatar_at FROM accounts WHERE sub = 'sub-nora'")
        .first<{ avatar: string | null; avatar_at: string | null }>();
    // As before anyone looked: Nora's photo is her group's copy alone.
    await db.batch([
      db.prepare("DELETE FROM account_avatars WHERE account_id IN (SELECT id FROM accounts WHERE sub = 'sub-nora')"),
      db.prepare("UPDATE accounts SET avatar = NULL, avatar_at = NULL WHERE sub = 'sub-nora'"),
    ]);
    const now = Date.now();
    // A member no account stands behind: the copy is all there is of that 头像, and stays.
    const copies = () => there.DB.prepare("SELECT COUNT(*) AS n FROM member_avatars").first("n");
    const hers = () =>
      there.DB.prepare("SELECT avatar FROM members WHERE google_sub LIKE 'sub-%nora%'").first("avatar");
    await there.DB.prepare(
      "UPDATE members SET google_sub = 'sub-of-no-account-nora' WHERE google_sub = 'sub-nora'",
    ).run();
    expect(await gatherCopies(site, now, true)).toMatchObject({
      copies: 1,
      waiting: 0,
      alone: 1,
      taken: 0,
      removed: 0,
    });
    expect([await copies(), await hers()]).toEqual([1, "old-photo"]);
    await there.DB.prepare(
      "UPDATE members SET google_sub = 'sub-nora' WHERE google_sub LIKE 'sub-of-no-account%'",
    ).run();
    // An account whose own photo cannot be found: its group's copy stays too.
    await db.batch([
      db.prepare(
        "INSERT INTO account_avatars (id, account_id, image, created_at) SELECT 'lost-photo', id, x'', '2026-12-30T00:00:00.000Z' FROM accounts WHERE sub = 'sub-nora'",
      ),
      db.prepare(
        "UPDATE accounts SET avatar = 'lost-photo', avatar_at = '2026-12-30T00:00:00.000Z' WHERE sub = 'sub-nora'",
      ),
    ]);
    expect(await gatherCopies(site, now, true)).toMatchObject({ copies: 1, waiting: 1, removed: 0 });
    expect(await copies()).toBe(1);
    await db.batch([
      db.prepare("DELETE FROM account_avatars WHERE id = 'lost-photo'"),
      db.prepare("UPDATE accounts SET avatar = NULL, avatar_at = NULL WHERE sub = 'sub-nora'"),
    ]);
    // The account takes the photo, and the copy, which nobody is shown any more, goes in the same turn.
    expect(await gatherCopies(site, now, true)).toMatchObject({
      copies: 0,
      waiting: 0,
      alone: 0,
      taken: 1,
      removed: 1,
    });
    const kept = (await account())!;
    expect(kept.avatar_at).not.toBeNull();
    expect([...new Uint8Array((await photoFile(site, kept.avatar!))!)]).toEqual([0xff, 0xd8, 0xff, 0xe0, 5, 5, 5]);
    expect([await copies(), await hers()]).toEqual([0, null]);
    expect((await nora("/g/wed-night/api/m/session/me")).data).toMatchObject({
      avatar: `/api/public/avatars/${kept.avatar}`,
      avatarMode: "own",
    });
    expect(await gatherCopies(site, now, true)).toMatchObject({ copies: 0, taken: 0, removed: 0 });
    // Not looked at again so soon: it wakes every group.
    expect((await gatherCopies(site, now + 60_000))!.at).toBe(new Date(now).toISOString());
    expect((await gatherCopies(site, now + 7 * 3600_000))!.at).toBe(new Date(now + 7 * 3600_000).toISOString());
    expect(await copiesFound(site)).toMatchObject({ copies: 0, alone: 0 });
  });

  it("the Google picture of a sign-in reaches her groups, where signing in is the website's (Ke Li 2026-12-28)", async () => {
    const PIC = "https://lh3.googleusercontent.com/a/lily=s96-c";
    const there = (await objectEnv(site, (await groupBySlug(db, "wed-night"))!.id))!;
    const here = (await objectEnv(site, (await groupBySlug(db, "sv-weekend"))!.id))!;
    const kept = (g: typeof here) =>
      g.DB.prepare("SELECT google_picture FROM members WHERE google_sub = 'sub-lily'").first<string | null>(
        "google_picture",
      );
    // Neither group heard of it: she joined, and the first was made, with nothing said of a picture.
    expect([await kept(here), await kept(there)]).toEqual([null, null]);
    await env.DB.prepare("UPDATE member_sessions SET picture = ? WHERE google_sub = 'sub-lily'").bind(PIC).run();
    // A page of one group: that group has it from then on, the other not yet.
    expect((await lily("/g/sv-weekend/api/m/session/me")).data).toMatchObject({ avatar: PIC, avatarMode: "google" });
    expect([await kept(here), await kept(there)]).toEqual([PIC, null]);
    // Rally's 我的 brings it to every group of hers.
    expect((await lily("/api/groups/avatar")).data).toMatchObject({ avatar: PIC, avatarMode: "google" });
    expect(await kept(there)).toBe(PIC);
    expect(await db.prepare("SELECT google_picture FROM accounts WHERE sub = 'sub-lily'").first("google_picture")).toBe(
      PIC,
    );
    // A sign-in without one (Apple, or an older one) takes nothing away; 不用头像 still holds.
    await env.DB.prepare("UPDATE member_sessions SET picture = NULL WHERE google_sub = 'sub-lily'").run();
    expect((await lily("/g/sv-weekend/api/m/session/me")).data.avatar).toBe(PIC);
    // Any page of Rally keeps a newer picture on the account, not only 我的: the groups show it at
    // once, with nothing copied into them.
    const NEW = "https://lh3.googleusercontent.com/a/lily-new=s96-c";
    await env.DB.prepare("UPDATE member_sessions SET picture = ? WHERE google_sub = 'sub-lily'").bind(NEW).run();
    await lily("/api/groups");
    await env.DB.prepare("UPDATE member_sessions SET picture = NULL WHERE google_sub = 'sub-lily'").run();
    expect(await db.prepare("SELECT google_picture FROM accounts WHERE sub = 'sub-lily'").first("google_picture")).toBe(
      NEW,
    );
    expect((await lily("/g/sv-weekend/api/m/session/me")).data.avatar).toBe(NEW);
    await env.DB.prepare("UPDATE member_sessions SET picture = ? WHERE google_sub = 'sub-lily'").bind(PIC).run();
    await lily("/api/groups");
    expect((await lily("/api/groups/avatar/mode", { mode: "none" })).data).toMatchObject({ avatar: null });
    expect((await lily("/api/groups/avatar/mode", { mode: "google" })).data).toMatchObject({ avatar: PIC });
  });

  // Last: Lily is gone after it.
  it("删除账号 under 我的 takes the whole account: every group's member, the record, every sign-in", async () => {
    const nora = await signIn("nora");
    // An Owner hands the group over first, and is told which group; those with a role over the website give it up.
    const refused = await nora("/api/groups/account/delete", { confirm: true });
    expect(refused.status).toBe(409);
    expect(refused.data.error.message).toContain("周三夜场");
    expect(refused.data.error.message).toContain("群主");
    expect((await boss("/api/groups/account/delete", { confirm: true })).status).toBe(400);
    expect((await lily("/api/groups/account/delete", {})).status).toBe(400);
    const account = () => db.prepare("SELECT id FROM accounts WHERE sub = 'sub-lily'").first<string>("id");
    const id = await account();
    expect(id).toBeTruthy();
    // Stopped (已停用) in one of them by its Owner: what that group holds about her goes all the same.
    const stopped = (await objectEnv(site, (await groupBySlug(db, "wed-night"))!.id))!;
    // With a photo on the account, which goes with it.
    const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 6, 6, 6]).toString("base64");
    expect((await lily("/api/groups/avatar", { image })).data.avatarMode).toBe("own");
    const photos = () =>
      db.prepare("SELECT COUNT(*) AS n FROM account_avatars WHERE account_id = ?").bind(id).first<number>("n");
    expect(await photos()).toBe(1);
    await stopped.DB.prepare("UPDATE members SET status = 'inactive' WHERE google_sub = 'sub-lily'").run();
    expect((await lily("/api/groups/account/delete", { confirm: true })).data).toEqual({ ok: true });
    for (const slug of ["sv-weekend", "wed-night"]) {
      const g = (await objectEnv(site, (await groupBySlug(db, slug))!.id))!;
      expect(await g.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE google_sub = 'sub-lily'").first("n")).toBe(0);
      const gone = await g.DB.prepare(
        "SELECT username, wechat_nickname, google_email FROM members WHERE username LIKE '已删除成员（%'",
      ).all<{ username: string; wechat_nickname: string; google_email: string | null }>();
      expect(gone.results).toHaveLength(1);
      expect(gone.results[0]).toMatchObject({ wechat_nickname: "", google_email: null });
    }
    expect(await account()).toBeNull();
    expect(await photos()).toBe(0);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE account_id = ?").bind(id).first("n")).toBe(0);
    // Signed out on every device: the sign-in she had is no more.
    expect((await lily("/api/groups/home")).status).toBe(401);
    // Nora, refused, is as she was.
    expect((await nora("/api/groups/home")).status).toBe(200);
  });
});
