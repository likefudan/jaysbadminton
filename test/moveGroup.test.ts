import { siteTheme } from "../src/worker/site";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error a plain script, without types
import { signed } from "../scripts/group-ops.mjs";
// @ts-expect-error a plain script, without types
import { decrypt, encrypt, groupKey, sealed } from "../scripts/move-group.mjs";
import { checkPassword } from "../src/worker/auth";
import { getSettings } from "../src/worker/db";
import { directory, groupBySlug, groupsOf } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { type BackupEnv, unseal } from "../src/worker/groupBackup";
import { groupDb, withStore } from "../src/worker/groupDb";
import { groupEnv, groupRequest, objectEnv } from "../src/worker/groupEnv";
import worker from "../src/worker/index";
import { decryptToken, encryptToken, hashPassword, sha256 } from "../src/worker/lib/crypto";
import { mailMovedTo, movedTo, relayEmail } from "../src/worker/moved";
import { drainPushes, vapidKeys } from "../src/worker/push";

/** The environment groupRequest finds for a request, if any. */
const envFor = async (request: Request, site: Env) => {
  const found = await groupRequest(request, site);
  return found && "env" in found ? found.env : undefined;
};

/** A website of one group moves to /g/<slug> (scripts/move-group.mjs). */
const ORIGIN = "https://jaysbadminton.test";
const NEW = "https://badminton.test/g/sbbc";
const OLD_HOST = "sbbc.badminton.test";
const OLD_VAPID = JSON.stringify({ publicKey: "old-key", privateJwk: {} });
const site = env as unknown as BackupEnv;
const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
afterEach(() => vi.restoreAllMocks());

/** An old website: no directory, and a database object of its own, as what it knows is kept by that. */
const old = () => {
  const DB = { prepare: (q: string) => env.DB.prepare(q), batch: (l: D1PreparedStatement[]) => env.DB.batch(l) };
  return {
    ...withStore(env as Env),
    DB,
    GROUPS: undefined,
    DIRECTORY: undefined,
    SITE_ORIGIN: ORIGIN,
  } as unknown as Env;
};
const set = (key: string, value: string) =>
  env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(key, value).run();
const ask = (e: Env, path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(ORIGIN + path, { redirect: "manual", ...init }), e, ctx);

describe("the old website", () => {
  it("takes no changes while its data is copied, but still shows", async () => {
    await set("moved_to", "closing");
    const e = old();
    expect((await ask(e, "/api/public/site")).status).toBe(200);
    const res = await ask(e, "/api/auth/logout", { method: "POST", headers: { Origin: ORIGIN, "X-Lang": "en" } });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: "moving", message: expect.stringContaining("moving") } });
    expect(await objectEnv(e, undefined)).toBeUndefined();
  });

  it("then leads to the same page at the new address", async () => {
    await set("moved_to", NEW);
    const e = old();
    const page = await ask(e, "/e/26-1105?from=x");
    expect(page.status).toBe(302);
    expect(page.headers.get("location")).toBe(`${NEW}/e/26-1105?from=x`);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect((await ask(e, "/export/key/all.json")).headers.get("location")).toBe(`${NEW}/export/key/all.json`);
    expect((await ask(e, "/api/public/home")).status).toBe(410);
    expect((await ask(e, "/api/hub/me")).status).toBe(410);
    expect((await ask(e, "/api/health")).status).toBe(200);
  });

  it("goes on as usual otherwise, and when the address is not one of ours", async () => {
    expect(await movedTo(old())).toBeNull();
    await set("moved_to", "https://evil.example/x");
    expect(await movedTo(old())).toBeNull();
    // The website of all groups, and the groups on it, never move.
    await set("moved_to", NEW);
    expect(await movedTo({ ...old(), DIRECTORY: site.DIRECTORY } as Env)).toBeNull();
  });

  it("hands a payment email on, also one that came during the move", async () => {
    await set("moved_to", "closing");
    await set("relay_key", "relay");
    const e = old();
    const to = mailMovedTo(e, 20);
    await set("moved_to", NEW);
    expect(await to).toBe(NEW);
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    await relayEmail(e, NEW, new Uint8Array([1, 2]));
    expect(sent.mock.calls[0]![0]).toBe(`${NEW}/api/relayed-email`);
    expect(new Headers(sent.mock.calls[0]![1]!.headers).get("X-Relay-Key")).toBe("relay");
    sent.mockResolvedValue(new Response("", { status: 500 }));
    await expect(relayEmail(e, NEW, new Uint8Array([1]))).rejects.toThrow("500");
  });
});

describe("the website of all groups", () => {
  const all = { ...env, SITE_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } as Env;
  const ID = "moved-sbbc";
  const ops = async (body: object) => {
    const s = signed({ group: ID, ...body }, site.GROUP_BACKUP_KEY);
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/ops/groups`, {
        method: "POST",
        ...s,
        headers: { ...s.headers, "Content-Length": String(s.body.length) },
      }),
      all,
      ctx,
    );
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const file = async (key: string) => {
    const name = `${ID}/x.json.gz.enc`;
    const link = encrypt("link", key);
    const dump = {
      migrations: env.TEST_MIGRATIONS.map((m) => ({ name: m.name, applied_at: "2026-10-01 00:00:00" })),
      counters: [],
      tables: [
        {
          table: "members",
          columns: [
            "id",
            "username",
            "wechat_nickname",
            "token_enc",
            "status",
            "requested_at",
            "google_sub",
            "google_email",
            "is_owner",
          ],
          rows: [
            ["a", "Ann", "微信", null, "active", "x", "g-ann", "Ann@x.co", 1],
            ["b", "Bo", "微信", link, "active", "x", null, null, 0],
          ],
        },
        {
          table: "settings",
          columns: ["key", "value"],
          rows: [
            ["site_title", "南湾"],
            ["admin_token_enc", link],
            ["relay_key", "relay"],
          ],
        },
      ],
    };
    const bytes = sealed(dump, name, site.GROUP_BACKUP_KEY);
    expect(await unseal(new Uint8Array(bytes), name, site.GROUP_BACKUP_KEY)).toEqual(dump);
    await site.BACKUPS.put(name, bytes);
    return name;
  };

  it("reads what the script encrypts, and makes the same key for the group", async () => {
    expect(await decryptToken(encrypt("字", "k"), "k")).toBe("字");
    expect(decrypt(await encryptToken("字", "k"), "k")).toBe("字");
    const group = await groupEnv(withStore(all), { id: ID, slug: "sbbc", name: "" });
    expect(groupKey(all.TOKEN_KEY, ID)).toBe(group.TOKEN_KEY);
  });

  it("takes the group in at its own address, and out again", async () => {
    const db = directory(all);
    expect((await ops({ action: "finish" })).data.error).toContain("no group that moved here");
    // Encrypted for another key: nothing is left of it.
    expect((await ops({ action: "adopt", slug: "sbbc", title: "SBBC", name: await file("other") })).status).toBe(500);
    expect(await groupBySlug(db, "sbbc")).toBeNull();

    const name = await file(groupKey(all.TOKEN_KEY, ID));
    const { status, data } = await ops({ action: "adopt", slug: "sbbc", title: "SBBC", name });
    expect({ status, data }).toEqual({ status: 200, data: { rows: 5, members: 1, owner: true, ownBot: false } });
    // The group answers who is in it (gate.ts): Ann, signed in.
    await all.DB.prepare(
      "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, 'g-ann', 'Ann@x.co', '2099')",
    )
      .bind(await sha256("ann-here"))
      .run();
    expect((await ask(all, "/g/sbbc/api/public/site")).status).toBe(404);
    const site_ = await (
      await ask(all, "/g/sbbc/api/public/site", { headers: { Cookie: "jb_member=ann-here" } })
    ).json();
    expect(site_).toMatchObject({ title: "南湾" });
    expect((site_ as { address?: string }).address).toBeUndefined();
    const ann = await db.prepare("SELECT id FROM accounts WHERE sub = 'g-ann'").first<{ id: string }>();
    expect(await groupsOf(db, ann!.id)).toMatchObject([{ slug: "sbbc", role: "owner" }]);
    // The four groups that had websites of their own have their numbers kept: SBBC is 1 (Ke Li 2026-12-24).
    expect((await groupBySlug(db, "sbbc"))!.number).toBe(1);
    expect((await ops({ action: "adopt", slug: "sbbc", title: "SBBC", name })).data.error).toContain("taken");
    expect((await ops({ action: "finish" })).data).toEqual({ bot: false, password: false });

    // The Owner's password goes on working, under the group's own key from the first time it is used.
    const group = await groupEnv(withStore(all), { id: ID, slug: "sbbc", name: "" });
    const is = { hash: await hashPassword("old password", "old key"), key: encrypt("old key", group.TOKEN_KEY) };
    expect((await ops({ action: "finish", icon: "blue", ...is })).data).toEqual({ bot: false, password: true });
    expect((await groupBySlug(db, "sbbc"))!.icon).toBe("blue");
    expect(await checkPassword(group, "wrong")).toBe(false);
    expect(await checkPassword(group, "old password")).toBe(true);
    const kept = await getSettings(group.DB, ["admin_password_hash", "admin_password_key_enc"]);
    expect(kept.admin_password_key_enc).toBeUndefined();
    expect(kept.admin_password_hash).not.toBe(is.hash);
    expect(await checkPassword(group, "old password")).toBe(true);
    // Done again: what is set here stays.
    expect((await ops({ action: "finish", icon: "blue", ...is })).data.password).toBe(false);

    // The old address is the group's too, at its root, and who was signed in or got pushes there still is and does.
    const db_ = group.DB;
    await db_.prepare("INSERT INTO settings (key, value) VALUES ('vapid_keys', ?)").bind(OLD_VAPID).run();
    const later = "2099-01-01T00:00:00.000Z";
    const sub_ = (n: string, member: string) => [`https://fcm.googleapis.com/fcm/send/${n}`, member, "k", "a", "x"];
    await db_
      .prepare("INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(...sub_("new", "b"))
      .run();
    const kept_ = {
      host: OLD_HOST,
      sessions: [
        [await sha256("cookie"), "g-ann", "Ann@x.co", later, null],
        [await sha256("stale"), "g-ann", "Ann@x.co", "2020-01-01T00:00:00.000Z", null],
      ],
      admins: [[await sha256("admin"), "x", later]],
      // Bo has them at the new address already, and "gone" is no member here.
      pushes: [sub_("old", "a"), sub_("twice", "b"), sub_("gone", "z"), ["fcm:phone", "b", "", "", "x"]],
    };
    expect((await ops({ action: "finish", icon: "blue", old: { ...kept_, host: "x" } })).status).toBe(500);
    expect((await ops({ action: "finish", icon: "blue", old: kept_ })).data).toMatchObject({ signedIn: 1, pushes: 2 });
    expect((await ops({ action: "finish", icon: "blue", old: kept_ })).data).toMatchObject({ signedIn: 0, pushes: 0 });
    const at = (path: string, headers: Record<string, string> = {}) =>
      worker.fetch(new Request(`https://${OLD_HOST}${path}`, { redirect: "manual", headers }), all, ctx);
    const info = (await (await at("/api/public/site")).json()) as Record<string, unknown>;
    // What it shares from there names the address it has now (Ke Li 2026-12-24).
    expect(info).toMatchObject({ title: "南湾", icon: "blue", address: `${ORIGIN}/g/sbbc` });
    expect(info.groups).toBeUndefined();
    // Who never picked a look has the app's; at the two real old addresses, the colour known there.
    expect(info.theme).toBe("court-night");
    const lookAt = (oldHost: string) => siteTheme({ ...group, GROUP: { ...group.GROUP!, oldHost } });
    expect(await lookAt("jaysbadminton.llmat.dev")).toBe("court-coral");
    expect(await lookAt("sbbc.llmat.dev")).toBe("court-violet");
    const who = async (cookie: string) =>
      ((await (await at("/api/auth/session", { Cookie: `jb_member=${cookie}` })).json()) as { signedIn: boolean })
        .signedIn;
    expect(await who("cookie")).toBe(true);
    expect(await who("stale")).toBe(false);
    const google = new URL((await at("/api/auth/google?next=/me")).headers.get("location")!);
    expect(google.searchParams.get("redirect_uri")).toBe(`https://${OLD_HOST}/api/auth/google/callback`);
    expect(await db_.prepare("SELECT endpoint FROM push_old_address").all()).toMatchObject({
      results: [{ endpoint: sub_("old", "a")[0] }],
    });
    // Its own keys there, the website's at the new address.
    const here = (await envFor(new Request(`https://${OLD_HOST}/me`), withStore(all)))!;
    expect((await vapidKeys(here)).publicKey).toBe("old-key");
    expect((await vapidKeys(group)).publicKey).not.toBe("old-key");
    // A push to each names its own address's page, signed with its own keys.
    const sent: { url: string; auth: string }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: String(input), auth: new Headers(init?.headers).get("Authorization") ?? "" });
      return new Response(null, { status: 201 });
    });
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const point = Buffer.from((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    await db_.batch([
      db_
        .prepare("UPDATE settings SET value = ? WHERE key = 'vapid_keys'")
        .bind(
          JSON.stringify({ publicKey: "old-key", privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) }),
        ),
      db_
        .prepare("UPDATE push_subscriptions SET p256dh = ?, auth = ? WHERE endpoint NOT LIKE 'fcm:%'")
        .bind(point.toString("base64url"), Buffer.alloc(16).toString("base64url")),
      db_.prepare(
        `INSERT INTO push_outbox (endpoint, member_id, kind, payload, created_at)
         SELECT endpoint, member_id, 'welcome', '{"title":"t","body":"b","url":"/me","tag":"t"}', '2099' FROM push_subscriptions
         WHERE endpoint NOT LIKE 'fcm:%'`,
      ),
    ]);
    await drainPushes(group);
    expect(sent).toHaveLength(2);
    expect(sent.find((s) => s.url.endsWith("/old"))!.auth).toMatch(/k=old-key$/);
    expect(sent.find((s) => s.url.endsWith("/new"))!.auth).not.toContain("old-key");
    vi.restoreAllMocks();
    // Links go on naming the new address; another host is nobody's.
    expect(here.SITE_ORIGIN).toBe(`${ORIGIN}/g/sbbc`);
    expect(await groupRequest(new Request("https://other.test/me"), withStore(all))).toBeNull();

    // An email from the old website: only with the key both have.
    const mail = (key: string) =>
      ask(all, "/g/sbbc/api/relayed-email", {
        method: "POST",
        body: "From: a@x.co\r\n\r\nhi",
        headers: { "X-Relay-Key": key, "Content-Length": "22" },
      });
    // Refused, it answers as an address with no group does (gate.ts).
    expect((await mail("wrong")).status).toBe(404);
    expect((await mail("relay")).status).toBe(200);

    expect((await ops({ action: "disown" })).data.before).toMatch(/^moved-sbbc\//);
    expect(await groupBySlug(db, "sbbc")).toBeNull();
    expect(await db.prepare("SELECT 1 FROM accounts WHERE sub = 'g-ann'").first()).toBeNull();
    expect(await groupDb(site.GROUPS, ID).prepare("SELECT COUNT(*) AS n FROM members").first("n")).toBe(0);
  });

  it("sends out only a group that moved here", async () => {
    expect((await ops({ action: "disown", group: "some-group" })).status).toBe(500);
  });
});
