import type { PushTest } from "../shared/rallyTypes";
import { readCourtMapPhotos } from "./courtMap";
import { DurableObject } from "cloudflare:workers";
import type { Context } from "hono";
import { dollars } from "../shared/settle";
import { formatDateZh, toLocal } from "../shared/time";
import { getSettings, now, setSetting } from "./db";
import { directory, groupByOldHost } from "./directory";
import { groupDb } from "./groupDb";
import type { Env } from "./env";
import { groupPath, objectEnv, objectName } from "./groupEnv";
import { type EventRow, bookedCourts } from "./events";
import { FCM_PREFIX, fcmConfigured, fcmSend, isFcmToken } from "./fcm";
import { PUSH_WAYS, pushKeys } from "./healthKeys";
import { badRequest } from "./http";
import { fromBase64Url as fromB64url, toBase64Url as b64url } from "./lib/crypto";
import { STAFF_SQL, eventManager, eventPayee } from "./organizers";
import { day, venue, when } from "./eventText";
import { payeeName } from "./payees";
import { zoneOf } from "./zone";
import { OUTBOX_KIND, type PushKind, isPushKind, pushKindsFor } from "../shared/pushKinds";

/**
 * 推送通知 to members' browsers (Web Push, RFC 8030/8291/8292). Members turn it on from their own
 * page; what is pushed: a new event open for sign-up, a reminder 10 minutes before an event
 * they're on starts (with its 预定场地), their bill once an event is finalized, changes someone
 * else made to their sign-up (added or taken off the list, the event cancelled), and, to the Owner
 * and admins, a newcomer's application. The request queues them in push_outbox and sends them after its response
 * (sendSoon), so they never slow it down, fail it or use up what it needs for its own notices; the
 * cron sends anything left over and retries what failed.
 */

export interface PushMessage {
  title: string;
  body: string;
  /** Opened on tap (the service worker prefers the member's own page for link members). */
  url: string;
  /** Replaces an earlier notification with the same tag instead of stacking. */
  tag: string;
  /** A button on the notification itself, in the phone apps: 报名 on a new event (fcm.ts). */
  action?: "signup";
}

/** Push services browsers use. Anything else is refused, so the Worker never posts to other hosts. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /^web\.push\.apple\.com$/,
];
const MAX_PER_MEMBER = 10;
/**
 * Pushes per batch; a request (after its work), a cron run and each PushSender alarm send up to two.
 * Kept small for the free plan: each push costs some CPU (about 0.3 ms for a key pair and the
 * encryption) and a subrequest, and an invocation gets 10 ms of CPU and 50 subrequests. The rest go
 * out NEXT_RUN_MS later from the PushSender alarm, each a run of its own.
 */
const BATCH = 10;
const BATCHES = 2;
const NEXT_RUN_MS = 1000;
const MAX_ATTEMPTS = 3;
const RETRY_AFTER_MS = 5 * 60_000;
const EXPIRE_MS = 24 * 3600_000;

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const text = (s: string) => new TextEncoder().encode(s);

// ---- VAPID keys: made on first use and kept in settings, so every subscription stays valid ----

export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}

/**
 * One pair for a whole website: a browser subscribes to it once, whichever of its groups it is in. At the
 * address a group had before it moved here (`old`), the pair it had there.
 */
export async function vapidKeys(env: Env, old = !!env.GROUP?.oldHost): Promise<VapidKeys> {
  return keysIn(old ? env.DB : (env.SESSIONS ?? env.DB));
}

/**
 * The pair a browser at this request's address subscribes with. Where the whole website is shown at the
 * address a group had before (env.AT), that group's own: the browsers there subscribed with it long ago,
 * and one browser has one subscription, whichever group's page turns it on.
 */
export async function pageKeys(env: Env): Promise<VapidKeys> {
  return (env.AT && (await addressKeys(env, env.AT))) || vapidKeys(env);
}

/** The pair of the address `host`, a group's old one; null when no group has it any more. */
const addressKeys = async (env: Env, host: string): Promise<VapidKeys | null> =>
  env.ADDRESS_KEYS ? env.ADDRESS_KEYS(host) : keysAt(env, host);

// They never change: kept for the isolate's life.
const atAddress = new Map<string, VapidKeys>();
/** As addressKeys, asked of the website itself (`site` is not a group's): the pair in that group's database. */
export async function keysAt(site: Env, host: string): Promise<VapidKeys | null> {
  const kept = atAddress.get(host);
  if (kept) return kept;
  if (!site.DIRECTORY || !site.GROUPS) return null;
  const group = await groupByOldHost(directory(site), host);
  if (!group) return null;
  const keys = await keysIn(groupDb(site.GROUPS, group.id));
  atAddress.set(host, keys);
  return keys;
}

/** The pair kept in `db`, made on first use. */
export async function keysIn(db: D1Database): Promise<VapidKeys> {
  const { vapid_keys: saved } = await getSettings(db, ["vapid_keys"]);
  if (saved) return JSON.parse(saved) as VapidKeys;
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const keys: VapidKeys = {
    publicKey: b64url(raw),
    privateJwk: (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey,
  };
  // Two first requests at once: whichever lands first wins and both use it.
  await db
    .prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid_keys', ?)")
    .bind(JSON.stringify(keys))
    .run();
  return keysIn(db);
}

/** The Authorization header for one push service (RFC 8292), by its origin. */
async function vapidAuth(env: Env, keys: VapidKeys, aud: string): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
  ]);
  const head = b64url(text(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(
    text(
      JSON.stringify({
        aud,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: env.SITE_ORIGIN,
      }),
    ),
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(`${head}.${claims}`)),
  );
  return `vapid t=${head}.${claims}.${b64url(sig)}, k=${keys.publicKey}`;
}

// ---- Payload encryption (RFC 8291, aes128gcm) ----

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

export async function encryptPayload(payload: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPublic = fromB64url(p256dh);
  const ua = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const local = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", local.publicKey)) as ArrayBuffer);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: ua } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      local.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(fromB64url(auth), shared, concat(text("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // One record: the payload and the 0x02 delimiter that marks it as the last.
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(text(payload), new Uint8Array([2]))),
  );
  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, sealed);
}

// ---- Subscriptions ----

function saveSubscription(env: Env, memberId: string, endpoint: string, p256dh: string, auth: string) {
  return [
    // The same browser moving to another member (a shared computer) is taken over by the new one.
    env.DB.prepare(
      `INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh,
         auth = excluded.auth, created_at = excluded.created_at`,
    ).bind(endpoint, memberId, p256dh, auth, now()),
    // Browsers that were reset or reinstalled leave old ones behind; keep only the newest few.
    env.DB.prepare(
      `DELETE FROM push_subscriptions WHERE member_id = ?1 AND endpoint NOT IN
         (SELECT endpoint FROM push_subscriptions WHERE member_id = ?1 ORDER BY created_at DESC LIMIT ?2)`,
    ).bind(memberId, MAX_PER_MEMBER),
    ...(env.GROUP?.oldHost && !endpoint.startsWith(FCM_PREFIX)
      ? [env.DB.prepare("INSERT OR IGNORE INTO push_old_address (endpoint) VALUES (?)").bind(endpoint)]
      : []),
    // Turned on where the whole website is shown at a group's old address: signed with that address's keys.
    ...(env.AT && !endpoint.startsWith(FCM_PREFIX)
      ? [env.DB.prepare("INSERT OR REPLACE INTO push_address (endpoint, host) VALUES (?, ?)").bind(endpoint, env.AT)]
      : []),
  ];
}

/** What a member's row is stored under: a browser's endpoint, or `fcm:<token>` for a phone app. */
export function endpointOf(body: Record<string, unknown>): string {
  if (isFcmToken(body.fcmToken)) return FCM_PREFIX + body.fcmToken;
  return typeof body.endpoint === "string" ? body.endpoint : "";
}

/**
 * Checks what a browser's PushSubscription.toJSON() sent, or a phone app's `{ fcmToken }` (fcm.ts),
 * and stores it for this member.
 */
export async function subscribe(env: Env, memberId: string, body: Record<string, unknown>): Promise<string> {
  if (body.fcmToken !== undefined) {
    if (!fcmConfigured(env)) throw badRequest("这个网站还不支持 App 推送");
    if (!isFcmToken(body.fcmToken)) throw badRequest("App 的推送信息不对，请重试");
    const endpoint = endpointOf(body);
    await env.DB.batch(saveSubscription(env, memberId, endpoint, "", ""));
    return endpoint;
  }
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  const keys = (body.keys ?? {}) as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh : "";
  const auth = typeof keys.auth === "string" ? keys.auth : "";
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw badRequest("这个浏览器的推送信息不对，请重试");
  }
  if (url.protocol !== "https:" || endpoint.length > 1000 || !PUSH_HOSTS.some((h) => h.test(url.hostname)))
    throw badRequest("不支持这个浏览器的推送服务");
  let ok = false;
  try {
    ok = fromB64url(p256dh).length === 65 && fromB64url(auth).length === 16;
  } catch {}
  if (!ok) throw badRequest("这个浏览器的推送信息不对，请重试");
  await env.DB.batch(saveSubscription(env, memberId, endpoint, p256dh, auth));
  return endpoint;
}

/** Whether it was this member's (a browser shared with someone else's page keeps theirs). */
export async function unsubscribe(env: Env, memberId: string, endpoint: string): Promise<boolean> {
  const res = await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?")
    .bind(endpoint, memberId)
    .run();
  return res.meta.changes > 0;
}

// ---- Queue and send ----

/**
 * Sends what was just queued in the background, so the response doesn't wait for it. Call it last
 * in the handler: it starts at once. `endpoint` sends only that browser's (the 推送已开启 one),
 * ahead of any backlog. What doesn't fit goes to the PushSender alarm; the cron picks up whatever
 * both miss.
 */
export function sendSoon<E extends { Bindings: Env }>(c: Context<E>, endpoint?: string): void {
  const work = drainPushes(c.env, endpoint)
    .then((more) => (more ? sendRest(c.env) : undefined))
    .catch((err) => console.error("push failed:", err));
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    // No execution context (a direct call in tests): the promise still runs.
  }
}

/**
 * Up to BATCHES batches: what one run (a request, the cron, an alarm) sends. Whether pushes are still
 * waiting that could go out now (not a failed one until its claim frees up after RETRY_AFTER_MS; the
 * next run after that, usually the cron, tries it again).
 */
export async function drainPushes(env: Env, endpoint?: string): Promise<boolean> {
  await env.DB.prepare("DELETE FROM push_outbox WHERE created_at < ? OR attempts >= ?")
    .bind(new Date(Date.now() - EXPIRE_MS).toISOString(), MAX_ATTEMPTS)
    .run();
  const keys = await vapidKeys(env, false);
  for (let batch = 0; batch < BATCHES; batch++) if (!(await sendBatch(env, keys, endpoint))) break;
  const waiting = await env.DB.prepare("SELECT 1 FROM push_outbox WHERE claimed_at IS NULL OR claimed_at < ? LIMIT 1")
    .bind(new Date(Date.now() - RETRY_AFTER_MS).toISOString())
    .first();
  return waiting !== null;
}

/**
 * Sends the rest of a backlog: one run every NEXT_RUN_MS, each with its own CPU and subrequests,
 * until nothing is left that can go out now. A single instance, so runs never overlap. A failed
 * alarm is retried by Cloudflare, and the cron sends anything left over either way.
 */
export class PushSender extends DurableObject<Env> {
  /** Another run in NEXT_RUN_MS, unless one is due sooner. */
  async soon(group?: string): Promise<void> {
    if (group) await this.ctx.storage.put("group", group);
    const at = Date.now() + NEXT_RUN_MS;
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }

  /**
   * 球场图 photos are read off the request too, by an instance of its own ("court-map") so a read
   * of a minute or two never holds up pushes. Kept in this class: a new one would need a Durable
   * Object migration, which no earlier release could be rolled back across.
   */
  async readMaps(group?: string): Promise<void> {
    if (group) await this.ctx.storage.put("group", group);
    await this.ctx.storage.put("maps", true);
    await this.ctx.storage.setAlarm(Date.now());
  }

  async alarm(): Promise<void> {
    const env = await objectEnv(this.env, await this.ctx.storage.get<string>("group"));
    if (!env) return;
    if (await this.ctx.storage.get("maps")) return readCourtMapPhotos(env);
    if (await drainPushes(env)) await this.soon();
  }
}

/** Hands what is left to the PushSender. Never throws: the cron sends it otherwise. */
export async function sendRest(env: Env): Promise<void> {
  try {
    await env.PUSH.get(env.PUSH.idFromName(objectName(env, "push"))).soon(env.GROUP?.id);
  } catch (err) {
    console.error("push sender failed:", err);
  }
}

/** A push to one browser only (the one that just turned push on), so the member sees it works. */
export async function pushWelcome(env: Env, memberId: string, endpoint: string, home: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO push_outbox (endpoint, member_id, kind, payload, created_at) VALUES (?, ?, 'welcome', ?, ?)",
  )
    .bind(
      endpoint,
      memberId,
      JSON.stringify({
        title: "推送已开启",
        body: "有新活动开始报名、别人帮你改了报名、或者你的账单出来时，会在这里通知你。",
        url: home,
        tag: "welcome",
      } satisfies PushMessage),
      now(),
    )
    .run();
}

/**
 * 发送测试通知 (Ke Li 2026-12-24: 「推送那个能否有一个测试按钮？貌似推送不成功。」): one push to this
 * browser or app, sent before the answer, which says what became of it. `none`: the server has no
 * subscription of this member's for it (the page then turns push on again). `gone`: the push service says
 * the browser dropped it, and so it is dropped here. `refused` and `failed` carry the service's status.
 */
export type { PushTest };

export async function pushTest(env: Env, memberId: string, endpoint: string, home: string): Promise<PushTest> {
  const sub = endpoint
    ? await env.DB.prepare(
        `SELECT s.endpoint, s.p256dh, s.auth, a.endpoint IS NOT NULL AS old, h.host FROM push_subscriptions s
         LEFT JOIN push_old_address a ON a.endpoint = s.endpoint
         LEFT JOIN push_address h ON h.endpoint = s.endpoint WHERE s.endpoint = ? AND s.member_id = ?`,
      )
        .bind(endpoint, memberId)
        .first<{ endpoint: string; p256dh: string; auth: string; old: number; host: string | null }>()
    : null;
  if (!sub) return { result: "none" };
  const from: Signer = { old: !!sub.old, host: sub.host };
  const payload = JSON.stringify({
    title: "测试通知",
    body: `收到这条，说明这台设备的推送是好的。（${toLocal(now(), zoneOf(env)).time}）`,
    url: home,
    tag: "test",
  } satisfies PushMessage);
  const told: { status?: number } = {};
  const outcome = await deliver(
    env,
    async (to) => vapidAuth(env, await signerKeys(env, from), new URL(to).origin),
    sub,
    ofGroup(env, payload, rootPaths(from)),
    told,
  );
  if (outcome === "gone")
    await env.DB.batch([
      env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint),
      env.DB.prepare("DELETE FROM push_old_address WHERE endpoint = ?").bind(endpoint),
      env.DB.prepare("DELETE FROM push_address WHERE endpoint = ?").bind(endpoint),
    ]);
  const result = outcome === "sent" || outcome === "gone" ? outcome : outcome === "drop" ? "refused" : "failed";
  return { result, ...(told.status !== undefined && result !== "sent" && { status: told.status }) };
}

/**
 * Whose keys a subscription was made with. `host`: at a group's old address where the whole website is
 * shown (push_address), that address's. `old`: at this group's own old address as it was (push_old_address).
 * Neither: the website's.
 */
type Signer = { old: boolean; host: string | null };
const signerKeys = async (env: Env, from: Signer, site?: VapidKeys): Promise<VapidKeys> =>
  (from.host && (await addressKeys(env, from.host))) ||
  (from.old ? vapidKeys(env, true) : (site ?? vapidKeys(env, false)));
/** Made at the group's old address as it was: its pages are at the root there, and a tap opens those. */
const rootPaths = (from: Signer) => from.old && !from.host;

/** On the website of all groups: the page a tap opens is that group's, and only its own pushes replace each other. */
function ofGroup(env: Env, payload: string, old: boolean): string {
  if (!env.GROUP || old) return payload; // urls are paths on this site ("/e/26-1105")
  const msg = JSON.parse(payload) as PushMessage;
  return JSON.stringify({ ...msg, url: `${groupPath(env)}${msg.url}`, tag: `${env.GROUP.slug}:${msg.tag}` });
}

/** push_outbox.kind as the kind the member has a switch for (pushKinds.ts); NULL for one with none. */
const KIND_SQL = `CASE o.kind ${Object.entries(OUTBOX_KIND)
  .map(([row, kind]) => `WHEN '${row}' THEN '${kind}'`)
  .join(" ")} END`;

/**
 * How the pushes that were tried went, browsers' and the apps' apart: one that went out ends a row of
 * failures, and with none, each that could not be sent adds to it. One the browser or app dropped
 * ("gone") is neither, and so is an app's with its service turned off here, which is meant.
 */
export async function notePushes(env: Env, tried: { endpoint: string; outcome: Outcome }[]): Promise<void> {
  const writes: D1PreparedStatement[] = [];
  for (const way of PUSH_WAYS) {
    const app = way === "app";
    const mine = tried.filter((o) => o.endpoint.startsWith(FCM_PREFIX) === app);
    if (app && !fcmConfigured(env)) continue;
    const keys = pushKeys(way);
    const failed = mine.filter((o) => o.outcome === "drop" || o.outcome === "retry").length;
    if (mine.some((o) => o.outcome === "sent"))
      writes.push(setSetting(env.DB, keys.okAt, now()), setSetting(env.DB, keys.failures, "0"));
    else if (failed)
      writes.push(
        setSetting(env.DB, keys.failedAt, now()),
        env.DB.prepare(
          `INSERT INTO settings (key, value) VALUES (?1, ?2)
           ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + ?2 AS TEXT)`,
        ).bind(keys.failures, String(failed)),
      );
  }
  if (writes.length) await env.DB.batch(writes);
}

/** `later`: this run is out of subrequests (the Worker refused the fetch); not counted as a try. */
// A try is counted when a row is claimed, so a run that keeps dying part way (CPU limit) gives up
// after MAX_ATTEMPTS instead of sending the same first pushes again and again.
type Outcome = "sent" | "gone" | "drop" | "retry" | "later";

async function deliver(
  env: Env,
  authFor: (endpoint: string) => Promise<string>,
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: string,
  /** 发送测试通知: at once, and what the push service answered is told (its status). */
  test?: { status?: number },
): Promise<Outcome> {
  try {
    // A phone app: through Firebase (fcm.ts), which needs no encryption of ours.
    if (sub.endpoint.startsWith(FCM_PREFIX))
      return await fcmSend(env, sub.endpoint.slice(FCM_PREFIX.length), payload, EXPIRE_MS / 1000);
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: await authFor(sub.endpoint),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(EXPIRE_MS / 1000),
        // A phone that is asleep is woken for the one its owner is waiting for.
        Urgency: test ? "high" : "normal",
      },
      body: await encryptPayload(payload, sub.p256dh, sub.auth),
    });
    if (test) test.status = res.status;
    // Read or cancelled every time, so the connection is free for the rest of the batch.
    if (res.ok || res.status === 404 || res.status === 410) await res.body?.cancel();
    if (res.ok) return "sent";
    // The browser turned push off or the subscription expired.
    if (res.status === 404 || res.status === 410) return "gone";
    console.warn(`push to ${new URL(sub.endpoint).host} failed: ${res.status} ${await res.text().catch(() => "")}`);
    // Rejected (bad payload, or our signature): this one won't get through, but the browser stays
    // subscribed. (A subscription made for other keys can't happen: only a reset makes new keys,
    // and it clears the subscriptions too.)
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 413) return "drop";
    return "retry";
  } catch (err) {
    if (String(err).includes("Too many subrequests")) return "later";
    console.warn("push failed:", err);
    return "retry";
  }
}

/**
 * Sends up to one batch from push_outbox. Rows are claimed first, so the cron and a request
 * running at the same time never send the same one; a claim left by a run that died frees up
 * after a few minutes. Pushes older than a day are dropped (the browser would drop them anyway).
 */
/** Whether there may be more to send right now (a full batch went out). */
async function sendBatch(env: Env, keys: VapidKeys, endpoint?: string): Promise<boolean> {
  const at = Date.now();
  const { results } = await env.DB.prepare(
    `UPDATE push_outbox SET claimed_at = ?1, attempts = attempts + 1
     WHERE id IN (SELECT id FROM push_outbox WHERE (claimed_at IS NULL OR claimed_at < ?2)
       AND (?4 IS NULL OR endpoint = ?4) ORDER BY id LIMIT ?3)
     RETURNING id`,
  )
    .bind(new Date(at).toISOString(), new Date(at - RETRY_AFTER_MS).toISOString(), BATCH, endpoint ?? null)
    .all<{ id: number }>();
  if (results.length === 0) return false;
  const { results: rows } = await env.DB.prepare(
    `SELECT o.id, o.payload, s.endpoint, s.p256dh, s.auth, a.endpoint IS NOT NULL AS old, h.host,
       CASE o.kind
         WHEN 'event' THEN NOT COALESCE((SELECT status = 'open' AND deadline_at > ?2 FROM events WHERE id = o.event_id), 0)
         WHEN 'settle' THEN NOT COALESCE((SELECT status = 'closed' FROM events WHERE id = o.event_id), 0)
         WHEN 'cancel' THEN NOT COALESCE((SELECT status = 'cancelled' FROM events WHERE id = o.event_id), 0)
         WHEN 'restore' THEN NOT COALESCE((SELECT status != 'cancelled' FROM events WHERE id = o.event_id), 0)
         WHEN 'roster' THEN NOT COALESCE((SELECT status != 'cancelled' FROM events WHERE id = o.event_id), 0)
         WHEN 'score' THEN NOT COALESCE((SELECT status != 'cancelled' FROM events WHERE id = o.event_id), 0)
         WHEN 'start' THEN NOT COALESCE((SELECT status IN ('open', 'closed') AND start_at > ?2 FROM events WHERE id = o.event_id), 0)
           OR NOT EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = o.event_id AND r.member_id = o.member_id)
         WHEN 'bill' THEN NOT EXISTS (SELECT 1 FROM payments p WHERE p.event_id = o.event_id
           AND p.member_id = o.member_id AND p.status != 'paid')
         ELSE 0 END OR EXISTS (SELECT 1 FROM push_off f WHERE f.member_id = o.member_id AND f.kind = ${KIND_SQL}) AS stale
     FROM push_outbox o
     LEFT JOIN push_subscriptions s ON s.endpoint = o.endpoint AND s.member_id = o.member_id
     LEFT JOIN push_old_address a ON a.endpoint = s.endpoint
     LEFT JOIN push_address h ON h.endpoint = s.endpoint
     WHERE o.id IN (SELECT value FROM json_each(?1))`,
  )
    .bind(JSON.stringify(results.map((r) => r.id)), new Date(at).toISOString())
    .all<{
      id: number;
      payload: string;
      endpoint: string | null;
      p256dh: string;
      auth: string;
      old: number;
      host: string | null;
      stale: number;
    }>();
  // One signature per push service per run (CPU is tight on the free plan).
  const signed = new Map<string, Promise<string>>();
  const authFor = (from: Signer) => (endpoint: string) => {
    const aud = new URL(endpoint).origin;
    const key = `${from.host ?? from.old} ${aud}`;
    if (!signed.has(key))
      signed.set(
        key,
        signerKeys(env, from, keys).then((k) => vapidAuth(env, k, aud)),
      );
    return signed.get(key)!;
  };
  const outcomes = await Promise.all(
    rows.map(async (r) => ({
      r,
      // Turned off (or moved to another member) since it was queued, a kind they don't want
      // (push_off), or no longer true (the event
      // was cancelled or closed, the bill paid, the event already started or they dropped out):
      // nothing to send.
      outcome:
        r.endpoint && !r.stale
          ? await deliver(
              env,
              authFor({ old: !!r.old, host: r.host }),
              { ...r, endpoint: r.endpoint },
              ofGroup(env, r.payload, rootPaths({ old: !!r.old, host: r.host })),
            )
          : ("drop" as Outcome),
    })),
  );
  // For the check of all groups (groupCheck.ts): pushes that stop going out show nowhere else.
  await notePushes(
    env,
    outcomes.filter((o) => o.r.endpoint && !o.r.stale).map((o) => ({ endpoint: o.r.endpoint!, outcome: o.outcome })),
  ).catch((err) => console.error("noting the pushes failed:", err));
  const ids = (...kinds: Outcome[]) =>
    JSON.stringify(outcomes.filter((o) => kinds.includes(o.outcome)).map((o) => o.r.id));
  const gone = outcomes.filter((o) => o.outcome === "gone").map((o) => o.r.endpoint!);
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE push_outbox SET claimed_at = NULL, attempts = attempts - 1 WHERE id IN (SELECT value FROM json_each(?))",
    ).bind(ids("later")),
    env.DB.prepare("DELETE FROM push_outbox WHERE id IN (SELECT value FROM json_each(?))").bind(
      ids("sent", "gone", "drop"),
    ),
    env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint IN (SELECT value FROM json_each(?))").bind(
      JSON.stringify(gone),
    ),
    env.DB.prepare("DELETE FROM push_old_address WHERE endpoint IN (SELECT value FROM json_each(?))").bind(
      JSON.stringify(gone),
    ),
    env.DB.prepare("DELETE FROM push_address WHERE endpoint IN (SELECT value FROM json_each(?))").bind(
      JSON.stringify(gone),
    ),
  ]);
  // Out of subrequests: more would only fail the same way.
  return results.length === BATCH && !outcomes.some((o) => o.outcome === "later");
}

// ---- What gets pushed ----

/**
 * 新活动: every active member except whoever created it (and whoever runs it, should it have been
 * handed to the Owner as it was made). Whether anything was queued.
 */
export async function pushNewEvent(env: Env, e: EventRow, creatorId: string | null): Promise<boolean> {
  try {
    const manager = await eventManager(env.DB, e);
    const msg: PushMessage = {
      title: `${await payeeName(env.DB, manager)} 发起了新活动`,
      body: `${when(e, zoneOf(env))}\n${venue(e)}${e.no_deadline ? "" : `\n报名截止：${formatDateZh(toLocal(e.deadline_at, zoneOf(env)).date)} ${toLocal(e.deadline_at, zoneOf(env)).time}`}`,
      url: `/e/${e.code}`,
      tag: `event-${e.id}`,
      action: "signup",
    };
    const res = await env.DB.prepare(
      `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
       SELECT s.endpoint, s.member_id, 'event', ?5, ?1, ?2 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
       WHERE m.status = 'active' AND m.deleted_at IS NULL AND m.id IS NOT ?3 AND m.id IS NOT ?4`,
    )
      .bind(JSON.stringify(msg), now(), creatorId, manager, e.id)
      .run();
    return res.meta.changes > 0;
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** 账单: each member who still owes on the event (call it on the first Finalize only). */
export async function pushBills(env: Env, e: EventRow): Promise<boolean> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT p.member_id, p.amount_due_cents - p.amount_paid_cents AS owed FROM payments p
       JOIN members m ON m.id = p.member_id
       WHERE p.event_id = ? AND p.amount_due_cents > p.amount_paid_cents AND m.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.member_id = p.member_id)`,
    )
      .bind(e.id)
      .all<{ member_id: string; owed: number }>();
    if (results.length === 0) return false;
    const payee = await payeeName(env.DB, await eventPayee(env.DB, e));
    // One message each (their own amount), to each of their browsers.
    await env.DB.batch(
      results.map((r) =>
        env.DB.prepare(
          `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
           SELECT endpoint, member_id, 'bill', ?, ?, ? FROM push_subscriptions WHERE member_id = ?`,
        ).bind(
          e.id,
          JSON.stringify({
            title: "账单出来了",
            body: `${day(e)} 羽毛球：你需要付 $${dollars(r.owed)}，付给 ${payee}。点开查看明细和付款方式。`,
            url: `/e/${e.code}`,
            tag: `bill-${e.id}`,
          } satisfies PushMessage),
          now(),
          r.member_id,
        ),
      ),
    );
    return true;
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** Queues one message to each of a member's browsers. Whether there were any. */
async function pushTo(env: Env, memberId: string, kind: string, e: EventRow, msg: PushMessage): Promise<boolean> {
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
     SELECT s.endpoint, s.member_id, ?, ?, ?, ? FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE s.member_id = ? AND m.deleted_at IS NULL`,
  )
    .bind(kind, e.id, JSON.stringify(msg), now(), memberId)
    .run();
  return res.meta.changes > 0;
}

/**
 * 新成员申请 on the phones of the Owner and every admin (Ke Li 2026-12-30), beside the Telegram notice
 * (approvalEmail.ts); organizers can't approve and get none. `joined`: 入群不需要审核 already let them
 * in. Only the two names they gave, as it shows on a locked screen: no email, no 留言.
 */
export async function pushApplication(
  env: Env,
  m: { id: string; username: string; wechat_nickname: string },
  joined: boolean,
): Promise<boolean> {
  const name =
    m.wechat_nickname && m.wechat_nickname !== m.username ? `${m.username}（${m.wechat_nickname}）` : m.username;
  const msg: PushMessage = {
    title: joined ? "新成员已入群" : "新的入群申请",
    body: joined
      ? `${name} 已加入（入群不需要审核）。不认识的话，可以在「成员」里停用。`
      : `${name} 申请入群，请在「成员」里审核。`,
    url: "/admin/google?tab=members",
    tag: `join-${m.id}`,
  };
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, payload, created_at)
     SELECT s.endpoint, s.member_id, 'join', ?1, ?2 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE m.status = 'active' AND m.deleted_at IS NULL AND m.id IS NOT ?3 AND (m.is_owner = 1 OR m.role = 'admin')`,
  )
    .bind(JSON.stringify(msg), now(), m.id)
    .run();
  return res.meta.changes > 0;
}

/** 退群 with money owed: the weekly reminder, to each phone they had pushes on (leaving.ts). */
export async function pushLeftOwing(env: Env, memberId: string, msg: PushMessage): Promise<boolean> {
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, payload, created_at)
     SELECT s.endpoint, s.member_id, 'left', ?, ? FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE s.member_id = ? AND m.deleted_at IS NULL`,
  )
    .bind(JSON.stringify(msg), now(), memberId)
    .run();
  return res.meta.changes > 0;
}

/** 比分: a match to confirm, or one someone said is wrong; to each of these members. */
export async function pushScore(
  env: Env,
  e: EventRow,
  memberIds: string[],
  msg: { title: string; body: string; tag: string },
): Promise<boolean> {
  try {
    const sent = await Promise.all(memberIds.map((id) => pushTo(env, id, "score", e, { ...msg, url: `/e/${e.code}` })));
    return sent.some(Boolean);
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** What someone else did to a member's rows on an event's list. */
export interface RosterChange {
  added: boolean;
  /** The member themselves was added or taken off (not only friends). */
  self: boolean;
  /** Friends added or taken off, as the list names them. */
  friends: string[];
  /** Rows the member still has on the list afterwards. */
  left: number;
}

/**
 * 名单变动: the Owner, an admin or the organizer added a member (or friends under them) to an event
 * or took them off it. Never when the member did it themselves. Whether anything was queued.
 */
export async function pushRosterChange(
  env: Env,
  e: EventRow,
  memberId: string,
  actor: string | null,
  change: RosterChange,
): Promise<boolean> {
  if (memberId === actor) return false;
  try {
    const by = await payeeName(env.DB, actor);
    const friends = change.friends.join("、");
    const title = change.added
      ? change.self
        ? `${by} 帮你报了名`
        : `${by} 帮你的朋友报了名`
      : change.self
        ? `${by} 把你移出了名单`
        : `${by} 把你的朋友移出了名单`;
    let body = change.added
      ? change.self
        ? friends
          ? `${when(e, zoneOf(env))}：你和朋友 ${friends} 都在名单上了。`
          : `${when(e, zoneOf(env))}：你在名单上了。`
        : `${when(e, zoneOf(env))}：你的朋友 ${friends} 在名单上了。`
      : change.self
        ? `${when(e, zoneOf(env))}：你不在名单上了。${change.left ? `你带的 ${change.left} 个朋友还在名单上。` : ""}`
        : `${when(e, zoneOf(env))}：你的朋友 ${friends} 不在名单上了。`;
    if (e.status === "finalized") body += "账单已重新计算，点开查看。";
    return await pushTo(env, memberId, "roster", e, { title, body, url: `/e/${e.code}`, tag: `roster-${e.id}` });
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/**
 * 带群友: a member was brought to an event by someone paying for them, or taken off it again (by
 * whoever brought them, or from the admin page). `actor` did it; never pushed to themselves.
 */
export async function pushBrought(
  env: Env,
  e: EventRow,
  guest: string,
  bringer: string,
  actor: string | null,
  added: boolean,
): Promise<boolean> {
  if (guest === actor) return false;
  try {
    const [by, payer] = await Promise.all([payeeName(env.DB, actor), payeeName(env.DB, bringer)]);
    const title =
      actor === bringer
        ? added
          ? `${by} 带你报名了`
          : `${by} 取消了带你报名`
        : added
          ? `${by} 帮你报了名`
          : `${by} 把你移出了名单`;
    const body = added
      ? `${when(e, zoneOf(env))}：你在名单上了，费用由 ${payer} 付。`
      : `${when(e, zoneOf(env))}：你不在名单上了。`;
    return await pushTo(env, guest, "roster", e, { title, body, url: `/e/${e.code}`, tag: `roster-${e.id}` });
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** 带群友: the member someone brought said they're not coming (我不去了); tells whoever brought them. */
export async function pushGuestLeft(env: Env, e: EventRow, bringer: string, guest: string): Promise<boolean> {
  try {
    const name = await payeeName(env.DB, guest);
    return await pushTo(env, bringer, "roster", e, {
      title: `${name} 不去了`,
      body: `${when(e, zoneOf(env))}：${name} 不在名单上了，不用再替 ${name} 付。`,
      url: `/e/${e.code}`,
      tag: `roster-${e.id}`,
    });
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** Queues a message for everyone on an event's list but `actor`; whether anything was queued. */
async function queueForRoster(
  env: Env,
  kind: "cancel" | "restore",
  eventId: number,
  msg: PushMessage,
  actor: string | null,
) {
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
     SELECT s.endpoint, s.member_id, ?5, ?1, ?2, ?3 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE m.deleted_at IS NULL AND m.id IS NOT ?4
       AND m.id IN (SELECT member_id FROM registrations WHERE event_id = ?1)`,
  )
    .bind(eventId, JSON.stringify(msg), now(), actor, kind)
    .run();
  return res.meta.changes > 0;
}

/** 活动取消: everyone on the list (themselves or friends), except whoever cancelled it. */
export async function pushCancelled(env: Env, e: EventRow, actor: string | null): Promise<boolean> {
  try {
    const msg: PushMessage = {
      title: `${await payeeName(env.DB, actor)} 取消了活动`,
      body: `${when(e, zoneOf(env))}\n${venue(e)}\n活动取消了，你的报名也一并取消。`,
      url: `/e/${e.code}`,
      // Replaces the 新活动 one if it is still showing.
      tag: `event-${e.id}`,
    };
    return await queueForRoster(env, "cancel", e.id, msg, actor);
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/**
 * 恢复活动: everyone still on the list (the roster is kept while it is cancelled), not whoever
 * restored it. Whether anything was queued.
 */
export async function pushRestored(env: Env, e: EventRow, actor: string | null): Promise<boolean> {
  try {
    const msg: PushMessage = {
      title: `${await payeeName(env.DB, actor)} 恢复了活动`,
      body: `${when(e, zoneOf(env))}\n${venue(e)}\n活动恢复了，你的报名还在。`,
      url: `/e/${e.code}`,
      // Replaces the 取消了活动 one if it is still showing.
      tag: `event-${e.id}`,
    };
    return await queueForRoster(env, "restore", e.id, msg, actor);
  } catch (err) {
    console.error("push failed:", err);
    return false;
  }
}

/** How long before the start 快开始了 goes out. */
export const START_PUSH_MS = 10 * 60_000;

/**
 * 快开始了: everyone on the event (friends' hosts too) 10 minutes before the start, with the courts
 * booked for it when set. Whether anything was queued; called once per start time (notify.ts).
 */
export async function pushStarting(env: Env, e: EventRow): Promise<boolean> {
  const courts = bookedCourts(e);
  const msg: PushMessage = {
    title: "羽毛球 10 分钟后开始",
    body: [
      `${toLocal(e.start_at, zoneOf(env)).time}–${toLocal(e.end_at, zoneOf(env)).time} ${e.title || e.location}`,
      ...(e.title ? [e.location] : []),
      courts.length ? `场地：${courts.join("、")} 号` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    url: `/e/${e.code}`,
    tag: `start-${e.id}`,
  };
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
     SELECT s.endpoint, s.member_id, 'start', ?1, ?2, ?3 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE m.status = 'active' AND m.deleted_at IS NULL
       AND m.id IN (SELECT member_id FROM registrations WHERE event_id = ?1)`,
  )
    .bind(e.id, JSON.stringify(msg), now())
    .run();
  return res.meta.changes > 0;
}

/**
 * To whoever runs something, on their phone: `memberId`, or the Owner when it is null (an event of the
 * Owner's has no manager_id). Only while they are still the Owner, an admin or an organizer.
 */
async function pushToStaff(
  env: Env,
  memberId: string | null,
  kind: "deadline" | "settle" | "money" | "staff",
  eventId: number | null,
  msg: PushMessage,
): Promise<boolean> {
  const res = await env.DB.prepare(
    `INSERT INTO push_outbox (endpoint, member_id, kind, event_id, payload, created_at)
     SELECT s.endpoint, s.member_id, ?1, ?2, ?3, ?4 FROM push_subscriptions s JOIN members m ON m.id = s.member_id
     WHERE m.status = 'active' AND m.deleted_at IS NULL AND (m.is_owner = 1 OR m.role IN ${STAFF_SQL})
       AND m.id = COALESCE(?5, (SELECT id FROM members WHERE is_owner = 1))`,
  )
    .bind(kind, eventId, JSON.stringify(msg), now(), memberId)
    .run();
  return res.meta.changes > 0;
}

/** Straight to that event's page on the 管理页 (src/web/adminNav.ts). */
const adminEvent = (e: EventRow) => `/admin/google?tab=events&event=${e.id}`;
const usd = (cents: number) => `$${dollars(cents)}`;
const named = (e: EventRow) => `${day(e)}${e.title ? "" : ` ${e.location}`}`;

/**
 * 结算提醒 on the phone of whoever runs the event, beside the one on Telegram: every half hour until
 * it's finalized (notify.ts). Stale once it's no longer closed.
 */
export async function pushSettle(env: Env, e: EventRow, headcount: number, warn: boolean): Promise<boolean> {
  return pushToStaff(env, e.manager_id, "settle", e.id, {
    title: "请结算羽毛球活动",
    body: [
      `${named(e)} 已结束（报名 ${headcount} 人）`,
      e.kind ? "请打开管理页点「结算费用」，按报名费发出账单。" : "请填写场地费和用球数，然后点「结算费用」。",
      warn ? "还剩不到 2 小时，过时会自动归档，不收费。" : "",
    ]
      .filter(Boolean)
      .join("\n"),
    url: adminEvent(e),
    tag: `settle-${e.id}`,
  });
}

/** 报名截止: how many are coming, to whoever runs the event (never one push per sign-up). */
export async function pushDeadline(env: Env, e: EventRow, headcount: number): Promise<boolean> {
  return pushToStaff(env, e.manager_id, "deadline", e.id, {
    title: "报名已截止",
    body: `${named(e)}，共 ${headcount} 人。${e.kind ? "请到活动页确认名单，然后抽签。" : ""}`,
    url: e.kind ? `/e/${e.code}` : adminEvent(e),
    tag: `deadline-${e.id}`,
  });
}

/** 收齐: everyone has paid and the event is archived; to whoever runs it. */
export async function pushCollected(env: Env, e: EventRow): Promise<boolean> {
  return pushToStaff(env, e.manager_id, "money", e.id, {
    title: "费用已收齐",
    body: `${named(e)} 的费用已全部收齐，活动已归档。`,
    url: adminEvent(e),
    tag: `collected-${e.id}`,
  });
}

/**
 * A payment that needs someone (notify.ts notifyPayment): 待确认 to whoever owns the account it went
 * into, a partial or over-payment to whoever runs that event. Who and how much, nothing else.
 */
export async function pushPayment(
  env: Env,
  to: string | null,
  kind: "review" | "partial" | "overpaid",
  p: { name: string; cents: number; owedCents?: number },
): Promise<boolean> {
  const msg =
    kind === "review"
      ? { title: "有一笔付款需要确认", body: `${p.name} ${usd(p.cents)}，请在「收款」里关联到某人名下，或者忽略。` }
      : kind === "partial"
        ? { title: "收到一笔部分付款", body: `${p.name} 付了 ${usd(p.cents)}，还差 ${usd(p.owedCents ?? 0)}。` }
        : { title: "有人多付了", body: `${p.name} 多付了 ${usd(p.cents)}，需要退款，见「收款」。` };
  return pushToStaff(env, to, "money", null, { ...msg, url: "/admin/google?tab=inbound", tag: `money-${kind}` });
}

/**
 * 管理员、组织者的任命和撤销, to the Owner: what the 群操作记录 says of it (audit.ts), with who did it.
 * Not when the Owner did it themselves.
 */
export async function pushStaffChange(env: Env, actor: string | null, detail: string): Promise<boolean> {
  const owner = await env.DB.prepare("SELECT id FROM members WHERE is_owner = 1").first<{ id: string }>();
  if (!owner || !actor || actor === owner.id) return false;
  const by = await payeeName(env.DB, actor);
  return pushToStaff(env, owner.id, "staff", null, {
    title: "管理员和组织者变动",
    // 「Ann 不再当管理员」 names them already.
    body: detail.startsWith(by) ? detail : `${by} ${detail}`,
    url: "/admin/google?tab=members",
    tag: "staff",
  });
}

// ---- Which kinds a member wants (pushKinds.ts) ----

type Whose = { id: string; is_owner: number; role: string; status: string };
const roleOf = (m: Whose) =>
  m.is_owner ? "owner" : m.status === "active" && (m.role === "admin" || m.role === "organizer") ? m.role : "member";

/** The kinds this member's role gets, and whether each is on (all are, until they turn one off). */
export async function pushKinds(env: Env, m: Whose): Promise<{ id: PushKind; on: boolean }[]> {
  const { results } = await env.DB.prepare("SELECT kind FROM push_off WHERE member_id = ?")
    .bind(m.id)
    .all<{ kind: string }>();
  const off = new Set(results.map((r) => r.kind));
  return pushKindsFor(roleOf(m)).map((id) => ({ id, on: !off.has(id) }));
}

export async function setPushKind(env: Env, m: Whose, kind: unknown, on: boolean): Promise<void> {
  if (!isPushKind(kind) || !pushKindsFor(roleOf(m)).includes(kind)) throw badRequest("没有这种推送");
  const sql = on
    ? "DELETE FROM push_off WHERE member_id = ? AND kind = ?"
    : "INSERT OR IGNORE INTO push_off (member_id, kind) VALUES (?, ?)";
  await env.DB.prepare(sql).bind(m.id, kind).run();
}
