import {
  createExecutionContext,
  runDurableObjectAlarm,
  runInDurableObject,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventRow } from "../src/worker/events";
import { groupAudit } from "../src/worker/audit";
import { deadlineNotices, notifyCollected, notifyPayment } from "../src/worker/notify";
import { pushBills, drainPushes } from "../src/worker/push";
import worker from "../src/worker/index";
import {
  ORIGIN,
  appoint,
  approveMember,
  billingScenario,
  expire,
  futureDate,
  googleJoin,
  request,
  setUpAdmin,
} from "./helpers";

// ---- A browser on the other end: its keys, and RFC 8291 decryption of what it is sent ----

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...p: Uint8Array[]) => {
  const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of p) {
    out.set(x, at);
    at += x.length;
  }
  return out;
};
const utf8 = (s: string) => new TextEncoder().encode(s);

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, n * 8));
}

interface Browser {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  priv: CryptoKey;
}

async function browser(name: string): Promise<Browser> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: { p256dh: b64(pub), auth: b64(crypto.getRandomValues(new Uint8Array(16))) },
    priv: pair.privateKey,
  };
}

async function decrypt(b: Browser, body: Uint8Array) {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const as = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: as } as any, b.priv, 256));
  const ikm = await hkdf(unb64(b.keys.auth), shared, cat(utf8("WebPush: info\0"), unb64(b.keys.p256dh), asPublic), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.slice(21 + idlen)),
  );
  expect(plain[plain.length - 1]).toBe(2);
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
}

/** Checks the VAPID header the way a push service does. */
async function checkVapid(header: string, endpoint: string) {
  const m = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
  expect(m).toBeTruthy();
  const [head, claims, sig] = m[1]!.split(".");
  const key = await crypto.subtle.importKey("raw", unb64(m[2]!), { name: "ECDSA", namedCurve: "P-256" }, false, [
    "verify",
  ]);
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    unb64(sig!),
    utf8(`${head}.${claims}`),
  );
  expect(ok).toBe(true);
  const c = JSON.parse(new TextDecoder().decode(unb64(claims!)));
  expect(c.aud).toBe(new URL(endpoint).origin);
  expect(c.exp).toBeGreaterThan(Date.now() / 1000);
}

// ---- The push service ----

let pushes: { endpoint: string; auth: string; body: Uint8Array }[] = [];
let status = 201;

beforeEach(() => {
  pushes = [];
  status = 201;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.telegram.org/"))
      return Response.json({ ok: true, result: { username: "jb_test_bot", message_id: 1 } });
    if (!url.startsWith("https://fcm.googleapis.com/")) throw new Error(`unexpected fetch ${url}`);
    const h = new Headers(init?.headers);
    expect(h.get("Content-Encoding")).toBe("aes128gcm");
    pushes.push({ endpoint: url, auth: h.get("Authorization")!, body: new Uint8Array(init!.body as Uint8Array) });
    return new Response("", { status });
  });
});
afterEach(() => vi.restoreAllMocks());

async function received(b: Browser) {
  const mine = pushes.filter((p) => p.endpoint === b.endpoint);
  for (const p of mine) await checkVapid(p.auth, p.endpoint);
  return Promise.all(mine.map((p) => decrypt(b, p.body)));
}

/** A request whose after-the-response work (the pushes) has finished by the time it returns. */
async function call(path: string, body?: unknown, cookie = "") {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return { status: res.status, data: (await res.json()) as any };
}

const subscribe = (base: string, b: Browser, welcome = false) =>
  call(`${base}/push/subscribe`, { endpoint: b.endpoint, keys: b.keys, welcome });

async function createEvent(ctx: { admin: { cookie: string }; base: string }, extra: Record<string, unknown> = {}) {
  const body = { date: futureDate(7), startTime: "19:00", endTime: "21:00", location: "Bay Badminton Center" };
  const { status, data } = await call(
    `${ctx.base}/events`,
    { ...body, deadlineDays: 1, deadlineHours: 0, ...extra },
    ctx.admin.cookie,
  );
  expect(status).toBe(200);
  return data;
}

const subscriptions = async () =>
  (await env.DB.prepare("SELECT endpoint, member_id FROM push_subscriptions ORDER BY endpoint").all()).results;

describe("turning push on", () => {
  it("hands out one public key and sends a first push the browser can decrypt", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const k1 = (await call(`${alice.base}/push`)).data.publicKey;
    const k2 = (await call(`${alice.base}/push`)).data.publicKey;
    expect(k1).toBe(k2);
    expect(unb64(k1)).toHaveLength(65);
    const phone = await browser("alice-phone");
    expect((await subscribe(alice.base, phone, true)).status).toBe(200);
    const [msg] = await received(phone);
    expect(msg.title).toBe("推送已开启");
    expect(await subscriptions()).toEqual([{ endpoint: phone.endpoint, member_id: alice.id }]);
    // The page re-syncing on every visit sends nothing more.
    await subscribe(alice.base, phone);
    expect(pushes).toHaveLength(1);
  });

  it("refuses push services it doesn't know and malformed keys", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const b = await browser("x");
    const evil = await call(`${alice.base}/push/subscribe`, {
      endpoint: "https://169.254.169.254/latest",
      keys: b.keys,
    });
    expect(evil.status).toBe(400);
    const bad = await call(`${alice.base}/push/subscribe`, {
      endpoint: b.endpoint,
      keys: { p256dh: "abc", auth: b.keys.auth },
    });
    expect(bad.status).toBe(400);
    expect(await subscriptions()).toEqual([]);
  });

  it("moves a shared browser to whoever turned it on last", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    const b = await browser("b");
    await subscribe(alice.base, b);
    // A push still waiting for Alice isn't sent once the browser is Bob's.
    status = 500;
    await createEvent(ctx);
    status = 201;
    await subscribe(bob.base, b);
    expect(await subscriptions()).toEqual([{ endpoint: b.endpoint, member_id: bob.id }]);
    pushes = [];
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = NULL").run();
    await drainPushes(env);
    expect(pushes).toEqual([]);
    // Alice turning it off from her page doesn't touch Bob's.
    expect((await call(`${alice.base}/push/unsubscribe`, { endpoint: b.endpoint })).data.removed).toBe(false);
    expect(await subscriptions()).toHaveLength(1);
  });

  it("turns off for that browser only", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const [phone, laptop] = [await browser("p"), await browser("l")];
    await subscribe(alice.base, phone);
    await subscribe(alice.base, laptop);
    await call(`${alice.base}/push/unsubscribe`, { endpoint: phone.endpoint });
    expect((await subscriptions()).map((s) => s.endpoint)).toEqual([laptop.endpoint]);
  });

  it("forgets a member's browsers when their link is replaced or they are deleted", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    await subscribe(alice.base, await browser("a"));
    await subscribe(bob.base, await browser("b"));
    const { issueMemberToken } = await import("../src/worker/members");
    await issueMemberToken(env, alice.id);
    expect((await subscriptions()).map((s) => s.member_id)).toEqual([bob.id]);
    await env.DB.prepare("UPDATE members SET status = 'inactive' WHERE id = ?").bind(bob.id).run();
    expect((await ctx.admin.call(`${ctx.base}/members/${bob.id}/delete`, {})).status).toBe(200);
    expect(await subscriptions()).toEqual([]);
  });

  it("stops the Owner's pushes when their Google account is unbound", async () => {
    const ctx = await setUpAdmin();
    await env.DB.prepare(
      "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) SELECT 'https://fcm.googleapis.com/fcm/send/o', id, 'k', 'a', '2026-01-01' FROM members WHERE is_owner = 1",
    ).run();
    expect((await call(`${ctx.base}/settings/google/unbind`, {}, ctx.admin.cookie)).status).toBe(200);
    expect(await subscriptions()).toEqual([]);
  });
});

describe("what gets pushed", () => {
  it("a new event, to every active member except whoever created it", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    const owner = await browser("owner");
    const [a, b] = [await browser("alice"), await browser("bob")];
    await env.DB.prepare(
      "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) SELECT ?, id, ?, ?, '2026-01-01' FROM members WHERE is_owner = 1",
    )
      .bind(owner.endpoint, owner.keys.p256dh, owner.keys.auth)
      .run();
    await subscribe(alice.base, a);
    await subscribe(bob.base, b);
    await env.DB.prepare("UPDATE members SET status = 'inactive' WHERE id = ?").bind(bob.id).run();
    const e = await createEvent(ctx, { title: "周三局" });
    const [msg] = await received(a);
    expect(msg.title).toBe("Jay 发起了新活动");
    expect(msg.body).toContain("周三局");
    expect(msg.body).toContain("Bay Badminton Center");
    expect(msg.url).toBe(`/e/${e.code}`);
    expect(await received(owner)).toEqual([]);
    expect(await received(b)).toEqual([]);
  });

  it("each owing member's own bill when the event is finalized, once", async () => {
    const s = await billingScenario();
    const [a, b] = [await browser("alice"), await browser("bob")];
    await subscribe(s.alice.base, a);
    await subscribe(s.bob.base, b);
    await call(`${s.eb}/finalize`, s.fees, s.admin.cookie);
    const due = async (id: string) =>
      (
        await env.DB.prepare("SELECT amount_due_cents AS c FROM payments WHERE event_id = ? AND member_id = ?")
          .bind(s.e.id, id)
          .first<{ c: number }>()
      )?.c;
    const [billA] = await received(a);
    expect(billA.title).toBe("账单出来了");
    expect(billA.body).toContain(`你需要付 $${((await due(s.alice.id))! / 100).toFixed(2)}，付给 Jay`);
    const [billB] = await received(b);
    expect(billB.body).toContain(`你需要付 $${((await due(s.bob.id))! / 100).toFixed(2)}，付给 Jay`);
    pushes = [];
    await call(`${s.eb}/finalize`, { ...s.fees, courtTotal: "150" }, s.admin.cookie);
    expect(pushes).toEqual([]);
    // Only those who still owe: Bob paid in the meantime.
    await env.DB.prepare(
      "UPDATE payments SET amount_paid_cents = amount_due_cents, status = 'paid' WHERE member_id = ?",
    )
      .bind(s.bob.id)
      .run();
    await pushBills(env, (await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(s.e.id).first<EventRow>())!);
    await drainPushes(env);
    expect(pushes.map((p) => p.endpoint)).toEqual([a.endpoint]);
  });

  it("changes someone else made to a member's sign-up, but not their own", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const a = await browser("alice");
    const owner = await browser("owner");
    await subscribe(alice.base, a);
    await env.DB.prepare(
      "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) SELECT ?, id, ?, ?, '2026-01-01' FROM members WHERE is_owner = 1",
    )
      .bind(owner.endpoint, owner.keys.p256dh, owner.keys.auth)
      .run();
    const ownerId = (await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>())!.id;
    const e = await createEvent(ctx);
    const eb = `${ctx.base}/events/${e.id}`;
    const roster = async () =>
      (await call(eb, undefined, ctx.admin.cookie)).data.roster as { id: number; name: string }[];
    pushes = [];

    await call(`${eb}/roster/add`, { memberId: alice.id, includeSelf: true, friends: ["Tom", ""] }, ctx.admin.cookie);
    let [msg] = await received(a);
    expect(msg.title).toBe("Jay 帮你报了名");
    expect(msg.body).toContain("你和朋友 Tom、朋友2 都在名单上了");
    expect(msg.url).toBe(`/e/${e.code}`);
    expect(msg.tag).toBe(`roster-${e.id}`);

    pushes = [];
    await call(`${eb}/roster/${(await roster()).find((r) => r.name === "Tom")!.id}/remove`, {}, ctx.admin.cookie);
    [msg] = await received(a);
    expect(msg.title).toBe("Jay 把你的朋友移出了名单");
    expect(msg.body).toContain("你的朋友 Tom 不在名单上了");

    pushes = [];
    await call(`${eb}/roster/${(await roster()).find((r) => r.name === "Alice")!.id}/remove`, {}, ctx.admin.cookie);
    [msg] = await received(a);
    expect(msg.title).toBe("Jay 把你移出了名单");
    expect(msg.body).toContain("你不在名单上了。你带的 1 个朋友还在名单上。");

    // The Owner changing their own sign-up from the admin page hears nothing.
    pushes = [];
    await call(`${eb}/roster/add`, { memberId: ownerId, includeSelf: true, friends: [] }, ctx.admin.cookie);
    expect(pushes).toEqual([]);

    // Cancelling: everyone on the list (Alice still has a friend on it), not whoever cancelled.
    await call(`${eb}/cancel`, {}, ctx.admin.cookie);
    [msg] = await received(a);
    expect(msg.title).toBe("Jay 取消了活动");
    expect(msg.tag).toBe(`event-${e.id}`);
    expect(await received(owner)).toEqual([]);

    // Restoring: the same people hear their sign-up is still there.
    pushes = [];
    await call(`${eb}/restore`, {}, ctx.admin.cookie);
    [msg] = await received(a);
    expect(msg.title).toBe("Jay 恢复了活动");
    expect(msg.body).toContain("活动恢复了，你的报名还在。");
    expect(msg.tag).toBe(`event-${e.id}`);
    expect(await received(owner)).toEqual([]);
  });

  it("doesn't send a sign-up change once the event is cancelled", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const a = await browser("alice");
    await subscribe(alice.base, a);
    const e = await createEvent(ctx);
    status = 500;
    await call(`${ctx.base}/events/${e.id}/roster/add`, { memberId: alice.id, includeSelf: true }, ctx.admin.cookie);
    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(e.id).run();
    await env.DB.prepare("DELETE FROM push_outbox WHERE kind != 'roster'").run();
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    status = 201;
    pushes = [];
    await drainPushes(env);
    expect(pushes).toEqual([]);
  });

  it("doesn't send 取消了活动 once the event is restored, nor 恢复了活动 once cancelled again", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const a = await browser("alice");
    await subscribe(alice.base, a);
    const e = await createEvent(ctx);
    const eb = `${ctx.base}/events/${e.id}`;
    await call(`${eb}/roster/add`, { memberId: alice.id, includeSelf: true }, ctx.admin.cookie);
    status = 500;
    await call(`${eb}/cancel`, {}, ctx.admin.cookie);
    await env.DB.prepare("UPDATE events SET status = 'open' WHERE id = ?").bind(e.id).run();
    await env.DB.prepare("DELETE FROM push_outbox WHERE kind != 'cancel'").run();
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    status = 201;
    pushes = [];
    await drainPushes(env);
    expect(pushes).toEqual([]);

    status = 500;
    await call(`${eb}/cancel`, {}, ctx.admin.cookie);
    await call(`${eb}/restore`, {}, ctx.admin.cookie);
    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(e.id).run();
    await env.DB.prepare("DELETE FROM push_outbox WHERE kind != 'restore'").run();
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first<{ n: number }>())!.n).toBe(1);
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    status = 201;
    pushes = [];
    await drainPushes(env);
    expect(pushes).toEqual([]);
  });

  it("发送测试通知: one push to this browser at once, and what the push service said of it", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    const phone = await browser("alice-phone");
    const test = (base: string, b = phone) => call(`${base}/push/test`, { endpoint: b.endpoint });
    // Not turned on, or someone else's: nothing is sent.
    expect((await test(alice.base)).data).toEqual({ result: "none" });
    await subscribe(alice.base, phone);
    expect((await test(bob.base)).data).toEqual({ result: "none" });
    expect(pushes).toHaveLength(0);
    expect((await test(alice.base)).data).toEqual({ result: "sent" });
    const [msg] = await received(phone);
    expect(msg).toMatchObject({ title: "测试通知", tag: "test" });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first())?.n).toBe(0);
    // Refused or failing: the code is told, and the browser stays subscribed.
    status = 403;
    expect((await test(alice.base)).data).toEqual({ result: "refused", status: 403 });
    status = 500;
    expect((await test(alice.base)).data).toEqual({ result: "failed", status: 500 });
    expect(await subscriptions()).toHaveLength(1);
    // Gone: dropped here too, so the page can turn it on anew.
    status = 410;
    expect((await test(alice.base)).data).toEqual({ result: "gone", status: 410 });
    expect(await subscriptions()).toEqual([]);
  });

  it("drops gone browsers, retries the rest later and gives up after three tries", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const a = await browser("alice");
    await subscribe(alice.base, a);
    status = 500;
    await createEvent(ctx);
    expect(pushes).toHaveLength(1);
    // Claimed just now: the cron doesn't send it again until the claim is old.
    await drainPushes(env);
    expect(pushes).toHaveLength(1);
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    await drainPushes(env);
    expect(pushes).toHaveLength(2);
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    await drainPushes(env);
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    await drainPushes(env);
    expect(pushes).toHaveLength(3);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first())?.n).toBe(0);

    status = 410;
    await createEvent(ctx);
    expect(pushes).toHaveLength(4);
    expect(await subscriptions()).toEqual([]);

    // Turned away (403: our signature): not retried, still subscribed.
    await subscribe(alice.base, a);
    status = 403;
    await createEvent(ctx);
    expect(pushes).toHaveLength(5);
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    await drainPushes(env);
    expect(pushes).toHaveLength(5);
    expect(await subscriptions()).toHaveLength(1);
  });

  it("doesn't send what is no longer true: a cancelled event, a paid bill", async () => {
    const s = await billingScenario();
    const a = await browser("alice");
    await subscribe(s.alice.base, a);
    status = 500;
    const e = await createEvent(s);
    await call(`${s.eb}/finalize`, s.fees, s.admin.cookie);
    expect(pushes).toHaveLength(2);
    status = 201;
    await call(`${s.base}/events/${e.id}/cancel`, {}, s.admin.cookie);
    await env.DB.prepare(
      "UPDATE payments SET amount_paid_cents = amount_due_cents, status = 'paid' WHERE member_id = ?",
    )
      .bind(s.alice.id)
      .run();
    await env.DB.prepare("UPDATE push_outbox SET claimed_at = '2000-01-01T00:00:00.000Z'").run();
    pushes = [];
    await drainPushes(env);
    expect(pushes).toEqual([]);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first())?.n).toBe(0);
  });

  it("sends a backlog 20 at a time, a second apart, until it is all out", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const a = await browser("alice");
    // More browsers than one run sends (the 10 per member limit is only on turning push on).
    const add = env.DB.prepare(
      "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, '2026-01-01')",
    );
    await env.DB.batch(
      Array.from({ length: 45 }, (_, i) => add.bind(`${a.endpoint}-${i}`, alice.id, a.keys.p256dh, a.keys.auth)),
    );
    const sender = env.PUSH.get(env.PUSH.idFromName("push"));
    const alarm = () => runInDurableObject(sender, (_o, state) => state.storage.getAlarm());
    // Moved out of the way once checked, so it can't also go off by itself while the test runs.
    const park = () => runInDurableObject(sender, (_o, state) => state.storage.setAlarm(Date.now() + 3600_000));
    const before = Date.now();
    await createEvent(ctx);
    const at = await alarm();
    await park();
    expect(pushes).toHaveLength(20);
    expect(at).toBeGreaterThanOrEqual(before + 1000);
    expect(at).toBeLessThanOrEqual(Date.now() + 1000);
    await runDurableObjectAlarm(sender);
    const next = await alarm();
    await park();
    expect(pushes).toHaveLength(40);
    expect(next).not.toBeNull();
    await runDurableObjectAlarm(sender);
    expect(pushes).toHaveLength(45);
    expect(new Set(pushes.map((p) => p.endpoint)).size).toBe(45);
    expect(await alarm()).toBeNull();
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first())?.n).toBe(0);
  });

  it("leaves failed pushes to the cron instead of trying again every second", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    await subscribe(alice.base, await browser("alice"));
    status = 500;
    await createEvent(ctx);
    expect(pushes).toHaveLength(1);
    expect(
      await runInDurableObject(env.PUSH.get(env.PUSH.idFromName("push")), (_o, state) => state.storage.getAlarm()),
    ).toBeNull();
  });

  it("never fails the request when the push service is down", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    await subscribe(alice.base, await browser("alice"));
    vi.mocked(fetch).mockImplementation(async () => {
      throw new Error("network down");
    });
    await createEvent(ctx);
  });
});

/** Push on for this member in a browser of their own. */
async function on(memberId: string, name: string) {
  const b = await browser(name);
  await env.DB.prepare(
    "INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(b.endpoint, memberId, b.keys.p256dh, b.keys.auth, new Date().toISOString())
    .run();
  return b;
}
const ownerOf = async () =>
  (await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>())!.id;

describe("新成员申请", () => {
  it("reaches the Owner and admins, not organizers or members, and says nothing but the two names", async () => {
    const ctx = await setUpAdmin();
    const [ann, olga, mia] = [
      await approveMember(ctx, "Ann"),
      await approveMember(ctx, "Olga"),
      await approveMember(ctx, "Mia"),
    ];
    await appoint(ann.id, "Ann", "admin");
    await appoint(olga.id, "Olga", "organizer");
    const ownerId = (await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>())!.id;
    const [owner, admin, organizer, member] = [
      await on(ownerId, "owner"),
      await on(ann.id, "ann"),
      await on(olga.id, "olga"),
      await on(mia.id, "mia"),
    ];

    const { data } = await googleJoin("Dan", "dan_wx", { email: "dan@gmail.com", message: "朋友介绍的" });
    expect(data.pending).toBe(true);
    const want = {
      title: "新的入群申请",
      body: "Dan（dan_wx） 申请入群，请在「成员」里审核。",
      url: "/admin/google?tab=members",
      tag: `join-${data.id}`,
    };
    expect(await received(owner)).toEqual([want]);
    expect(await received(admin)).toEqual([want]);
    expect(await received(organizer)).toEqual([]);
    expect(await received(member)).toEqual([]);
  });

  it("tells them of someone 入群不需要审核 let straight in", async () => {
    const ctx = await setUpAdmin();
    await call(`${ctx.base}/settings`, { autoJoin: true }, ctx.admin.cookie);
    const ownerId = (await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>())!.id;
    const owner = await on(ownerId, "owner");
    const { data } = await googleJoin("Dan", "Dan");
    expect(data.pending).toBe(false);
    expect(await received(owner)).toEqual([
      expect.objectContaining({
        title: "新成员已入群",
        body: "Dan 已加入（入群不需要审核）。不认识的话，可以在「成员」里停用。",
      }),
    ]);
    // The newcomer's own phone, had it push on already, hears nothing of themselves.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first()).toEqual({ n: 0 });
  });

  it("lets the application through when the push service is down", async () => {
    await setUpAdmin();
    const ownerId = (await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>())!.id;
    await on(ownerId, "owner");
    status = 500;
    expect((await googleJoin("Dan", "dan_wx")).status).toBe(200);
  });
});

describe("接收哪些通知", () => {
  const ids = (kinds: { id: string }[]) => kinds.map((k) => k.id);
  const everyone = ["event", "start", "bill", "roster"];
  const runs = ["deadline", "settle", "money"];

  it("lists the kinds of one's role, all on", async () => {
    const ctx = await setUpAdmin();
    const [mia, olga, ann] = [
      await approveMember(ctx, "Mia"),
      await approveMember(ctx, "Olga"),
      await approveMember(ctx, "Ann"),
    ];
    const organizer = await appoint(olga.id, "Olga", "organizer");
    const admin = await appoint(ann.id, "Ann", "admin");
    const { data } = await call(`${mia.base}/push`);
    expect(data.kinds).toEqual(everyone.map((id) => ({ id, on: true })));
    expect(ids((await call("/api/m/session/push", undefined, organizer)).data.kinds)).toEqual([...everyone, ...runs]);
    expect(ids((await call("/api/m/session/push", undefined, admin)).data.kinds)).toEqual([
      ...everyone,
      ...runs,
      "join",
    ]);
    const owner = await ownerOf();
    await env.DB.prepare("UPDATE members SET google_sub = 'google-Jay', google_email = 'Jay@gmail.com' WHERE id = ?")
      .bind(owner)
      .run();
    const { pushKinds } = await import("../src/worker/push");
    const row = await env.DB.prepare("SELECT id, is_owner, role, status FROM members WHERE id = ?").bind(owner).first();
    expect(ids(await pushKinds(env, row as any))).toEqual([...everyone, ...runs, "join", "staff"]);
  });

  it("a kind turned off is no longer sent to that member, on any device, until it is on again", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const bob = await approveMember(ctx, "Bob");
    const [a1, a2, b] = [
      await on(alice.id, "alice-phone"),
      await on(alice.id, "alice-laptop"),
      await on(bob.id, "bob"),
    ];
    const off = await call(`${alice.base}/push/kinds`, { kind: "event", on: false });
    expect(off.data.kinds.find((k: any) => k.id === "event")).toEqual({ id: "event", on: false });
    expect(off.data.kinds.filter((k: any) => k.on)).toHaveLength(3);
    await createEvent(ctx);
    expect(await received(a1)).toEqual([]);
    expect(await received(a2)).toEqual([]);
    expect(await received(b)).toHaveLength(1);
    // Nothing of it is left waiting to go out later.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM push_outbox").first()).toEqual({ n: 0 });

    await call(`${alice.base}/push/kinds`, { kind: "event", on: true });
    await createEvent(ctx, { date: futureDate(8) });
    expect(await received(a1)).toHaveLength(1);
  });

  it("refuses a kind that is not one's role's, or none at all", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    expect((await call(`${alice.base}/push/kinds`, { kind: "join", on: false })).status).toBe(400);
    expect((await call(`${alice.base}/push/kinds`, { kind: "nope", on: false })).status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM push_off").first()).toEqual({ n: 0 });
  });

  it("the Owner or an admin who turned 入群申请 off hears of no application", async () => {
    const ctx = await setUpAdmin();
    const ann = await approveMember(ctx, "Ann");
    const admin = await appoint(ann.id, "Ann", "admin");
    const [owner, phone] = [await on(await ownerOf(), "owner"), await on(ann.id, "ann")];
    expect((await request("/api/m/session/push/kinds", admin, { kind: "join", on: false })).status).toBe(200);
    await googleJoin("Dan", "dan_wx");
    expect(await received(owner)).toHaveLength(1);
    expect(await received(phone)).toEqual([]);
  });
});

describe("给负责人的推送", () => {
  it("报名截止: how many are coming, once, to whoever runs the event", async () => {
    const ctx = await setUpAdmin();
    const alice = await approveMember(ctx, "Alice");
    const e = await createEvent(ctx, { title: "周三局" });
    const [owner, a] = [await on(await ownerOf(), "owner"), await on(alice.id, "alice")];
    await call(`${alice.base}/events/${e.id}/signup`, { friends: ["Tom"] });
    await expire(e.id);
    // No Telegram is connected, so that notice is tried again by every run: the push is not.
    await deadlineNotices(env, e.id);
    await deadlineNotices(env, e.id);
    await drainPushes(env);
    const got = (await received(owner)).filter((m) => m.tag === `deadline-${e.id}`);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ title: "报名已截止", url: `/admin/google?tab=events&event=${e.id}` });
    expect(got[0].body).toContain("共 2 人");
    expect((await received(a)).filter((m) => m.tag === `deadline-${e.id}`)).toEqual([]);
  });

  it("收款: 收齐 and a payment to look at, to whoever runs it; none once they turned 收款 off", async () => {
    const s = await billingScenario();
    const owner = await on(s.owner, "owner");
    await notifyCollected(env, s.e.id);
    await notifyPayment(env, "review", { payer: "Zed", amountCents: 1250, note: "?", reason: "x" });
    await drainPushes(env);
    const got = await received(owner);
    expect(got.map((m) => m.title)).toEqual(["费用已收齐", "有一笔付款需要确认"]);
    expect(got[1].body).toContain("Zed $12.50");
    expect(got[1].url).toBe("/admin/google?tab=inbound");

    await env.DB.prepare("INSERT INTO push_off (member_id, kind) VALUES (?, 'money')").bind(s.owner).run();
    await notifyPayment(env, "review", { payer: "Zed", amountCents: 1250, note: "?", reason: "x" });
    await drainPushes(env);
    expect(await received(owner)).toHaveLength(2);
  });

  it("管理员和组织者变动: the Owner hears what someone else did, not what they did themselves", async () => {
    const ctx = await setUpAdmin();
    const ann = await approveMember(ctx, "Ann");
    const bob = await approveMember(ctx, "Bob");
    await appoint(ann.id, "Ann", "admin");
    const ownerId = await ownerOf();
    const [owner, admin] = [await on(ownerId, "owner"), await on(ann.id, "ann")];
    await groupAudit(env, { memberId: ownerId }, "appoint", bob.id, "任命 Bob 为组织者");
    await groupAudit(env, { memberId: ann.id }, "appoint", bob.id, "任命 Bob 为组织者");
    await groupAudit(env, { memberId: ann.id }, "retire", ann.id, "Ann 不再当管理员");
    await groupAudit(env, { memberId: ann.id }, "note", bob.id, "备注");
    await drainPushes(env);
    expect((await received(owner)).map((m) => m.body)).toEqual(["Ann 任命 Bob 为组织者", "Ann 不再当管理员"]);
    expect(await received(admin)).toEqual([]);
  });
});
