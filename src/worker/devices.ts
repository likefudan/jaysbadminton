import { now } from "./db";
import { directory } from "./directory";
import { PLAIN_PAGE_HEADER } from "./boot";
import type { Env } from "./env";

/*
 * 管理 › 系统和浏览器 (Ke Li 2026-12-29, 「只记总数」): which systems and browsers open the website, as a
 * number per kind and day. Nothing of a person is kept: no account, no address, not the browser's own
 * words, only one of the names below and a version number. A browser is counted once a day, by a cookie
 * that holds nothing but the day. The privacy policy says so (技术信息); change both together.
 */
export const DEVICE_DAYS = 90;
const COOKIE = "seen";

export interface Device {
  os: string;
  browser: string;
  version: string;
}

// Link previews, search engines, monitors and scripts: not somebody's phone.
// Googlebot, bingbot, TelegramBot: as they write it, which a CUBOT phone does not.
const NOT_A_PERSON =
  /[a-z]bot\b|Bot\b|[Cc]rawl|[Ss]pider|[Pp]review|facebookexternalhit|Slurp|curl\/|[Ww]get|[Pp]ython|Headless|Lighthouse|[Mm]onitor|okhttp|Go-http|node-fetch|undici/;

const OS: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux|X11/, "Linux"],
];

// The first that fits: an app's own browser names the browser it is built on as well.
const BROWSER: [RegExp, string][] = [
  [/MicroMessenger/, "WeChat"],
  [/\bLine\//, "LINE"],
  [/FBAN|FBAV|Instagram/, "Facebook"],
  [/EdgA?\/|EdgiOS/, "Edge"],
  [/SamsungBrowser/, "Samsung"],
  [/HuaweiBrowser/, "Huawei"],
  [/MiuiBrowser/, "Xiaomi"],
  [/HeyTapBrowser|OppoBrowser/, "OPPO"],
  [/VivoBrowser/, "vivo"],
  [/UCBrowser/, "UC"],
  [/Quark/, "Quark"],
  [/MQQBrowser|QQBrowser/, "QQ"],
  [/OPR\/|OPiOS|OPT\//, "Opera"],
  [/Firefox|FxiOS/, "Firefox"],
  [/; wv\)/, "WebView"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];

const major = (ua: string, pattern: RegExp) => pattern.exec(ua)?.[1]?.slice(0, 4) ?? "";

/** The kind of browser a User-Agent tells of, in this file's own words; null for what is no person's. */
export function deviceOf(ua: string | null | undefined): Device | null {
  if (!ua || NOT_A_PERSON.test(ua)) return null;
  const os = OS.find(([p]) => p.test(ua))?.[1] ?? "other";
  // On an iPhone every browser is the system's own inside, and an app's page names no browser at all.
  const browser = BROWSER.find(([p]) => p.test(ua))?.[1] ?? (os === "iOS" ? "WebView" : "other");
  const version =
    os === "iOS"
      ? major(ua, /OS (\d+)[_.]/)
      : major(ua, /Chrome\/(\d+)/) || major(ua, /Firefox\/(\d+)/) || major(ua, /Version\/(\d+)/);
  return { os, browser, version };
}

/** 「iOS 18 · Safari」, 「Android · Chrome 124」: a kind in one line, for the maintainer's own reading. */
export const deviceLabel = (d: Device) =>
  d.os === "iOS"
    ? `iOS ${d.version} · ${d.browser}`.replace("  ", " ")
    : `${d.os} · ${d.browser}${d.version ? ` ${d.version}` : ""}`;

const cookieOf = (request: Request, name: string) =>
  (request.headers.get("Cookie") ?? "")
    .split(/;\s*/)
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/**
 * A page of the app, on its way to a browser: counted if this browser wasn't yet today. Only on the
 * website of all groups, whose directory keeps the numbers; a failure to count never shows.
 */
export function countDevice(request: Request, res: Response, env: Env, ctx: Pick<ExecutionContext, "waitUntil">) {
  if (!env.DIRECTORY || request.method !== "GET" || !res.ok || request.headers.get(PLAIN_PAGE_HEADER)) return res;
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  // A browser that says what it asks for: only a page somebody opens, not one fetched ahead or by a script.
  const dest = request.headers.get("Sec-Fetch-Dest");
  if (dest && dest !== "document") return res;
  const device = deviceOf(request.headers.get("User-Agent"));
  const day = now().slice(0, 10);
  if (!device || cookieOf(request, COOKIE) === day) return res;
  ctx.waitUntil(
    directory(env)
      .prepare(
        `INSERT INTO device_counts (day, os, browser, version, n) VALUES (?, ?, ?, ?, 1)
         ON CONFLICT (day, os, browser, version) DO UPDATE SET n = n + 1`,
      )
      .bind(day, device.os, device.browser, device.version)
      .run()
      .catch((err) => console.error("counting a device failed:", err)),
  );
  const counted = new Response(res.body, res);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  counted.headers.append("Set-Cookie", `${COOKIE}=${day}; Path=/; Max-Age=172800; HttpOnly; SameSite=Lax${secure}`);
  return counted;
}

export interface DeviceCounts {
  days: number;
  total: number;
  kinds: (Device & { n: number })[];
}

/** For 管理: the last `days` days added up, the most common first. */
export async function deviceCounts(db: D1Database, days = 30): Promise<DeviceCounts> {
  const from = new Date(Date.parse(now()) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const { results } = await db
    .prepare(
      `SELECT os, browser, version, SUM(n) AS n FROM device_counts WHERE day >= ?
       GROUP BY os, browser, version ORDER BY n DESC, os, browser, version`,
    )
    .bind(from)
    .all<Device & { n: number }>();
  return { days, total: results.reduce((sum, k) => sum + k.n, 0), kinds: results };
}
