import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DEVICE_DAYS, deviceCounts, deviceOf } from "../src/worker/devices";
import { directory } from "../src/worker/directory";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { tidyDirectory } from "../src/worker/tidy";
import { pinGiven } from "./helpers";

const ORIGIN = "https://jaysbadminton.test";
const db = directory(env);
const assets = {
  fetch: async () =>
    new Response("<!doctype html><html><head><title>x</title></head><body></body></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
} as unknown as Fetcher;
const site = () => ({ ...env, SITE_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@example.com", ASSETS: assets });

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

async function get(path: string, headers: Record<string, string> = {}) {
  const work: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, { headers }),
    site() as typeof env,
    {
      waitUntil: (p: Promise<unknown>) => void work.push(p),
    } as unknown as ExecutionContext,
  );
  await Promise.all(work);
  return res;
}
const rows = async () =>
  (await db.prepare("SELECT day, os, browser, version, n FROM device_counts ORDER BY os, browser").all()).results;

beforeEach(async () => {
  await db.prepare("DELETE FROM device_counts").run();
});

describe("the kind of browser a User-Agent tells of", () => {
  it.each([
    [IPHONE, "iOS", "Safari", "18"],
    [ANDROID, "Android", "Chrome", "124"],
    // From iOS 26 on an iPhone says 18_6 or 18_7 whatever it runs; Safari's own number is the system's.
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Mobile/15E148 Safari/604.1",
      "iOS",
      "Safari",
      "27",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1",
      "iOS",
      "Safari",
      "18",
    ],
    // No Safari number to go by: 18 or anything after it.
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "iOS",
      "WebView",
      "18+",
    ],
    // The app's own pages on an iPhone name no browser.
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "iOS",
      "WebView",
      "17",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x18003233) NetType/WIFI Language/zh_CN",
      "iOS",
      "WeChat",
      "17",
    ],
    [
      "Mozilla/5.0 (Linux; Android 13; 2211133C Build/TKQ1.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 XWEB/1160065 MMWEBSDK/20231202 MMWEBID/1 MicroMessenger/8.0.47.2560(0x28002F35) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64",
      "Android",
      "WeChat",
      "116",
    ],
    [
      "Mozilla/5.0 (Linux; Android 11; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
      "Android",
      "Samsung",
      "115",
    ],
    [
      "Mozilla/5.0 (Linux; U; Android 12; zh-cn; M2012K11AC Build/SKQ1.211006.001) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/89.0.4389.116 Mobile Safari/537.36 XiaoMi/MiuiBrowser/17.5.90",
      "Android",
      "Xiaomi",
      "89",
    ],
    [
      "Mozilla/5.0 (Linux; Android 9; CUBOT NOTE 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/83.0.4103.106 Mobile Safari/537.36",
      "Android",
      "Chrome",
      "83",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
      "macOS",
      "Safari",
      "17",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "Windows",
      "Edge",
      "131",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Linux", "Firefox", "133"],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
      "iOS",
      "Chrome",
      "18",
    ],
  ])("%s", (ua, os, browser, version) => {
    expect(deviceOf(ua)).toEqual({ os, browser, version });
  });

  it.each([
    "",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "TelegramBot (like TwitterBot)",
    "facebookexternalhit/1.1",
    "curl/8.5.0",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
  ])("nobody's: %s", (ua) => {
    expect(deviceOf(ua)).toBeNull();
  });
});

describe("counting who opens the website", () => {
  it("counts a browser once a day, by a cookie that holds only the day", async () => {
    const first = await get("/groups", { "User-Agent": IPHONE });
    const cookie = first.headers.getSetCookie().find((c) => c.startsWith("seen="))!;
    const day = new Date().toISOString().slice(0, 10);
    expect(cookie).toBe(`seen=${day}; Path=/; Max-Age=172800; HttpOnly; SameSite=Lax; Secure`);
    // The same browser again, another page; then another phone, twice without the cookie.
    const again = await get("/", { "User-Agent": IPHONE, Cookie: `seen=${day}` });
    expect(again.headers.getSetCookie().some((c) => c.startsWith("seen="))).toBe(false);
    await get("/groups", { "User-Agent": ANDROID });
    await get("/g/nobody/", { "User-Agent": ANDROID, Cookie: "seen=2020-01-01" });
    expect(await rows()).toEqual([
      { day, os: "Android", browser: "Chrome", version: "124", n: 2 },
      { day, os: "iOS", browser: "Safari", version: "18", n: 1 },
    ]);
  });

  it("leaves out what is no page somebody opened", async () => {
    await get("/api/public/site", { "User-Agent": IPHONE });
    await get("/groups", { "User-Agent": "Mozilla/5.0 (compatible; bingbot/2.0)" });
    await get("/groups", { "User-Agent": IPHONE, "Sec-Fetch-Dest": "empty" });
    await get("/groups", { "User-Agent": IPHONE, "X-Plain-Page": "1" });
    await get("/assets/gone.js", { "User-Agent": IPHONE });
    expect(await rows()).toEqual([]);
    // A website with no directory keeps no numbers.
    const res = await worker.fetch(
      new Request(`${ORIGIN}/`, { headers: { "User-Agent": IPHONE } }),
      { ...site(), DIRECTORY: undefined, GROUPS: undefined } as unknown as typeof env,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("adds up the last 30 days for who runs the website, and forgets after 90", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const put = (d: string, os: string, browser: string, version: string, n: number) =>
      db
        .prepare("INSERT INTO device_counts (day, os, browser, version, n) VALUES (?, ?, ?, ?, ?)")
        .bind(d, os, browser, version, n);
    await db.batch([
      put(day(0), "iOS", "Safari", "18", 3),
      put(day(5), "iOS", "Safari", "18", 4),
      put(day(5), "Android", "Chrome", "124", 2),
      put(day(40), "Android", "Chrome", "83", 9),
      put(day(DEVICE_DAYS + 1), "Windows", "Edge", "131", 1),
    ]);
    expect(await deviceCounts(db)).toEqual({
      days: 30,
      total: 9,
      kinds: [
        { os: "iOS", browser: "Safari", version: "18", n: 7, lost: 0 },
        { os: "Android", browser: "Chrome", version: "124", n: 2, lost: 0 },
      ],
    });
    await tidyDirectory(db);
    expect((await rows()).map((r) => r.browser)).toEqual(["Chrome", "Chrome", "Safari", "Safari"]);

    // Only who runs the website may read it.
    const signIn = async (email: string) => {
      const raw = `session-${email}`;
      await env.DB.prepare(
        "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
      )
        .bind(await sha256(raw), `sub-${email}`, email)
        .run();
      await pinGiven(db, raw, email);
      return get("/api/groups/devices", { Cookie: `jb_member=${raw}`, Origin: ORIGIN });
    };
    expect((await get("/api/groups/devices")).status).toBe(401);
    expect((await signIn("ivy@example.com")).status).toBe(403);
    const boss = await signIn("boss@example.com");
    expect(boss.status).toBe(200);
    expect(await boss.json()).toMatchObject({ total: 9, days: 30 });
  });
});

describe("whether the app started, and an event's systems", () => {
  const post = async (path: string, headers: Record<string, string>, body: unknown = {}) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
        body: JSON.stringify(body),
      }),
      site() as typeof env,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return res;
  };

  it("counts once that the app started, only for a browser whose page was counted today", async () => {
    const day = new Date().toISOString().slice(0, 10);
    // Never served a page today: nothing to set against.
    expect((await post("/api/public/ran", { "User-Agent": ANDROID })).status).toBe(204);
    expect(await rows()).toEqual([]);
    await get("/groups", { "User-Agent": ANDROID });
    await get("/groups", { "User-Agent": ANDROID });
    const ran = await post("/g/some-group/api/public/ran", { "User-Agent": ANDROID, Cookie: `seen=${day}` });
    expect(ran.headers.getSetCookie()[0]).toMatch(new RegExp(`^seen=${day}\\.ran; `));
    // Said again, and the page opened again: neither counts twice.
    await post("/api/public/ran", { "User-Agent": ANDROID, Cookie: `seen=${day}.ran` });
    await get("/groups", { "User-Agent": ANDROID, Cookie: `seen=${day}.ran` });
    expect(
      await db
        .prepare("SELECT n, ran FROM device_counts")
        .all()
        .then((r) => r.results),
    ).toEqual([{ n: 2, ran: 1 }]);
    expect((await deviceCounts(db)).kinds).toEqual([
      { os: "Android", browser: "Chrome", version: "124", n: 2, lost: 1 },
    ]);
  });

  it("does not call lost what was counted before starts were", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    await db.batch([
      db.prepare("INSERT INTO device_counts VALUES (?, 'iOS', 'Safari', '18', 9, 0)").bind(day(3)),
      db.prepare("INSERT INTO device_counts VALUES (?, 'iOS', 'Safari', '18', 5, 4)").bind(day(1)),
      db.prepare("INSERT INTO device_counts VALUES (?, 'Android', 'Chrome', '124', 2, 0)").bind(day(4)),
    ]);
    expect((await deviceCounts(db)).kinds).toEqual([
      { os: "iOS", browser: "Safari", version: "18", n: 14, lost: 1 },
      { os: "Android", browser: "Chrome", version: "124", n: 2, lost: 0 },
    ]);
  });
});
